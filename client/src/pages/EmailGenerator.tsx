import { useState, useEffect } from 'react';
import { api } from '../api';
import type { Lead } from '../types';
import { useI18n } from '../i18n';
import { Search, Mail, Loader2, Copy, Save, RotateCcw, Check, Edit3, FileText } from 'lucide-react';

interface EmailVariant {
  email_type: string;
  subject: string;
  content: string;
}

interface GeneratedEmails {
  first_contact: EmailVariant;
  follow_up_1: EmailVariant;
  follow_up_2: EmailVariant;
  is_mock: boolean;
}

const emailTypes = [
  { key: 'first_contact', label: 'First Contact', desc: 'Initial outreach email' },
  { key: 'follow_up_1', label: 'Follow-up #1', desc: 'First follow-up after no response' },
  { key: 'follow_up_2', label: 'Follow-up #2', desc: 'Second/final follow-up' },
];

export default function EmailGeneratorPage() {
  const { t } = useI18n();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [emails, setEmails] = useState<GeneratedEmails | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [activeType, setActiveType] = useState<string>('first_contact');
  const [editedContent, setEditedContent] = useState('');
  const [editedSubject, setEditedSubject] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ type: string; text: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadLeads();
  }, []);

  useEffect(() => {
    if (emails && activeType) {
      const variant = (emails as any)[activeType] as EmailVariant;
      if (variant) {
        setEditedContent(variant.content);
        setEditedSubject(variant.subject);
        setEditing(false);
      }
    }
  }, [emails, activeType]);

  async function loadLeads() {
    try {
      setLoading(true);
      const res: any = await api.getLeads({ per_page: '50' });
      setLeads(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function generateEmails() {
    if (!selectedLead) return;
    setGenerating(true);
    setMessage(null);
    try {
      const res: any = await api.generateEmails(selectedLead.id);
      setEmails(res.data);
      setMessage({ type: 'success', text: t('eg.emails_generated', { mode: res.mode }) });
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setGenerating(false);
    }
  }

  async function saveEmail() {
    if (!selectedLead || !editedSubject || !editedContent) {
      setMessage({ type: 'error', text: t('eg.email_save_err') });
      return;
    }
    try {
      await api.saveEmail({
        lead_id: selectedLead.id,
        email_type: activeType,
        subject: editedSubject,
        content: editedContent,
      });
      setMessage({ type: 'success', text: t('eg.email_saved') });
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(`Subject: ${editedSubject}\n\n${editedContent}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage({ type: 'error', text: t('eg.copy_fail') });
    }
  }

  const filteredLeads = leads.filter(l => 
    l.company_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Lead List */}
      <div className="lg:col-span-1">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="font-semibold text-slate-800 mb-3">{t('eg.select_customer')}</h3>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('eg.search_leads')}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>
          <div className="max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-slate-400 text-sm">{t('eg.loading')}</div>
            ) : filteredLeads.length === 0 ? (
              <div className="p-8 text-center">
                <Mail size={32} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm text-slate-500">{t('eg.no_leads')}</p>
              </div>
            ) : (
              filteredLeads.map((lead) => (
                <button
                  key={lead.id}
                  onClick={() => setSelectedLead(lead)}
                  className={`w-full text-left p-4 border-b border-slate-100 hover:bg-slate-50 transition-colors ${
                    selectedLead?.id === lead.id ? 'bg-primary-50 border-l-2 border-l-primary-600' : ''
                  }`}
                >
                  <p className="font-medium text-sm text-slate-800 truncate">{lead.company_name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{lead.target_product || t('eg.no_product')} • {lead.country || ''}</p>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Email Editor */}
      <div className="lg:col-span-3 space-y-6">
        {/* Messages */}
        {message && (
          <div className={`p-4 rounded-lg text-sm ${
            message.type === 'success' ? 'bg-green-50 text-green-800 border border-green-200' :
            'bg-red-50 text-red-800 border border-red-200'
          }`}>
            {message.text}
          </div>
        )}

        {!selectedLead ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Mail size={48} className="mx-auto text-slate-300 mb-4" />
            <h3 className="font-semibold text-slate-700 mb-2">{t('eg.pick_customer')}</h3>
            <p className="text-sm text-slate-500">{t('eg.pick_customer_hint')}</p>
          </div>
        ) : (
          <>
            {/* Lead header + Generate button */}
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">{selectedLead.company_name}</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {t('eg.product')}: {selectedLead.target_product || t('eg.not_specified')} | {t('eg.grade')}: {selectedLead.lead_grade} | {t('eg.status')}: {selectedLead.lead_status}
                  </p>
                </div>
                <button
                  onClick={generateEmails}
                  disabled={generating}
                  className="bg-primary-600 text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {generating ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                  {generating ? t('eg.generating') : emails ? t('eg.regenerate') : t('eg.generate')}
                </button>
              </div>
            </div>

            {emails ? (
              <>
                {/* Email Type Tabs */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="border-b border-slate-200 flex">
                    {emailTypes.map((type) => (
                      <button
                        key={type.key}
                        onClick={() => setActiveType(type.key)}
                        className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                          activeType === type.key 
                            ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' 
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        <div className="text-sm">{type.label}</div>
                        <div className="text-xs text-slate-400 font-normal mt-0.5">{type.desc}</div>
                      </button>
                    ))}
                  </div>

                  {/* Mock badge */}
                  {emails.is_mock && (
                    <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-700 flex items-center gap-2">
                      {t('eg.mock_warn')}
                    </div>
                  )}

                  {/* Editor */}
                  <div className="p-6 space-y-4">
                    {/* Subject */}
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1.5">{t('eg.subject')}</label>
                      <input
                        type="text"
                        value={editedSubject}
                        onChange={(e) => setEditedSubject(e.target.value)}
                        disabled={!editing}
                        className={`w-full px-4 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                          editing ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-50'
                        }`}
                      />
                    </div>

                    {/* Content */}
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1.5">{t('eg.email_content')}</label>
                      <textarea
                        value={editedContent}
                        onChange={(e) => setEditedContent(e.target.value)}
                        disabled={!editing}
                        rows={16}
                        className={`w-full px-4 py-3 border rounded-lg text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none ${
                          editing ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-50'
                        }`}
                      />
                    </div>

                    {/* Placeholder tips */}
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700">
                      {t('eg.placeholder_tip')}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <button
                        onClick={() => setEditing(!editing)}
                        className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
                          editing ? 'bg-slate-700 text-white hover:bg-slate-800' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Edit3 size={14} />
                        {editing ? t('eg.done_editing') : t('eg.edit_email')}
                      </button>
                      <button
                        onClick={copyEmail}
                        className="bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-700 flex items-center gap-2"
                      >
                        {copied ? <Check size={14} /> : <Copy size={14} />}
                        {copied ? t('eg.copied') : t('eg.copy')}
                      </button>
                      <button
                        onClick={saveEmail}
                        className="bg-accent-500 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-accent-600 flex items-center gap-2"
                      >
                        <Save size={14} />
                        {t('eg.save_to_crm')}
                      </button>
                      <button
                        onClick={generateEmails}
                        disabled={generating}
                        className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 flex items-center gap-2 disabled:opacity-50"
                      >
                        <RotateCcw size={14} />
                        {t('eg.regenerate')}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <FileText size={48} className="mx-auto text-slate-300 mb-4" />
                <h3 className="font-semibold text-slate-700 mb-2">{t('eg.no_emails_yet')}</h3>
                <p className="text-sm text-slate-500 mb-4">{t('eg.no_emails_hint')}</p>
                <button
                  onClick={generateEmails}
                  disabled={generating}
                  className="bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2 mx-auto"
                >
                  {generating ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                  {generating ? t('eg.generating') : t('eg.generate')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
