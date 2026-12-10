// AI Service - supports Mock mode and Real AI mode
const db = require('../db');

function getSettings() {
  const rows = db.query('SELECT key, value FROM app_settings');
  const settings = {};
  rows.forEach(r => { settings[r.key] = r.value; });
  return settings;
}

function isMockMode() {
  const settings = getSettings();
  return !settings.api_key || settings.api_key.trim() === '';
}

// Mock lead analysis
function mockAnalyzeLead(lead) {
  const productName = lead.target_product || getSettings().product_name || 'our product';
  const companyName = lead.company_name || 'Unknown Company';
  const website = lead.website || 'N/A';
  const country = lead.country || 'Unknown';
  const knownInfo = lead.known_info || '';
  const sourceUrl = lead.source_url || 'N/A';
  const companyType = lead.company_type || 'Unknown';
  
  return {
    company_profile: `${companyName} is a company that may operate in ${country}. Based on available information, the company's website is ${website}. No independent verification of company size, annual revenue, or exact business scope is available from the data provided.`,
    business_model: `Insufficient verified information to determine the exact business model. The provided information suggests the company could potentially be involved in distribution, import, or retail within its market. Business model assessment requires verification through company website review, industry directories, or trade records.`,
    company_type_assessment: `Based on available information, the company type assessment is "${companyType}". This classification is preliminary and should be verified through: 1) Review of company website "About" page, 2) Checking industry directories, 3) Looking for import/export records, 4) Verifying company registration documents. No definitive classification can be made without supporting evidence.`,
    product_relevance: `Target product: ${productName}. Product relevance assessment is based on the assumption that a company showing interest in this product category may have related business activities. However, product-category interest alone does not confirm purchasing intent or fit. Relevance level: Medium (based on category match, pending actual business verification).`,
    potential_buyer_fit: `Cannot confirm this is a genuine buyer. The company may be: distributor, importer, wholesaler, manufacturer, or end-user. Buyer fit rating: 5/10 (needs verification). To confirm buyer status: request company's product lines, import volume history, or current supplier information.`,
    verified_evidence: [
      `Source URL provided: ${sourceUrl}`,
      `Known information: ${knownInfo || 'No additional known information provided'}`,
      'No third-party verification sources consulted in this analysis',
      'Website presence needs manual review to confirm business legitimacy'
    ].join('\n'),
    unknown_information: [
      'Company size (number of employees, annual revenue)',
      'Exact business model and primary revenue streams',
      'Current product lines and supplier relationships',
      'Import/export history and volume',
      'Decision maker contact information',
      'Current sourcing strategy and timeline',
      'Specific product specifications needed',
      'Order quantity requirements'
    ].join('\n'),
    risk_flags: [
      '⚠️ Low information availability - analysis based on minimal inputs',
      '⚠️ No verified import/distributor evidence',
      '⚠️ Website credibility not independently verified',
      '⚠️ Industry-specific regulations in target market may apply',
      '⚠️ Contact information not confirmed'
    ].join('\n'),
    recommended_next_action: [
      '1. Visit the company website and thoroughly review their product catalog and "About" section',
      '2. Search for the company on LinkedIn to identify key decision makers',
      '3. Check if the company has a public email or contact form on their website',
      '4. Look for import/export records or trade data mentioning this company',
      '5. Send an initial research-focused email to confirm their business model and product interests',
      '6. Update CRM with any verified information gathered'
    ].join('\n'),
    score_breakdown: JSON.stringify({
      product_match: { score: 25, max: 30, reason: 'Category level match confirmed but product-specific requirements unknown' },
      importer_distributor_evidence: { score: 5, max: 25, reason: 'No verified import/distributor documentation found' },
      industry_relevance: { score: 15, max: 20, reason: 'Company likely operates in relevant industry regionally' },
      company_information_quality: { score: 8, max: 15, reason: 'Basic information provided but lacks depth and verification' },
      contact_information_availability: { score: 3, max: 10, reason: 'No specific contact person or email provided' }
    }),
    score_reasoning: 'This is a preliminary score based on limited available information. The score reflects potential interest level rather than confirmed buying intent. Factors reducing score include: lack of verified importer evidence, limited company details, and no contact information. Factors supporting score: category-level product relevance and geographical activity.',
    missing_info: [
      'Verified importer/distributor license or trade record',
      'Specific contact person with purchasing authority',
      'Company product catalog showing relevant categories',
      'Past import volume or order history',
      'Current supplier information'
    ].join('\n'),
    is_mock: true
  };
}

