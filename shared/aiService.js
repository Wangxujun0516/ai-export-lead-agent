// AI Service - shared between local and Vercel
const store = require('./store');

function getSettings() {
  return store.getAllSettings();
}

function isMockMode() {
  const s = getSettings();
  return !s.api_key || s.api_key.trim() === '';
}

// ============================================================
// Real AI API calls
// ============================================================

async function callRealAI(systemPrompt, userPrompt) {
  const s = getSettings();
  if (!s.api_base_url || !s.api_key || !s.api_model) {
    throw new Error('AI API not configured');
  }
  
  const response = await fetch(`${s.api_base_url}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${s.api_key}`
    },
    body: JSON.stringify({
      model: s.api_model,
      messages: [
        { role: 'system', content: systemPrompt || 'You are a professional B2B business assistant.' },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' }
    })
  });
  
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI API error (${response.status}): ${errText.substring(0, 200)}`);
  }
  
  const data = await response.json();
  let content = data.choices[0].message.content;
  try {
    content = content.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
    return JSON.parse(content);
  } catch {
    throw new Error('AI response is not valid JSON: ' + content.substring(0, 200));
  }
}

// Mock lead analysis (fallback)
function mockAnalyzeLead(lead) {
  const productName = lead.target_product || getSettings().product_name || 'our product';
  const companyName = lead.company_name || 'Unknown Company';
  const knownInfo = lead.known_info || '';
  
  return {
    company_profile: `${companyName} is a company operating in ${lead.country || 'an unknown market'}. Website: ${lead.website || 'N/A'}.`,
    business_model: `Insufficient verified information. Declared type: ${lead.company_type || 'Unknown'}. Needs verification.`,
    company_type_assessment: `${lead.company_type || 'Unknown'} - preliminary classification only.`,
    product_relevance: `Target: ${productName}. Category-level match confirmed but specific buyer intent unknown.`,
    potential_buyer_fit: `Cannot confirm genuine buyer status. Needs website review and verification.`,
    verified_evidence: knownInfo || 'No verifiable evidence provided.',
    unknown_information: 'Company size, supplier relationships, import history, decision maker contact.',
    risk_flags: 'Low information availability. Website credibility unverified.',
    recommended_next_action: 'Review website → Find contact via LinkedIn → Send research-focused email.',
    score_breakdown: JSON.stringify({
      product_match: { score: 20, max: 30, reason: 'Category match' },
      importer_distributor_evidence: { score: 5, max: 25, reason: 'Insufficient evidence' },
      industry_relevance: { score: 12, max: 20, reason: 'Regional activity assumed' },
      company_information_quality: { score: 8, max: 15, reason: 'Basic info provided' },
      contact_information_availability: { score: 0, max: 10, reason: 'No contact info' }
    }),
    score_reasoning: 'Preliminary score based on limited information.',
    missing_info: 'Contact person / import evidence / product catalog / supplier info',
    is_mock: true
  };
}

// Real AI Lead Analysis
async function realAnalyzeLead(lead) {
  const s = getSettings();
  const productName = lead.target_product || s.product_name || 'our product';
  
  const systemPrompt = `You are an expert B2B foreign trade business research assistant. Be objective and evidence-based. NEVER claim a company is an importer/distributor/buyer without verifiable evidence. Clearly distinguish facts, inferences, and speculations.`;

  const userPrompt = `Analyze this potential B2B lead for exporting:
Company: ${lead.company_name}
Website: ${lead.website || 'N/A'}
Country: ${lead.country || 'Unknown'}
Declared Type: ${lead.company_type || 'Unknown'}
Target Product: ${productName}
Known Info: ${lead.known_info || 'None'}

Return STRICT JSON with these fields:
{
  "company_profile": "2-3 sentences based ONLY on data provided. If website looks like placeholder, note it.",
  "business_model": "Assessment with confidence: CONFIRMED/LIKELY/NEEDS VERIFICATION/UNKNOWN",
  "company_type_assessment": "Is declared company type believable? Why or why not?",
  "product_relevance": "How well does our product fit? Confidence rating.",
  "potential_buyer_fit": "Honest assessment - strongest evidence vs what contradicts",
  "verified_evidence": "ONLY concrete evidence supporting buyer validity",
  "unknown_information": "5-8 critical things to verify",
  "risk_flags": "Red flags, placeholders, concerns",
  "recommended_next_action": "Specific actionable steps in priority order",
  "score_breakdown": {
    "product_match": {"score": 0-30, "max": 30, "reason": "why"},
    "importer_distributor_evidence": {"score": 0-25, "max": 25, "reason": "why"},
    "industry_relevance": {"score": 0-20, "max": 20, "reason": "why"},
    "company_information_quality": {"score": 0-15, "max": 15, "reason": "why"},
    "contact_information_availability": {"score": 0-10, "max": 10, "reason": "why"}
  },
  "score_reasoning": "2-3 sentence explanation",
  "missing_info": "Critical missing info to verify"
}`;

  const result = await callRealAI(systemPrompt, userPrompt);
  const sb = result.score_breakdown || {
    product_match: { score: 15, max: 30, reason: 'Default' },
    importer_distributor_evidence: { score: 5, max: 25, reason: 'Insufficient' },
    industry_relevance: { score: 10, max: 20, reason: 'Default' },
    company_information_quality: { score: 5, max: 15, reason: 'Limited' },
    contact_information_availability: { score: 0, max: 10, reason: 'None' }
  };
  
  return {
    company_profile: result.company_profile || '',
    business_model: result.business_model || '',
    company_type_assessment: result.company_type_assessment || '',
    product_relevance: result.product_relevance || '',
    potential_buyer_fit: result.potential_buyer_fit || '',
    verified_evidence: result.verified_evidence || '',
    unknown_information: result.unknown_information || '',
    risk_flags: result.risk_flags || '',
    recommended_next_action: result.recommended_next_action || '',
    score_breakdown: JSON.stringify(sb),
    score_reasoning: result.score_reasoning || '',
    missing_info: result.missing_info || '',
    is_mock: false
  };
}

// Mock email generator
function mockGenerateEmails(lead) {
  const s = getSettings();
  const productName = lead.target_product || s.product_name || 'our product';
  const companyName = lead.company_name;
  const contactName = lead.contact_name || 'Sir/Madam';
  
  return {
    first_contact: {
      email_type: 'first_contact',
      subject: `Inquiry Regarding ${productName} - ${companyName}`,
      content: `Dear ${contactName},\n\nHope this finds you well.\n\nMy name is [Your Name] from [Your Company]. We specialize in manufacturing ${productName} and are exploring new markets.\n\nBefore sharing more details, could you kindly let me know if this is a product category your company handles?\n\nBest regards,\n[Your Name]`
    },
    follow_up_1: {
      email_type: 'follow_up_1',
      subject: `Following Up - ${productName}`,
      content: `Dear ${contactName},\n\nI hope this message finds you well. Following up on my previous email.\n\nI understand you may be busy. Let me know if you'd like more information.\n\nBest regards,\n[Your Name]`
    },
    follow_up_2: {
      email_type: 'follow_up_2',
      subject: `Final Check-in - ${productName}`,
      content: `Dear ${contactName},\n\nThis is my final follow-up regarding ${productName}. I completely respect your time.\n\nIf circumstances change in the future, please don't hesitate to reach out.\n\nBest regards,\n[Your Name]`
    },
    is_mock: true
  };
}

