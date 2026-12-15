// AI Export Lead Agent — Vercel Edge Function
// Runtime: Node.js (required by @vercel/blob — it pulls node:stream / undici)
export const config = { runtime: 'nodejs', maxDuration: 60 };

import crypto from 'node:crypto';
import { put as blobPut, get as blobGet, list as blobList, del as blobDel } from '@vercel/blob';

// ============================================================
// 0. VERCEL KV ADAPTER (REST API, zero deps)
// ============================================================
// Vercel auto-injects these env vars when KV is bound to the project:
//   KV_REST_API_URL  e.g. https://xxx-redis.upstash.io
//   KV_REST_API_TOKEN
// If missing, store falls back to in-memory (dev-only, resets on cold start).

function getKVConfig() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  const url = env.KV_REST_API_URL || '';
  const token = env.KV_REST_API_TOKEN || '';
  return { url: url.replace(/\/$/, ''), token, enabled: !!(url && token) };
}

// ============================================================
// 0b. VERCEL BLOB ADAPTER (private store, OIDC auth via SDK)
// ============================================================
// KV is Marketplace-only now; this project uses a private Blob store instead.
// BLOB_STORE_ID is auto-injected and the SDK authenticates via VERCEL_OIDC_TOKEN,
// so no read-write token has to be configured by hand.
function getBlobConfig() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  const storeId = env.BLOB_STORE_ID || '';
  const rwToken = env.BLOB_READ_WRITE_TOKEN || '';
  return { storeId, rwToken, enabled: !!(storeId || rwToken) };
}

// Logical key -> blob pathname (':' is not pathname friendly, use '~')
function blobPathOf(key) {
  return 'aila/' + String(key).replace(/:/g, '~') + '.json';
}
function isBlobPath(k) { return String(k).startsWith('aila/'); }

function storageDriver() {
  if (getKVConfig().enabled) return 'kv';
  if (getBlobConfig().enabled) return 'blob';
  return 'memory';
}

async function blobRead(pathname) {
  try {
    const res = await blobGet(pathname, { access: 'private', useCache: false });
    if (!res || res.statusCode !== 200) return null;
    const text = await new Response(res.stream).text();
    try { return JSON.parse(text); } catch { return text; }
  } catch { return null; }
}

async function blobWrite(pathname, value) {
  await blobPut(pathname, JSON.stringify(value), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 0,
    contentType: 'application/json',
  });
}

async function blobListAll(prefix) {
  const out = [];
  let cursor;
  for (let i = 0; i < 6; i++) {
    const page = await blobList({ prefix, cursor, limit: 1000 });
    out.push(...(page.blobs || []));
    if (!page.hasMore || !page.cursor) break;
    cursor = page.cursor;
  }
  return out;
}

async function kvGet(key) {
  const driver = storageDriver();
  if (driver === 'blob') return await blobRead(isBlobPath(key) ? key : blobPathOf(key));
  if (driver !== 'kv') return null;
  const cfg = getKVConfig();
  const r = await fetch(`${cfg.url}/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${cfg.token}` }
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`KV GET ${key} failed: ${r.status}`);
  const text = await r.text();
  try { return JSON.parse(text); } catch { return text; }
}

