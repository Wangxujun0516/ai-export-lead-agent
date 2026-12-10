// Email Routes
const express = require('express');
const router = express.Router();
const db = require('../db');
const aiService = require('../services/aiService');

// Generate emails for a lead
router.post('/generate/:leadId', async (req, res) => {
  try {
    const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [req.params.leadId]);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    
    let emails;
    let isMock = true;
    
    // Get latest analysis if exists
    const analysis = db.queryOne('SELECT * FROM lead_analysis WHERE lead_id = ? ORDER BY id DESC LIMIT 1', [lead.id]);
    
    if (!aiService.isMockMode()) {
      try {
        emails = await aiService.realGenerateEmails(lead, analysis);
        isMock = false;
      } catch (err) {
        console.log('Real AI email generation failed, falling back to Mock:', err.message);
        emails = aiService.mockGenerateEmails(lead, analysis);
      }
    } else {
      emails = aiService.mockGenerateEmails(lead, analysis);
    }
    
    res.json({
      success: true,
      data: emails,
      mode: isMock ? 'Mock' : 'Real AI'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Save email draft
router.post('/save', (req, res) => {
  try {
    const { lead_id, email_type, subject, content } = req.body;
    
    if (!lead_id || !email_type || !subject || !content) {
      return res.status(400).json({ success: false, error: 'Missing required fields' });
    }
    
    const id = db.run(
      'INSERT INTO email_drafts (lead_id, email_type, subject, content, is_saved) VALUES (?, ?, ?, ?, 1)',
      [lead_id, email_type, subject, content]
    );
    
    // Update lead with email info
    db.run('UPDATE leads SET email_subject = ?, email_content = ?, updated_at = datetime("now") WHERE id = ?', [subject, content, lead_id]);
    
    const draft = db.queryOne('SELECT * FROM email_drafts WHERE id = ?', [id]);
    res.json({ success: true, data: draft });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get email drafts for a lead
router.get('/:leadId', (req, res) => {
  try {
    const drafts = db.query('SELECT * FROM email_drafts WHERE lead_id = ? ORDER BY id DESC', [req.params.leadId]);
    res.json({ success: true, data: drafts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
