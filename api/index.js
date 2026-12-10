// AI Export Lead Agent - Vercel Serverless API
const express = require('express');
const cors = require('cors');
const serverless = require('serverless-http');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');

const store = require('../shared/store');
const ai = require('../shared/aiService');

// Initialize stores
store.initDefaultSettings();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ============================================================
// Root
// ============================================================
app.get('/api', (req, res) => {
  res.json({
    name: 'AI Export Lead Agent API',
    version: '1.0.0',
    vercel: true,
    mock_mode: ai.isMockMode(),
    endpoints: {
      leads: '/api/leads',
      analysis: '/api/analysis',
      email: '/api/email',
      settings: '/api/settings',
      stats: '/api/settings/stats/overview'
    }
  });
});

// ============================================================
// Settings
// ============================================================
app.get('/api/settings', (req, res) => {
  try {
    const s = store.getAllSettings();
    const masked = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === 'api_key' && v && v.length > 0) {
        masked[k] = v.substring(0, 4) + '****';
        masked.api_key_configured = true;
      } else if (k === 'api_key') {
        masked.api_key_configured = false;
      } else {
        masked[k] = v;
      }
    }
    masked.is_mock_mode = ai.isMockMode();
    res.json({ success: true, data: masked });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/settings', (req, res) => {
  try {
    const allowed = ['api_base_url', 'api_model', 'api_key', 'product_name', 'product_description', 'target_markets', 'target_company_types'];
    for (const [k, v] of Object.entries(req.body)) {
      if (!allowed.includes(k)) continue;
      if (k === 'api_key') {
        if (typeof v === 'string' && !v.includes('****') && v.trim()) {
          store.updateSetting(k, v.trim());
        }
        continue;
      }
      store.updateSetting(k, String(v));
    }
    res.json({ success: true, message: 'Settings updated' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/settings/stats/overview', (req, res) => {
  try {
    const all = store.findAll('leads');
    const total = all.length;
    const gradeA = all.filter(l => l.lead_grade === 'A').length;
    const gradeB = all.filter(l => l.lead_grade === 'B').length;
    const gradeC = all.filter(l => l.lead_grade === 'C').length;
    const contacted = all.filter(l => ['Contacted','Replied','Quoted','Negotiating','Won'].includes(l.lead_status)).length;
    const replied = all.filter(l => ['Replied','Quoted','Negotiating','Won'].includes(l.lead_status)).length;
    const won = all.filter(l => l.lead_status === 'Won').length;
    const lost = all.filter(l => l.lead_status === 'Lost').length;
    const pendingFU = all.filter(l => l.next_followup_date && l.next_followup_date !== '' && ['New','Researching','Qualified'].includes(l.lead_status)).length;
    
    const countryDist = {};
    all.forEach(l => { if (l.country) countryDist[l.country] = (countryDist[l.country] || 0) + 1; });
    const statusDist = {};
    all.forEach(l => { statusDist[l.lead_status] = (statusDist[l.lead_status] || 0) + 1; });
    
    const recent = [...all].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 5);
    
    res.json({
      success: true,
      data: {
        total_leads: total, grade_a: gradeA, grade_b: gradeB, grade_c: gradeC,
        pending_followups: pendingFU, contacted_leads: contacted, replied_leads: replied,
        won, lost,
        recent_leads: recent,
        country_distribution: Object.entries(countryDist).map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count).slice(0, 10),
        status_distribution: Object.entries(statusDist).map(([status, count]) => ({ status, count }))
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// Leads CRUD
// ============================================================
app.get('/api/leads', (req, res) => {
  try {
    const { search, country, grade, status, page = 1, per_page = 20 } = req.query;
    let all = store.findAll('leads');
    
    if (search) {
      const s = String(search).toLowerCase();
      all = all.filter(l => 
        (l.company_name || '').toLowerCase().includes(s) ||
        (l.website || '').toLowerCase().includes(s) ||
        (l.contact_name || '').toLowerCase().includes(s) ||
        (l.contact_email || '').toLowerCase().includes(s) ||
        (l.notes || '').toLowerCase().includes(s)
      );
    }
    if (country) all = all.filter(l => l.country === country);
    if (grade) all = all.filter(l => l.lead_grade === grade);
    if (status) all = all.filter(l => l.lead_status === status);
    
    const total = all.length;
    all.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    const pageNum = parseInt(page);
    const perPage = parseInt(per_page);
    const pageItems = all.slice((pageNum - 1) * perPage, pageNum * perPage);
    
    res.json({ success: true, data: pageItems, total, page: pageNum, per_page: perPage });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/leads/:id', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const lead = store.findOne('leads', l => l.id === id);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    const analysis = store.findAll('lead_analysis', a => a.lead_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const emails = store.findAll('email_drafts', e => e.lead_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const followups = store.findAll('follow_up_records', f => f.lead_id === id).sort((a, b) => (b.followup_date || '').localeCompare(a.followup_date || ''));
    res.json({ success: true, data: { ...lead, analysis, emails, followups } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/leads', (req, res) => {
  try {
    const { company_name, website = '', country = '', company_type = '', target_product = '', known_info = '', source_url = '', contact_name = '', contact_email = '', notes = '' } = req.body;
    if (!company_name) return res.status(400).json({ success: false, error: 'Company name required' });
    
    const dup = store.findOne('leads', l => l.company_name === company_name || (website && website !== '' && l.website === website));
    if (dup) return res.status(409).json({ success: false, error: 'Duplicate lead', existing: dup });
    
    const { score, grade } = ai.calculateScore({ company_name, website, country, company_type, target_product, known_info, contact_name, contact_email });
    const id = store.insert('leads', {
      company_name, website, country, company_type, target_product,
      known_info, source_url, contact_name, contact_email, notes,
      lead_score: score, lead_grade: grade, lead_status: 'New'
    });
    
    const lead = store.findOne('leads', l => l.id === id);
    res.json({ success: true, data: lead });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/leads/:id', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const lead = store.findOne('leads', l => l.id === id);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    
    const allowed = ['company_name', 'website', 'country', 'company_type', 'target_product', 'known_info', 'source_url', 'contact_name', 'contact_email', 'lead_status', 'lead_score', 'lead_grade', 'notes', 'next_action', 'next_followup_date'];
    const updates = {};
    for (const [k, v] of Object.entries(req.body)) {
      if (allowed.includes(k)) updates[k] = v === undefined ? null : v;
    }
    
    if (!updates.lead_score) {
      const merged = { ...lead, ...updates };
      const { score, grade } = ai.calculateScore(merged);
      updates.lead_score = score;
      updates.lead_grade = grade;
    }
    
    store.update('leads', id, updates);
    const updated = store.findOne('leads', l => l.id === id);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/leads/:id', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    store.clear('lead_analysis');
    store.clear('email_drafts');
    store.clear('follow_up_records');
    // Actually delete related
    store['lead_analysis'] = store['lead_analysis'].filter(r => r.lead_id !== id);
    store['email_drafts'] = store['email_drafts'].filter(r => r.lead_id !== id);
    store['follow_up_records'] = store['follow_up_records'].filter(r => r.lead_id !== id);
    store.remove('leads', id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Recalculate score
app.post('/api/leads/:id/recalculate-score', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const lead = store.findOne('leads', l => l.id === id);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    const { score, grade } = ai.calculateScore(lead);
    store.update('leads', id, { lead_score: score, lead_grade: grade });
    const updated = store.findOne('leads', l => l.id === id);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// CSV Import
app.post('/api/leads/import/csv', (req, res) => {
  try {
    const { csv_content } = req.body;
    if (!csv_content) return res.status(400).json({ success: false, error: 'CSV content required' });
    const records = parse(csv_content, { columns: true, skip_empty_lines: true, trim: true });
    const results = { total: records.length, imported: 0, duplicates: 0, errors: [] };
    
    for (const record of records) {
      const companyName = record.company_name || record.CompanyName || record['Company Name'];
      if (!companyName) { results.errors.push('Row missing company_name'); continue; }
      const website = record.website || record.Website || '';
      const dup = store.findOne('leads', l => l.company_name === companyName || (website && website !== '' && l.website === website));
      if (dup) { results.duplicates++; continue; }
      
      const { score, grade } = ai.calculateScore(record);
      store.insert('leads', {
        company_name: companyName, website,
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
    res.json({ success: true, data: results });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// CSV Export
app.get('/api/leads/export/csv', (req, res) => {
  try {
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
    const csv = stringify(data, { header: true });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=leads_export.csv');
    res.send('\ufeff' + csv);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Follow-ups
app.post('/api/leads/:id/followup', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { action, content = '' } = req.body;
    if (!action) return res.status(400).json({ success: false, error: 'Action required' });
    const fuId = store.insert('follow_up_records', { lead_id: id, action, content, followup_date: new Date().toISOString() });
    
    let newStatus = null;
    const lower = action.toLowerCase();
    if (lower.includes('contacted')) newStatus = 'Contacted';
    if (lower.includes('replied')) newStatus = 'Replied';
    if (lower.includes('quoted')) newStatus = 'Quoted';
    if (lower.includes('won')) newStatus = 'Won';
    if (lower.includes('lost')) newStatus = 'Lost';
    if (newStatus) store.update('leads', id, { lead_status: newStatus });
    
    const rec = store.findOne('follow_up_records', f => f.id === fuId);
    res.json({ success: true, data: rec });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// Analysis
// ============================================================
app.post('/api/analysis/:leadId', async (req, res) => {
  try {
    const leadId = parseInt(req.params.leadId);
    const lead = store.findOne('leads', l => l.id === leadId);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    
    let analysis;
    let isMock = true;
    
    if (!ai.isMockMode()) {
      try {
        analysis = await ai.realAnalyzeLead(lead);
        isMock = false;
      } catch (err) {
        console.log('Real AI failed, falling back to Mock:', err.message);
        analysis = ai.mockAnalyzeLead(lead);
      }
    } else {
      analysis = ai.mockAnalyzeLead(lead);
    }
    
    const id = store.insert('lead_analysis', { lead_id: leadId, ...analysis, is_mock: analysis.is_mock ? 1 : 0 });
    
    // Recalc lead score from analysis
    if (!isMock && analysis.score_breakdown) {
      try {
        const sb = JSON.parse(analysis.score_breakdown);
        const total = Object.values(sb).reduce((s, d) => s + (d.score || 0), 0);
        const score = Math.min(Math.max(total, 0), 100);
        const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : 'C';
        store.update('leads', leadId, { lead_score: score, lead_grade: grade, lead_status: 'Researching' });
      } catch {}
    } else {
      store.update('leads', leadId, { lead_status: 'Researching' });
    }
    
    const saved = store.findOne('lead_analysis', a => a.id === id);
    res.json({ success: true, data: saved, mode: isMock ? 'Mock' : 'Real AI' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/analysis/:leadId', (req, res) => {
  try {
    const id = parseInt(req.params.leadId);
    const analyses = store.findAll('lead_analysis', a => a.lead_id === id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    res.json({ success: true, data: analyses });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================
// Email
// ============================================================
app.post('/api/email/generate/:leadId', async (req, res) => {
  try {
    const leadId = parseInt(req.params.leadId);
    const lead = store.findOne('leads', l => l.id === leadId);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    
    const analysis = store.findAll('lead_analysis', a => a.lead_id === leadId).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];
    
    let emails;
    let isMock = true;
    
    if (!ai.isMockMode()) {
      try {
        // Convert store analysis (flat) to proper object for email generation
        const analysisObj = analysis ? {
          potential_buyer_fit: analysis.potential_buyer_fit,
          risk_flags: analysis.risk_flags,
          recommended_next_action: analysis.recommended_next_action
        } : null;
        emails = await ai.realGenerateEmails(lead, analysisObj);
        isMock = false;
      } catch (err) {
        console.log('Real AI email failed, falling back:', err.message);
        emails = ai.mockGenerateEmails(lead);
      }
    } else {
      emails = ai.mockGenerateEmails(lead);
    }
    
    res.json({ success: true, data: emails, mode: isMock ? 'Mock' : 'Real AI' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/email/save', (req, res) => {
  try {
    const { lead_id, email_type, subject, content } = req.body;
    if (!lead_id || !email_type || !subject || !content) return res.status(400).json({ success: false, error: 'Missing fields' });
    const id = store.insert('email_drafts', { lead_id, email_type, subject, content, is_saved: 1 });
    store.update('leads', lead_id, { email_subject: subject, email_content: content });
    const draft = store.findOne('email_drafts', d => d.id === id);
    res.json({ success: true, data: draft });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/email/:leadId', (req, res) => {
  try {
    const id = parseInt(req.params.leadId);
    const drafts = store.findAll('email_drafts', d => d.lead_id === id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    res.json({ success: true, data: drafts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Generic error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ success: false, error: err.message });
});

// Export both the raw Express app (for local dev) and the Serverless handler (for Vercel)
module.exports = serverless(app);
module.exports.app = app;