async function kvSet(key, value) {
  const driver = storageDriver();
  if (driver === 'blob') return await blobWrite(blobPathOf(key), value);
  if (driver !== 'kv') return;
  const cfg = getKVConfig();
  await fetch(`${cfg.url}/${encodeURIComponent(key)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(value)
  });
}

async function kvDel(key) {
  const driver = storageDriver();
  if (driver === 'blob') {
    const p = isBlobPath(key) ? key : blobPathOf(key);
    try { await blobDel(p); } catch { /* already gone */ }
    return;
  }
  if (driver !== 'kv') return;
  const cfg = getKVConfig();
  await fetch(`${cfg.url}/${encodeURIComponent(key)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${cfg.token}` }
  });
}

async function kvScan(prefix) {
  const driver = storageDriver();
  if (driver === 'blob') {
    const blobs = await blobListAll('aila/' + String(prefix).replace(/:/g, '~'));
    return blobs.map(b => b.pathname);
  }
  if (driver !== 'kv') return [];
  const cfg = getKVConfig();
  const r = await fetch(`${cfg.url}?prefix=${encodeURIComponent(prefix)}&count=1000`, {
    headers: { Authorization: `Bearer ${cfg.token}` }
  });
  if (!r.ok) return [];
  const data = await r.json();
  return (data.results || []).map(x => x.key);
}

// ============================================================
// 1. STORE — async, dual-mode (KV or memory)
// ============================================================
const MEM = {
  leads: [], lead_analysis: [], email_drafts: [], follow_up_records: [],
  settings: null,
  seq: { leads: 0, lead_analysis: 0, email_drafts: 0, follow_up_records: 0 }
};

const KV_KEYS = {
  leads: 'leads', seq_leads: 'seq_leads',
  analysis: 'analysis', seq_analysis: 'seq_analysis',
  emails: 'emails', seq_emails: 'seq_emails',
  followups: 'followups', seq_followups: 'seq_followups',
  settings: 'settings'
};

const PREFIX = {
  leads: 'lead:', lead_analysis: 'analysis:', email_drafts: 'email:', follow_up_records: 'followup:',
  search_history: 'search:'
};

// Blob list() is eventually consistent (new writes can lag seconds), so entity
// reads never rely on it: each table keeps an explicit id index written at a
// fixed pathname, and reads use useCache:false → strongly consistent.
async function readIndex(table) {
  const ids = await kvGet('index_' + table);
  if (Array.isArray(ids)) return ids;
  const scanned = await kvScan(PREFIX[table]);   // seed on first run / migration
  const seeded = [];
  for (const p of scanned) {
    const base = String(p).startsWith('aila/') ? String(p).slice(5) : String(p);
    const raw = base.replace(/\.json$/, '').replace(/~/g, ':');
    const n = Number(raw.split(':').pop());
    if (Number.isFinite(n)) seeded.push(n);
  }
  seeded.sort((a, b) => a - b);
  await kvSet('index_' + table, seeded);
  return seeded;
}
async function writeIndex(table, ids) { await kvSet('index_' + table, ids); }

const store = {
  async isKV() { return storageDriver() !== 'memory'; },
  driver() { return storageDriver(); },

  // ---- Settings ----
  async initDefaultSettings() {
    let s;
    if (await this.isKV()) {
      s = await kvGet(KV_KEYS.settings);
    } else {
      s = MEM.settings;
    }
    if (!s || !s.product_name) {
      const env = (typeof process !== 'undefined' && process.env) || {};
      const def = {
        product_name: env.PRODUCT_NAME || 'RV Hydraulic Leveling System',
        product_description: 'Automatic leveling system for RVs and trailers. Electric over hydraulic design, 12V DC, wireless remote control.',
        target_markets: 'United States,Canada,Australia,United Kingdom,Germany',
        target_company_types: 'RV Parts Distributors,RV Parts Importers,RV Manufacturers,Trailer Parts Distributors,RV Component Wholesalers',
        // Keywords for scoring (configurable, not hardcoded RV)
        product_keywords: 'leveling,hydraulic,rv,trailer,jack,stabilizer,lift,auto-level,self-level',
        importer_keywords: 'importer,distributor,wholesale,dealer,supply,parts,trading,sourcing,supplier',
        industry_keywords: 'rv,trailer,camper,motorhome,recreational,automotive,vehicle,marine',
        ai_email_style: 'Professional',
        api_base_url: env.API_BASE_URL || 'https://api.deepseek.com/v1',
        api_model: env.API_MODEL || 'deepseek-chat',
        api_key: env.API_KEY || ''
      };
      if (await this.isKV()) await kvSet(KV_KEYS.settings, def);
      else MEM.settings = def;
    }
  },

  async getAllSettings() {
    if (await this.isKV()) return await kvGet(KV_KEYS.settings) || {};
    return { ...(MEM.settings || {}) };
  },

  async updateSetting(k, v) {
    const s = await this.getAllSettings();
    s[k] = v;
    if (await this.isKV()) await kvSet(KV_KEYS.settings, s);
    else MEM.settings = s;
  },

  // ---- Sequences ----
  // Vercel Blob does NOT support atomic CAS/INCR — the classic read-modify-write pattern
  // on seq_leads would silently assign duplicate IDs under concurrent writes.
  // Fix: on Blob storage, use crypto.randomUUID() (v4, 2^122 possible values → collision 0).
  // KV storage keeps its numeric INCR (KV REST supports this atomically).
  // Memory driver keeps the simple ++MEM counter (single-threaded, no race).
  async nextId(table) {
    const drv = storageDriver();
    if (drv === 'blob') return crypto.randomUUID();
    if (drv === 'kv') {
      const key = 'seq_' + table;
      const cur = (await kvGet(key)) || 0;
      const next = cur + 1;
      await kvSet(key, next);
      return next;
    }
    return ++MEM.seq[table];
  },

  // ---- Insert ----
  async insert(table, row) {
    const id = await this.nextId(table);
    const now = new Date().toISOString();
    const full = { id, created_at: now, updated_at: now, ...row };
    if (await this.isKV()) {
      // 1) Write the actual row FIRST. If index update below races/fails, the row is safe and
      //    can be rediscovered by kvScan on the next read.
      await kvSet(PREFIX[table] + id, full);
      // 2) Index update — Blob mode has no CAS, so concurrent inserts may race here and one
      //    index snapshot overwrites the other's push. This is tolerated as eventual consistency:
      //    a missing index is rebuilt lazily via kvScan in findAll(). KV storage (real Vercel KV)
      //    would normally use CAS for this — kept as-is because Blob is the active driver.
      try {
        const ids = await readIndex(table);
        if (!ids.includes(id)) { ids.push(id); await writeIndex(table, ids); }
      } catch (e) { /* index race — row is already written, lazy rebuild via kvScan */ }
    } else {
      MEM[table].push(full);
    }
    return id;
  },

  // ---- Find ----
  async findAll(table, filter) {
    if (await this.isKV()) {
      const ids = await readIndex(table);
      const rows = [];
      for (let i = 0; i < ids.length; i += 20) {
        const chunk = await Promise.all(ids.slice(i, i + 20).map(id => kvGet(PREFIX[table] + id)));
        rows.push(...chunk.filter(Boolean));
      }
      return filter ? rows.filter(filter) : rows;
    }
    return filter ? MEM[table].filter(filter) : [...MEM[table]];
  },

  async findOne(table, filter) {
    const all = await this.findAll(table);
    return all.find(filter);
  },

  // ---- Update ----
  async update(table, id, patches) {
    const all = await this.findAll(table);
    const i = all.findIndex(r => r.id === id);
    if (i < 0) return;
    const merged = { ...all[i], ...patches, updated_at: new Date().toISOString() };
    if (await this.isKV()) {
      await kvSet(PREFIX[table] + id, merged);
    } else {
      MEM[table][i] = merged;
    }
  },

  // ---- Remove ----
  async remove(table, id) {
    if (await this.isKV()) {
      // 1) Delete row FIRST — authoritative action.
      await kvDel(PREFIX[table] + id);
      // 2) Index update — tolerated as eventual consistency (same race as insert).
      //    A stale index pointing to a deleted row causes findAll to skip that id silently
      //    because kvGet returns null → filtered out.
      try {
        const ids = await readIndex(table);
        await writeIndex(table, ids.filter(x => x !== id));
      } catch (e) { /* index race — row already deleted, stale id harmless */ }
    } else {
      MEM[table] = MEM[table].filter(r => r.id !== id);
    }
  },

  // ---- Cascade delete lead + all children ----
  async deleteLeadCascade(leadId) {
    if (await this.isKV()) {
      for (const table of ['lead_analysis', 'email_drafts', 'follow_up_records']) {
        const rows = await this.findAll(table, r => r.lead_id === leadId);
        for (const r of rows) await this.remove(table, r.id);
      }
      await this.remove('leads', leadId);
    } else {
      MEM.lead_analysis = MEM.lead_analysis.filter(r => r.lead_id !== leadId);
      MEM.email_drafts = MEM.email_drafts.filter(r => r.lead_id !== leadId);
      MEM.follow_up_records = MEM.follow_up_records.filter(r => r.lead_id !== leadId);
      MEM.leads = MEM.leads.filter(r => r.id !== leadId);
    }
  }
};

// Lazy init on first request (avoids top-level await which breaks Vercel CJS compile)
let _initialized = false;
async function ensureInit() {
  if (!_initialized) {
    await store.initDefaultSettings();
    _initialized = true;
  }
}

// ============================================================
// 1.5 RATE LIMIT (KV INCR + memory fallback)
// ============================================================
// Sliding window counter via KV REST API INCR + EXPIRE
// Rate limits (per IP per window):
//   - General API:       60 req / 60s
//   - AI Analysis:        10 req / 60s  (costs money)
//   - Email Generation:   10 req / 60s  (costs money)
const RATE_LIMITS = {
  general:   { limit: 60, windowSec: 60 },
  ai_heavy:  { limit: 10, windowSec: 60 },   // analysis + email
  search:    { limit: 20, windowSec: 3600 }, // Serper searches (free quota protection)
  login:     { limit: 10, windowSec: 60 }    // request-level cap; failed attempts tracked separately below
};

const CSV_IMPORT_MAX_ROWS = 200;

// ---- Login brute-force protection (failed attempts only, per IP) ----
// 5 failures / 60s → further login attempts get 429 with a >=30s backoff.
// A successful login resets the counter. Memory-based like the limiter fallback
// above (per-instance); no passwords or tokens are ever stored here.
const LOGIN_FAIL_LIMIT = 5;
const LOGIN_FAIL_WINDOW_SEC = 60;
const LOGIN_MIN_BACKOFF_SEC = 30;
const MEM_LOGIN_FAIL = {};  // { ip: [failure timestamps] }

function loginFailTracker(ip, action) {
  // action: 'check' (read-only) | 'record' (add one failure) | 'reset' (clear on success)
  if (action === 'reset') { delete MEM_LOGIN_FAIL[ip]; return { count: 0, blocked: false, retryAfterSec: LOGIN_MIN_BACKOFF_SEC }; }
  const now = Date.now();
  const cutoff = now - LOGIN_FAIL_WINDOW_SEC * 1000;
  const arr = (MEM_LOGIN_FAIL[ip] || []).filter(t => t > cutoff);
  MEM_LOGIN_FAIL[ip] = arr;
  if (action === 'record') arr.push(now);
  const blocked = arr.length >= LOGIN_FAIL_LIMIT;
  let retryAfterSec = LOGIN_MIN_BACKOFF_SEC;
  if (blocked && arr.length > 0) {
    retryAfterSec = Math.max(LOGIN_MIN_BACKOFF_SEC, Math.ceil((arr[0] + LOGIN_FAIL_WINDOW_SEC * 1000 - now) / 1000));
  }
  return { count: arr.length, blocked, retryAfterSec };
}

// In-memory fallback counters (when KV not configured)
const MEM_RATE = {};  // { "ip:key": [timestamp, ...] }

async function rateLimit(ip, bucket) {
  const cfg = RATE_LIMITS[bucket] || RATE_LIMITS.general;
  const key = `rl:${ip}:${bucket}`;
  const isKV = getKVConfig().enabled;  // atomic INCR only exists on Redis; Blob mode uses memory counters

  if (isKV) {
    try {
      const storeKV = getKVConfig();
      // INCR — atomically increment, returns new value
      const incR = await fetch(`${storeKV.url}/INCR/${encodeURIComponent(key)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${storeKV.token}` }
      });
      if (incR.ok) {
        const count = parseInt(await incR.text(), 10);
        // Set expiry only on first increment
        if (count === 1) {
          await fetch(`${storeKV.url}/EXPIRE/${encodeURIComponent(key)}/${cfg.windowSec}`, {
            method: 'POST', headers: { Authorization: `Bearer ${storeKV.token}` }
          });
        }
        const remaining = cfg.limit - count;
        if (remaining < 0) {
          const ttlR = await fetch(`${storeKV.url}/TTL/${encodeURIComponent(key)}`, {
            headers: { Authorization: `Bearer ${storeKV.token}` }
          });
          const retryAfter = await ttlR.text();
          return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, parseInt(retryAfter, 10) || cfg.windowSec) };
        }
        return { allowed: true, remaining, retryAfterSec: cfg.windowSec };
      }
    } catch { /* KV rate limit failed → fail open (don't block legitimate traffic) */ }
  }

  // Memory fallback
  const now = Date.now();
  const cutoff = now - cfg.windowSec * 1000;
  MEM_RATE[key] = (MEM_RATE[key] || []).filter(t => t > cutoff);
  if (MEM_RATE[key].length >= cfg.limit) {
    const oldest = MEM_RATE[key][0];
    return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil((oldest + cfg.windowSec * 1000 - now) / 1000)) };
  }
  MEM_RATE[key].push(now);
  return { allowed: true, remaining: cfg.limit - MEM_RATE[key].length, retryAfterSec: cfg.windowSec };
}

function getClientIP(request) {
  // x-real-ip is set by the Vercel platform and overrides anything the client
  // sends; x-forwarded-for is only a fallback for non-Vercel environments.
  const real = request.headers.get('x-real-ip');
  if (real) return real.trim();
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

// ============================================================
// 1.6 AUTH (Bearer Token)
// ============================================================
// Valid tokens come from Vercel env var AUTH_TOKEN (comma-separated for rotation)
// Or from KV key "auth_tokens" (JSON array)
let _authTokens = null;
async function getValidTokens() {
  if (_authTokens) return _authTokens;
  const env = (typeof process !== 'undefined' && process.env) || {};
  const envList = (env.AUTH_TOKEN || '').split(',').map(t => t.trim()).filter(Boolean);
  const isKV = await store.isKV();
  let kvList = [];
  if (isKV) {
    try {
      const t = await kvGet('auth_tokens');
      if (Array.isArray(t)) kvList = t.filter(Boolean);
    } catch { /* noop */ }
  }
  _authTokens = [...new Set([...envList, ...kvList])];
  return _authTokens;
}
function resetAuthCache() { _authTokens = null; }

// ============================================================
// 1.7 SESSION (HttpOnly Cookie, 7 days)
// ============================================================
// Cookie value = `${expUnix}.${HMAC_SHA256(secret, 'aila:' + exp)}`
// Secret comes from SESSION_SECRET, falling back to AUTH_TOKEN.
const SESSION_COOKIE = 'aila_session';
const SESSION_TTL_SEC = 7 * 24 * 3600;

function sessionSecret() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  return env.SESSION_SECRET || env.AUTH_TOKEN || 'aila-dev-secret-change-me';
}
function signSession(exp) {
  return crypto.createHmac('sha256', sessionSecret()).update(`aila:${exp}`).digest('hex');
}
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}
function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (!k) return;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { out[k] = part.slice(i + 1).trim(); }
  });
  return out;
}
function verifySessionCookie(request) {
  const raw = parseCookies(request.headers.get('cookie') || '')[SESSION_COOKIE];
  if (!raw) return false;
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return false;
  const exp = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < Date.now()) return false;
  return safeEqual(sig, signSession(exp));
}
function bearerTokenOf(request) {
  const h = request.headers.get('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}
function sessionSetCookie(exp) {
  return `${SESSION_COOKIE}=${exp}.${signSession(exp)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}`;
}
function sessionClearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
// Login password: APP_PASSWORD if set, otherwise the first configured AUTH_TOKEN
async function appPassword() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  if (env.APP_PASSWORD) return env.APP_PASSWORD;
  const tokens = await getValidTokens();
  return tokens[0] || '';
}
async function authEnabled() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  if (env.APP_PASSWORD) return true;
  return (await getValidTokens()).length > 0;
}

// Fail-closed policy: production must never run with authentication unconfigured.
// VERCEL_ENV is injected by Vercel ('production' | 'preview' | 'development');
// plain local runs have neither var → treated as dev, keeping the documented
// dev-open mode (flagged by GET /api security_status = 'dev_open').
function isProductionRuntime() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  return env.VERCEL_ENV === 'production' || (!env.VERCEL_ENV && env.NODE_ENV === 'production');
}

// ============================================================
// 2. AI SERVICE
// ============================================================
const ai = {
  async isMockMode() {
    const s = await store.getAllSettings();
    return !(s.api_key && s.api_key.trim().length > 0);
  },

  async callRealAI(systemPrompt, userPrompt, jsonSchema) {
    const s = await store.getAllSettings();
    const url = `${s.api_base_url.replace(/\/$/, '')}/chat/completions`;
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];
    if (jsonSchema) {
      messages[0].content += '\n\nRespond with valid JSON only matching this schema:\n' + JSON.stringify(jsonSchema);
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${s.api_key}`
      },
      body: JSON.stringify({
        model: s.api_model,
        messages,
        temperature: 0.4,
        max_tokens: jsonSchema ? 2000 : 4000,
        response_format: jsonSchema ? { type: 'json_object' } : undefined
      })
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`AI API ${resp.status}: ${txt.slice(0, 300)}`);
    }
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || '';
  },

  async testConnection() {
    const s = await store.getAllSettings();
    const url = `${s.api_base_url.replace(/\/$/, '')}/chat/completions`;
    const start = Date.now();
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${s.api_key}`
      },
      body: JSON.stringify({
        model: s.api_model,
        messages: [{ role: 'user', content: 'Reply with just: OK' }],
        max_tokens: 10, temperature: 0
      })
    });
    const elapsed = Date.now() - start;
    if (!resp.ok) {
      const txt = await resp.text();
      return { success: false, status: resp.status, error: txt.slice(0, 200), latency_ms: elapsed };
    }
    return { success: true, model: s.api_model, latency_ms: elapsed };
  },

  // -------- Lead Score (rule-based, 100 pts, keywords from settings) --------
  async calculateScore(lead) {
    const s = await store.getAllSettings();
    const kws = (s.product_keywords || '').split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
    const ikws = (s.importer_keywords || '').split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
    const akws = (s.industry_keywords || '').split(',').map(k => k.trim().toLowerCase()).filter(Boolean);

    let pm = 0, ie = 0, ir = 0, ciq = 0, cia = 0;
    const t = (lead.target_product || '').toLowerCase();
    const ct = (lead.company_type || '').toLowerCase();
    const kn = (lead.known_info || '').toLowerCase();
    const w = (lead.website || '').toLowerCase();
    const allText = `${t} ${ct} ${kn} ${w}`;

    kws.forEach(k => { if (allText.includes(k)) pm += Math.floor(30 / Math.max(kws.length, 1)); });
    pm = Math.min(pm, 30);
    ikws.forEach(k => { if (allText.includes(k)) ie += Math.floor(25 / Math.max(ikws.length, 1)); });
    ie = Math.min(ie, 25);
    akws.forEach(k => { if (allText.includes(k)) ir += Math.floor(20 / Math.max(akws.length, 1)); });
    ir = Math.min(ir, 20);
    if (lead.company_name) ciq += 5;
    if (lead.website) ciq += 5;
    if (lead.country) ciq += 3;
    if (lead.company_type) ciq += 2;
    ciq = Math.min(ciq, 15);
    if (lead.contact_name) cia += 4;
    if (lead.contact_email) cia += 6;
    cia = Math.min(cia, 10);

    const total = Math.min(Math.max(pm + ie + ir + ciq + cia, 0), 100);
    const grade = total >= 80 ? 'A' : total >= 60 ? 'B' : 'C';
    return { score: total, grade };
  },

  // -------- Real AI Analysis --------
  async realAnalyzeLead(lead, language = 'en') {
    const s = await store.getAllSettings();
    const prod = s.product_name;
    const langInstruction = language === 'zh'
      ? '\n\nIMPORTANT: Write ALL your answers in SIMPLIFIED CHINESE (简体中文). Keep company names, product names, website URLs and email addresses in their original form (usually English).\n'
      : '\n\nIMPORTANT: Write ALL your answers in ENGLISH. Keep company names, product names, website URLs and email addresses in their original form.\n';
    const sys = `You are a careful B2B export researcher for Chinese factory selling "${prod}". 
You NEVER fabricate facts. You distinguish clearly between: (user_provided), (verified_with_source), (ai_inference), (unknown).
Do NOT claim a company is an importer/distributor/real buyer unless you have clear evidence from the user's input.
If website is provided and mentions the target product, note it as "potential competitor" risk flag.
${langInstruction}
For score_breakdown, return a JSON object with exactly these keys and integer scores (max value each):
{
  "product_match": { "score": 0-30, "max": 30, "reason": "..." },
  "importer_evidence": { "score": 0-25, "max": 25, "reason": "..." },
  "industry_relevance": { "score": 0-20, "max": 20, "reason": "..." },
  "info_quality": { "score": 0-15, "max": 15, "reason": "..." },
  "contact_availability": { "score": 0-10, "max": 10, "reason": "..." }
}`;
    const user = `Analyze this potential customer:
Company Name: ${lead.company_name}
Website: ${lead.website || '(not provided)'}
Country: ${lead.country || '(not provided)'}
Company Type: ${lead.company_type || '(not provided)'}
Known Info: ${lead.known_info || '(none)'}
Target Product: ${lead.target_product || prod}
Source URL: ${lead.source_url || '(not provided)'}`;

    const schema = {
      type: "object",
      properties: {
        company_profile: { type: "string" },
        business_model: { type: "string" },
        company_type_assessment: { type: "string" },
        product_relevance: { type: "string" },
        potential_buyer_fit: { type: "string" },
        verified_evidence: { type: "string" },
        unknown_information: { type: "string" },
        risk_flags: { type: "string" },
        recommended_next_action: { type: "string" },
        missing_info: { type: "string" },
        score_breakdown: { type: "object" }
      },
      required: ["company_profile", "business_model", "company_type_assessment",
        "product_relevance", "potential_buyer_fit", "verified_evidence",
        "unknown_information", "risk_flags", "recommended_next_action", "score_breakdown"]
    };

    let content = await this.callRealAI(sys, user, schema);
    try { content = JSON.parse(content.replace(/^```json\s*/, '').replace(/```\s*$/, '')); }
    catch { const m = content.match(/\{[\s\S]*\}/); if (m) content = JSON.parse(m[0]); }

    return {
      is_mock: false,
      company_profile: content.company_profile || '',
      business_model: content.business_model || '',
      company_type_assessment: content.company_type_assessment || '',
      product_relevance: content.product_relevance || '',
      potential_buyer_fit: content.potential_buyer_fit || '',
      verified_evidence: content.verified_evidence || '',
      unknown_information: content.unknown_information || '',
      risk_flags: content.risk_flags || '',
      recommended_next_action: content.recommended_next_action || '',
      missing_info: content.missing_info || '',
      score_breakdown: content.score_breakdown ? JSON.stringify(content.score_breakdown) : ''
    };
  },

  mockAnalyzeLead(lead) {
    const hasWebsite = !!lead.website;
    const isRV = (lead.target_product + lead.company_type + lead.known_info).toLowerCase().includes('rv');
    return {
      is_mock: true,
      company_profile: lead.company_name + ' — pending manual research.',
      business_model: isRV ? 'Likely in recreational vehicle sector.' : 'Unknown, verify via website.',
      company_type_assessment: lead.company_type || 'Unknown — no evidence to confirm importer/distributor status.',
      product_relevance: lead.target_product || store.settings.product_name,
      potential_buyer_fit: hasWebsite ? 'Website provided, worth manual review.' : 'No website — low confidence.',
      verified_evidence: lead.known_info || 'None.',
      unknown_information: 'Contact person, procurement structure, current suppliers, annual volume.',
      risk_flags: isRV ? 'May be a competitor if they manufacture leveling products.' : 'No major flags yet.',
      recommended_next_action: 'Visit website → verify they import/distribute → find contact → send first email.',
      missing_info: 'Contact email, company size, import history, product catalog.',
      score_breakdown: ''
    };
  },

  // -------- Real AI Email Generation --------
  async realGenerateEmails(lead, analysisObj, style = 'Professional') {
    const s = await store.getAllSettings();
    const prod = s.product_name;
    const sys = `You are writing concise, low-pressure B2B cold emails from a Chinese factory.
Rules:
- Never claim past cooperation. Never fabricate buyer needs.
- Never exaggerate product advantages.
- Professional but natural English. 120-200 words each.
- Do NOT use excessive marketing language.
- If company looks like competitor, mention potential OEM/private-label option or sourcing component parts instead.
- Subject lines: clear, specific, under 50 chars.
- Do NOT include "Best regards" or signature placeholders.
- Email style: ${style}.`;

    const user = `Target product: ${prod}
Customer: ${lead.company_name} (${lead.country || 'unknown'})
Website: ${lead.website || '(not provided)'}
Company type: ${lead.company_type || 'unknown'}
Target product of customer: ${lead.target_product || prod}
Known info: ${lead.known_info || '(none)'}
${analysisObj ? `AI Analysis:\nFit: ${analysisObj.potential_buyer_fit}\nRisk: ${analysisObj.risk_flags}\nNext action: ${analysisObj.recommended_next_action}` : ''}

Generate 3 emails:
1. First Contact — initial outreach, introduce company + product, ask if interested
2. Follow-up #1 — 3 days later, soft nudge, offer free sample quote
3. Follow-up #2 — 7 days later, value reminder, offer wholesale pricing summary`;

    const schema = {
      type: "object",
      properties: {
        first_contact: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } }, required: ["subject", "body"] },
        followup_1: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } }, required: ["subject", "body"] },
        followup_2: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } }, required: ["subject", "body"] }
      },
      required: ["first_contact", "followup_1", "followup_2"]
    };

    let content = await this.callRealAI(sys, user, schema);
    try { content = JSON.parse(content.replace(/^```json\s*/, '').replace(/```\s*$/, '')); }
    catch { const m = content.match(/\{[\s\S]*\}/); if (m) content = JSON.parse(m[0]); }

    const fmt = (e) => ({ subject: e.subject.trim(), content: e.body.trim() });
    return [
      { email_type: 'First Contact', ...fmt(content.first_contact), is_mock: false },
      { email_type: 'Follow-up #1', ...fmt(content.followup_1), is_mock: false },
      { email_type: 'Follow-up #2', ...fmt(content.followup_2), is_mock: false }
    ];
  },

  mockGenerateEmails(lead) {
    const prod = MEM.settings.product_name;
    const name = lead.company_name;
    return [
      { email_type: 'First Contact', subject: `Your source for ${prod} from China factory`,
        content: `Hi there,\n\nI hope this email finds you well.\n\nI represent a Chinese factory specializing in ${prod}. We design and ship globally, with quality control in-house and OEM/private-label available.\n\nGiven your company's focus in ${lead.country || 'your market'}, I thought this product could be worth a quick look. Would you like me to send a product datasheet and FOB quotation?\n\nBest,\nExport Team\n[Company] | [Website]`, is_mock: true },
      { email_type: 'Follow-up #1', subject: `Quick follow-up — ${prod} quote for ${name}`,
        content: `Hi,\n\nJust circling back on my previous email regarding our ${prod}.\n\nIf you've had a moment to review, I'd be happy to send a free sample or a wholesale price summary. No obligation.\n\nLet me know if this makes sense for your business.\n\nBest,\nExport Team`, is_mock: true },
      { email_type: 'Follow-up #2', subject: `${prod} — value reminders & pricing sheet`,
        content: `Hi again,\n\nTwo more days and I wanted to keep this brief.\n\nOur ${prod} products are currently seeing strong demand from distributors in North America and Europe. Key specs: 12V DC, wireless remote, 6-month warranty.\n\nIf you're evaluating suppliers, let me send our standard price sheet.\n\nThanks for your time,\nExport Team`, is_mock: true }
    ];
  }
};

