import React, { useState } from 'react';
import { api } from '../api';
import { Plus, Upload, FileText, AlertTriangle, CheckCircle, Loader2, X } from 'lucide-react';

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

export default function FindBuyers() {
  const [form, setForm] = useState<LeadFormData>(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [csvContent, setCsvContent] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'manual' | 'csv'>('manual');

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

  const csvTemplate = `company_name,website,country,company_type,target_product,known_info,source_url,contact_name,contact_email,notes
ABC RV Parts,https://abcrv.com,United States,RV Parts Distributor,RV Hydraulic Leveling System,Established 2005 in Florida,https://abcrv.com/about,John Smith,john@abcrv.com,Interested in hydraulic leveling kits
XYZ Trailer Supply,https://xyztrailer.ca,Canada,Trailer Parts Distributor,RV Hydraulic Leveling System,Wholesale distributor in Ontario,https://xyztrailer.ca,Mary Jane,mary@xyztrailer.ca,`;

  return (
    <div className="max-w-4xl">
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
      </div>
    </div>
  );
}
