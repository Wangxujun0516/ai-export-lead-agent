import React, { useState, useEffect } from 'react';
import { api } from '../api';
import type { SearchResult, SearchHistoryItem, SearchTotals } from '../types';
import {
  Plus, Upload, FileText, AlertTriangle, CheckCircle, Loader2, X,
  Sparkles, Search, History, Trash2, ExternalLink, Mail, Phone,
  ChevronDown, ChevronUp, UserPlus
} from 'lucide-react';
import { useI18n } from '../i18n';

interface LeadFormData {
  company_name: string;
  website: string;
  country: string;
  company_type: string;
  target_product: string;
  known_info: string;
  source_url: string;
  contact_name: string;
  contact_email: string;
}

const initialForm: LeadFormData = {
  company_name: '',
  website: '',
  country: '',
  company_type: '',
  target_product: '',
  known_info: '',
  source_url: '',
  contact_name: '',
  contact_email: '',
};

const companyTypes = [
  'RV Parts Distributor',
  'RV Parts Importer', 
  'RV Manufacturer',
  'Trailer Parts Distributor',
  'RV Component Wholesaler',
  'General Importer',
  'General Distributor',
  'Retailer',
  'Unknown',
  'Other',
];

const countries = [
  'United States', 'Canada', 'Australia', 'United Kingdom', 
  'Germany', 'France', 'Italy', 'Spain', 'Netherlands',
  'Belgium', 'Austria', 'Switzerland', 'Sweden', 'Norway',
  'New Zealand', 'Japan', 'South Africa', 'Mexico', 'Brazil',
  'Other',
];

// Countries supported by the backend search engine (gl mapping)
const searchCountries = [
  'United States', 'Canada', 'Australia', 'United Kingdom', 'Germany',
  'France', 'Netherlands', 'Italy', 'Spain', 'Belgium', 'Austria',
  'Switzerland', 'Poland', 'Sweden', 'Denmark', 'Norway', 'Ireland',
  'Portugal', 'Mexico', 'Brazil', 'Japan', 'South Korea', 'New Zealand', 'India',
];

const searchBuyerTypes = [
  'RV Parts Distributor',
  'RV Parts Importer',
  'RV Manufacturer',
  'Trailer Parts Distributor',
  'RV Component Wholesaler',
  'Custom',
];

interface SearchFormData {
  keyword: string;
  country: string;
  buyer_type: string;
  mode: 'broad' | 'high_intent';
  num_results: number;
}

const initialSearchForm: SearchFormData = {
  keyword: '',
  country: '',
  buyer_type: '',
  mode: 'broad',
  num_results: 10,
};

interface SearchInfo {
  history_id: number | null;
  keyword: string;
  country: string;
  queries: string[];
  api_requests: number;
  filtered_count: number;
  fromHistory: boolean;
}

interface ImportSummary {
  imported_count: number;
  skipped_count: number;
  skipped: { company_name: string; reason: string; existing_lead_id?: number }[];
}

function verificationStyle(status: string) {
  return status === 'Verified' ? 'bg-green-100 text-green-700' :
         status === 'Inferred' ? 'bg-amber-100 text-amber-700' :
         'bg-slate-100 text-slate-600';
}

function historyStatusStyle(status: string) {
  if (status === 'ok') return 'bg-green-100 text-green-700';
  if (status === 'partial') return 'bg-amber-100 text-amber-700';
  return 'bg-red-100 text-red-700';
}

