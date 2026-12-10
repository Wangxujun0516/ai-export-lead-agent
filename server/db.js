// Database module using sql.js (SQLite WebAssembly)
// sql.js doesn't have persistent file I/O built-in, so we handle save/load manually

const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'leads.db');

let db = null;
let SQL = null;
let saveInterval = null;

async function initDatabase() {
  SQL = await initSqlJs();
  
  // Create data directory if not exists
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  
  // Load existing database or create new one
  if (fs.existsSync(DB_PATH)) {
    const data = fs.readFileSync(DB_PATH);
    db = new SQL.Database(data);
    console.log('✅ Database loaded from', DB_PATH);
  } else {
    db = new SQL.Database();
    console.log('✅ New database created at', DB_PATH);
  }
  
  // Initialize tables
  createTables();
  
  // Auto-save every 5 seconds when changed
  startAutoSave();
  
  return db;
}

function createTables() {
  db.run(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT NOT NULL,
      website TEXT,
      country TEXT,
      company_type TEXT,
      target_product TEXT,
      known_info TEXT,
      source_url TEXT,
      contact_name TEXT,
      contact_email TEXT,
      lead_score INTEGER DEFAULT 0,
      lead_grade TEXT DEFAULT 'C',
      lead_status TEXT DEFAULT 'New',
      next_action TEXT,
      next_followup_date TEXT,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS lead_analysis (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      company_profile TEXT,
      business_model TEXT,
      company_type_assessment TEXT,
      product_relevance TEXT,
      potential_buyer_fit TEXT,
      verified_evidence TEXT,
      unknown_information TEXT,
      risk_flags TEXT,
      recommended_next_action TEXT,
      score_breakdown TEXT,
      score_reasoning TEXT,
      missing_info TEXT,
      is_mock INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS email_drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      email_type TEXT,
      subject TEXT,
      content TEXT,
      is_saved INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS follow_up_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      action TEXT,
      content TEXT,
      followup_date TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);
  
  // Initialize default settings if not present
  const defaultSettings = {
    'api_base_url': '',
    'api_model': '',
    'api_key': '',
    'product_name': 'RV Hydraulic Leveling System',
    'product_description': 'Professional RV hydraulic leveling system for stable and comfortable camping experience.',
    'target_markets': 'United States,Canada,Australia,United Kingdom,Germany,European Union',
    'target_company_types': 'RV Parts Distributors,RV Parts Importers,RV Manufacturers,Trailer Parts Distributors,RV Component Wholesalers'
  };
  
  for (const [key, value] of Object.entries(defaultSettings)) {
    db.run('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', [key, value]);
  }
  
  console.log('✅ Database tables initialized');
}

function saveDatabase() {
  if (!db) return;
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  } catch (err) {
    console.error('❌ Failed to save database:', err.message);
  }
}

function startAutoSave() {
  if (saveInterval) clearInterval(saveInterval);
  saveInterval = setInterval(saveDatabase, 5000);
}

function closeDatabase() {
  if (saveInterval) {
    clearInterval(saveInterval);
    saveInterval = null;
  }
  saveDatabase();
  if (db) db.close();
}

// Helper: run query and return all rows as objects
function query(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

// Helper: run query and return first row
function queryOne(sql, params = []) {
  const results = query(sql, params);
  return results.length > 0 ? results[0] : null;
}

// Helper: execute statement
function run(sql, params = []) {
  db.run(sql, params);
  return db.exec('SELECT last_insert_rowid() as id')[0].values[0][0];
}

module.exports = {
  initDatabase,
  closeDatabase,
  saveDatabase,
  query,
  queryOne,
  run,
  getDb: () => db
};