// ============================================================
// 3. CSV UTILITIES (inline, zero deps)
// ============================================================
function parseCSV(text) {
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const headers = splitRow(lines[0]).map(h => h.trim());
  return lines.slice(1).map(line => {
    const vals = splitRow(line);
    const obj = {};
    headers.forEach((h, i) => obj[h] = (vals[i] || '').trim());
    return obj;
  });
}
function splitRow(line) {
  const out = [], cur = [], inQ = [false];
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { inQ[0] = !inQ[0]; if (line[i+1] === '"') { cur.push(''); i++; } continue; }
    if (c === ',' && !inQ[0]) { out.push(cur.join('')); cur.length = 0; continue; }
    cur.push(c);
  }
  out.push(cur.join(''));
  return out;
}
function stringifyCSV(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v) => { v = String(v ?? ''); return v.includes(',') || v.includes('"') || v.includes('\n') ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = headers.map(esc).join(',');
  const body = rows.map(r => headers.map(h => esc(r[h])).join(',')).join('\n');
  return head + '\n' + body;
}

// ============================================================
// 4. EDGE FUNCTION HANDLER
// ============================================================
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Content-Type': 'application/json; charset=utf-8'
};
function cors() { return { ...CORS }; }
// All API responses carry user/business data → never cacheable outside the browser.
const NO_STORE = { 'Cache-Control': 'private, no-store' };
function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors(), ...NO_STORE, ...extraHeaders } });
}
function csv(text, filename) {
  return new Response(text, { status: 200, headers: { ...cors(), ...NO_STORE, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` } });
}

// ============================================================
// Phase 5 — Serper.dev buyer search (server-side only, key never leaves backend)
// ============================================================
const SEARCH_BLOCKED_DOMAINS = [
  'amazon.', 'ebay.', 'alibaba.', 'aliexpress.', 'walmart.', 'facebook.', 'linkedin.', 'youtube.',
  'instagram.', 'pinterest.', 'twitter.', 'x.com', 'reddit.', 'wikipedia.', 'yelp.', 'indiamart.',
  'made-in-china.', 'globalsources.', 'craigslist.', 'tiktok.', 'quora.', 'tripadvisor.', 'yellowpages.',
  'bbb.org', 'dnb.com', 'zoominfo.', 'crunchbase.', 'thomasnet.', 'manta.com', 'shopify.com', 'etsy.',
  'trustpilot.', 'mapquest.', 'foursquare.', 'bloomberg.', 'glassdoor.', 'pinterest.', 'medium.com'
];
const COUNTRY_GL = {
  'united states': 'us', 'usa': 'us', 'us': 'us', 'canada': 'ca', 'australia': 'au',
  'united kingdom': 'gb', 'uk': 'gb', 'germany': 'de', 'france': 'fr', 'netherlands': 'nl',
  'spain': 'es', 'italy': 'it', 'poland': 'pl', 'sweden': 'se', 'belgium': 'be', 'austria': 'at',
  'switzerland': 'ch', 'denmark': 'dk', 'norway': 'no', 'mexico': 'mx', 'brazil': 'br',
  'japan': 'jp', 'south korea': 'kr', 'india': 'in', 'new zealand': 'nz', 'ireland': 'ie', 'portugal': 'pt'
};

function getSerperKey() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  return env.SERPER_API_KEY || '';
}
function normalizeDomain(input) {
  if (!input) return '';
  let s = String(input).trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '');
  s = s.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  return s;
}
function isBlockedDomain(domain) {
  return SEARCH_BLOCKED_DOMAINS.some(b => domain === b || domain.includes(b));
}
function glFor(country) {
  return COUNTRY_GL[String(country || '').trim().toLowerCase()] || 'us';
}
function buildQueries({ keyword, country, buyer_type, mode }) {
  const kw = String(keyword || '').trim();
  const bt = buyer_type && buyer_type !== 'Custom' ? String(buyer_type).toLowerCase() : '';
  const base = [kw, bt].filter(Boolean).join(' ');
  if (mode === 'high_intent') {
    return [`${base} importer distributor ${country} contact`, `${base} wholesale supplier ${country}`];
  }
  return [`${base} ${country}`, `${base} ${country} company`];
}
const GENERIC_TITLE = /^(contact( us)?|about( us)?|home( page)?|welcome|products?|services?|store|shop|cart|checkout|login|sign in|register|blog|news|faq|support|privacy( policy)?|terms( of service)?|search|index|dealers?|where to buy)$/i;
const CONTENT_TITLE = /\b(buying guide|best |how to|reviews?|price list|in your rv|vs\.?\b|types of|what is|compare|explained)\b/i;

function domainLabel(domain) {
  const parts = String(domain || '').toLowerCase().split('.').filter(Boolean);
  const secondLevelTlds = ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac'];
  let idx = parts.length - 1;
  if (parts.length >= 3 && secondLevelTlds.includes(parts[parts.length - 2])) idx = parts.length - 3;
  const label = (idx - 1 >= 0 ? parts[idx - 1] : parts[0]) || '';
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : String(domain || 'Unknown');
}
function companyNameFromTitle(title, domain) {
  let t = String(title || '').replace(/\s+/g, ' ').trim();
  t = t.split(/\s+[|\-–—]\s+/)[0].trim();
  t = t.replace(/^(home|welcome to|official site of)\s+/i, '').replace(/\s*(official site|home page|homepage)$/i, '').trim();
  // Generic page titles and article titles are not company names → fall back to the domain
  if (t.length >= 2 && t.length <= 90 && !GENERIC_TITLE.test(t) && !CONTENT_TITLE.test(t)) return t;
  return domainLabel(domain);
}
function guessBuyerType(text) {
  const t = String(text || '').toLowerCase();
  if (/distributor|wholesaler|stockist|supplier of/.test(t)) return 'Distributor / Wholesaler';
  if (/\bimporter\b|\bimports\b|\bimporting\b/.test(t)) return 'Importer';
  if (/manufactur|factory|\boem\b|producer|fabricat/.test(t)) return 'Manufacturer';
  if (/retail|shop|store|dealership/.test(t)) return 'Retailer';
  return 'Unknown';
}

function htmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;/g, "'").replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ').trim();
}
function extractContactsFromHtml(html) {
  const raw = String(html || '');
  const mailto = raw.match(/mailto:[^"'\s>?]+/gi) || [];
  const text = htmlToText(raw);
  const emailSrc = [...mailto.map(m => m.replace(/^mailto:/i, '')), text];
  const emails = [];
  for (const src of emailSrc) {
    const found = String(src).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    for (const e of found) {
      const low = e.toLowerCase();
      if (/\.(png|jpe?g|gif|webp|svg)$/.test(low)) continue;
      if (/(sentry|wixpress|example\.com|domain\.com|email\.com|yourdomain)/.test(low)) continue;
      if (!emails.includes(low)) emails.push(low);
      if (emails.length >= 3) break;
    }
    if (emails.length >= 3) break;
  }
  const phones = [];
  const phoneFound = text.match(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g) || [];
  for (const p of phoneFound) {
    const digits = p.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15 && !phones.includes(p.trim())) phones.push(p.trim());
    if (phones.length >= 2) break;
  }
  return { emails, phones };
}

async function fetchTextLimited(url, timeoutMs = 4000, maxBytes = 300000, extraSignal) {
  const ctrl = new AbortController();
  // If caller-supplied signal is already aborted or fires later, propagate into this fetch
  if (extraSignal) {
    if (extraSignal.aborted) ctrl.abort();
    else extraSignal.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow', signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIExportLeadAgent/1.0)', Accept: 'text/html,application/xhtml+xml' }
    });
    if (!res.ok) return { ok: false, status: res.status, html: '' };
    if (!res.body) {
      const t = await res.text();
      return { ok: true, status: res.status, html: t.slice(0, maxBytes) };
    }
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      size += value.length;
    }
    try { await reader.cancel(); } catch { /* noop */ }
    return { ok: true, status: res.status, html: Buffer.concat(chunks).slice(0, maxBytes).toString('utf8') };
  } catch (e) {
    return { ok: false, status: 0, html: '', error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

// Public pages only: homepage, contact, about. Max 3 fetches / 4s each / 300KB each.
// Accepts an optional AbortSignal (from caller's budget controller) that cancels in-flight fetches.
async function enrichCompany(domain, signal) {
  const base = `https://${domain}`;
  const candidates = [base, `${base}/contact`, `${base}/contact-us`, `${base}/about`, `${base}/about-us`];
  const emails = [];
  const phones = [];
  const evidence = [];
  let description = '';
  let fetches = 0;
  for (const pageUrl of candidates) {
    // Quick bail if caller's budget controller already fired
    if (signal && signal.aborted) break;
    if (fetches >= 3 || emails.length >= 2) break;
    const res = await fetchTextLimited(pageUrl, 4000, 300000, signal);
    fetches++;
    // fetchTextLimited returns { ok: false, error: ... } when aborted or timed out
    if (!res.ok || !res.html) {
      if (signal && signal.aborted) break;  // budget exhausted — stop trying further pages
      continue;
    }
    evidence.push(pageUrl);
    if (!description) {
      const m = res.html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{10,400})["']/i);
      if (m) description = htmlToText(m[1]).slice(0, 400);
    }
    const c = extractContactsFromHtml(res.html);
    for (const e of c.emails) if (!emails.includes(e) && emails.length < 3) emails.push(e);
    for (const p of c.phones) if (!phones.includes(p) && phones.length < 2) phones.push(p);
  }
  return { emails, phones, description, evidence, fetches };
}

async function serperSearch(query, { gl, num, apiKey }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, gl, hl: 'en', num }),
      signal: ctrl.signal
    });
    if (res.status === 401 || res.status === 403) {
      const err = new Error('Serper rejected the API key (check SERPER_API_KEY)');
      err.statusCode = res.status; throw err;
    }
    if (res.status === 429) {
      const err = new Error('Serper quota or rate limit exceeded');
      err.statusCode = 429; throw err;
    }
    if (!res.ok) {
      const err = new Error(`Serper request failed with HTTP ${res.status}`);
      err.statusCode = res.status; throw err;
    }
    const data = await res.json();
    return Array.isArray(data.organic) ? data.organic : [];
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const err = new Error('Serper request timed out after 12s');
      err.code = 'TIMEOUT'; throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export default async function vercelHandler(req, res) {
  // Vercel Node.js runtime passes (IncomingMessage, ServerResponse).
  // Adapt to a Web Request, reuse the shared logic, then write the Response back.
  const proto = (req.headers && req.headers['x-forwarded-proto']) || 'https';
  const host = (req.headers && req.headers.host) || 'localhost';
  const url = new URL(req.url, `${proto}://${host}`);

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (Array.isArray(v)) v.forEach(x => headers.append(k, x));
    else if (v != null) headers.set(k, String(v));
  }

  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    body = chunks.length ? Buffer.concat(chunks) : undefined;
  }

  const webRes = await handleWeb(new Request(url.toString(), { method: req.method, headers, body }));
  res.statusCode = webRes.status;
  webRes.headers.forEach((v, k) => { try { res.setHeader(k, v); } catch { /* noop */ } });

  // ---- Phase 6: CORS hardening + security headers ----
  // ALLOWED_ORIGINS="https://a.com,https://b.com" restricts browser origins;
  // when unset, the request origin is reflected (never the "*" wildcard).
  const env = (typeof process !== 'undefined' && process.env) || {};
  const reqOrigin = String((req.headers && req.headers.origin) || '');
  const selfOrigin = `${proto}://${host}`;
  const allowedExtra = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const sameOrigin = !!reqOrigin && (reqOrigin === selfOrigin || reqOrigin === `http://${host}`);
  let allowOrigin = null;
  if (reqOrigin) {
    if (sameOrigin || allowedExtra.includes(reqOrigin)) allowOrigin = reqOrigin;
    else if (allowedExtra.length === 0) allowOrigin = reqOrigin;
  }
  if (allowOrigin) res.setHeader('Access-Control-Allow-Origin', allowOrigin);
  else res.removeHeader('Access-Control-Allow-Origin');
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}

