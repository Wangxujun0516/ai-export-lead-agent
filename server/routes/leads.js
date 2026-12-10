// Lead CRUD Routes
const express = require('express');
const router = express.Router();
const db = require('../db');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');

// Get all leads with filters
router.get('/', (req, res) => {
  try {
    const { search, country, grade, status, page = 1, per_page = 20 } = req.query;
    
    let where = [];
    let params = [];
    
    if (search) {
      where.push('(company_name LIKE ? OR website LIKE ? OR notes LIKE ? OR contact_name LIKE ? OR contact_email LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (country) {
      where.push('country = ?');
      params.push(country);
    }
    if (grade) {
      where.push('lead_grade = ?');
      params.push(grade);
    }
    if (status) {
      where.push('lead_status = ?');
      params.push(status);
    }
    
    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    
    const total = db.queryOne(`SELECT COUNT(*) as count FROM leads ${whereClause}`, params).count;
    const leads = db.query(`SELECT * FROM leads ${whereClause} ORDER BY updated_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(per_page), (parseInt(page) - 1) * parseInt(per_page)]);
    
    res.json({ success: true, data: leads, total, page: parseInt(page), per_page: parseInt(per_page) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get single lead
router.get('/:id', (req, res) => {
  try {
    const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [req.params.id]);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    
    const analysis = db.queryOne('SELECT * FROM lead_analysis WHERE lead_id = ? ORDER BY id DESC LIMIT 1', [req.params.id]);
    const emails = db.query('SELECT * FROM email_drafts WHERE lead_id = ? ORDER BY id DESC', [req.params.id]);
    const followups = db.query('SELECT * FROM follow_up_records WHERE lead_id = ? ORDER BY followup_date DESC', [req.params.id]);
    
    res.json({ success: true, data: { ...lead, analysis, emails, followups } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Create new lead
router.post('/', (req, res) => {
  try {
    const { company_name, website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, notes } = req.body;
    
    if (!company_name) {
      return res.status(400).json({ success: false, error: 'Company name is required' });
    }
    
    // Check duplicates
    const existing = db.queryOne('SELECT * FROM leads WHERE company_name = ? OR (website IS NOT NULL AND website != "" AND website = ?)', [company_name, website]);
    if (existing) {
      return res.status(409).json({ success: false, error: 'Duplicate lead detected', existing });
    }
    
    const id = db.run(
      'INSERT INTO leads (company_name, website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [company_name, website || '', country || '', company_type || '', target_product || '', known_info || '', source_url || '', contact_name || '', contact_email || '', notes || '']
    );
    
    // Calculate initial score
    calculateAndUpdateScore(id);
    
    const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [id]);
    res.json({ success: true, data: lead });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update lead
router.put('/:id', (req, res) => {
  try {
    const { company_name, website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, lead_status, lead_score, lead_grade, notes, next_action, next_followup_date } = req.body;
    
    const fields = [];
    const params = [];
    
    if (company_name !== undefined) { fields.push('company_name = ?'); params.push(company_name); }
    if (website !== undefined) { fields.push('website = ?'); params.push(website); }
    if (country !== undefined) { fields.push('country = ?'); params.push(country); }
    if (company_type !== undefined) { fields.push('company_type = ?'); params.push(company_type); }
    if (target_product !== undefined) { fields.push('target_product = ?'); params.push(target_product); }
    if (known_info !== undefined) { fields.push('known_info = ?'); params.push(known_info); }
    if (source_url !== undefined) { fields.push('source_url = ?'); params.push(source_url); }
    if (contact_name !== undefined) { fields.push('contact_name = ?'); params.push(contact_name); }
    if (contact_email !== undefined) { fields.push('contact_email = ?'); params.push(contact_email); }
    if (lead_status !== undefined) { fields.push('lead_status = ?'); params.push(lead_status); }
    if (lead_score !== undefined) { fields.push('lead_score = ?'); params.push(lead_score); }
    if (lead_grade !== undefined) { fields.push('lead_grade = ?'); params.push(lead_grade); }
    if (notes !== undefined) { fields.push('notes = ?'); params.push(notes); }
    if (next_action !== undefined) { fields.push('next_action = ?'); params.push(next_action); }
    if (next_followup_date !== undefined) { fields.push('next_followup_date = ?'); params.push(next_followup_date); }
    
    if (fields.length === 0) {
      return res.status(400).json({ success: false, error: 'No fields to update' });
    }
    
    fields.push('updated_at = datetime("now")');
    params.push(req.params.id);
    
    db.run(`UPDATE leads SET ${fields.join(', ')} WHERE id = ?`, params);
    
    // Recalculate score unless manually overridden
    if (lead_score === undefined) {
      calculateAndUpdateScore(req.params.id);
    }
    
    const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: lead });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete lead
router.delete('/:id', (req, res) => {
  try {
    db.run('DELETE FROM lead_analysis WHERE lead_id = ?', [req.params.id]);
    db.run('DELETE FROM email_drafts WHERE lead_id = ?', [req.params.id]);
    db.run('DELETE FROM follow_up_records WHERE lead_id = ?', [req.params.id]);
    db.run('DELETE FROM leads WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// CSV Import
router.post('/import/csv', (req, res) => {
  try {
    const { csv_content } = req.body;
    if (!csv_content) {
      return res.status(400).json({ success: false, error: 'CSV content is required' });
    }
    
    const records = parse(csv_content, { columns: true, skip_empty_lines: true, trim: true });
    const results = { total: records.length, imported: 0, duplicates: 0, errors: [] };
    
    for (const record of records) {
      try {
        const companyName = record.company_name || record.CompanyName || record['Company Name'];
        if (!companyName) {
          results.errors.push(`Row missing company_name`);
          continue;
        }
        
        // Check duplicates
        const website = record.website || record.Website || '';
        const existing = db.queryOne('SELECT id FROM leads WHERE company_name = ? OR (website != "" AND website = ?)', [companyName, website]);
        if (existing) {
          results.duplicates++;
          continue;
        }
        
        const id = db.run(
          `INSERT INTO leads (company_name, website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, notes) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            companyName,
            website,
            record.country || record.Country || '',
            record.company_type || record.CompanyType || '',
            record.target_product || record.TargetProduct || '',
            record.known_info || record.KnownInfo || '',
            record.source_url || record.SourceURL || '',
            record.contact_name || record.ContactName || '',
            record.contact_email || record.ContactEmail || '',
            record.notes || record.Notes || ''
          ]
        );
        
        calculateAndUpdateScore(id);
        results.imported++;
      } catch (err) {
        results.errors.push(`${record.company_name}: ${err.message}`);
      }
    }
    
    res.json({ success: true, data: results });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// CSV Export
router.get('/export/csv', (req, res) => {
  try {
    const leads = db.query('SELECT * FROM leads ORDER BY created_at DESC');
    
    const data = leads.map(l => ({
      'Lead ID': l.id,
      'Company Name': l.company_name,
      'Website': l.website,
      'Country': l.country,
      'Company Type': l.company_type,
      'Target Product': l.target_product,
      'Contact Name': l.contact_name,
      'Contact Email': l.contact_email,
      'Lead Score': l.lead_score,
      'Lead Grade': l.lead_grade,
      'Lead Status': l.lead_status,
      'Next Action': l.next_action,
      'Next Follow-up Date': l.next_followup_date,
      'Source URL': l.source_url,
      'Notes': l.notes,
      'Created Date': l.created_at,
      'Updated Date': l.updated_at
    }));
    
    const csv = stringify(data, { header: true });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=leads_export.csv');
    res.send('\ufeff' + csv); // BOM for Excel compatibility
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Follow-up records
router.post('/:id/followup', (req, res) => {
  try {
    const { action, content } = req.body;
    if (!action) {
      return res.status(400).json({ success: false, error: 'Action is required' });
    }
    
    const id = db.run(
      'INSERT INTO follow_up_records (lead_id, action, content) VALUES (?, ?, ?)',
      [req.params.id, action, content || '']
    );
    
    // Update lead status if action suggests it
    let newStatus = null;
    if (action.toLowerCase().includes('contacted')) newStatus = 'Contacted';
    if (action.toLowerCase().includes('replied')) newStatus = 'Replied';
    if (action.toLowerCase().includes('quoted')) newStatus = 'Quoted';
    if (action.toLowerCase().includes('won')) newStatus = 'Won';
    if (action.toLowerCase().includes('lost')) newStatus = 'Lost';
    
    if (newStatus) {
      db.run('UPDATE leads SET lead_status = ?, updated_at = datetime("now") WHERE id = ?', [newStatus, req.params.id]);
    }
    
    const record = db.queryOne('SELECT * FROM follow_up_records WHERE id = ?', [id]);
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/:id/followups', (req, res) => {
  try {
    const records = db.query('SELECT * FROM follow_up_records WHERE lead_id = ? ORDER BY followup_date DESC', [req.params.id]);
    res.json({ success: true, data: records });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Score calculation helper
function calculateAndUpdateScore(leadId) {
  const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [leadId]);
  if (!lead) return;
  
  let score = 0;
  
  // Product Match (30 pts)
  if (lead.target_product && lead.target_product.trim()) score += 25;
  else score += 10;
  
  // Importer/Distributor Evidence (25 pts)
  const knownInfo = (lead.known_info || '').toLowerCase();
  const companyType = (lead.company_type || '').toLowerCase();
  const importKeywords = ['import', 'distributor', 'wholesale', 'manufacturer', 'dealer', 'retail'];
  let importEvidence = 0;
  for (const kw of importKeywords) {
    if (knownInfo.includes(kw) || companyType.includes(kw)) importEvidence += 5;
  }
  score += Math.min(importEvidence, 25);
  if (!lead.known_info || lead.known_info.trim()) score += 5;
  
  // Industry Relevance (20 pts)
  score += 12; // Base assumption
  
  // Company Information Quality (15 pts)
  let infoQuality = 3;
  if (lead.website && lead.website.trim()) infoQuality += 3;
  if (lead.country && lead.country.trim()) infoQuality += 2;
  if (lead.known_info && lead.known_info.trim()) infoQuality += 4;
  if (lead.source_url && lead.source_url.trim()) infoQuality += 3;
  score += Math.min(infoQuality, 15);
  
  // Contact Information Availability (10 pts)
  let contactScore = 0;
  if (lead.contact_name && lead.contact_name.trim()) contactScore += 4;
  if (lead.contact_email && lead.contact_email.trim()) contactScore += 6;
  score += contactScore;
  
  score = Math.min(Math.max(score, 0), 100);
  
  let grade = 'C';
  if (score >= 80) grade = 'A';
  else if (score >= 60) grade = 'B';
  
  db.run('UPDATE leads SET lead_score = ?, lead_grade = ?, updated_at = datetime("now") WHERE id = ?', [score, grade, leadId]);
}

// Recalculate score endpoint
router.post('/:id/recalculate-score', (req, res) => {
  try {
    calculateAndUpdateScore(req.params.id);
    const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: lead });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
