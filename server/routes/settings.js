// Settings Routes
const express = require('express');
const router = express.Router();
const db = require('../db');
const aiService = require('../services/aiService');

// Get all settings (excluding API key)
router.get('/', (req, res) => {
  try {
    const rows = db.query('SELECT key, value FROM app_settings');
    const settings = {};
    rows.forEach(r => {
      // Don't return full API key for security
      if (r.key === 'api_key' && r.value && r.value.length > 0) {
        settings[r.key] = r.value.substring(0, 4) + '****';
        settings.api_key_configured = true;
      } else if (r.key === 'api_key') {
        settings.api_key_configured = false;
      } else {
        settings[r.key] = r.value;
      }
    });
    
    settings.is_mock_mode = aiService.isMockMode();
    
    res.json({ success: true, data: settings });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update settings
router.put('/', (req, res) => {
  try {
    const allowedKeys = [
      'api_base_url', 'api_model', 'api_key',
      'product_name', 'product_description',
      'target_markets', 'target_company_types'
    ];
    
    const updates = req.body;
    
    for (const [key, value] of Object.entries(updates)) {
      if (!allowedKeys.includes(key)) {
        continue; // Skip unauthorized keys
      }
      
      // Only update API key if it's not the masked version
      if (key === 'api_key') {
        if (value && !value.includes('****')) {
          db.run('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [key, value]);
        }
        continue;
      }
      
      db.run('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [key, value]);
    }
    
    res.json({ success: true, message: 'Settings updated' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Dashboard statistics
router.get('/stats/overview', (req, res) => {
  try {
    const totalLeads = db.queryOne('SELECT COUNT(*) as count FROM leads').count;
    const gradeA = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_grade = 'A'").count;
    const gradeB = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_grade = 'B'").count;
    const gradeC = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_grade = 'C'").count;
    const pendingFollowups = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE next_followup_date IS NOT NULL AND next_followup_date != '' AND next_followup_date <= date('now') AND lead_status NOT IN ('Won', 'Lost')").count;
    const contacted = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_status IN ('Contacted', 'Replied', 'Quoted', 'Negotiating', 'Won')").count;
    const replied = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_status IN ('Replied', 'Quoted', 'Negotiating', 'Won')").count;
    const won = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_status = 'Won'").count;
    const lost = db.queryOne("SELECT COUNT(*) as count FROM leads WHERE lead_status = 'Lost'").count;
    
    // Recent leads
    const recentLeads = db.query('SELECT * FROM leads ORDER BY created_at DESC LIMIT 5');
    
    // Country distribution
    const countryDist = db.query('SELECT country, COUNT(*) as count FROM leads WHERE country IS NOT NULL AND country != "" GROUP BY country ORDER BY count DESC LIMIT 10');
    
    // Status distribution
    const statusDist = db.query('SELECT lead_status as status, COUNT(*) as count FROM leads GROUP BY lead_status');
    
    res.json({
      success: true,
      data: {
        total_leads: totalLeads,
        grade_a: gradeA,
        grade_b: gradeB,
        grade_c: gradeC,
        pending_followups: pendingFollowups,
        contacted_leads: contacted,
        replied_leads: replied,
        won: won,
        lost: lost,
        recent_leads: recentLeads,
        country_distribution: countryDist,
        status_distribution: statusDist
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