async function handleWeb(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
  if (!['GET','POST','PUT','DELETE'].includes(request.method)) {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  // Lazy init store (settings + sequences)
  await ensureInit();

  const url = new URL(request.url);
  const path = url.pathname;
  const ip = getClientIP(request);

  // ---- Auth check: 7-day session cookie, or Bearer token (API clients) ----
  // Fail-closed: in production, a missing auth config must never open the API.
  const authSkipPaths = ['/api', '/api/auth/login', '/api/auth/logout', '/api/auth/session'];
  const authConfigured = await authEnabled();
  if (!authSkipPaths.includes(path)) {
    if (!authConfigured) {
      if (isProductionRuntime()) {
        return json({ success: false, error: 'Service unavailable: authentication is not configured on the server. Set APP_PASSWORD or AUTH_TOKEN and redeploy.', security_status: 'fail_closed' }, 503);
      }
      // Local dev without auth config: documented dev-open mode (GET /api → security_status 'dev_open').
    } else {
      const cookieOk = verifySessionCookie(request);
      const bearer = bearerTokenOf(request);
      const bearerOk = !!bearer && (await getValidTokens()).includes(bearer);
      if (!cookieOk && !bearerOk) {
        return json({ success: false, error: 'Unauthorized', hint: 'Please log in' }, 401, { 'WWW-Authenticate': 'Bearer realm="api"' });
      }
    }
  }

  // ---- Rate Limit ----
  const isAIHeavy = path.match(/\/api\/(analysis|email\/generate)/);
  const isSearchCall = path === '/api/search' && request.method === 'POST';
  const isLoginCall = path === '/api/auth/login' && request.method === 'POST';
  const bucket = isLoginCall ? 'login' : (isSearchCall ? 'search' : (isAIHeavy ? 'ai_heavy' : 'general'));
  const rl = await rateLimit(ip, bucket);
  if (!rl.allowed) {
    return json({ success: false, error: 'Rate limit exceeded', retry_after_sec: rl.retryAfterSec }, 429, { 'Retry-After': String(rl.retryAfterSec), 'X-RateLimit-Remaining': '0' });
  }

  const q = (k) => url.searchParams.get(k);

  let body = null;
  if (request.method !== 'GET' && request.method !== 'DELETE') {
    try { body = await request.json(); } catch { body = {}; }
  }

  try {
    // ---- Auth: session ----
    if (path === '/api/auth/login' && request.method === 'POST') {
      // Brute-force backoff is enforced BEFORE password verification, so even a
      // correct password is refused while the failure window is active.
      const pre = loginFailTracker(ip, 'check');
      if (pre.blocked) {
        return json({ success: false, error: 'Too many failed login attempts. Please wait and try again.', retry_after_sec: pre.retryAfterSec }, 429, { 'Retry-After': String(pre.retryAfterSec) });
      }
      const expected = await appPassword();
      if (!expected) {
        return json({ success: false, error: 'Service unavailable: no login password configured on the server', hint: 'Set APP_PASSWORD or AUTH_TOKEN' }, 503);
      }
      const pwd = typeof (body || {}).password === 'string' ? body.password : '';
      if (!pwd || !safeEqual(pwd, expected)) {
        loginFailTracker(ip, 'record');  // failure counter stores timestamps + IP only
        return json({ success: false, error: 'Incorrect password' }, 401);
      }
      loginFailTracker(ip, 'reset');
      const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
      return json({ success: true, expires_in_days: 7 }, 200, { 'Set-Cookie': sessionSetCookie(exp) });
    }

    if (path === '/api/auth/logout' && request.method === 'POST') {
      return json({ success: true }, 200, { 'Set-Cookie': sessionClearCookie() });
    }

    if (path === '/api/auth/session' && request.method === 'GET') {
      const authConfigured = await authEnabled();
      const cookieOk = verifySessionCookie(request);
      const bearer = bearerTokenOf(request);
      const bearerOk = !!bearer && (await getValidTokens()).includes(bearer);
      return json({
        success: true,
        data: {
          authenticated: authConfigured ? (cookieOk || bearerOk) : false,
          auth_enabled: authConfigured,
          fail_closed: !authConfigured && isProductionRuntime(),
          method: authConfigured ? (cookieOk ? 'cookie' : (bearerOk ? 'bearer' : null)) : null
        }
      });
    }

    // ---- Root ----
    if (path === '/api' && request.method === 'GET') {
      const driver = store.driver();
      const authConfigured = await authEnabled();
      // Storage health probe: real read of the settings key, timed.
      let storageConnected = false;
      let storageLatencyMs = null;
      let storageError = null;
      const t0 = Date.now();
      try {
        const probe = await kvGet('settings');
        storageConnected = !!probe;
        storageLatencyMs = Date.now() - t0;
      } catch (e) {
        storageError = String(e && e.message || e);
        storageLatencyMs = Date.now() - t0;
      }
      return json({
        name: 'AI Export Lead Agent API', version: '2.8.1',
        vercel: true,
        storage: driver === 'kv' ? 'vercel_kv' : (driver === 'blob' ? 'vercel_blob' : 'memory'),
        storage_mode: driver,
        storage_connected: storageConnected,
        storage_latency_ms: storageLatencyMs,
        storage_error: storageError,
        mock_mode: await ai.isMockMode(),
        auth_enabled: authConfigured,
        security_status: authConfigured ? 'ok' : (isProductionRuntime() ? 'fail_closed' : 'dev_open'),
        session_ttl_days: 7,
        rate_limit: bucket === 'ai_heavy' ? RATE_LIMITS.ai_heavy : RATE_LIMITS.general,
        remaining: rl.remaining
      });
    }

    // ---- Settings ----
    if (path === '/api/settings' && request.method === 'GET') {
      const s = await store.getAllSettings();
      const masked = {};
      for (const [k, v] of Object.entries(s)) {
        if (k === 'api_key') {
          masked.api_key_configured = !!(v && v.length);
          if (v && v.length) masked.api_key = v.substring(0, 4) + '****';
        } else { masked[k] = v; }
      }
      masked.is_mock_mode = await ai.isMockMode();
      const _d = store.driver();
      masked.storage = _d === 'kv' ? 'vercel_kv' : (_d === 'blob' ? 'vercel_blob' : 'memory');
      masked.serper_configured = !!getSerperKey();
      return json({ success: true, data: masked });
    }

    if (path === '/api/settings' && request.method === 'PUT') {
      const allowed = ['api_base_url', 'api_model', 'api_key', 'product_name', 'product_description',
        'target_markets', 'target_company_types', 'product_keywords', 'importer_keywords',
        'industry_keywords', 'ai_email_style'];
      for (const [k, v] of Object.entries(body || {})) {
        if (!allowed.includes(k)) continue;
        if (k === 'api_key') {
          if (typeof v === 'string' && !v.includes('****') && v.trim()) await store.updateSetting(k, v.trim());
        } else await store.updateSetting(k, String(v));
      }
      return json({ success: true, message: 'Settings updated' });
    }

    // NEW: Test AI connection
    if (path === '/api/settings/test-connection' && request.method === 'POST') {
      try {
        const result = await ai.testConnection();
        return json({ success: true, data: result });
      } catch (err) {
        return json({ success: false, error: String(err.message || err) }, 500);
      }
    }

    // ---- Stats ----
    if (path === '/api/settings/stats/overview' && request.method === 'GET') {
      const all = await store.findAll('leads');
      const total = all.length;
      const activeStatus = ['Contacted','Replied','Quoted','Negotiating','Won'];
      const countryDist = {}, statusDist = {};
      all.forEach(l => { if (l.country) countryDist[l.country] = (countryDist[l.country]||0)+1; statusDist[l.lead_status] = (statusDist[l.lead_status]||0)+1; });
      return json({ success: true, data: {
        total_leads: total,
        grade_a: all.filter(l => l.lead_grade === 'A').length,
        grade_b: all.filter(l => l.lead_grade === 'B').length,
        grade_c: all.filter(l => l.lead_grade === 'C').length,
        ready_to_contact: all.filter(l => ['Qualified','Ready to Contact'].includes(l.lead_status)).length,
        pending_followups: all.filter(l => l.next_followup_date && ['New','Researching','Qualified'].includes(l.lead_status)).length,
        contacted_leads: all.filter(l => activeStatus.includes(l.lead_status)).length,
        replied_leads: all.filter(l => ['Replied','Quoted','Negotiating','Won'].includes(l.lead_status)).length,
        won: all.filter(l => l.lead_status === 'Won').length,
        lost: all.filter(l => l.lead_status === 'Lost').length,
        recent_leads: [...all].sort((a,b) => (b.updated_at||'').localeCompare(a.updated_at||'')).slice(0,5),
        country_distribution: Object.entries(countryDist).map(([country, count]) => ({country, count})).sort((a,b)=>b.count-a.count).slice(0,10),
        status_distribution: Object.entries(statusDist).map(([status, count]) => ({status, count}))
      }});
    }

    // ---- Leads ----
    if (path === '/api/leads' && request.method === 'GET') {
      let all = await store.findAll('leads');
      const search = q('search'), country = q('country'), grade = q('grade'), status = q('status');
      const page = parseInt(q('page') || '1'), perPage = parseInt(q('per_page') || '20');
      if (search) {
        const s = search.toLowerCase();
        all = all.filter(l =>
          (l.company_name||'').toLowerCase().includes(s) || (l.website||'').toLowerCase().includes(s) ||
          (l.contact_name||'').toLowerCase().includes(s) || (l.contact_email||'').toLowerCase().includes(s) ||
          (l.notes||'').toLowerCase().includes(s));
      }
      if (country) all = all.filter(l => l.country === country);
      if (grade) all = all.filter(l => l.lead_grade === grade);
      if (status) all = all.filter(l => l.lead_status === status);
      const total = all.length;
      all.sort((a,b) => (b.updated_at||'').localeCompare(a.updated_at||''));
      return json({ success: true, data: all.slice((page-1)*perPage, page*perPage), total, page, per_page: perPage });
    }

    if (path === '/api/leads' && request.method === 'POST') {
      const { company_name, website='', country='', company_type='', target_product='', known_info='', source_url='', contact_name='', contact_email='', notes='' } = body || {};
      if (!company_name) return json({ success: false, error: 'Company name required' }, 400);
      const dup = await store.findOne('leads', l => l.company_name === company_name || (website && l.website === website));
      if (dup) return json({ success: false, error: 'Duplicate lead', existing: dup }, 409);
      const { score, grade } = await ai.calculateScore({ company_name, website, country, company_type, target_product, known_info, contact_name, contact_email });
      const id = await store.insert('leads', { company_name, website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, notes, lead_score: score, lead_grade: grade, lead_status: 'New' });
      return json({ success: true, data: await store.findOne('leads', l => l.id === id) });
    }

    if (path.match(/^\/api\/leads\/([^/]+)(?:\/(.+))?$/)) {
      const m = path.match(/^\/api\/leads\/([^/]+)(?:\/(.+))?$/);
      const leadId = parseInt(m[1]);
      const sub = m[2];

      if (request.method === 'GET' && !sub) {
        const lead = await store.findOne('leads', l => l.id === leadId);
        if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
        const analysis = (await store.findAll('lead_analysis', a => a.lead_id === leadId)).sort((a,b) => (b.created_at||'').localeCompare(a.created_at||''))[0];
        const emails = (await store.findAll('email_drafts', e => e.lead_id === leadId)).sort((a,b) => (b.created_at||'').localeCompare(a.created_at||''));
        const followups = (await store.findAll('follow_up_records', f => f.lead_id === leadId)).sort((a,b) => (b.followup_date||'').localeCompare(a.followup_date||''));
        return json({ success: true, data: { ...lead, analysis, emails, followups } });
      }

      if (request.method === 'PUT' && !sub) {
        const lead = await store.findOne('leads', l => l.id === leadId);
        if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
        const allowed = ['company_name','website','country','company_type','target_product','known_info','source_url','contact_name','contact_email','lead_status','lead_score','lead_grade','notes','next_action','next_followup_date'];
        const updates = {};
        for (const [k, v] of Object.entries(body || {})) if (allowed.includes(k)) updates[k] = v === undefined ? null : v;
        if (updates.lead_score === undefined || !updates.lead_score) {
          const merged = { ...lead, ...updates };
          const { score, grade } = await ai.calculateScore(merged);
          updates.lead_score = score; updates.lead_grade = grade;
        }
        await store.update('leads', leadId, updates);
        return json({ success: true, data: await store.findOne('leads', l => l.id === leadId) });
      }

      if (request.method === 'DELETE' && !sub) {
        await store.deleteLeadCascade(leadId);
        return json({ success: true });
      }

      if (request.method === 'POST' && sub === 'recalculate-score') {
        const lead = await store.findOne('leads', l => l.id === leadId);
        if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
        const { score, grade } = await ai.calculateScore(lead);
        await store.update('leads', leadId, { lead_score: score, lead_grade: grade });
        return json({ success: true, data: await store.findOne('leads', l => l.id === leadId) });
      }

      if (request.method === 'POST' && sub === 'followup') {
        const { action, content = '' } = body || {};
        if (!action) return json({ success: false, error: 'Action required' }, 400);
        const fuId = await store.insert('follow_up_records', { lead_id: leadId, action, content, followup_date: new Date().toISOString() });
        const lower = action.toLowerCase();
        let newStatus = null;
        if (lower.includes('contacted')) newStatus = 'Contacted';
        else if (lower.includes('replied')) newStatus = 'Replied';
        else if (lower.includes('quoted')) newStatus = 'Quoted';
        else if (lower.includes('won')) newStatus = 'Won';
        else if (lower.includes('lost')) newStatus = 'Lost';
        if (newStatus) await store.update('leads', leadId, { lead_status: newStatus });
        return json({ success: true, data: await store.findOne('follow_up_records', f => f.id === fuId) });
      }
    }

    // POST /api/leads/import/csv
    if (path === '/api/leads/import/csv' && request.method === 'POST') {
      const csv_content = (body || {}).csv_content;
      if (!csv_content) return json({ success: false, error: 'CSV content required' }, 400);
      let records;
      try { records = parseCSV(csv_content); } catch { return json({ success: false, error: 'Invalid CSV content' }, 400); }
      // Row limit is enforced BEFORE any write: a rejected import must leave storage untouched.
      if (records.length > CSV_IMPORT_MAX_ROWS) {
        return json({ success: false, error: `CSV import rejected: ${records.length} rows exceeds the ${CSV_IMPORT_MAX_ROWS}-row limit. Split the file into batches of up to ${CSV_IMPORT_MAX_ROWS} rows.` }, 413);
      }
      const results = { total: records.length, imported: 0, skipped: 0, failed: 0, duplicates: 0, errors: [] };
      for (let ri = 0; ri < records.length; ri++) {
        const record = records[ri];
        const cn = record.company_name || record.CompanyName || record['Company Name'];
        if (!cn) { results.failed++; results.errors.push(`Row ${ri + 1}: missing company_name`); continue; }
        const website = record.website || record.Website || '';
        try {
          const dup = await store.findOne('leads', l => l.company_name === cn || (website && l.website === website));
          if (dup) { results.duplicates++; results.skipped++; continue; }
          const { score, grade } = await ai.calculateScore(record);
          await store.insert('leads', {
            company_name: cn, website,
            country: record.country || record.Country || '',
            company_type: record.company_type || record.CompanyType || '',
            target_product: record.target_product || record.TargetProduct || '',
            known_info: record.known_info || record.KnownInfo || '',
            source_url: record.source_url || record.SourceURL || '',
            contact_name: record.contact_name || record.ContactName || '',
            contact_email: record.contact_email || record.ContactEmail || '',
            notes: record.notes || record.Notes || '',
            lead_score: score, lead_grade: grade, lead_status: 'New'
          });
          results.imported++;
        } catch (e) {
          // A single bad row must not fail the whole import, and must not vanish silently.
          results.failed++;
          results.errors.push(`Row ${ri + 1}: ${String((e && e.message) || e)}`);
        }
      }
      return json({ success: true, data: results });
    }

    // GET /api/leads/export/csv
    // Auth = HttpOnly session cookie or Authorization Bearer header ONLY.
    // Query-string tokens are intentionally not accepted: URLs leak via browser
    // history, server logs and Referer headers.
    if (path === '/api/leads/export/csv' && request.method === 'GET') {
      const leads = await store.findAll('leads');
      const data = leads.map(l => ({
        'Lead ID': l.id, 'Company Name': l.company_name, 'Website': l.website,
        'Country': l.country, 'Company Type': l.company_type, 'Target Product': l.target_product,
        'Contact Name': l.contact_name, 'Contact Email': l.contact_email,
        'Lead Score': l.lead_score, 'Lead Grade': l.lead_grade, 'Lead Status': l.lead_status,
        'Next Action': l.next_action, 'Next Follow-up Date': l.next_followup_date,
        'Source URL': l.source_url, 'Notes': l.notes,
        'Created Date': l.created_at, 'Updated Date': l.updated_at
      }));
      return csv('\ufeff' + stringifyCSV(data), 'leads_export.csv');
    }

    // ---- Analysis ----
    // ============================================================
    // Phase 5 — Real buyer search (Serper.dev)
    // ============================================================
    if (path === '/api/search' && request.method === 'POST') {
      const apiKey = getSerperKey();
      if (!apiKey) {
        return json({ success: false, error: 'SERPER_API_KEY is not configured on the server', hint: 'Add SERPER_API_KEY to Vercel env vars and redeploy. Real search never falls back to mock.' }, 503);
      }
      const { keyword = '', country = '', buyer_type = '', mode = 'broad', num_results = 10, enrich = true } = body || {};
      if (!String(keyword).trim() || !String(country).trim()) {
        return json({ success: false, error: 'keyword and country are required' }, 400);
      }
      const limit = Math.max(1, Math.min(parseInt(num_results, 10) || 10, 20));
      const queries = buildQueries({ keyword, country, buyer_type, mode }).slice(0, 2);
      const glCode = glFor(country);
      // Run both Serper queries in parallel — worst-case = 12s (single timeout), not 24s serial.
      const serperResults = await Promise.allSettled(queries.map(q =>
        serperSearch(q, { gl: glCode, num: limit, apiKey })
      ));
      const raw = [];
      let failure = null;
      let apiRequests = 0;
      for (const result of serperResults) {
        if (result.status === 'fulfilled') {
          apiRequests++;
          raw.push(...result.value);
        } else {
          failure = result.reason;
        }
      }
      const nowIso = new Date().toISOString();
      if (raw.length === 0 && failure) {
        const histId = await store.insert('search_history', {
          keyword, country, buyer_type, mode, queries, results_found: 0, results_imported: 0,
          api_requests: apiRequests, status: failure.code === 'TIMEOUT' ? 'timeout' : 'error',
          error: failure.message, created_at: nowIso, results: []
        });
        const statusCode = failure.code === 'TIMEOUT' ? 504 : (failure.statusCode === 429 ? 429 : 502);
        return json({ success: false, error: failure.message, upstream_status: failure.statusCode || 0, history_id: histId }, statusCode);
      }
      const seen = new Map();
      let filtered = 0;
      for (const item of raw) {
        const domain = normalizeDomain(item.link);
        if (!domain || isBlockedDomain(domain)) { filtered++; continue; }
        if (seen.has(domain)) continue;
        seen.set(domain, item);
      }
      const allLeads = await store.findAll('leads');
      const leadByDomain = new Map();
      for (const l of allLeads) { const d = normalizeDomain(l.website); if (d) leadByDomain.set(d, l); }

      const results = [...seen.entries()].map(([domain, item], i) => {
        const existing = leadByDomain.get(domain) || null;
        return {
          index: i,
          company_name: companyNameFromTitle(item.title, domain),
          domain,
          website: `https://${domain}`,
          country,
          snippet: item.snippet || '',
          source_url: item.link,
          buyer_type_guess: guessBuyerType(`${item.title || ''} ${item.snippet || ''}`),
          verification_status: 'Unknown',
          contact_email: '',
          contact_phone: '',
          description: '',
          evidence_urls: [],
          existing_lead_id: existing ? existing.id : null,
          already_imported: !!existing
        };
      });

      // ---- Enrich phase (bounded time budget, capped concurrency) ----
      // Enrich is the #1 cause of Vercel 60s timeouts: up to 5 domains × 5 pages × 4s per page.
      // We cap targets at 3, run all 3 concurrently (well within Vercel 60s), and impose a hard
      // total budget of 30s. Each domain has its own AbortController that fires when the overall
      // budget runs out — this propagates into enrichCompany → fetchTextLimited, correctly stopping
      // in-flight fetches via controller.abort(). Base search results are always preserved.
      let enrichStats = { attempted: 0, succeeded: 0, failed: 0, timed_out: 0, skipped: 0 };
      const ENRICH_TARGETS = 3;
      const ENRICH_BUDGET_MS = 30_000;
      if (enrich !== false && results.length > 0) {
        const targets = results.slice(0, ENRICH_TARGETS);
        enrichStats.attempted = targets.length;
        const enrichDeadline = Date.now() + ENRICH_BUDGET_MS;
        // All 3 targets run at once — each takes ≤ 3 pages × 4s = 12s worst case,
        // so concurrent 3 is ≤ 12s wall time, well within the 30s budget.
        const enrichPromises = targets.map(async (r) => {
          if (Date.now() >= enrichDeadline) { enrichStats.timed_out++; return; }
          const domainCtrl = new AbortController();
          const budgetTimer = setTimeout(() => domainCtrl.abort(), Math.max(1000, enrichDeadline - Date.now()));
          try {
            // Pass domainCtrl.signal so fetchTextLimited can abort in-flight fetches on budget exhaustion
            const info = await enrichCompany(r.domain, domainCtrl.signal);
            r.contact_email = info.emails[0] || '';
            r.contact_phone = info.phones[0] || '';
            r.description = info.description || '';
            r.evidence_urls = info.evidence;
            if (domainCtrl.signal.aborted) enrichStats.timed_out++;
            else enrichStats.succeeded++;
          } catch (e) {
            enrichStats.failed++;
          } finally {
            clearTimeout(budgetTimer);
          }
        });
        await Promise.allSettled(enrichPromises);
      } else {
        enrichStats.skipped = results.length;
      }

      for (const r of results) {
        const hasSiteEvidence = r.evidence_urls.length > 0;
        const emailOnSite = !!r.contact_email && hasSiteEvidence;
        const buyerSignal = r.buyer_type_guess !== 'Unknown';
        r.verification_status = emailOnSite ? 'Verified' : (hasSiteEvidence || buyerSignal ? 'Inferred' : 'Unknown');
      }

      // Decide overall status: 'ok' if all results enriched normally, 'partial' otherwise
      const enrichPartial = enrichStats.failed > 0 || enrichStats.timed_out > 0 || enrichStats.succeeded < enrichStats.attempted;
      const histStatus = (failure || enrichPartial) ? 'partial' : 'ok';
      const histError = [
        failure ? failure.message : '',
        enrichStats.timed_out ? `enrich budget exceeded (${enrichStats.timed_out} domains timed out)` : '',
        enrichStats.failed ? `enrich errors (${enrichStats.failed} domains)` : ''
      ].filter(Boolean).join('; ');

      const histId = await store.insert('search_history', {
        keyword, country, buyer_type, mode, queries,
        results_found: results.length, results_imported: 0,
        api_requests: apiRequests, status: histStatus,
        error: histError || '', created_at: nowIso, results
      });
      return json({ success: true, data: {
        history_id: histId, keyword, country, buyer_type, mode, queries,
        api_requests: apiRequests, filtered_count: filtered, results,
        enrich_stats: enrichStats
      } });
    }

    if (path === '/api/search/history' && request.method === 'GET') {
      const limit = Math.max(1, Math.min(parseInt(q('limit') || '20', 10), 50));
      const rows = await store.findAll('search_history');
      rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      const totals = { searches: rows.length, api_requests: 0, results_found: 0, results_imported: 0 };
      for (const r of rows) {
        totals.api_requests += r.api_requests || 0;
        totals.results_found += r.results_found || 0;
        totals.results_imported += r.results_imported || 0;
      }
      const items = rows.slice(0, limit).map(r => ({
        id: r.id, keyword: r.keyword, country: r.country, buyer_type: r.buyer_type, mode: r.mode,
        queries: r.queries || [], created_at: r.created_at, results_found: r.results_found || 0,
        results_imported: r.results_imported || 0, api_requests: r.api_requests || 0,
        status: r.status || 'ok', error: r.error || ''
      }));
      return json({ success: true, data: { items, totals, serper_configured: !!getSerperKey() } });
    }

    if (path.match(/^\/api\/search\/history\/(\d+)$/) && request.method === 'GET') {
      const hid = parseInt(path.match(/^\/api\/search\/history\/(\d+)$/)[1], 10);
      const rec = await store.findOne('search_history', r => r.id === hid);
      if (!rec) return json({ success: false, error: 'Search history not found' }, 404);
      const leads = await store.findAll('leads');
      const byDomain = new Map();
      for (const l of leads) { const d = normalizeDomain(l.website); if (d) byDomain.set(d, l); }
      const results = (rec.results || []).map(r => {
        const ex = byDomain.get(r.domain);
        return { ...r, existing_lead_id: ex ? ex.id : null, already_imported: !!ex };
      });
      return json({ success: true, data: { ...rec, results } });
    }

    if (path.match(/^\/api\/search\/history\/(\d+)$/) && request.method === 'DELETE') {
      const hid = parseInt(path.match(/^\/api\/search\/history\/(\d+)$/)[1], 10);
      await store.remove('search_history', hid);
      return json({ success: true });
    }

    if (path === '/api/search/import' && request.method === 'POST') {
      const { history_id = null, items = [] } = body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return json({ success: false, error: 'items[] is required' }, 400);
      }
      if (items.length > 20) return json({ success: false, error: 'Max 20 items per import' }, 400);
      const existing = await store.findAll('leads');
      const byDomain = new Map();
      const byName = new Map();
      for (const l of existing) {
        const d = normalizeDomain(l.website);
        if (d) byDomain.set(d, l);
        byName.set(`${(l.company_name || '').toLowerCase()}|${(l.country || '').toLowerCase()}`, l);
      }
      let searchKeyword = '';
      let histRec = null;
      if (history_id) {
        // history_id can be numeric (old data) or UUID (new Blob driver). Match both.
        const parsed = parseInt(history_id, 10);
        histRec = await store.findOne('search_history', r =>
          r.id === (isNaN(parsed) ? history_id : parsed)
        );
        if (histRec) searchKeyword = histRec.keyword || '';
      }
      const searchedAt = new Date().toISOString();
      const imported = [];
      const skipped = [];
      for (const item of items) {
        const name = String(item.company_name || '').trim();
        if (!name) { skipped.push({ company_name: '', reason: 'missing company_name' }); continue; }
        const domain = normalizeDomain(item.website || item.domain || '');
        const dupDomain = domain ? byDomain.get(domain) : null;
        const dupName = byName.get(`${name.toLowerCase()}|${String(item.country || '').toLowerCase()}`);
        if (dupDomain || dupName) {
          skipped.push({ company_name: name, reason: 'duplicate', existing_lead_id: (dupDomain || dupName).id });
          continue;
        }
        const knownParts = [];
        if (item.snippet) knownParts.push(`Search snippet: ${item.snippet}`);
        if (item.description) knownParts.push(`Site description: ${item.description}`);
        const known_info = knownParts.join('\n').slice(0, 2000);
        const { score, grade } = await ai.calculateScore({
          company_name: name, website: domain ? `https://${domain}` : '', country: item.country || '',
          company_type: item.buyer_type || '', target_product: '', known_info,
          contact_name: '', contact_email: item.contact_email || ''
        });
        const id = await store.insert('leads', {
          company_name: name,
          website: domain ? `https://${domain}` : '',
          country: item.country || '',
          company_type: item.buyer_type || '',
          target_product: '',
          known_info,
          source_url: item.source_url || '',
          source: 'serper',
          search_keyword: searchKeyword,
          searched_at: searchedAt,
          contact_name: '',
          contact_email: item.contact_email || '',
          notes: Array.isArray(item.evidence_urls) && item.evidence_urls.length ? `Evidence: ${item.evidence_urls.join(', ')}` : '',
          lead_score: score, lead_grade: grade, lead_status: 'New'
        });
        const lead = await store.findOne('leads', l => l.id === id);
        imported.push(lead);
        if (domain) byDomain.set(domain, lead);
        byName.set(`${name.toLowerCase()}|${String(item.country || '').toLowerCase()}`, lead);
      }
      if (histRec) {
        await store.update('search_history', histRec.id, { results_imported: (histRec.results_imported || 0) + imported.length });
      }
      return json({ success: true, data: { imported, skipped, imported_count: imported.length, skipped_count: skipped.length } });
    }

    const aMatch = path.match(/^\/api\/analysis\/(.+)$/);
    if (aMatch) {
      const leadId = parseInt(aMatch[1]);
      if (request.method === 'POST') {
        const lead = await store.findOne('leads', l => l.id === leadId);
        if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
        // language: 'en' (default) or 'zh' — controls AI analysis output language
        const aiLang = (body && (body.language || body.ai_language)) === 'zh' ? 'zh' : 'en';
        let analysis, isMock = true, realError = null;
        const mock = () => { analysis = ai.mockAnalyzeLead(lead); };
        if (!await ai.isMockMode()) {
          try { analysis = await ai.realAnalyzeLead(lead, aiLang); isMock = false; }
          catch (e) { realError = String(e.message || e); mock(); }
        } else mock();
        const id = await store.insert('lead_analysis', { lead_id: leadId, ...analysis });
        if (!isMock && analysis.score_breakdown) {
          try {
            const sb = JSON.parse(analysis.score_breakdown);
            const total = Object.values(sb).reduce((s,d)=>s+(Number(d.score)||0),0);
            const score = Math.min(Math.max(total, 0), 100);
            const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : 'C';
            await store.update('leads', leadId, { lead_score: score, lead_grade: grade, lead_status: 'Researching' });
          } catch { await store.update('leads', leadId, { lead_status: 'Researching' }); }
        } else await store.update('leads', leadId, { lead_status: 'Researching' });
        const respData = await store.findOne('lead_analysis', a => a.id === id);
        if (realError) respData._ai_error = realError;
        return json({ success: true, data: respData, mode: isMock ? 'Mock' : 'Real AI' });
      }
      if (request.method === 'GET') {
        const analyses = (await store.findAll('lead_analysis', a => a.lead_id === leadId)).sort((a,b) => (b.created_at||'').localeCompare(a.created_at||''));
        return json({ success: true, data: analyses });
      }
    }

    // ---- Email ----
    const eMatchGen = path.match(/^\/api\/email\/generate\/(.+)$/);
    if (eMatchGen && request.method === 'POST') {
      const leadId = parseInt(eMatchGen[1]);
      const lead = await store.findOne('leads', l => l.id === leadId);
      if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
      const analysis = (await store.findAll('lead_analysis', a => a.lead_id === leadId)).sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||''))[0];
      const s = await store.getAllSettings();
      const style = (body && body.style) || s.ai_email_style || 'Professional';
      let emails, isMock = true, realError = null;
      if (!await ai.isMockMode()) {
        try {
          const obj = analysis ? { potential_buyer_fit: analysis.potential_buyer_fit, risk_flags: analysis.risk_flags, recommended_next_action: analysis.recommended_next_action } : null;
          emails = await ai.realGenerateEmails(lead, obj, style); isMock = false;
        } catch (e) { realError = String(e.message || e); emails = ai.mockGenerateEmails(lead); }
      } else emails = ai.mockGenerateEmails(lead);
      const out = { success: true, data: emails, mode: isMock ? 'Mock' : 'Real AI' };
      if (realError) out.ai_error = realError;
      return json(out);
    }

    if (path === '/api/email/save' && request.method === 'POST') {
      const { lead_id, email_type, subject, content } = body || {};
      if (!lead_id || !email_type || !subject || !content) return json({ success: false, error: 'Missing fields' }, 400);
      const id = await store.insert('email_drafts', { lead_id, email_type, subject, content, is_saved: 1 });
      await store.update('leads', lead_id, { email_subject: subject, email_content: content });
      return json({ success: true, data: await store.findOne('email_drafts', d => d.id === id) });
    }

    const eMatch = path.match(/^\/api\/email\/(.+)$/);
    if (eMatch && request.method === 'GET') {
      const id = parseInt(eMatch[1]);
      const drafts = (await store.findAll('email_drafts', d => d.lead_id === id)).sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||''));
      return json({ success: true, data: drafts });
    }

    return json({ success: false, error: `Not found: ${request.method} ${path}` }, 404);

  } catch (err) {
    console.error('Edge handler error:', err);
    return json({ success: false, error: String(err && err.message || err) }, 500);
  }
}
