import React, { useState, useEffect } from 'react';
import { api } from '../api';
import type { SearchResult, SearchHistoryItem, SearchTotals } from '../types';
import {
  Plus, Upload, FileText, AlertTriangle, CheckCircle, Loader2, X,
  Sparkles, Search, History, Trash2, ExternalLink, Mail, Phone,
  ChevronDown, ChevronUp, UserPlus
} from 'lucide-react';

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

function verificationNote(status: string) {
  if (status === 'Verified') return 'Verified = 官网有明确证据（已抓取官网/联系页，并在页面上找到邮箱）。';
  if (status === 'Inferred') return 'Inferred = AI 根据公开信息推断（有官网证据或买家类型信号，但未在页面上确认邮箱）。';
  return 'Unknown = 无法确认（未抓取到官网证据，也没有明确买家类型信号，建议人工核实）。';
}

function historyStatusStyle(status: string) {
  if (status === 'ok') return 'bg-green-100 text-green-700';
  if (status === 'partial') return 'bg-amber-100 text-amber-700';
  return 'bg-red-100 text-red-700';
}

function historyStatusLabel(status: string) {
  const map: Record<string, string> = { ok: '成功', partial: '部分成功', error: '失败', timeout: '超时' };
  return map[status] || status || '-';
}

function skipReasonLabel(reason: string) {
  if (reason === 'duplicate') return '已在CRM（重复）';
  if (reason === 'missing company_name') return '缺少公司名';
  return reason;
}