// Real AI Email Generation
async function realGenerateEmails(lead, analysis) {
  const s = getSettings();
  const productName = lead.target_product || s.product_name || 'our product';
  const contactName = lead.contact_name || 'Sir/Madam';
  const companyName = lead.company_name;
  const country = lead.country || '';
  
  const safeStr = (v) => {
    if (!v) return '';
    if (typeof v === 'string') return v.substring(0, 200);
    if (Array.isArray(v)) return v.join(' ').substring(0, 200);
    return String(v).substring(0, 200);
  };
  const analysisSummary = analysis
    ? `Key insights: ${safeStr(analysis.potential_buyer_fit)}\nRisk: ${safeStr(analysis.risk_flags)}\nNext steps: ${safeStr(analysis.recommended_next_action)}`
    : '';

  const systemPrompt = `You are a senior B2B international sales email writer for a Chinese export manufacturer. Write natural, professional, low-pressure English outreach emails. NEVER fabricate partnerships, client names, or product claims.`;

  const userPrompt = `Write 3 professional B2B emails as strict JSON:\n\nPRODUCT: ${productName}\nTARGET COMPANY: ${companyName}\nTARGET MARKET: ${country}\nCONTACT: ${contactName}\nANALYSIS: ${analysisSummary}\n\n{
  "first_contact": {
    "email_type": "first_contact",
    "subject": "Concise 6-8 word subject",
    "content": "150-250 word professional outreach. Greeting → Reason → Value → Soft question → Low-pressure CTA. Use [Your Name], [Your Company] as placeholders."
  },
  "follow_up_1": {
    "email_type": "follow_up_1",
    "subject": "Reference previous, gentle follow-up",
    "content": "100-180 words. Acknowledge they're busy. Summarize value. Offer alternatives. Professional."
  },
  "follow_up_2": {
    "email_type": "follow_up_2",
    "subject": "Final respectful check-in",
    "content": "80-150 words. Final reach-out. Respectful. Offer to keep in touch for future."
  }
}`;

  const result = await callRealAI(systemPrompt, userPrompt);
  return {
    first_contact: result.first_contact || { email_type: 'first_contact', subject: '', content: '' },
    follow_up_1: result.follow_up_1 || { email_type: 'follow_up_1', subject: '', content: '' },
    follow_up_2: result.follow_up_2 || { email_type: 'follow_up_2', subject: '', content: '' },
    is_mock: false
  };
}

// Score calculation
function calculateScore(lead) {
  let score = 0;
  if (lead.target_product && lead.target_product.trim()) score += 25;
  else score += 10;
  
  const knownInfo = (lead.known_info || '').toLowerCase();
  const companyType = (lead.company_type || '').toLowerCase();
  const importKw = ['import', 'distributor', 'wholesale', 'manufacturer', 'dealer'];
  let importEv = 0;
  for (const kw of importKw) {
    if (knownInfo.includes(kw) || companyType.includes(kw)) importEv += 5;
  }
  score += Math.min(importEv, 25);
  
  score += 12;
  
  let infoQ = 3;
  if (lead.website) infoQ += 3;
  if (lead.country) infoQ += 2;
  if (lead.known_info) infoQ += 4;
  if (lead.source_url) infoQ += 3;
  score += Math.min(infoQ, 15);
  
  let contactScore = 0;
  if (lead.contact_name) contactScore += 4;
  if (lead.contact_email) contactScore += 6;
  score += contactScore;
  
  score = Math.min(Math.max(score, 0), 100);
  const grade = score >= 80 ? 'A' : score >= 60 ? 'B' : 'C';
  return { score, grade };
}

module.exports = {
  getSettings, isMockMode,
  mockAnalyzeLead, realAnalyzeLead,
  mockGenerateEmails, realGenerateEmails,
  calculateScore
};