export default function FindBuyers() {
  const { t } = useI18n();

  const [form, setForm] = useState<LeadFormData>(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [csvContent, setCsvContent] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'manual' | 'csv' | 'search'>('search');

  // AI search state
  const [searchForm, setSearchForm] = useState<SearchFormData>(initialSearchForm);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchInfo, setSearchInfo] = useState<SearchInfo | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<number[]>([]);
  const [expandedKey, setExpandedKey] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [historyItems, setHistoryItems] = useState<SearchHistoryItem[]>([]);
  const [historyTotals, setHistoryTotals] = useState<SearchTotals | null>(null);

  function verificationNote(status: string) {
    if (status === 'Verified') return t('fb.verify_verified_note');
    if (status === 'Inferred') return t('fb.verify_inferred_note');
    return t('fb.verify_unknown_note');
  }

  function historyStatusLabel(status: string) {
    const map: Record<string, string> = { ok: t('fb.ok'), partial: t('fb.partial'), error: t('fb.fail'), timeout: t('fb.timeout_label') };
    return map[status] || status || '-';
  }

  function skipReasonLabel(reason: string) {
    if (reason === 'duplicate') return t('fb.csv_dup_label');
    if (reason === 'missing company_name') return t('fb.csv_missing_company');
    return reason;
  }

  useEffect(() => {
    loadSearchHistory();
  }, []);

  function updateField(field: keyof LeadFormData, value: string) {
    setForm(prev => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    
    if (!form.company_name.trim()) {
      setMessage({ type: 'error', text: t('fb.company_req') });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      const res: any = await api.createLead(form);
      if (res.success) {
        setMessage({ 
          type: 'success', 
          text: t('fb.add_success', { name: res.data.company_name, score: res.data.lead_score, grade: res.data.lead_grade })
        });
        setForm(initialForm);
      }
    } catch (err: any) {
      if (err.message.includes('Duplicate')) {
        setMessage({ type: 'warning', text: t('fb.add_dup_warn') });
      } else {
        setMessage({ type: 'error', text: err.message || t('fb.add_fail') });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCSVImport() {
    if (!csvContent.trim()) {
      setMessage({ type: 'error', text: t('fb.csv_empty') });
      return;
    }

    setCsvImporting(true);
    setMessage(null);
    setCsvResult(null);

    try {
      const res: any = await api.importCSV(csvContent);
      if (res.success) {
        setCsvResult(res.data);
        if (res.data.imported > 0) {
          setMessage({ type: 'success', text: t('fb.csv_success', { n: res.data.imported }) });
        } else if (res.data.duplicates > 0) {
          setMessage({ type: 'warning', text: t('fb.csv_dup_warn', { n: res.data.duplicates }) });
        }
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || t('fb.csv_fail') });
    } finally {
      setCsvImporting(false);
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      setCsvContent(event.target?.result as string);
    };
    reader.readAsText(file);
  }

  async function loadSearchHistory() {
    try {
      const res: any = await api.getSearchHistory(20);
      if (res.success) {
        setHistoryItems(res.data.items || []);
        setHistoryTotals(res.data.totals || null);
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();

    if (!searchForm.keyword.trim() || !searchForm.country) {
      setMessage({ type: 'error', text: t('fb.search_keyword_req2') });
      return;
    }

    setSearching(true);
    setMessage(null);
    setImportSummary(null);
    setSearchResults([]);
    setSelectedKeys([]);
    setExpandedKey(null);

    try {
      const res: any = await api.searchBuyers({
        keyword: searchForm.keyword.trim(),
        country: searchForm.country,
        buyer_type: searchForm.buyer_type,
        mode: searchForm.mode,
        num_results: searchForm.num_results,
        enrich: true,
      });
      if (res.success) {
        const data = res.data || {};
        const list: SearchResult[] = data.results || [];
        setSearchResults(list);
        setSearchInfo({
          history_id: data.history_id ?? null,
          keyword: data.keyword || searchForm.keyword.trim(),
          country: data.country || searchForm.country,
          queries: data.queries || [],
          api_requests: data.api_requests || 0,
          filtered_count: data.filtered_count || 0,
          fromHistory: false,
        });
        if (list.length === 0) {
          setMessage({ type: 'warning', text: t('fb.search_none_found') });
        } else {
          setMessage({ type: 'success', text: t('fb.search_done', { n: list.length, api: data.api_requests || 0 }) });
        }
        loadSearchHistory();
      }
    } catch (err: any) {
      const text = err.message || '';
      if (text.includes('SERPER_API_KEY') || text.includes('HTTP 503')) {
        setMessage({ type: 'warning', text: t('fb.search_serper_missing', { msg: text }) });
      } else {
        setMessage({ type: 'error', text: text || t('fb.search_fail') });
      }
    } finally {
      setSearching(false);
    }
  }

  async function handleLoadHistory(item: SearchHistoryItem) {
    try {
      const res: any = await api.getSearchHistoryDetail(item.id);
      if (res.success) {
        const data = res.data || {};
        setSearchResults(data.results || []);
        setSelectedKeys([]);
        setExpandedKey(null);
        setImportSummary(null);
        setSearchInfo({
          history_id: data.id ?? item.id,
          keyword: data.keyword || item.keyword,
          country: data.country || item.country,
          queries: data.queries || [],
          api_requests: data.api_requests || 0,
          filtered_count: 0,
          fromHistory: true,
        });
        setMessage(null);
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || t('fb.load_hist_fail') });
    }
  }

  async function handleDeleteHistory(item: SearchHistoryItem) {
    if (!confirm(t('fb.del_hist_confirm', { kw: item.keyword, country: item.country }))) return;
    try {
      await api.deleteSearchHistory(item.id);
      loadSearchHistory();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || t('fb.del_fail') });
    }
  }

  async function handleImportSelected() {
    const items = searchResults.filter(r => selectedKeys.includes(r.index) && !r.already_imported);
    if (items.length === 0) return;
    if (items.length > 20) {
      setMessage({ type: 'error', text: t('fb.import_single_max') });
      return;
    }

    setImporting(true);
    setMessage(null);
    setImportSummary(null);

    try {
      const res: any = await api.importSearchResults({
        history_id: searchInfo?.history_id ?? undefined,
        items: items.map(r => ({ ...r, buyer_type: r.buyer_type_guess })),
      });
      if (res.success) {
        const data = res.data || {};
        const importedCount = data.imported_count || 0;
        const skippedCount = data.skipped_count || 0;
        setImportSummary({
          imported_count: importedCount,
          skipped_count: skippedCount,
          skipped: data.skipped || [],
        });
        const picked = new Set(selectedKeys);
        setSearchResults(prev => prev.map(r => picked.has(r.index) ? { ...r, already_imported: true } : r));
        setSelectedKeys([]);
        if (importedCount > 0) {
          setMessage({
            type: 'success',
            text: t('fb.import_success', { n: importedCount, s: skippedCount }),
          });
        } else {
          setMessage({ type: 'warning', text: t('fb.import_empty', { n: skippedCount }) });
        }
        loadSearchHistory();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || t('fb.search_fail') });
    } finally {
      setImporting(false);
    }
  }

  function handleExclude(index: number) {
    setSearchResults(prev => prev.filter(r => r.index !== index));
    setSelectedKeys(prev => prev.filter(i => i !== index));
    if (expandedKey === index) setExpandedKey(null);
  }

  function toggleSelect(index: number) {
    setSelectedKeys(prev => prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]);
  }

  const selectableResults = searchResults.filter(r => !r.already_imported);
  const allSelected = selectableResults.length > 0 && selectableResults.every(r => selectedKeys.includes(r.index));

  function toggleSelectAll() {
    setSelectedKeys(allSelected ? [] : selectableResults.map(r => r.index));
  }

  const csvTemplate = `company_name,website,country,company_type,target_product,known_info,source_url,contact_name,contact_email,notes
ABC RV Parts,https://abcrv.com,United States,RV Parts Distributor,RV Hydraulic Leveling System,Established 2005 in Florida,https://abcrv.com/about,John Smith,john@abcrv.com,Interested in hydraulic leveling kits
XYZ Trailer Supply,https://xyztrailer.ca,Canada,Trailer Parts Distributor,RV Hydraulic Leveling System,Wholesale distributor in Ontario,https://xyztrailer.ca,Mary Jane,mary@xyztrailer.ca,`;

  return (
    <div className="max-w-6xl">
      {/* Message */}
      {message && (
        <div className={`mb-6 flex items-start gap-3 p-4 rounded-lg ${
          message.type === 'success' ? 'bg-green-50 border border-green-200 text-green-800' :
          message.type === 'warning' ? 'bg-amber-50 border border-amber-200 text-amber-800' :
          'bg-red-50 border border-red-200 text-red-800'
        }`}>
          {message.type === 'success' ? <CheckCircle size={20} /> : 
           message.type === 'warning' ? <AlertTriangle size={20} /> :
           <X size={20} />}
          <span className="text-sm">{message.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="border-b border-slate-200 flex">
          <button
            onClick={() => setActiveTab('manual')}
            className={`flex-1 px-6 py-4 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'manual' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Plus size={18} />
            {t('tab.manual')}
          </button>
          <button
            onClick={() => setActiveTab('csv')}
            className={`flex-1 px-6 py-4 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'csv' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Upload size={18} />
            {t('tab.csv')}
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`flex-1 px-6 py-4 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'search' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Sparkles size={18} />
            {t('tab.search')}
          </button>
        </div>

        {/* Manual Form */}
        {activeTab === 'manual' && (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {t('fb.company_name_req')}
                </label>
                <input
                  type="text"
                  value={form.company_name}
                  onChange={(e) => updateField('company_name', e.target.value)}
                  placeholder={t('fb.placeholder_company')}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.website')}</label>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => updateField('website', e.target.value)}
                  placeholder={t('fb.placeholder_website')}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.country')}</label>
                <select
                  value={form.country}
                  onChange={(e) => updateField('country', e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">{t('fb.placeholder_country')}</option>
                  {countries.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.company_type')}</label>
                <select
                  value={form.company_type}
                  onChange={(e) => updateField('company_type', e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">{t('fb.placeholder_type')}</option>
                  {companyTypes.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.target_product')}</label>
                <input
                  type="text"
                  value={form.target_product}
                  onChange={(e) => updateField('target_product', e.target.value)}
                  placeholder={t('fb.placeholder_product')}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.contact_name')}</label>
                <input
                  type="text"
                  value={form.contact_name}
                  onChange={(e) => updateField('contact_name', e.target.value)}
                  placeholder={t('fb.placeholder_contact')}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.contact_email')}</label>
                <input
                  type="email"
                  value={form.contact_email}
                  onChange={(e) => updateField('contact_email', e.target.value)}
                  placeholder={t('fb.placeholder_email')}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.source_url')}</label>
                <input
                  type="url"
                  value={form.source_url}
                  onChange={(e) => updateField('source_url', e.target.value)}
                  placeholder={t('fb.placeholder_source')}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.known_info')}</label>
                <textarea
                  value={form.known_info}
                  onChange={(e) => updateField('known_info', e.target.value)}
                  placeholder={t('fb.placeholder_known')}
                  rows={4}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {submitting ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                {submitting ? t('fb.adding') : t('fb.add_lead')}
              </button>
              <button
                type="button"
                onClick={() => setForm(initialForm)}
                className="px-6 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
              >
                {t('fb.clear_form')}
              </button>
            </div>
          </form>
        )}

        {/* CSV Import */}
        {activeTab === 'csv' && (
          <div className="p-6 space-y-5">
            <div className="bg-slate-50 rounded-lg p-4 text-sm">
              <div className="flex items-start gap-3">
                <FileText size={20} className="text-primary-600 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-800 mb-2">{t('fb.csv_format')}</p>
                  <ul className="text-slate-600 space-y-1 text-xs">
                    <li>• {t('fb.csv_header_req')}</li>
                    <li>• {t('fb.csv_col_req')}</li>
                    <li>• {t('fb.csv_col_opt')}</li>
                    <li>• {t('fb.csv_dup_skip')}</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">{t('fb.upload_csv')}</label>
              <input
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100 file:cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">{t('fb.paste_csv')}</label>
              <textarea
                value={csvContent}
                onChange={(e) => setCsvContent(e.target.value)}
                placeholder={csvTemplate}
                rows={10}
                className="w-full px-4 py-3 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
              />
              <div className="flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => setCsvContent(csvTemplate)}
                  className="text-xs text-primary-600 hover:text-primary-700 font-medium"
                >
                  {t('fb.load_template')}
                </button>
                <button
                  type="button"
                  onClick={() => setCsvContent('')}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  {t('fb.clear')}
                </button>
              </div>
            </div>

            {csvResult && (
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <h4 className="font-medium text-slate-800 mb-3">{t('fb.import_results')}</h4>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-2xl font-bold text-slate-800">{csvResult.total}</p>
                    <p className="text-xs text-slate-500">{t('fb.total_rows')}</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-green-600">{csvResult.imported}</p>
                    <p className="text-xs text-slate-500">{t('fb.imported')}</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-amber-600">{csvResult.duplicates}</p>
                    <p className="text-xs text-slate-500">{t('fb.duplicates')}</p>
                  </div>
                </div>
                {csvResult.errors?.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    <p className="text-xs text-red-600 font-medium mb-1">{t('fb.errors', {count: csvResult.errors.length})}</p>
                    <div className="max-h-20 overflow-y-auto text-xs text-red-600 space-y-0.5">
                      {csvResult.errors.slice(0, 5).map((e: string, i: number) => <div key={i}>• {e}</div>)}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCSVImport}
              disabled={csvImporting}
              className="bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {csvImporting ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              {csvImporting ? t('fb.importing') : t('fb.import_csv')}
            </button>
          </div>
        )}

        {/* AI Search */}
        {activeTab === 'search' && (
          <div className="p-6 space-y-6">
            <form onSubmit={handleSearch} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t('fb.search_keyword_req')}
                  </label>
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      value={searchForm.keyword}
                      onChange={(e) => setSearchForm(prev => ({ ...prev, keyword: e.target.value }))}
                      placeholder={t('fb.placeholder_product')}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t('fb.search_country_req')}
                  </label>
                  <select
                    value={searchForm.country}
                    onChange={(e) => setSearchForm(prev => ({ ...prev, country: e.target.value }))}
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    required
                  >
                    <option value="">{t('fb.placeholder_country')}</option>
                    {searchCountries.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.search_buyer_type')}</label>
                  <select
                    value={searchForm.buyer_type}
                    onChange={(e) => setSearchForm(prev => ({ ...prev, buyer_type: e.target.value }))}
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">{t('fb.unspecified_type')}</option>
                    {searchBuyerTypes.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.search_num_results')}</label>
                  <select
                    value={searchForm.num_results}
                    onChange={(e) => setSearchForm(prev => ({ ...prev, num_results: parseInt(e.target.value, 10) }))}
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('fb.search_mode')}</label>
                  <div className="flex items-center gap-6 h-[42px] px-4 border border-slate-300 rounded-lg">
                    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="search-mode"
                        checked={searchForm.mode === 'broad'}
                        onChange={() => setSearchForm(prev => ({ ...prev, mode: 'broad' }))}
                        className="accent-primary-600"
                      />
                      Broad Search
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="search-mode"
                        checked={searchForm.mode === 'high_intent'}
                        onChange={() => setSearchForm(prev => ({ ...prev, mode: 'high_intent' }))}
                        className="accent-primary-600"
                      />
                      High-intent Search
                    </label>
                  </div>
                </div>

                <div className="md:col-span-1 flex items-end">
                  <button
                    type="submit"
                    disabled={searching}
                    className="w-full bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {searching ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                    {searching ? t('fb.searching') : t('fb.search_start')}
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                {t('fb.mode_broad_help')} {t('fb.mode_high_intent_help')}
              </p>
            </form>

            {/* Result meta */}
            {searchInfo && (
              <div className="border-t border-slate-200 pt-5 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">
                    {searchInfo.keyword} · {searchInfo.country}
                  </span>
                  <span>{t('fb.search_count', {n: searchResults.length})}</span>
                  <span>{t('fb.search_api_req', {n: searchInfo.api_requests})}</span>
                  {searchInfo.filtered_count > 0 && <span>{t('fb.search_filtered', {n: searchInfo.filtered_count})}</span>}
                  {searchInfo.fromHistory && (
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded">
                      {t('fb.search_hist_tag', {id: searchInfo.history_id ?? ''})}
                    </span>
                  )}
                </div>
                {searchInfo.queries.length > 0 && (
                  <p className="text-xs text-slate-400">{t('fb.search_queries', {qs: searchInfo.queries.join(' | ')})}</p>
                )}
              </div>
            )}

            {/* Toolbar */}
            {searchResults.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 bg-slate-50 rounded-lg px-4 py-3">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    disabled={selectableResults.length === 0}
                    className="rounded border-slate-300 accent-primary-600"
                  />
                  {t('fb.select_all')}
                </label>
                <span className="text-sm text-slate-500">{t('fb.selected_n', {n: selectedKeys.length})}</span>
                <button
                  onClick={handleImportSelected}
                  disabled={selectedKeys.length === 0 || importing}
                  className="ml-auto bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {importing ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                  {importing ? t('fb.importing_n') : t('fb.batch_import')}
                </button>
              </div>
            )}

            {/* Import summary */}
            {importSummary && (
              <div className={`rounded-lg border p-4 ${
                importSummary.imported_count > 0 ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'
              }`}>
                <p className={`text-sm font-medium ${importSummary.imported_count > 0 ? 'text-green-800' : 'text-amber-800'}`}>
                  {t('fb.import_success', { n: importSummary.imported_count, s: importSummary.skipped_count })}
                </p>
                {importSummary.skipped.length > 0 && (
                  <div className="mt-2 space-y-1 text-xs text-slate-600 max-h-32 overflow-y-auto">
                    {importSummary.skipped.map((s, i) => (
                      <div key={`${s.company_name}-${i}`}>
                        • {s.company_name || t('fb.no_name')} — {skipReasonLabel(s.reason)}
                        {s.existing_lead_id ? ` (CRM ID: ${s.existing_lead_id})` : ''}
                      </div>
                    ))}
                  </div>
                )}
                {importSummary.imported_count > 0 && (
                  <p className="mt-2 text-xs text-green-700">
                    {t('fb.import_note')}
                  </p>
                )}
              </div>
            )}

            {/* Results table */}
            {searchResults.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500 bg-slate-50 border-b border-slate-200">
                      <th className="px-3 py-3 w-10"></th>
                      <th className="px-3 py-3 font-medium">{t('fb.col_company')}</th>
                      <th className="px-3 py-3 font-medium">{t('fb.col_domain')}</th>
                      <th className="px-3 py-3 font-medium">{t('fb.col_country2')}</th>
                      <th className="px-3 py-3 font-medium">{t('fb.col_buyer_type')}</th>
                      <th className="px-3 py-3 font-medium">{t('fb.col_verification')}</th>
                      <th className="px-3 py-3 font-medium">{t('fb.col_email')}</th>
                      <th className="px-3 py-3 font-medium text-right">{t('fb.col_actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {searchResults.map(r => (
                      <React.Fragment key={r.index}>
                        <tr className="border-b border-slate-100 hover:bg-slate-50 align-top">
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={selectedKeys.includes(r.index)}
                              disabled={r.already_imported}
                              onChange={() => toggleSelect(r.index)}
                              className="rounded border-slate-300 accent-primary-600 disabled:opacity-40"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <button
                              onClick={() => setExpandedKey(expandedKey === r.index ? null : r.index)}
                              className="text-left font-medium text-slate-800 hover:text-primary-600 flex items-center gap-1"
                            >
                              {r.company_name}
                              {expandedKey === r.index
                                ? <ChevronUp size={14} className="text-slate-400 shrink-0" />
                                : <ChevronDown size={14} className="text-slate-400 shrink-0" />}
                            </button>
                            {r.already_imported && (
                              <span className="mt-1 inline-block px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs font-medium">
                                {t('fb.already_in_crm')}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="text-slate-700">{r.domain || '-'}</div>
                            {r.website && (
                              <a href={r.website} target="_blank" rel="noreferrer" className="text-xs text-primary-600 hover:underline">
                                {r.website}
                              </a>
                            )}
                          </td>
                          <td className="px-3 py-3 text-slate-600">{r.country || '-'}</td>
                          <td className="px-3 py-3">
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-medium">
                              {r.buyer_type_guess || t('fb.buyer_unknown')}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${verificationStyle(r.verification_status)}`}>
                              {r.verification_status}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {r.contact_email
                              ? <a href={`mailto:${r.contact_email}`} className="text-xs text-primary-600 hover:underline break-all">{r.contact_email}</a>
                              : <span className="text-xs text-slate-400">-</span>}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <button
                              onClick={() => handleExclude(r.index)}
                              className="px-2 py-1 text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg"
                              title={t('fb.exclude_title')}
                            >
                              {t('fb.exclude')}
                            </button>
                          </td>
                        </tr>

                        {expandedKey === r.index && (
                          <tr className="border-b border-slate-100 bg-slate-50">
                            <td colSpan={8} className="px-5 py-4">
                              <div className="space-y-4 text-sm">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{t('fb.search_snippet')}</p>
                                    <p className="text-slate-700">{r.snippet || '-'}</p>
                                  </div>
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{t('fb.website_desc')}</p>
                                    <p className="text-slate-700">{r.description || '-'}</p>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{t('fb.contacts')}</p>
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-2">
                                        <Mail size={14} className="text-slate-400 shrink-0" />
                                        {r.contact_email
                                          ? <a href={`mailto:${r.contact_email}`} className="text-primary-600 hover:underline break-all">{r.contact_email}</a>
                                          : <span className="text-slate-400">{t('fb.no_email')}</span>}
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <Phone size={14} className="text-slate-400 shrink-0" />
                                        {r.contact_phone
                                          ? <span className="text-slate-700">{r.contact_phone}</span>
                                          : <span className="text-slate-400">{t('fb.no_phone')}</span>}
                                      </div>
                                    </div>
                                  </div>
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{t('fb.verify_explain')}</p>
                                    <p className="text-slate-600">{verificationNote(r.verification_status)}</p>
                                  </div>
                                </div>

                                <div>
                                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{t('fb.evidence_pages')}</p>
                                  <div className="space-y-1">
                                    {r.evidence_urls?.length > 0 ? r.evidence_urls.map(u => (
                                      <a
                                        key={u}
                                        href={u}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center gap-1 text-xs text-primary-600 hover:underline break-all"
                                      >
                                        <ExternalLink size={12} className="shrink-0" />
                                        {u}
                                      </a>
                                    )) : (
                                      <p className="text-xs text-slate-400">{t('fb.no_evidence')}</p>
                                    )}
                                    {r.source_url && (
                                      <a
                                        href={r.source_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-primary-600 hover:underline break-all"
                                      >
                                        <ExternalLink size={12} className="shrink-0" />
                                        {t('fb.view_source')}
                                      </a>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="border border-dashed border-slate-200 rounded-lg p-10 text-center">
                <div className="mb-3 text-slate-300"><Search size={40} className="mx-auto" /></div>
                <h3 className="font-semibold text-slate-700 mb-1">{t('fb.search_no_results')}</h3>
                <p className="text-sm text-slate-500">{t('fb.search_empty_hint')}</p>
              </div>
            )}

            {/* Search history */}
            <div className="border-t border-slate-200 pt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <History size={16} className="text-primary-600" />
                  {t('fb.search_hist')}
                </h3>
                <p className="text-xs text-slate-500">{t('fb.search_hist_hint')}</p>
              </div>

              {historyTotals && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.searches}</p>
                    <p className="text-xs text-slate-500">{t('fb.total_searches')}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.api_requests}</p>
                    <p className="text-xs text-slate-500">{t('fb.total_api_requests')}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.results_found}</p>
                    <p className="text-xs text-slate-500">{t('fb.total_results')}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.results_imported}</p>
                    <p className="text-xs text-slate-500">{t('fb.total_imported')}</p>
                  </div>
                </div>
              )}

              {historyItems.length === 0 ? (
                <p className="text-sm text-slate-500">{t('fb.no_search_history')}</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-slate-500 bg-slate-50 border-b border-slate-200">
                        <th className="px-4 py-2.5 font-medium">{t('fb.time')}</th>
                        <th className="px-4 py-2.5 font-medium">{t('fb.keyword')}</th>
                        <th className="px-4 py-2.5 font-medium">{t('fb.col_country2')}</th>
                        <th className="px-4 py-2.5 font-medium">{t('fb.results_count')}</th>
                        <th className="px-4 py-2.5 font-medium">{t('fb.import_count')}</th>
                        <th className="px-4 py-2.5 font-medium">{t('fb.status')}</th>
                        <th className="px-4 py-2.5 font-medium text-right">{t('fb.col_actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyItems.map(h => (
                        <tr key={h.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                            {h.created_at ? new Date(h.created_at).toLocaleString() : '-'}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleLoadHistory(h)}
                              className="text-left font-medium text-slate-800 hover:text-primary-600"
                            >
                              {h.keyword}
                            </button>
                            <div className="text-xs text-slate-400">
                              {h.buyer_type || t('fb.unspecified_type')} · {h.mode === 'high_intent' ? 'High-intent' : 'Broad'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{h.country || '-'}</td>
                          <td className="px-4 py-3 text-slate-700">{h.results_found}</td>
                          <td className="px-4 py-3 text-slate-700">{h.results_imported}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-medium ${historyStatusStyle(h.status)}`}
                              title={h.error || ''}
                            >
                              {historyStatusLabel(h.status)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => handleDeleteHistory(h)}
                              className="p-2 hover:bg-red-50 rounded-lg text-slate-500 hover:text-red-600"
                              title={t('fb.del_hist_title')}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
