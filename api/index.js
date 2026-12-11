// AI Export Lead Agent — Vercel Edge Function
// Runtime: V8 Isolate (no Node.js builtins, but global fetch() available)
export const config = { runtime: 'edge' };

// ============================================================
// 1. MEMORY STORE (pure JS, no DB)
// ============================================================
const store = {
  leads: [],
  lead_analysis: [],
  email_drafts: [],
  follow_up_records: [],
  settings: {},
  _seq: { leads: 0, lead_analysis: 0, email_drafts: 0, follow_up_records: 0 },

  initDefaultSettings() {
    if (!this.settings.product_name) {
      const fromEnv = (typeof globalThis.process !== 'undefined' && globalThis.process.env) || {};
      this.settings = {
        product_name: fromEnv.PRODUCT_NAME || 'RV Hydraulic Leveling System',
        product_description: 'Automatic leveling system for RVs and trailers. Electric over hydraulic design, 12V DC, wireless remote control.',
        target_markets: 'United States,Canada,Australia,United Kingdom,Germany',
        target_company_types: 'RV Parts Distributors,RV Parts Importers,RV Manufacturers,Trailer Parts Distributors,RV Component Wholesalers',
        api_base_url: fromEnv.API_BASE_URL || 'https://api.deepseek.com/v1',
        api_model: fromEnv.API_MODEL || 'deepseek-chat',
        api_key: fromEnv.API_KEY || ''
      };
    }
  },

  nextId(table) { return ++this._seq[table]; },
  insert(table, row) {
    const id = this.nextId(table);
    const now = new Date().toISOString();
    const full = { id, created_at: now, updated_at: now, ...row };
    this[table].push(full);
    return id;
  },
  findAll(table, filter) {
    return filter ? this[table].filter(filter) : [...this[table]];
  },
  findOne(table, filter) {
    return this[table].find(filter);
  },
  update(table, id, patches) {
    const rows = this[table];
    const i = rows.findIndex(r => r.id === id);
    if (i >= 0) {
      rows[i] = { ...rows[i], ...patches, updated_at: new Date().toISOString() };
    }
  },
  remove(table, id) {
    this[table] = this[table].filter(r => r.id !== id);
  },
  clear(table) { this[table] = []; },
  getAllSettings() { return { ...this.settings }; },
  updateSetting(k, v) { this.settings[k] = v; }
};

store.initDefaultSettings();

