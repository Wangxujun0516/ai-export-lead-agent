// Lightweight JSON-file-like in-memory store for Vercel Serverless
// This is a simple replacement for sql.js that works perfectly in Serverless environments
// Data persists ONLY within a single function invocation; cold starts reset it.
// For production persistence, use Vercel KV or Upstash Redis.

// In-memory data stores (module-level scope = persists across requests in same invocation)
const stores = {};

function getOrCreate(name) {
  if (!stores[name]) {
    stores[name] = { _id: 0, rows: [] };
  }
  return stores[name];
}

function genId(store) {
  store._id += 1;
  return store._id;
}

function insert(name, row) {
  const store = getOrCreate(name);
  const id = genId(store);
  const fullRow = { id, created_at: new Date().toISOString(), ...row };
  store.rows.push(fullRow);
  return id;
}

function findAll(name, filterFn = null) {
  const store = getOrCreate(name);
  return filterFn ? store.rows.filter(filterFn) : [...store.rows];
}

function findOne(name, filterFn) {
  return getOrCreate(name).rows.find(filterFn) || null;
}

function update(name, id, updates) {
  const store = getOrCreate(name);
  const idx = store.rows.findIndex(r => r.id === id);
  if (idx === -1) return false;
  store.rows[idx] = { ...store.rows[idx], ...updates, updated_at: new Date().toISOString() };
  return true;
}

function remove(name, id) {
  const store = getOrCreate(name);
  const before = store.rows.length;
  store.rows = store.rows.filter(r => r.id !== id);
  return store.rows.length < before;
}

function clear(name) {
  if (stores[name]) stores[name].rows = [];
}

// Aggregate helpers
function count(name, filterFn = null) {
  return findAll(name, filterFn).length;
}

// Initialize default settings on first call
function initDefaultSettings() {
  const existing = findAll('app_settings');
  if (existing.length > 0) return;
  
  const defaults = {
    api_base_url: '',
    api_model: '',
    api_key: '',
    product_name: 'RV Hydraulic Leveling System',
    product_description: 'Professional RV hydraulic leveling system for stable and comfortable camping experience.',
    target_markets: 'United States,Canada,Australia,United Kingdom,Germany,European Union',
    target_company_types: 'RV Parts Distributors,RV Parts Importers,RV Manufacturers,Trailer Parts Distributors,RV Component Wholesalers',
  };
  
  for (const [key, value] of Object.entries(defaults)) {
    insert('app_settings', { key, value });
  }
  
  // Also read from env vars if present
  const envMappings = {
    Vercel: { VERCEL: 'VERCEL', API_BASE_URL: 'api_base_url', API_MODEL: 'api_model', API_KEY: 'api_key' },
    NEXT_PUBLIC_: { NEXT_PUBLIC_PRODUCT_NAME: 'product_name' },
  };
  
  // Simpler: just check common env vars
  if (process.env.API_BASE_URL) updateSetting('api_base_url', process.env.API_BASE_URL);
  if (process.env.API_MODEL) updateSetting('api_model', process.env.API_MODEL);
  if (process.env.API_KEY) updateSetting('api_key', process.env.API_KEY);
  if (process.env.PRODUCT_NAME) updateSetting('product_name', process.env.PRODUCT_NAME);
  if (process.env.PRODUCT_DESCRIPTION) updateSetting('product_description', process.env.PRODUCT_DESCRIPTION);
  if (process.env.TARGET_MARKETS) updateSetting('target_markets', process.env.TARGET_MARKETS);
  if (process.env.TARGET_COMPANY_TYPES) updateSetting('target_company_types', process.env.TARGET_COMPANY_TYPES);
}

function getSetting(key) {
  const row = findOne('app_settings', r => r.key === key);
  return row ? row.value : '';
}

function updateSetting(key, value) {
  const row = findOne('app_settings', r => r.key === key);
  if (row) {
    update('app_settings', row.id, { value });
  } else {
    insert('app_settings', { key, value });
  }
}

function getAllSettings() {
  const rows = findAll('app_settings');
  const result = {};
  rows.forEach(r => { result[r.key] = r.value; });
  return result;
}

module.exports = {
  insert, findAll, findOne, update, remove, clear, count,
  initDefaultSettings, getSetting, updateSetting, getAllSettings
};