// Mock email generator
function mockGenerateEmails(lead, analysis) {
  const settings = getSettings();
  const productName = lead.target_product || settings.product_name || 'our product';
  const companyName = lead.company_name || 'your company';
  const website = lead.website || '';
  
  const firstContact = {
    email_type: 'first_contact',
    subject: `Inquiry Regarding ${productName} - Potential Supply for ${companyName}`,
    content: `Dear ${lead.contact_name || 'Sir/Madam'},

Hope this email finds you well.

My name is [Your Name] from [Your Company]. I am reaching out after reviewing information about ${companyName}${website ? ' (' + website + ')' : ''} and noting potential synergy between your business and our specialty products.

We specialize in manufacturing and supplying ${productName}. With over [X] years of experience in this field, we have established a reputation for reliability, quality, and responsive after-sales support.

Before I proceed with any detailed product information, I would like to respectfully ask:

1. Is this a product category that ${companyName} currently handles or would consider adding to your portfolio?
2. Do you work directly with overseas manufacturers for this type of product?
3. Would it be helpful if I send you more specific product information for your review?

Please feel free to reply at your convenience - even a brief confirmation of whether this is relevant to your business would be greatly appreciated.

Looking forward to hearing from you.

Best regards,
[Your Name]
[Your Company]
[Your Contact Information]`
  };
  
  const followUp1 = {
    email_type: 'follow_up_1',
    subject: `Following Up - ${productName} Inquiry`,
    content: `Dear ${lead.contact_name || 'Sir/Madam'},

I hope this message finds you well.

I sent an email a few days ago regarding ${productName} and potential supply opportunities for ${companyName}. I understand you may be busy, so I wanted to briefly follow up.

To make this more specific and save your time, here is a quick overview of what we offer:

• ${productName} with [key feature 1]
• Suitable for [target application]
• Competitive pricing based on volume
• Export experience to North America, Europe, and Australia
• Full technical documentation and after-sales support

If this aligns with what ${companyName} looks for in suppliers, I would be happy to send our detailed product catalog and specifications. If not, I sincerely apologize for the interruption and wish you a good day.

Would you prefer I:
A) Send detailed product information now
B) Wait for a more convenient time
C) This is not relevant to your current business needs

Thank you for your consideration.

Best regards,
[Your Name]
[Your Company]`
  };
  
  const followUp2 = {
    email_type: 'follow_up_2',
    subject: `Final Follow Up - ${productName} from ${companyName}`,
    content: `Dear ${lead.contact_name || 'Sir/Madam'},

I hope you are doing well.

This is my final follow-up regarding ${productName}. I have reached out twice previously, and I want to respect your time while ensuring our product doesn't miss an opportunity that could benefit ${companyName}.

I will not contact you again regarding this topic unless I hear from you. However, if you or a colleague is interested in exploring reliable overseas suppliers for ${productName} in the future, we would welcome the opportunity to discuss how we might work together.

Our value proposition is straightforward:
• Direct manufacturer pricing
• Consistent quality control
• Flexible MOQ options
• Experience exporting to your target markets
• Responsive communication during and after the sale

If you'd like to connect, you can simply reply to this email. Otherwise, I sincerely apologize for any inconvenience and wish you continued success with your business.

Best regards,
[Your Name]
[Your Company]
[Your Contact Information]`
  };
  
  return {
    first_contact: firstContact,
    follow_up_1: followUp1,
    follow_up_2: followUp2,
    is_mock: true
  };
}

// ============================================================
// Real AI API calls
// ============================================================