// ============================================================
// 2. AI SERVICE
// ============================================================
const ai = {
  isMockMode() {
    const s = store.settings;
    return !(s.api_key && s.api_key.trim().length > 0);
  },

  async callRealAI(systemPrompt, userPrompt, jsonSchema) {
    const s = store.settings;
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
      throw new Error(`AI API ${resp.status}: ${txt.slice(0, 200)}`);
    }
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || '';
  },

  // -------- Lead Score (rule-based, 100 pts) --------
  calculateScore(lead) {
    let pm = 0, ie = 0, ir = 0, ciq = 0, cia = 0;
    const t = (lead.target_product || '').toLowerCase();
    const ct = (lead.company_type || '').toLowerCase();
    const kn = (lead.known_info || '').toLowerCase();
    const w = (lead.website || '').toLowerCase();
    const allText = `${t} ${ct} ${kn} ${w}`;
    const productKeywords = ['leveling', 'hydraulic', 'rv', 'trailer', 'jack', 'stabilizer'];
    const importerKeywords = ['importer', 'distributor', 'wholesale', 'dealer', 'supply', 'parts', 'trading'];
    const industryKeywords = ['rv', 'trailer', 'camper', 'motorhome', 'recreational', 'automotive'];

    // Product Match (30)
    productKeywords.forEach(k => { if (allText.includes(k)) pm += 6; });
    pm = Math.min(pm, 30);
    // Importer/Distributor Evidence (25)
    importerKeywords.forEach(k => { if (allText.includes(k)) ie += 8; });
    ie = Math.min(ie, 25);
    // Industry Relevance (20)
    industryKeywords.forEach(k => { if (allText.includes(k)) ir += 7; });
    ir = Math.min(ir, 20);
    // Company Info Quality (15)
    if (lead.company_name) ciq += 5;
    if (lead.website) ciq += 5;
    if (lead.country) ciq += 3;
    if (lead.company_type) ciq += 2;
    ciq = Math.min(ciq, 15);
    // Contact Info (10)
    if (lead.contact_name) cia += 4;
    if (lead.contact_email) cia += 6;
    cia = Math.min(cia, 10);

    const total = Math.min(Math.max(pm + ie + ir + ciq + cia, 0), 100);
    const grade = total >= 80 ? 'A' : total >= 60 ? 'B' : 'C';
    return { score: total, grade };
  },

  // -------- Real AI Analysis --------
  async realAnalyzeLead(lead) {
    const prod = store.settings.product_name;
    const sys = `You are a careful B2B export researcher for Chinese factory selling "${prod}". 
You NEVER fabricate facts. You distinguish clearly between: (user_provided), (verified_with_source), (ai_inference), (unknown).
Do NOT claim a company is an importer/distributor/real buyer unless you have clear evidence from the user's input.
If website is provided and mentions the target product, note it as "potential competitor" risk flag.`;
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
        score_breakdown: { type: "object" }
      }
    };

    let content = await this.callRealAI(sys, user, schema);
    try {
      content = JSON.parse(content.replace(/^```json\s*/, '').replace(/```\s*$/, ''));
    } catch {
      // Try extract JSON
      const m = content.match(/\{[\s\S]*\}/);
      if (m) { try { content = JSON.parse(m[0]); } catch { content = { raw: String(content) }; } }
    }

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
      score_breakdown: content.score_breakdown ? JSON.stringify(content.score_breakdown) : ''
    };
  },

  // -------- Mock Analysis (rule-based) --------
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
      score_breakdown: ''
    };
  },

  // -------- Real AI Email Generation --------
  async realGenerateEmails(lead, analysisObj) {
    const prod = store.settings.product_name;
    const sys = `You are writing concise, low-pressure B2B cold emails from a Chinese factory.
Rules:
- Never claim past cooperation. Never fabricate buyer needs.
- Never exaggerate product advantages.
- Professional but natural English. 120-200 words each.
- Do NOT use excessive marketing language.
- If company looks like competitor, mention potential OEM/private-label option or sourcing component parts instead.
- Subject lines: clear, specific, under 50 chars.
- Do NOT include "Best regards" or signature placeholders.`;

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
        first_contact: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } } },
        followup_1: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } } },
        followup_2: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } } }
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

  // -------- Mock Email Generation --------
  mockGenerateEmails(lead) {
    const prod = store.settings.product_name;
    const name = lead.company_name;
    const subject1 = `Your source for ${prod} from China factory`;
    const body1 = `Hi there,\n\nI hope this email finds you well.\n\nI represent a Chinese factory specializing in ${prod}. We design and ship globally, with quality control in-house and OEM/private-label available.\n\nGiven your company's focus in ${lead.country || 'your market'}, I thought this product could be worth a quick look. Would you like me to send a product datasheet and FOB quotation?\n\nBest,\nExport Team\n[Company] | [Website]`;

    const subject2 = `Quick follow-up — ${prod} quote for ${name}`;
    const body2 = `Hi,\n\nJust circling back on my previous email regarding our ${prod}.\n\nIf you've had a moment to review, I'd be happy to send a free sample or a wholesale price summary. No obligation.\n\nLet me know if this makes sense for your business.\n\nBest,\nExport Team`;

    const subject3 = `${prod} — value reminders & pricing sheet`;
    const body3 = `Hi again,\n\nTwo more days and I wanted to keep this brief.\n\nOur ${prod} products are currently seeing strong demand from RV parts distributors in North America and Europe. Key specs: 12V DC, wireless remote, 6-month warranty.\n\nIf you're evaluating suppliers for 2026 inventory, let me send our standard price sheet.\n\nThanks for your time,\nExport Team`;

    return [
      { email_type: 'First Contact', subject: subject1, content: body1, is_mock: true },
      { email_type: 'Follow-up #1', subject: subject2, content: body2, is_mock: true },
      { email_type: 'Follow-up #2', subject: subject3, content: body3, is_mock: true }
    ];
  }
};

