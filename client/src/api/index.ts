// API Layer - relative path works in both dev (Vite proxy) and production (same-domain Vercel)
import type { SearchResult } from '../types';

const API_BASE = '/api';
const TOKEN_KEY = 'aila_auth_token';  // localStorage key

export function getAuthToken(): string {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
export function setAuthToken(token: string): void {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* noop */ }
}
export function clearAuthToken(): void {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* noop */ }
}

// AI Output Language — "English" | "简体中文". Read from localStorage (written by I18nProvider).
// NOTE: Email generation ALWAYS uses English (business requirement for overseas B2B).
// This lang only affects lead analysis AI output.
const AI_LANG_KEY = 'aila.ai_output_lang';
export function getAiLang(): string {
  try { const v = localStorage.getItem(AI_LANG_KEY); if (v === '简体中文') return 'zh'; } catch {}
  return 'en';
}

// Called when the server answers 401 so the app can fall back to the login page
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  // Add Bearer token if configured (skip for root health check)
  const token = getAuthToken();
  if (token && path !== '' && path !== '/') {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    if (response.status === 401) {
      clearAuthToken();
      if (unauthorizedHandler) unauthorizedHandler();
      throw new Error(error.error || 'Unauthorized — please log in again');
    }
    throw new Error(error.error || `HTTP ${response.status}`);
  }
  return response.json();
}

export const api = {
  // Auth / session (7-day HttpOnly cookie)
  getSession: () => request<{ success: boolean; data: { authenticated: boolean; auth_enabled: boolean; method: string | null } }>('/auth/session'),
  login: (password: string) => request<{ success: boolean; expires_in_days: number }>('/auth/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => request<{ success: boolean }>('/auth/logout', { method: 'POST' }),

  // Leads
  getLeads: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request(`/leads${qs}`);
  },
  getLead: (id: number) => request(`/leads/${id}`),
  createLead: (data: any) => request('/leads', { method: 'POST', body: JSON.stringify(data) }),
  updateLead: (id: number, data: any) => request(`/leads/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteLead: (id: number) => request(`/leads/${id}`, { method: 'DELETE' }),
  recalculateScore: (id: number) => request(`/leads/${id}/recalculate-score`, { method: 'POST' }),
  importCSV: (csvContent: string) => request('/leads/import/csv', { 
    method: 'POST', 
    body: JSON.stringify({ csv_content: csvContent }) 
  }),
  // Download uses the HttpOnly session cookie (no tokens in URLs — they leak via history/Referer)
  exportCSV: () => `${API_BASE}/leads/export/csv`,
  
  // Follow-ups
  addFollowup: (leadId: number, data: any) => request(`/leads/${leadId}/followup`, { 
    method: 'POST', 
    body: JSON.stringify(data) 
  }),
  
  // Analysis
  runAnalysis: (leadId: number) => request(`/analysis/${leadId}`, { method: 'POST', body: JSON.stringify({ language: getAiLang() }) }),
  getAnalysis: (leadId: number) => request(`/analysis/${leadId}`),
  
  // Email
  generateEmails: (leadId: number, style?: string) => request(`/email/generate/${leadId}`, { method: 'POST', body: JSON.stringify({ style }) }),
  saveEmail: (data: any) => request('/email/save', { method: 'POST', body: JSON.stringify(data) }),
  getEmails: (leadId: number) => request(`/email/${leadId}`),
  
  // Settings
  getSettings: () => request('/settings'),
  updateSettings: (data: any) => request('/settings', { method: 'PUT', body: JSON.stringify(data) }),
  testConnection: () => request('/settings/test-connection', { method: 'POST' }),
  getStats: () => request('/settings/stats/overview'),
  
  // Buyer Search (Serper.dev — server-side key only, never mock)
  searchBuyers: (payload: { keyword: string; country: string; buyer_type: string; mode: 'broad' | 'high_intent'; num_results?: number; enrich?: boolean }) =>
    request('/search', { method: 'POST', body: JSON.stringify(payload) }),
  getSearchHistory: (limit = 20) => request(`/search/history?limit=${limit}`),
  getSearchHistoryDetail: (id: number) => request(`/search/history/${id}`),
  deleteSearchHistory: (id: number) => request(`/search/history/${id}`, { method: 'DELETE' }),
  importSearchResults: (payload: { history_id?: number; items: SearchResult[] }) =>
    request('/search/import', { method: 'POST', body: JSON.stringify(payload) }),
};
