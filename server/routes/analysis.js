// Analysis Routes
const express = require('express');
const router = express.Router();
const db = require('../db');
const aiService = require('../services/aiService');

// Run analysis on a lead
router.post('/:leadId', async (req, res) => {
  try {
    const lead = db.queryOne('SELECT * FROM leads WHERE id = ?', [req.params.leadId]);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    
    let analysis;
    let isMock = true;
    
    if (!aiService.isMockMode()) {
      try {
        analysis = await aiService.realAnalyzeLead(lead);
        isMock = false;
      } catch (err) {
        console.log('Real AI analysis failed, falling back to Mock:', err.message);
        analysis = aiService.mockAnalyzeLead(lead);
      }
    } else {
      analysis = aiService.mockAnalyzeLead(lead);
    }
    
    // Save analysis to database
    const id = db.run(
      `INSERT INTO lead_analysis (lead_id, company_profile, business_model, company_type_assessment, product_relevance, 
       potential_buyer_fit, verified_evidence, unknown_information, risk_flags, recommended_next_action, 
       score_breakdown, score_reasoning, missing_info, is_mock) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        lead.id, analysis.company_profile, analysis.business_model, analysis.company_type_assessment,
        analysis.product_relevance, analysis.potential_buyer_fit, analysis.verified_evidence,
        analysis.unknown_information, analysis.risk_flags, analysis.recommended_next_action,
        analysis.score_breakdown, analysis.score_reasoning, analysis.missing_info, analysis.is_mock ? 1 : 0
      ]
    );
    
    const savedAnalysis = db.queryOne('SELECT * FROM lead_analysis WHERE id = ?', [id]);
    
    // Also recalculate lead score from analysis
    if (!isMock && analysis.score_breakdown) {
      try {
        const sb = JSON.parse(analysis.score_breakdown);
        const total = Object.values(sb).reduce((sum, d) => sum + (d.score || 0), 0);
        const score = Math.min(Math.max(total, 0), 100);
        const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : 'C';
        db.run('UPDATE leads SET lead_score = ?, lead_grade = ?, updated_at = datetime("now") WHERE id = ?', [score, grade, lead.id]);
      } catch (e) {}
    }
    
    // Update lead status
    db.run('UPDATE leads SET lead_status = "Researching", updated_at = datetime("now") WHERE id = ?', [lead.id]);
    
    res.json({ 
      success: true, 
      data: savedAnalysis,
      mode: isMock ? 'Mock' : 'Real AI'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get analysis history for a lead
router.get('/:leadId', (req, res) => {
  try {
    const analyses = db.query('SELECT * FROM lead_analysis WHERE lead_id = ? ORDER BY id DESC', [req.params.leadId]);
    res.json({ success: true, data: analyses });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