// ============================================================
// 3. SIMPLE CSV PARSER / STRINGIFY (inline, no deps)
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
function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors(), ...extraHeaders } });
}
function csv(text, filename) {
  return new Response(text, { status: 200, headers: { ...cors(), 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` } });
}

function matchPath(pattern, actual) {
  const p1 = pattern.split('/').filter(Boolean);
  const p2 = actual.split('/').filter(Boolean);
  if (p1.length !== p2.length) return null;
  const params = {};
  for (let i = 0; i < p1.length; i++) {
    if (p1[i].startsWith(':')) params[p1[i].slice(1)] = p2[i];
    else if (p1[i] !== p2[i]) return null;
  }
  return params;
}

export default async function handler(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
  if (request.method !== 'GET' && request.method !== 'POST' && request.method !== 'PUT' && request.method !== 'DELETE') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const q = (k) => url.searchParams.get(k);

  let body = null;
  if (request.method !== 'GET' && request.method !== 'DELETE') {
    try { body = await request.json(); } catch { body = {}; }
  }

  try {
    // ---- Root ----
    if (path === '/api' && request.method === 'GET') {
      return json({
        name: 'AI Export Lead Agent API', version: '1.0.0',
        vercel: true, mock_mode: ai.isMockMode()
      });
    }

    // ---- Settings ----
    if (path === '/api/settings' && request.method === 'GET') {
      const s = store.getAllSettings();
      const masked = {};
      for (const [k, v] of Object.entries(s)) {
        if (k === 'api_key') {
          masked.api_key_configured = !!(v && v.length);
          if (v && v.length) masked.api_key = v.substring(0, 4) + '****';
        } else { masked[k] = v; }
      }
      masked.is_mock_mode = ai.isMockMode();
      return json({ success: true, data: masked });
    }

    if (path === '/api/settings' && request.method === 'PUT') {
      const allowed = ['api_base_url', 'api_model', 'api_key', 'product_name', 'product_description', 'target_markets', 'target_company_types'];
      for (const [k, v] of Object.entries(body || {})) {
        if (!allowed.includes(k)) continue;
        if (k === 'api_key') {
          if (typeof v === 'string' && !v.includes('****') && v.trim()) store.updateSetting(k, v.trim());
        } else store.updateSetting(k, String(v));
      }
      return json({ success: true, message: 'Settings updated' });
    }

    // ---- Stats ----
    if (path === '/api/settings/stats/overview' && request.method === 'GET') {
      const all = store.findAll('leads');
      const total = all.length;
      const activeStatus = ['Contacted','Replied','Quoted','Negotiating','Won'];
      const countryDist = {}, statusDist = {};
      all.forEach(l => { if (l.country) countryDist[l.country] = (countryDist[l.country]||0)+1; statusDist[l.lead_status] = (statusDist[l.lead_status]||0)+1; });
      return json({ success: true, data: {
        total_leads: total,
        grade_a: all.filter(l => l.lead_grade === 'A').length,
        grade_b: all.filter(l => l.lead_grade === 'B').length,
        grade_c: all.filter(l => l.lead_grade === 'C').length,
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
      let all = store.findAll('leads');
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
      const dup = store.findOne('leads', l => l.company_name === company_name || (website && l.website === website));
      if (dup) return json({ success: false, error: 'Duplicate lead', existing: dup }, 409);
      const { score, grade } = ai.calculateScore({ company_name, website, country, company_type, target_product, known_info, contact_name, contact_email });
      const id = store.insert('leads', { company_name, website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, notes, lead_score: score, lead_grade: grade, lead_status: 'New' });
      return json({ success: true, data: store.findOne('leads', l => l.id === id) });
    }

    const idOrAction = path.split('/').filter(Boolean).slice(2).join('/');

    // /api/leads/:id
    let params;
    if (idOrAction.startsWith('leads/')) {
      // won't happen
    }

    if (!path.match(/^\/api\/leads\/[^/]+/)) {
      // handled above
    } else {
      const m = path.match(/^\/api\/leads\/([^/]+)(?:\/(.+))?$/);
      if (m) {
        const leadId = parseInt(m[1]);
        const sub = m[2];

        // GET /api/leads/:id
        if (request.method === 'GET' && !sub) {
          const lead = store.findOne('leads', l => l.id === leadId);
          if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
          const analysis = store.findAll('lead_analysis', a => a.lead_id === leadId).sort((a,b) => (b.created_at||'').localeCompare(a.created_at||''))[0];
          const emails = store.findAll('email_drafts', e => e.lead_id === leadId).sort((a,b) => (b.created_at||'').localeCompare(a.created_at||''));
          const followups = store.findAll('follow_up_records', f => f.lead_id === leadId).sort((a,b) => (b.followup_date||'').localeCompare(a.followup_date||''));
          return json({ success: true, data: { ...lead, analysis, emails, followups } });
        }

        // PUT /api/leads/:id
        if (request.method === 'PUT' && !sub) {
          const lead = store.findOne('leads', l => l.id === leadId);
          if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
          const allowed = ['company_name','website','country','company_type','target_product','known_info','source_url','contact_name','contact_email','lead_status','lead_score','lead_grade','notes','next_action','next_followup_date'];
          const updates = {};
          for (const [k, v] of Object.entries(body || {})) if (allowed.includes(k)) updates[k] = v === undefined ? null : v;
          if (!updates.lead_score) {
            const merged = { ...lead, ...updates };
            const { score, grade } = ai.calculateScore(merged);
            updates.lead_score = score; updates.lead_grade = grade;
          }
          store.update('leads', leadId, updates);
          return json({ success: true, data: store.findOne('leads', l => l.id === leadId) });
        }

        // DELETE /api/leads/:id
        if (request.method === 'DELETE' && !sub) {
          store.lead_analysis = store.lead_analysis.filter(r => r.lead_id !== leadId);
          store.email_drafts = store.email_drafts.filter(r => r.lead_id !== leadId);
          store.follow_up_records = store.follow_up_records.filter(r => r.lead_id !== leadId);
          store.remove('leads', leadId);
          return json({ success: true });
        }

        // POST /api/leads/:id/recalculate-score
        if (request.method === 'POST' && sub === 'recalculate-score') {
          const lead = store.findOne('leads', l => l.id === leadId);
          if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
          const { score, grade } = ai.calculateScore(lead);
          store.update('leads', leadId, { lead_score: score, lead_grade: grade });
          return json({ success: true, data: store.findOne('leads', l => l.id === leadId) });
        }

        // POST /api/leads/:id/followup
        if (request.method === 'POST' && sub === 'followup') {
          const { action, content = '' } = body || {};
          if (!action) return json({ success: false, error: 'Action required' }, 400);
          const fuId = store.insert('follow_up_records', { lead_id: leadId, action, content, followup_date: new Date().toISOString() });
          const lower = action.toLowerCase();
          let newStatus = null;
          if (lower.includes('contacted')) newStatus = 'Contacted';
          else if (lower.includes('replied')) newStatus = 'Replied';
          else if (lower.includes('quoted')) newStatus = 'Quoted';
          else if (lower.includes('won')) newStatus = 'Won';
          else if (lower.includes('lost')) newStatus = 'Lost';
          if (newStatus) store.update('leads', leadId, { lead_status: newStatus });
          return json({ success: true, data: store.findOne('follow_up_records', f => f.id === fuId) });
        }
      }
    }

    // POST /api/leads/import/csv
    if (path === '/api/leads/import/csv' && request.method === 'POST') {
      const csv_content = (body || {}).csv_content;
      if (!csv_content) return json({ success: false, error: 'CSV content required' }, 400);
      const records = parseCSV(csv_content);
      const results = { total: records.length, imported: 0, duplicates: 0, errors: [] };
      for (const record of records) {
        const cn = record.company_name || record.CompanyName || record['Company Name'];
        if (!cn) { results.errors.push('Row missing company_name'); continue; }
        const website = record.website || record.Website || '';
        const dup = store.findOne('leads', l => l.company_name === cn || (website && l.website === website));
        if (dup) { results.duplicates++; continue; }
        const { score, grade } = ai.calculateScore(record);
        store.insert('leads', {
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
      }
      return json({ success: true, data: results });
    }

    // GET /api/leads/export/csv
    if (path === '/api/leads/export/csv' && request.method === 'GET') {
      const leads = store.findAll('leads');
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
    const aMatch = path.match(/^\/api\/analysis\/(.+)$/);
    if (aMatch) {
      const leadId = parseInt(aMatch[1]);
      if (request.method === 'POST') {
        const lead = store.findOne('leads', l => l.id === leadId);
        if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
        let analysis, isMock = true;
        if (!ai.isMockMode()) {
          try { analysis = await ai.realAnalyzeLead(lead); isMock = false; }
          catch { analysis = ai.mockAnalyzeLead(lead); }
        } else analysis = ai.mockAnalyzeLead(lead);
        const id = store.insert('lead_analysis', { lead_id: leadId, ...analysis });
        if (!isMock && analysis.score_breakdown) {
          try {
            const sb = JSON.parse(analysis.score_breakdown);
            const total = Object.values(sb).reduce((s,d)=>s+(d.score||0),0);
            const score = Math.min(Math.max(total, 0), 100);
            const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : 'C';
            store.update('leads', leadId, { lead_score: score, lead_grade: grade, lead_status: 'Researching' });
          } catch { store.update('leads', leadId, { lead_status: 'Researching' }); }
        } else store.update('leads', leadId, { lead_status: 'Researching' });
        return json({ success: true, data: store.findOne('lead_analysis', a => a.id === id), mode: isMock ? 'Mock' : 'Real AI' });
      }
      if (request.method === 'GET') {
        const analyses = store.findAll('lead_analysis', a => a.lead_id === leadId).sort((a,b) => (b.created_at||'').localeCompare(a.created_at||''));
        return json({ success: true, data: analyses });
      }
    }

    // ---- Email ----
    const eMatchGen = path.match(/^\/api\/email\/generate\/(.+)$/);
    if (eMatchGen && request.method === 'POST') {
      const leadId = parseInt(eMatchGen[1]);
      const lead = store.findOne('leads', l => l.id === leadId);
      if (!lead) return json({ success: false, error: 'Lead not found' }, 404);
      const analysis = store.findAll('lead_analysis', a => a.lead_id === leadId).sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||''))[0];
      let emails, isMock = true;
      if (!ai.isMockMode()) {
        try {
          const obj = analysis ? { potential_buyer_fit: analysis.potential_buyer_fit, risk_flags: analysis.risk_flags, recommended_next_action: analysis.recommended_next_action } : null;
          emails = await ai.realGenerateEmails(lead, obj); isMock = false;
        } catch { emails = ai.mockGenerateEmails(lead); }
      } else emails = ai.mockGenerateEmails(lead);
      return json({ success: true, data: emails, mode: isMock ? 'Mock' : 'Real AI' });
    }

    if (path === '/api/email/save' && request.method === 'POST') {
      const { lead_id, email_type, subject, content } = body || {};
      if (!lead_id || !email_type || !subject || !content) return json({ success: false, error: 'Missing fields' }, 400);
      const id = store.insert('email_drafts', { lead_id, email_type, subject, content, is_saved: 1 });
      store.update('leads', lead_id, { email_subject: subject, email_content: content });
      return json({ success: true, data: store.findOne('email_drafts', d => d.id === id) });
    }

    const eMatch = path.match(/^\/api\/email\/(.+)$/);
    if (eMatch && request.method === 'GET') {
      const id = parseInt(eMatch[1]);
      const drafts = store.findAll('email_drafts', d => d.lead_id === id).sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||''));
      return json({ success: true, data: drafts });
    }

    // 404
    return json({ success: false, error: `Not found: ${request.method} ${path}` }, 404);

  } catch (err) {
    console.error('Edge handler error:', err);
    return json({ success: false, error: String(err && err.message || err) }, 500);
  }
}
