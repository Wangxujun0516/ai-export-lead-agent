// API Layer - relative path works in both dev (Vite proxy) and production (same-domain Vercel)
const API_BASE = '/api';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }
  return response.json();
}

export const api = {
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
  exportCSV: () => `${API_BASE}/leads/export/csv`,
  
  // Follow-ups
  addFollowup: (leadId: number, data: any) => request(`/leads/${leadId}/followup`, { 
    method: 'POST', 
    body: JSON.stringify(data) 
  }),
  
  // Analysis
  runAnalysis: (leadId: number) => request(`/analysis/${leadId}`, { method: 'POST' }),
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
};
