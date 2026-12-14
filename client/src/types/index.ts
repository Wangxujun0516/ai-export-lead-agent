// Type definitions
export interface Lead {
  id: number;
  company_name: string;
  website: string;
  country: string;
  company_type: string;
  target_product: string;
  known_info: string;
  source_url: string;
  contact_name: string;
  contact_email: string;
  lead_score: number;
  lead_grade: 'A' | 'B' | 'C';
  lead_status: LeadStatus;
  next_action: string;
  next_followup_date: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type LeadStatus = 'New' | 'Researching' | 'Qualified' | 'Contacted' | 'Replied' | 'Quoted' | 'Negotiating' | 'Won' | 'Lost';

export interface LeadAnalysis {
  id: number;
  lead_id: number;
  company_profile: string;
  business_model: string;
  company_type_assessment: string;
  product_relevance: string;
  potential_buyer_fit: string;
  verified_evidence: string;
  unknown_information: string;
  risk_flags: string;
  recommended_next_action: string;
  score_breakdown: string;
  score_reasoning: string;
  missing_info: string;
  is_mock: boolean;
  created_at: string;
}

export interface EmailDraft {
  id: number;
  lead_id: number;
  email_type: string;
  subject: string;
  content: string;
  is_saved: boolean;
  created_at: string;
}

export interface FollowUpRecord {
  id: number;
  lead_id: number;
  action: string;
  content: string;
  followup_date: string;
}

export interface StatsOverview {
  total_leads: number;
  grade_a: number;
  grade_b: number;
  grade_c: number;
  ready_to_contact: number;
  pending_followups: number;
  contacted_leads: number;
  replied_leads: number;
  won: number;
  lost: number;
  recent_leads: Lead[];
  country_distribution: { country: string; count: number }[];
  status_distribution: { status: string; count: number }[];
}

export interface SearchResult {
  index: number;
  company_name: string;
  domain: string;
  website: string;
  country: string;
  snippet: string;
  source_url: string;
  buyer_type_guess: string;
  verification_status: 'Verified' | 'Inferred' | 'Unknown';
  contact_email: string;
  contact_phone: string;
  description: string;
  evidence_urls: string[];
  existing_lead_id: number | null;
  already_imported: boolean;
}

export interface SearchHistoryItem {
  id: number;
  keyword: string;
  country: string;
  buyer_type: string;
  mode: string;
  queries: string[];
  created_at: string;
  results_found: number;
  results_imported: number;
  api_requests: number;
  status: string;
  error: string;
}

export interface SearchTotals {
  searches: number;
  api_requests: number;
  results_found: number;
  results_imported: number;
}

export interface AppSettings {
  api_base_url?: string;
  api_model?: string;
  api_key_configured?: boolean;
  product_name?: string;
  product_description?: string;
  target_markets?: string;
  target_company_types?: string;
  is_mock_mode?: boolean;
}