async function callRealAI(systemPrompt, userPrompt) {
  const settings = getSettings();
  
  if (!settings.api_base_url || !settings.api_key || !settings.api_model) {
    throw new Error('AI API not configured');
  }
  
  const response = await fetch(`${settings.api_base_url}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${settings.api_key}`
    },
    body: JSON.stringify({
      model: settings.api_model,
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
  
  // Try to parse JSON
  try {
    // Clean up if wrapped in markdown code blocks
    content = content.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
    return JSON.parse(content);
  } catch {
    // Return raw text wrapped in error
    throw new Error('AI response is not valid JSON: ' + content.substring(0, 200));
  }
}

async function callRealAIText(systemPrompt, userPrompt) {
  const settings = getSettings();
  
  if (!settings.api_base_url || !settings.api_key || !settings.api_model) {
    throw new Error('AI API not configured');
  }
  
  const response = await fetch(`${settings.api_base_url}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${settings.api_key}`
    },
    body: JSON.stringify({
      model: settings.api_model,
      messages: [
        { role: 'system', content: systemPrompt || 'You are a professional B2B business assistant.' },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.8
    })
  });
  
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI API error (${response.status}): ${errText.substring(0, 200)}`);
  }
  
  const data = await response.json();
  return data.choices[0].message.content;
}

// Real AI Lead Analysis
async function realAnalyzeLead(lead) {
  const settings = getSettings();
  const productName = lead.target_product || settings.product_name || 'our product';
  const productDesc = settings.product_description || '';
  const targetMarkets = settings.target_markets || '';
  const targetCompanyTypes = settings.target_company_types || '';
  
  const systemPrompt = `You are an expert B2B foreign trade business research assistant with deep expertise in finding and qualifying overseas buyers. You must be objective and evidence-based. NEVER claim a company is an importer, distributor, or genuine buyer unless you have verifiable evidence from the input data. Differentiate clearly between: (1) facts provided by the user, (2) inferences with supporting hints, (3) speculation requiring verification.`;

  const userPrompt = `Perform a comprehensive buyer analysis for this potential B2B lead:

COMPANY DATA:
- Company Name: ${lead.company_name}
- Website: ${lead.website || 'Not provided'}
- Country: ${lead.country || 'Unknown'}
- Declared Company Type: ${lead.company_type || 'Not specified'}
- Target Product: ${productName}
- Product Description: ${productDesc || 'N/A'}
- Target Markets We Serve: ${targetMarkets}
- Target Customer Types: ${targetCompanyTypes}
- Known Information: ${lead.known_info || 'None provided'}
- Source URL: ${lead.source_url || 'Not provided'}
- Contact Name: ${lead.contact_name || 'Not provided'}
- Contact Email: ${lead.contact_email || 'Not provided'}

Return a STRICT JSON object with ALL these fields (no markdown, no extra text):

{
  "company_profile": "2-3 sentences about this company based ONLY on provided data. If website looks like placeholder/test, note this explicitly.",
  "business_model": "Assessment of likely business model with confidence level. Label: CONFIRMED / LIKELY / NEEDS VERIFICATION / UNKNOWN",
  "company_type_assessment": "Is the declared company type believable? Why or why not?",
  "product_relevance": "How well does our ${productName} fit their potential needs? Provide confidence rating.",
  "potential_buyer_fit": "Honest assessment: what's the strongest evidence this could be a genuine buyer? What contradicts it?",
  "verified_evidence": "List ONLY concrete evidence points that support this being a valid buyer. If data is insufficient, state that clearly.",
  "unknown_information": "List 5-8 critical things we still need to verify",
  "risk_flags": "List any red flags, placeholders, or concerns about data quality",
  "recommended_next_action": "Specific, actionable steps in priority order (visit website, find contact, verify business type, etc.)",
  "score_breakdown": {
    "product_match": {"score": number 0-30, "max": 30, "reason": "why"},
    "importer_distributor_evidence": {"score": number 0-25, "max": 25, "reason": "why"},
    "industry_relevance": {"score": number 0-20, "max": 20, "reason": "why"},
    "company_information_quality": {"score": number 0-15, "max": 15, "reason": "why"},
    "contact_information_availability": {"score": number 0-10, "max": 10, "reason": "why"}
  },
  "score_reasoning": "2-3 sentence explanation of why this score reflects genuine buying interest vs preliminary assessment",
  "missing_info": "Bullet-list string of critical missing information to verify"
}`;

  const result = await callRealAI(systemPrompt, userPrompt);
  
  // Validate and normalize
  const scoreBreakdown = result.score_breakdown || {
    product_match: { score: 25, max: 30, reason: 'Default' },
    importer_distributor_evidence: { score: 5, max: 25, reason: 'Insufficient data' },
    industry_relevance: { score: 12, max: 20, reason: 'Default' },
    company_information_quality: { score: 5, max: 15, reason: 'Limited data' },
    contact_information_availability: { score: 0, max: 10, reason: 'No contact' }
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
    score_breakdown: JSON.stringify(scoreBreakdown),
    score_reasoning: result.score_reasoning || '',
    missing_info: result.missing_info || '',
    is_mock: false
  };
}

// Real AI Email Generation
async function realGenerateEmails(lead, analysis) {
  const settings = getSettings();
  const productName = lead.target_product || settings.product_name || 'our product';
  const productDesc = settings.product_description || '';
  const companyName = lead.company_name;
  const website = lead.website || '';
  const contactName = lead.contact_name || 'Sir/Madam';
  const country = lead.country || 'the region';
  
  const safeStr = (val) => {
    if (!val) return '';
    if (typeof val === 'string') return val.substring(0, 200);
    if (Array.isArray(val)) return val.join(' ').substring(0, 200);
    if (typeof val === 'object') return JSON.stringify(val).substring(0, 200);
    return String(val).substring(0, 200);
  };
  
  const analysisSummary = analysis 
    ? `Key insights: ${safeStr(analysis.potential_buyer_fit)}\nRisk flags: ${safeStr(analysis.risk_flags)}\nNext actions: ${safeStr(analysis.recommended_next_action)}`
    : '';

  const systemPrompt = `You are a senior B2B international sales email writer for a Chinese export manufacturer. You write natural, professional, trustworthy outreach emails in English that get replies. Your style: respectful, concise, value-focused, low-pressure. You NEVER: exaggerate capabilities, fabricate partnerships, invent client names, overuse marketing jargon, or ask for an order immediately.`;

  const userPrompt = `Write 3 professional B2B sales emails as strict JSON (no markdown):

PRODUCT: ${productName}
PRODUCT DESCRIPTION: ${productDesc}
TARGET COMPANY: ${companyName}
TARGET WEBSITE: ${website}
TARGET MARKET: ${country}
CONTACT NAME: ${contactName}
COMPANY TYPE: ${lead.company_type || 'Unknown'}
LEAD ANALYSIS: ${analysisSummary}

{
  "first_contact": {
    "email_type": "first_contact",
    "subject": "Concise 6-8 word subject that mentions product and company, no clickbait",
    "content": "Full email body. 150-250 words. Greeting → Reason for reaching out → Brief product value → 1-2 specific, respectful questions → Soft CTA. Use [Your Name], [Your Company] as placeholders. Be honest that we're a manufacturer exploring new markets."
  },
  "follow_up_1": {
    "email_type": "follow_up_1",
    "subject": "Reference to previous email, gentle follow-up",
    "content": "100-180 words. Acknowledge they're busy. Summarize value proposition briefly. Offer alternative ways to engage (brochure, brief call, spec sheet). Low pressure. Professional."
  },
  "follow_up_2": {
    "email_type": "follow_up_2",
    "subject": "Final respectful check-in",
    "content": "80-150 words. Acknowledge this is the last contact. Express respect for their time. Offer to keep in touch for future needs. End gracefully."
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

module.exports = {
  getSettings,
  isMockMode,
  mockAnalyzeLead,
  mockGenerateEmails,
  realAnalyzeLead,
  realGenerateEmails,
  callRealAI,
  callRealAIText
};