export default function FindBuyers() {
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

  useEffect(() => {
    loadSearchHistory();
  }, []);

  function updateField(field: keyof LeadFormData, value: string) {
    setForm(prev => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    
    if (!form.company_name.trim()) {
      setMessage({ type: 'error', text: 'Company name is required' });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      const res: any = await api.createLead(form);
      if (res.success) {
        setMessage({ 
          type: 'success', 
          text: `Lead "${res.data.company_name}" added successfully! Score: ${res.data.lead_score} (${res.data.lead_grade})` 
        });
        setForm(initialForm);
      }
    } catch (err: any) {
      if (err.message.includes('Duplicate')) {
        setMessage({ type: 'warning', text: 'Duplicate lead detected. This company already exists.' });
      } else {
        setMessage({ type: 'error', text: err.message || 'Failed to add lead' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCSVImport() {
    if (!csvContent.trim()) {
      setMessage({ type: 'error', text: 'Please paste CSV content first' });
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
          setMessage({ type: 'success', text: `Imported ${res.data.imported} leads successfully` });
        } else if (res.data.duplicates > 0) {
          setMessage({ type: 'warning', text: `${res.data.duplicates} duplicates found, no new leads imported` });
        }
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'CSV import failed' });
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
      setMessage({ type: 'error', text: '请填写产品/关键词并选择目标国家' });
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
          setMessage({ type: 'warning', text: '未找到符合条件的企业，请调整关键词或目标国家后重试' });
        } else {
          setMessage({ type: 'success', text: `搜索完成：找到 ${list.length} 家企业（API 请求 ${data.api_requests || 0} 次）` });
        }
        loadSearchHistory();
      }
    } catch (err: any) {
      const text = err.message || '';
      if (text.includes('SERPER_API_KEY') || text.includes('HTTP 503')) {
        setMessage({ type: 'warning', text: `后端未配置 SERPER_API_KEY，请到 Settings 检查。（原始错误：${text}）` });
      } else {
        setMessage({ type: 'error', text: text || '搜索失败' });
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
      setMessage({ type: 'error', text: err.message || '读取历史记录失败' });
    }
  }

  async function handleDeleteHistory(item: SearchHistoryItem) {
    if (!confirm(`删除搜索记录「${item.keyword}」（${item.country}）？`)) return;
    try {
      await api.deleteSearchHistory(item.id);
      loadSearchHistory();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || '删除失败' });
    }
  }

  async function handleImportSelected() {
    const items = searchResults.filter(r => selectedKeys.includes(r.index) && !r.already_imported);
    if (items.length === 0) return;
    if (items.length > 20) {
      setMessage({ type: 'error', text: '单次最多导入 20 条，请减少勾选数量后重试' });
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
            text: `成功导入 ${importedCount} 条到 CRM${skippedCount > 0 ? `，跳过 ${skippedCount} 条` : ''}。可到 CRM 查看，或在 Lead Analysis 中进一步分析。`,
          });
        } else {
          setMessage({ type: 'warning', text: `没有新客户被导入（跳过 ${skippedCount} 条），请查看下方跳过原因` });
        }
        loadSearchHistory();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || '导入失败' });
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
            手动录入客户信息
          </button>
          <button
            onClick={() => setActiveTab('csv')}
            className={`flex-1 px-6 py-4 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'csv' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Upload size={18} />
            CSV批量导入
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`flex-1 px-6 py-4 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'search' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Sparkles size={18} />
            AI 搜索
          </button>
        </div>

        {/* Manual Form */}
        {activeTab === 'manual' && (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Company Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.company_name}
                  onChange={(e) => updateField('company_name', e.target.value)}
                  placeholder="e.g., ABC RV Parts Inc"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Website</label>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => updateField('website', e.target.value)}
                  placeholder="https://example.com"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Country</label>
                <select
                  value={form.country}
                  onChange={(e) => updateField('country', e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">Select country...</option>
                  {countries.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Company Type</label>
                <select
                  value={form.company_type}
                  onChange={(e) => updateField('company_type', e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">Select type...</option>
                  {companyTypes.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Target Product</label>
                <input
                  type="text"
                  value={form.target_product}
                  onChange={(e) => updateField('target_product', e.target.value)}
                  placeholder="e.g., RV Hydraulic Leveling System"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Contact Name</label>
                <input
                  type="text"
                  value={form.contact_name}
                  onChange={(e) => updateField('contact_name', e.target.value)}
                  placeholder="Contact person name"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Contact Email</label>
                <input
                  type="email"
                  value={form.contact_email}
                  onChange={(e) => updateField('contact_email', e.target.value)}
                  placeholder="email@company.com"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Source URL</label>
                <input
                  type="url"
                  value={form.source_url}
                  onChange={(e) => updateField('source_url', e.target.value)}
                  placeholder="Where you found this lead"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Known Information</label>
                <textarea
                  value={form.known_info}
                  onChange={(e) => updateField('known_info', e.target.value)}
                  placeholder="What do you know about this company? Import history, product focus, size, etc."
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
                {submitting ? 'Adding...' : 'Add Lead'}
              </button>
              <button
                type="button"
                onClick={() => setForm(initialForm)}
                className="px-6 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Clear Form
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
                  <p className="font-medium text-slate-800 mb-2">CSV Format Requirements</p>
                  <ul className="text-slate-600 space-y-1 text-xs">
                    <li>• First row must be headers</li>
                    <li>• Required column: company_name</li>
                    <li>• Optional columns: website, country, company_type, target_product, known_info, source_url, contact_name, contact_email, notes</li>
                    <li>• Duplicates (by company_name or website) will be automatically skipped</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Upload CSV File</label>
              <input
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100 file:cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Or paste CSV content directly</label>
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
                  Load example template
                </button>
                <button
                  type="button"
                  onClick={() => setCsvContent('')}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  Clear
                </button>
              </div>
            </div>

            {csvResult && (
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <h4 className="font-medium text-slate-800 mb-3">Import Results</h4>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-2xl font-bold text-slate-800">{csvResult.total}</p>
                    <p className="text-xs text-slate-500">Total Rows</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-green-600">{csvResult.imported}</p>
                    <p className="text-xs text-slate-500">Imported</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-amber-600">{csvResult.duplicates}</p>
                    <p className="text-xs text-slate-500">Duplicates</p>
                  </div>
                </div>
                {csvResult.errors?.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    <p className="text-xs text-red-600 font-medium mb-1">Errors ({csvResult.errors.length})</p>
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
              {csvImporting ? 'Importing...' : 'Import CSV'}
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
                    产品 / 关键词 <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      value={searchForm.keyword}
                      onChange={(e) => setSearchForm(prev => ({ ...prev, keyword: e.target.value }))}
                      placeholder="e.g., RV Hydraulic Leveling System"
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    目标国家 <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={searchForm.country}
                    onChange={(e) => setSearchForm(prev => ({ ...prev, country: e.target.value }))}
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    required
                  >
                    <option value="">选择国家...</option>
                    {searchCountries.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">买家类型</label>
                  <select
                    value={searchForm.buyer_type}
                    onChange={(e) => setSearchForm(prev => ({ ...prev, buyer_type: e.target.value }))}
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">不限定（AI 判断）</option>
                    {searchBuyerTypes.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">结果数量</label>
                  <select
                    value={searchForm.num_results}
                    onChange={(e) => setSearchForm(prev => ({ ...prev, num_results: parseInt(e.target.value, 10) }))}
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value={5}>5 条</option>
                    <option value={10}>10 条</option>
                    <option value={20}>20 条</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">搜索模式</label>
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
                    {searching ? '搜索中...' : '开始搜索'}
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Broad Search：广撒网，覆盖较多潜在企业；High-intent Search：只找带有进口/分销信号的页面。
                搜索结果来自真实 Google 搜索，后端未配置 Key 或调用失败时不会返回模拟数据。
              </p>
            </form>

            {/* Result meta */}
            {searchInfo && (
              <div className="border-t border-slate-200 pt-5 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">
                    {searchInfo.keyword} · {searchInfo.country}
                  </span>
                  <span>共 {searchResults.length} 条</span>
                  <span>API 请求 {searchInfo.api_requests} 次</span>
                  {searchInfo.filtered_count > 0 && <span>已过滤 {searchInfo.filtered_count} 个非企业页面</span>}
                  {searchInfo.fromHistory && (
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded">
                      历史记录 #{searchInfo.history_id}
                    </span>
                  )}
                </div>
                {searchInfo.queries.length > 0 && (
                  <p className="text-xs text-slate-400">实际查询：{searchInfo.queries.join('  |  ')}</p>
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
                  全选
                </label>
                <span className="text-sm text-slate-500">已选 {selectedKeys.length} 条</span>
                <button
                  onClick={handleImportSelected}
                  disabled={selectedKeys.length === 0 || importing}
                  className="ml-auto bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {importing ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                  {importing ? '导入中...' : '批量导入 CRM'}
                </button>
              </div>
            )}

            {/* Import summary */}
            {importSummary && (
              <div className={`rounded-lg border p-4 ${
                importSummary.imported_count > 0 ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'
              }`}>
                <p className={`text-sm font-medium ${importSummary.imported_count > 0 ? 'text-green-800' : 'text-amber-800'}`}>
                  导入结果：成功 {importSummary.imported_count} 条 / 跳过 {importSummary.skipped_count} 条
                </p>
                {importSummary.skipped.length > 0 && (
                  <div className="mt-2 space-y-1 text-xs text-slate-600 max-h-32 overflow-y-auto">
                    {importSummary.skipped.map((s, i) => (
                      <div key={`${s.company_name}-${i}`}>
                        • {s.company_name || '(无公司名)'} — {skipReasonLabel(s.reason)}
                        {s.existing_lead_id ? `（CRM ID: ${s.existing_lead_id}）` : ''}
                      </div>
                    ))}
                  </div>
                )}
                {importSummary.imported_count > 0 && (
                  <p className="mt-2 text-xs text-green-700">
                    已生成 CRM 新客户（状态 New，含来源链接与证据备注）。可到 CRM 查看，或在 Lead Analysis 中进一步分析。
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
                      <th className="px-3 py-3 font-medium">公司名</th>
                      <th className="px-3 py-3 font-medium">域名 / 官网</th>
                      <th className="px-3 py-3 font-medium">国家</th>
                      <th className="px-3 py-3 font-medium">买家类型 (AI)</th>
                      <th className="px-3 py-3 font-medium">验证状态</th>
                      <th className="px-3 py-3 font-medium">邮箱</th>
                      <th className="px-3 py-3 font-medium text-right">操作</th>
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
                                已在CRM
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
                              {r.buyer_type_guess || 'Unknown'}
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
                              title="从当前结果中排除（不删除任何数据）"
                            >
                              排除
                            </button>
                          </td>
                        </tr>

                        {expandedKey === r.index && (
                          <tr className="border-b border-slate-100 bg-slate-50">
                            <td colSpan={8} className="px-5 py-4">
                              <div className="space-y-4 text-sm">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">搜索摘要 (Snippet)</p>
                                    <p className="text-slate-700">{r.snippet || '-'}</p>
                                  </div>
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">官网描述 (Description)</p>
                                    <p className="text-slate-700">{r.description || '-'}</p>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">联系人</p>
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-2">
                                        <Mail size={14} className="text-slate-400 shrink-0" />
                                        {r.contact_email
                                          ? <a href={`mailto:${r.contact_email}`} className="text-primary-600 hover:underline break-all">{r.contact_email}</a>
                                          : <span className="text-slate-400">未找到邮箱</span>}
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <Phone size={14} className="text-slate-400 shrink-0" />
                                        {r.contact_phone
                                          ? <span className="text-slate-700">{r.contact_phone}</span>
                                          : <span className="text-slate-400">未找到电话</span>}
                                      </div>
                                    </div>
                                  </div>
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">验证状态说明</p>
                                    <p className="text-slate-600">{verificationNote(r.verification_status)}</p>
                                  </div>
                                </div>

                                <div>
                                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">证据页面 / 来源</p>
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
                                      <p className="text-xs text-slate-400">暂无已抓取的证据页面（后端仅对前 5 家企业抓取官网/联系页）</p>
                                    )}
                                    {r.source_url && (
                                      <a
                                        href={r.source_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-primary-600 hover:underline break-all"
                                      >
                                        <ExternalLink size={12} className="shrink-0" />
                                        查看来源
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
                <h3 className="font-semibold text-slate-700 mb-1">还没有搜索结果</h3>
                <p className="text-sm text-slate-500">填写关键词和国家后点击「开始搜索」，或点击下方历史记录重新查看。</p>
              </div>
            )}

            {/* Search history */}
            <div className="border-t border-slate-200 pt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <History size={16} className="text-primary-600" />
                  搜索历史
                </h3>
                <p className="text-xs text-slate-500">点击关键词可重新加载当时的搜索结果</p>
              </div>

              {historyTotals && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.searches}</p>
                    <p className="text-xs text-slate-500">累计搜索次数</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.api_requests}</p>
                    <p className="text-xs text-slate-500">累计 API 请求</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.results_found}</p>
                    <p className="text-xs text-slate-500">累计结果</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-slate-800">{historyTotals.results_imported}</p>
                    <p className="text-xs text-slate-500">累计导入</p>
                  </div>
                </div>
              )}

              {historyItems.length === 0 ? (
                <p className="text-sm text-slate-500">暂无搜索记录。</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-slate-500 bg-slate-50 border-b border-slate-200">
                        <th className="px-4 py-2.5 font-medium">时间</th>
                        <th className="px-4 py-2.5 font-medium">关键词</th>
                        <th className="px-4 py-2.5 font-medium">国家</th>
                        <th className="px-4 py-2.5 font-medium">结果数</th>
                        <th className="px-4 py-2.5 font-medium">导入数</th>
                        <th className="px-4 py-2.5 font-medium">状态</th>
                        <th className="px-4 py-2.5 font-medium text-right">操作</th>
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
                              {h.buyer_type || '不限类型'} · {h.mode === 'high_intent' ? 'High-intent' : 'Broad'}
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
                              title="删除这条搜索记录"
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
