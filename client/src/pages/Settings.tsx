import { useState, useEffect } from 'react';
import { api, getAuthToken, setAuthToken, clearAuthToken } from '../api';
import type { AppSettings, SearchTotals } from '../types';
import { Save, Key, Package, Globe, Check, Lock, Loader2, AlertTriangle, Zap, Palette, Shield, Search, MessageSquare } from 'lucide-react';
import { useI18n } from '../i18n';
import type { Locale, AiOutputLang } from '../i18n';

export default function Settings() {
  const { t, ui, setUi, ai, setAi } = useI18n();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [form, setForm] = useState({
    api_base_url: '',
    api_model: '',
    api_key: '',
    product_name: '',
    product_description: '',
    target_markets: '',
    target_company_types: '',
    product_keywords: '',
    importer_keywords: '',
    industry_keywords: '',
    ai_email_style: 'Professional',
  });
  const [apiToken, setApiToken] = useState(getAuthToken());
  const [tokenSavedMsg, setTokenSavedMsg] = useState('');
  const [originalApiKeyConfigured, setOriginalApiKeyConfigured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [serper, setSerper] = useState<{ configured: boolean; totals: SearchTotals } | null>(null);
  const [serperLoading, setSerperLoading] = useState(false);

  useEffect(() => {
    loadSettings();
    loadSerperStatus();
  }, []);

  async function loadSerperStatus() {
    try {
      setSerperLoading(true);
      const res: any = await api.getSearchHistory(1);
      if (res.success) {
        setSerper({
          configured: !!res.data.serper_configured,
          totals: res.data.totals || { searches: 0, api_requests: 0, results_found: 0, results_imported: 0 },
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSerperLoading(false);
    }
  }

  async function loadSettings() {
    try {
      const res: any = await api.getSettings();
      if (res.success) {
        setSettings(res.data);
        setOriginalApiKeyConfigured(res.data.api_key_configured || false);
        setForm({
          api_base_url: res.data.api_base_url || '',
          api_model: res.data.api_model || '',
          api_key: '',
          product_name: res.data.product_name || '',
          product_description: res.data.product_description || '',
          target_markets: res.data.target_markets || '',
          target_company_types: res.data.target_company_types || '',
          product_keywords: res.data.product_keywords || '',
          importer_keywords: res.data.importer_keywords || '',
          industry_keywords: res.data.industry_keywords || '',
          ai_email_style: res.data.ai_email_style || 'Professional',
        });
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      const updateData: any = {
        product_name: form.product_name,
        product_description: form.product_description,
        target_markets: form.target_markets,
        target_company_types: form.target_company_types,
        product_keywords: form.product_keywords,
        importer_keywords: form.importer_keywords,
        industry_keywords: form.industry_keywords,
        ai_email_style: form.ai_email_style,
      };
      
      if (form.api_base_url.trim()) updateData.api_base_url = form.api_base_url.trim();
      if (form.api_model.trim()) updateData.api_model = form.api_model.trim();
      if (form.api_key.trim() && !form.api_key.includes('****')) updateData.api_key = form.api_key.trim();
      
      await api.updateSettings(updateData);
      await loadSettings();
      setMessage({ type: 'success', text: t('set.saved') });
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res: any = await api.testConnection();
      if (res.success && res.data?.success) {
        setTestResult({ success: true, message: t('set.connected', { model: res.data.model, latency: res.data.latency_ms }) });
      } else {
        setTestResult({ success: false, message: t('set.failed', { msg: res.data?.error || res.error || 'Unknown' }) });
      }
    } catch (err: any) {
      setTestResult({ success: false, message: t('set.error', { msg: err.message }) });
    } finally {
      setTesting(false);
    }
  }

  function updateField(field: string, value: string) {
    setForm(prev => ({ ...prev, [field]: value }));
  }

  void form; void originalApiKeyConfigured;

  return (
    <div className="max-w-4xl space-y-6">
      {/* Status Banner */}
      <div className={`rounded-xl p-5 border flex items-start gap-4 ${
        settings?.is_mock_mode 
          ? 'bg-amber-50 border-amber-200' 
          : 'bg-green-50 border-green-200'
      }`}>
        {settings?.is_mock_mode ? (
          <AlertTriangle size={24} className="text-amber-600 shrink-0" />
        ) : (
          <Check size={24} className="text-green-600 shrink-0" />
        )}
        <div>
          <h3 className={`font-semibold ${settings?.is_mock_mode ? 'text-amber-800' : 'text-green-800'}`}>
            {settings?.is_mock_mode ? t('set.mock_mode') : t('set.real_mode')}
          </h3>
          <p className={`text-sm mt-1 ${settings?.is_mock_mode ? 'text-amber-700' : 'text-green-700'}`}>
            {settings?.is_mock_mode 
              ? t('set.mock_hint') 
              : t('set.real_hint')
            }
          </p>
        </div>
      </div>

      {/* Message */}
      {message && (
        <div className={`p-4 rounded-lg text-sm flex items-center gap-2 ${
          message.type === 'success' 
            ? 'bg-green-50 text-green-800 border border-green-200' 
            : 'bg-red-50 text-red-800 border border-red-200'
        }`}>
          {message.type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}
          {message.text}
        </div>
      )}

      {/* Product Configuration */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
            <Package size={20} className="text-blue-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{t('set.prod_config')}</h3>
            <p className="text-xs text-slate-500">{t('set.prod_config_hint')}</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.product_name')}</label>
            <input
              type="text"
              value={form.product_name}
              onChange={(e) => updateField('product_name', e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.product_desc')}</label>
            <textarea
              value={form.product_description}
              onChange={(e) => updateField('product_description', e.target.value)}
              rows={3}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </div>
        </div>
      </div>

      {/* Target Markets */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
            <Globe size={20} className="text-green-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{t('set.target_markets')}</h3>
            <p className="text-xs text-slate-500">{t('set.target_markets_hint')}</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.target_countries')}</label>
            <textarea
              value={form.target_markets}
              onChange={(e) => updateField('target_markets', e.target.value)}
              rows={2}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none font-mono"
              placeholder="United States, Canada, Australia, United Kingdom, Germany"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.target_company_types')}</label>
            <textarea
              value={form.target_company_types}
              onChange={(e) => updateField('target_company_types', e.target.value)}
              rows={2}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none font-mono"
              placeholder="RV Parts Distributors, RV Parts Importers, RV Manufacturers"
            />
          </div>
        </div>
      </div>

      {/* API Auth Token */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
            <Shield size={20} className="text-green-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{t('set.api_token')}</h3>
            <p className="text-xs text-slate-500">{t('set.api_token_hint')}</p>
          </div>
        </div>
        <div className="p-5 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('set.auth_token')}</label>
            <input
              type="password"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              placeholder={t('set.enter_token')}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (apiToken.trim()) {
                  setAuthToken(apiToken.trim());
                  setTokenSavedMsg(t('set.token_saved'));
                } else {
                  clearAuthToken();
                  setTokenSavedMsg(t('set.token_cleared'));
                }
                setTimeout(() => setTokenSavedMsg(''), 3000);
              }}
              className="px-4 py-2 bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-slate-900"
            >
              {t('set.save_token')}
            </button>
            {apiToken && (
              <button
                onClick={() => { setApiToken(''); clearAuthToken(); setTokenSavedMsg(t('set.token_cleared')); setTimeout(() => setTokenSavedMsg(''), 3000); }}
                className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100"
              >
                {t('set.clear')}
              </button>
            )}
            {tokenSavedMsg && <span className="text-sm text-green-600">{tokenSavedMsg}</span>}
          </div>
          <p className="text-xs text-slate-400">{t('set.token_note')}</p>
        </div>
      </div>

      {/* Serper Search API */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${serper?.configured ? 'bg-green-100' : 'bg-amber-100'}`}>
            <Search size={20} className={serper?.configured ? 'text-green-600' : 'text-amber-600'} />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-slate-800">{t('set.serper_title')}</h3>
            <p className="text-xs text-slate-500">{t('set.serper_hint')}</p>
          </div>
          {serperLoading ? (
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Loader2 size={12} className="animate-spin" /> {t('set.loading')}
            </span>
          ) : serper && (
            <span className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 ${
              serper.configured ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
            }`}>
              {serper.configured ? <Check size={12} /> : <AlertTriangle size={12} />}
              {serper.configured ? t('set.serper_configured') : t('set.serper_not_configured')}
            </span>
          )}
        </div>
        <div className="p-5 space-y-4">
          {serper && !serper.configured && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{t('set.serper_need_config')}</span>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.searches ?? 0}</p>
              <p className="text-xs text-slate-500">{t('set.total_searches')}</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.api_requests ?? 0}</p>
              <p className="text-xs text-slate-500">{t('set.total_api_requests')}</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.results_found ?? 0}</p>
              <p className="text-xs text-slate-500">{t('set.total_results')}</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.results_imported ?? 0}</p>
              <p className="text-xs text-slate-500">{t('set.total_imported')}</p>
            </div>
          </div>
          <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100">
            {t('set.serper_note')}
          </p>
        </div>
      </div>

      {/* AI API Configuration */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
            <Key size={20} className="text-purple-600" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-slate-800">{t('set.ai_api')}</h3>
            <p className="text-xs text-slate-500">{t('set.ai_api_hint')}</p>
          </div>
          {originalApiKeyConfigured && (
            <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium flex items-center gap-1">
              <Lock size={10} /> {t('set.api_key_saved')}
            </span>
          )}
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-500 bg-blue-50 p-3 rounded-lg border border-blue-100">
            {t('set.ai_api_note')}
          </p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.api_base_url')}</label>
            <input
              type="text"
              value={form.api_base_url}
              onChange={(e) => updateField('api_base_url', e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.api_model')}</label>
            <input
              type="text"
              value={form.api_model}
              onChange={(e) => updateField('api_model', e.target.value)}
              placeholder="gpt-4o-mini or deepseek-chat"
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('set.api_key')}</label>
            <div className="relative">
              <input
                type="password"
                value={form.api_key}
                onChange={(e) => updateField('api_key', e.target.value)}
                placeholder={originalApiKeyConfigured ? t('set.api_key_keep') : 'sk-...'}
                className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
              />
            </div>
            <p className="text-xs text-slate-500 mt-1">{t('set.api_key_note')}</p>
          </div>
        </div>
      </div>

      {/* Test Connection */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h4 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
          <Zap size={16} className="text-amber-600" />
          {t('set.test_conn')}
        </h4>
        <p className="text-xs text-slate-500 mb-3">{t('set.test_conn_hint')}</p>
        <div className="flex items-center gap-3">
          <button
            onClick={handleTestConnection}
            disabled={testing}
            className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 disabled:opacity-50 flex items-center gap-2"
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
            {testing ? t('set.testing') : t('set.test_conn_now')}
          </button>
          {testResult && (
            <span className={`text-sm ${testResult.success ? 'text-green-600' : 'text-red-600'}`}>
              {testResult.message}
            </span>
          )}
        </div>
      </div>

      {/* AI Email Style */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
            <Palette size={20} className="text-orange-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{t('set.email_style')}</h3>
            <p className="text-xs text-slate-500">{t('set.email_style_hint')}</p>
          </div>
        </div>
        <div className="p-5">
          <select
            value={form.ai_email_style}
            onChange={(e) => updateField('ai_email_style', e.target.value)}
            className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="Professional">{t('set.style_professional')}</option>
            <option value="Concise">{t('set.style_concise')}</option>
            <option value="Consultative">{t('set.style_consultative')}</option>
            <option value="Friendly">{t('set.style_friendly')}</option>
          </select>
        </div>
      </div>

      {/* Scoring Keywords */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800">{t('set.scoring_keywords')}</h3>
          <p className="text-xs text-slate-500">{t('set.scoring_hint')}</p>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('set.keyword_match')}</label>
            <input
              type="text"
              value={form.product_keywords}
              onChange={(e) => updateField('product_keywords', e.target.value)}
              placeholder="leveling,hydraulic,rv,trailer..."
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('set.keyword_importer')}</label>
            <input
              type="text"
              value={form.importer_keywords}
              onChange={(e) => updateField('importer_keywords', e.target.value)}
              placeholder="importer,distributor,wholesale..."
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">{t('set.keyword_industry')}</label>
            <input
              type="text"
              value={form.industry_keywords}
              onChange={(e) => updateField('industry_keywords', e.target.value)}
              placeholder="rv,trailer,automotive..."
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
        </div>
      </div>

      {/* Interface Language */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center">
            <Globe size={20} className="text-indigo-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{t('set.language')}</h3>
            <p className="text-xs text-slate-500">{t('set.language_hint')}</p>
          </div>
        </div>
        <div className="p-5">
          <select
            value={ui}
            onChange={(e) => setUi(e.target.value as Locale)}
            className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="en-US">{t('set.lang_english')}</option>
            <option value="zh-CN">{t('set.lang_chinese')}</option>
          </select>
        </div>
      </div>

      {/* AI Output Language */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-10 h-10 bg-teal-100 rounded-lg flex items-center justify-center">
            <MessageSquare size={20} className="text-teal-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{t('set.ai_output_lang')}</h3>
            <p className="text-xs text-slate-500">{t('set.ai_output_lang_hint')}</p>
          </div>
        </div>
        <div className="p-5">
          <select
            value={ai}
            onChange={(e) => setAi(e.target.value as AiOutputLang)}
            className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="English">{t('set.ai_output_english')}</option>
            <option value="简体中文">{t('set.ai_output_chinese')}</option>
          </select>
        </div>
      </div>

      {/* Save Button */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between">
        <div>
          <h4 className="font-semibold text-slate-800">{t('set.save_changes')}</h4>
          <p className="text-xs text-slate-500 mt-0.5">{t('set.save_changes_hint')}</p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {saving ? t('set.saving') : t('set.save_changes')}
        </button>
      </div>
    </div>
  );
}
