import { useState, useEffect } from 'react';
import { api } from '../api';
import type { Lead, FollowUpRecord, LeadStatus } from '../types';
import { useI18n } from '../i18n';
import { 
  Search, Download, Plus, Edit2, Trash2, Eye, Filter, 
  Calendar, Loader2, ChevronLeft, ChevronRight,
  X, MessageSquare, History
} from 'lucide-react';

const leadStatuses: LeadStatus[] = ['New', 'Researching', 'Qualified', 'Contacted', 'Replied', 'Quoted', 'Negotiating', 'Won', 'Lost'];

export default function CRM() {
  const { t } = useI18n();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [perPage] = useState(20);
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [followups, setFollowups] = useState<FollowUpRecord[]>([]);
  const [newFollowup, setNewFollowup] = useState({ action: '', content: '' });
  const [showFollowupForm, setShowFollowupForm] = useState(false);
  const [availableCountries, setAvailableCountries] = useState<string[]>([]);

  useEffect(() => {
    loadLeads();
  }, [page, countryFilter, gradeFilter, statusFilter]);

  async function loadLeads() {
    try {
      setLoading(true);
      const params: Record<string, string> = { page: String(page), per_page: String(perPage) };
      if (search) params.search = search;
      if (countryFilter) params.country = countryFilter;
      if (gradeFilter) params.grade = gradeFilter;
      if (statusFilter) params.status = statusFilter;
      
      const res: any = await api.getLeads(params);
      setLeads(res.data);
      setTotal(res.total);
      
      // Extract unique countries
      const countries = new Set(res.data.map((l: Lead) => l.country).filter(Boolean));
      if (countries.size > 0) {
        setAvailableCountries(prev => Array.from(new Set([...prev, ...countries])).sort() as string[]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  function searchLeads() {
    setPage(1);
    loadLeads();
  }

  async function openDetail(lead: Lead) {
    try {
      const res: any = await api.getLead(lead.id);
      setSelectedLead(res.data);
      setShowDetailModal(true);
    } catch (err) {
      console.error(err);
    }
  }

  async function addFollowup() {
    if (!selectedLead || !newFollowup.action.trim()) return;
    
    try {
      const res: any = await api.addFollowup(selectedLead.id, newFollowup);
      setFollowups(prev => [res.data, ...prev]);
      setNewFollowup({ action: '', content: '' });
      setShowFollowupForm(false);
      
      // Refresh lead detail
      const leadRes: any = await api.getLead(selectedLead.id);
      setSelectedLead(leadRes.data);
    } catch (err: any) {
      alert(err.message);
    }
  }

  function handleDelete(lead: Lead) {
    if (!confirm(t('crm.delete_confirm', { name: lead.company_name }))) return;
    
    api.deleteLead(lead.id).then(() => {
      loadLeads();
      if (selectedLead?.id === lead.id) {
        setShowDetailModal(false);
        setSelectedLead(null);
      }
    }).catch(err => alert(err.message));
  }

  function getGradeStyle(grade: string) {
    return grade === 'A' ? 'bg-green-100 text-green-700' :
           grade === 'B' ? 'bg-amber-100 text-amber-700' :
           'bg-slate-100 text-slate-600';
  }

  function getStatusStyle(status: string) {
    const map: Record<string, string> = {
      'New': 'bg-slate-100 text-slate-600',
      'Researching': 'bg-blue-100 text-blue-700',
      'Qualified': 'bg-purple-100 text-purple-700',
      'Contacted': 'bg-indigo-100 text-indigo-700',
      'Replied': 'bg-cyan-100 text-cyan-700',
      'Quoted': 'bg-amber-100 text-amber-700',
      'Negotiating': 'bg-orange-100 text-orange-700',
      'Won': 'bg-green-100 text-green-700',
      'Lost': 'bg-red-100 text-red-700',
    };
    return map[status] || 'bg-slate-100 text-slate-600';
  }

  const totalPages = Math.ceil(total / perPage);

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.search')}</label>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && searchLeads()}
                placeholder={t('crm.search_placeholder')}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.country')}</label>
            <select
              value={countryFilter}
              onChange={(e) => { setCountryFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-w-[150px]"
            >
              <option value="">{t('crm.all_countries')}</option>
              {availableCountries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.grade')}</label>
            <select
              value={gradeFilter}
              onChange={(e) => { setGradeFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-w-[120px]"
            >
              <option value="">{t('crm.all_grades')}</option>
              <option value="A">{t('crm.a_grade')}</option>
              <option value="B">{t('crm.b_grade')}</option>
              <option value="C">{t('crm.c_grade')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.crm_status')}</label>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-w-[140px]"
            >
              <option value="">{t('crm.all_status')}</option>
              {leadStatuses.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <button
            onClick={() => { setSearch(''); setCountryFilter(''); setGradeFilter(''); setStatusFilter(''); setPage(1); loadLeads(); }}
            className="px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            {t('crm.reset')}
          </button>
          <a
            href={api.exportCSV()}
            className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 flex items-center gap-2 ml-auto"
          >
            <Download size={14} />
            {t('crm.export_csv')}
          </a>
        </div>
      </div>

      {/* Leads Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center">
            <Loader2 size={32} className="animate-spin text-primary-600" />
          </div>
        ) : leads.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mb-4 text-slate-300">
              <Filter size={48} className="mx-auto" />
            </div>
            <h3 className="font-semibold text-slate-700 mb-2">{t('crm.no_leads')}</h3>
            <p className="text-sm text-slate-500 mb-4">
              {(search || countryFilter || gradeFilter || statusFilter) ? t('crm.no_leads_filtered') : t('crm.no_leads_empty')}
            </p>
            {!search && !countryFilter && !gradeFilter && !statusFilter && (
              <a href="/find-buyers" className="inline-block bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 flex items-center gap-2 mx-auto">
                <Plus size={16} /> {t('crm.add_lead')}
              </a>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 bg-slate-50 border-b border-slate-200">
                    <th className="px-5 py-3 font-medium">{t('crm.col_company')}</th>
                    <th className="px-5 py-3 font-medium">{t('crm.col_country')}</th>
                    <th className="px-5 py-3 font-medium">{t('crm.col_contact')}</th>
                    <th className="px-5 py-3 font-medium">{t('crm.col_grade')}</th>
                    <th className="px-5 py-3 font-medium">{t('crm.col_score')}</th>
                    <th className="px-5 py-3 font-medium">{t('crm.col_status')}</th>
                    <th className="px-5 py-3 font-medium text-right">{t('crm.col_actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => (
                    <tr key={lead.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-800">{lead.company_name}</div>
                        {lead.website && <a href={lead.website} target="_blank" rel="noreferrer" className="text-xs text-primary-600 hover:underline">{lead.website}</a>}
                      </td>
                      <td className="px-5 py-4 text-slate-600">{lead.country || '-'}</td>
                      <td className="px-5 py-4">
                        <div className="text-slate-700">{lead.contact_name || '-'}</div>
                        <div className="text-xs text-slate-500">{lead.contact_email || '-'}</div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getGradeStyle(lead.lead_grade)}`}>
                          {lead.lead_grade}
                        </span>
                      </td>
                      <td className="px-5 py-4 font-semibold text-slate-700">{lead.lead_score}</td>
                      <td className="px-5 py-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getStatusStyle(lead.lead_status)}`}>
                          {lead.lead_status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openDetail(lead)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-primary-600" title={t('crm.view_details')}>
                            <Eye size={16} />
                          </button>
                          <button onClick={() => { setEditingLead(lead); setShowEditModal(true); }} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-primary-600" title={t('crm.edit')}>
                            <Edit2 size={16} />
                          </button>
                          <button onClick={() => handleDelete(lead)} className="p-2 hover:bg-red-50 rounded-lg text-slate-500 hover:text-red-600" title={t('crm.delete')}>
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
                <p className="text-sm text-slate-500">
                  {t('crm.showing', {
                    a: (page - 1) * perPage + 1,
                    b: Math.min(page * perPage, total),
                    total,
                  })}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-sm px-3">{t('crm.page_n', { n: page, total: totalPages })}</span>
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Lead Detail Modal */}
      {showDetailModal && selectedLead && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setShowDetailModal(false)}>
          <div className="bg-white rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="p-6 border-b border-slate-200 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-800">{selectedLead.company_name}</h2>
                {selectedLead.website && <a href={selectedLead.website} target="_blank" rel="noreferrer" className="text-sm text-primary-600 hover:underline">{selectedLead.website}</a>}
              </div>
              <button onClick={() => setShowDetailModal(false)} className="p-2 hover:bg-slate-100 rounded-lg">
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Quick stats */}
              <div className="grid grid-cols-4 gap-3">
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-slate-500">{t('crm.score')}</p>
                  <p className="text-xl font-bold text-slate-800">{selectedLead.lead_score}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-slate-500">{t('crm.grade2')}</p>
                  <p className={`text-xl font-bold ${
                    selectedLead.lead_grade === 'A' ? 'text-green-600' :
                    selectedLead.lead_grade === 'B' ? 'text-amber-600' : 'text-slate-600'
                  }`}>{selectedLead.lead_grade}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-slate-500">{t('crm.edit_status')}</p>
                  <p className={`text-sm font-semibold ${getStatusStyle(selectedLead.lead_status)}`}>{selectedLead.lead_status}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-slate-500">{t('crm.country2')}</p>
                  <p className="text-sm font-semibold text-slate-700">{selectedLead.country || '-'}</p>
                </div>
              </div>

              {/* Info sections */}
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{t('crm.company_info')}</h4>
                  <div className="space-y-2 text-sm">
                    <div><span className="text-slate-500">{t('crm.company_type')}:</span> {selectedLead.company_type || '-'}</div>
                    <div><span className="text-slate-500">{t('crm.target_product')}:</span> {selectedLead.target_product || '-'}</div>
                    <div><span className="text-slate-500">{t('crm.source_url')}:</span> {selectedLead.source_url ? <a href={selectedLead.source_url} target="_blank" className="text-primary-600 hover:underline">{selectedLead.source_url}</a> : '-'}</div>
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{t('crm.contact_info')}</h4>
                  <div className="space-y-2 text-sm">
                    <div><span className="text-slate-500">{t('crm.contact_name')}:</span> {selectedLead.contact_name || '-'}</div>
                    <div><span className="text-slate-500">{t('crm.email')}:</span> {selectedLead.contact_email ? <a href={`mailto:${selectedLead.contact_email}`} className="text-primary-600 hover:underline">{selectedLead.contact_email}</a> : '-'}</div>
                  </div>
                </div>
              </div>

              {selectedLead.known_info && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{t('crm.known_info')}</h4>
                  <p className="text-sm text-slate-600 bg-slate-50 p-3 rounded-lg">{selectedLead.known_info}</p>
                </div>
              )}

              {selectedLead.notes && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{t('crm.notes')}</h4>
                  <p className="text-sm text-slate-600 bg-slate-50 p-3 rounded-lg">{selectedLead.notes}</p>
                </div>
              )}

              {/* Next steps */}
              <div className="border-t border-slate-200 pt-4">
                <h4 className="font-semibold text-slate-700 mb-3 flex items-center gap-2">
                  <Calendar size={16} className="text-primary-600" />
                  {t('crm.next_steps')}
                </h4>
                <div className="text-sm space-y-1">
                  <div><span className="text-slate-500">{t('crm.next_action')}:</span> {selectedLead.next_action || '-'}</div>
                  <div><span className="text-slate-500">{t('crm.followup_date')}:</span> {selectedLead.next_followup_date || '-'}</div>
                </div>
              </div>

              {/* Follow-up records */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-semibold text-slate-700 flex items-center gap-2">
                    <History size={16} className="text-primary-600" />
                    {t('crm.followup_hist')}
                  </h4>
                  <button
                    onClick={() => setShowFollowupForm(!showFollowupForm)}
                    className="text-xs text-primary-600 hover:text-primary-700 font-medium flex items-center gap-1"
                  >
                    <MessageSquare size={14} /> {t('crm.add_followup')}
                  </button>
                </div>

                {showFollowupForm && (
                  <div className="bg-slate-50 rounded-lg p-4 mb-3 space-y-3">
                    <input
                      type="text"
                      value={newFollowup.action}
                      onChange={(e) => setNewFollowup(prev => ({ ...prev, action: e.target.value }))}
                      placeholder={t('crm.followup_action')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                    <textarea
                      value={newFollowup.content}
                      onChange={(e) => setNewFollowup(prev => ({ ...prev, content: e.target.value }))}
                      placeholder={t('crm.followup_notes')}
                      rows={3}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm resize-none"
                    />
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => setShowFollowupForm(false)} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-200 rounded-lg">{t('crm.cancel')}</button>
                      <button onClick={addFollowup} className="px-3 py-1.5 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700">{t('crm.save')}</button>
                    </div>
                  </div>
                )}

                {followups.length === 0 && !showFollowupForm ? (
                  <p className="text-sm text-slate-500">{t('crm.no_followup')}</p>
                ) : (
                  <div className="space-y-2">
                    {followups.map((f) => (
                      <div key={f.id} className="border border-slate-200 rounded-lg p-3">
                        <div className="flex justify-between items-start">
                          <span className="font-medium text-sm text-slate-700">{f.action}</span>
                          <span className="text-xs text-slate-400">{new Date(f.followup_date).toLocaleString()}</span>
                        </div>
                        {f.content && <p className="text-sm text-slate-600 mt-1">{f.content}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && editingLead && (
        <EditLeadModal
          lead={editingLead}
          onClose={() => { setShowEditModal(false); setEditingLead(null); }}
          onSave={() => {
            setShowEditModal(false);
            setEditingLead(null);
            loadLeads();
          }}
        />
      )}
    </div>
  );
}

// Edit Lead Modal Component
function EditLeadModal({ lead, onClose, onSave }: { lead: Lead; onClose: () => void; onSave: (lead: Lead) => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState(lead);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await api.updateLead(lead.id, form);
      onSave(form);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRecalculate() {
    try {
      const res: any = await api.recalculateScore(lead.id);
      setForm(res.data);
    } catch (err: any) {
      alert(err.message);
    }
  }

  function handleManualScoreChange(newScore: number) {
    const grade = newScore >= 80 ? 'A' : newScore >= 60 ? 'B' : 'C';
    setForm(prev => ({ ...prev, lead_score: newScore, lead_grade: grade }));
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-800">{t('crm.edit_lead')}</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg"><X size={20} /></button>
        </div>
        
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.company_name')}</label>
              <input type="text" value={form.company_name} onChange={e => setForm({ ...form, company_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.website')}</label>
              <input type="text" value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.country')}</label>
              <input type="text" value={form.country} onChange={e => setForm({ ...form, country: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.company_type')}</label>
              <input type="text" value={form.company_type} onChange={e => setForm({ ...form, company_type: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.target_product')}</label>
              <input type="text" value={form.target_product} onChange={e => setForm({ ...form, target_product: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.contact_name')}</label>
              <input type="text" value={form.contact_name} onChange={e => setForm({ ...form, contact_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.contact_email')}</label>
              <input type="email" value={form.contact_email} onChange={e => setForm({ ...form, contact_email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.edit_status')}</label>
              <select value={form.lead_status} onChange={e => setForm({ ...form, lead_status: e.target.value as LeadStatus })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                {leadStatuses.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.score_override')}</label>
              <div className="flex gap-2">
                <input type="number" min="0" max="100" value={form.lead_score} onChange={e => handleManualScoreChange(parseInt(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <button onClick={handleRecalculate} className="px-3 py-2 text-xs text-primary-600 hover:bg-primary-50 rounded-lg border border-primary-200">{t('crm.recalc')}</button>
              </div>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.known_info')}</label>
              <textarea value={form.known_info} onChange={e => setForm({ ...form, known_info: e.target.value })} rows={3} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm resize-none" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">{t('crm.notes')}</label>
              <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm resize-none" />
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-slate-200 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">{t('crm.cancel')}</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2">
            {saving && <Loader2 size={14} className="animate-spin" />}
            {t('crm.save_changes')}
          </button>
        </div>
      </div>
    </div>
  );
}
