import { useState, useEffect } from 'react';
import { api, getAuthToken, setAuthToken, clearAuthToken } from '../api';
import type { AppSettings, SearchTotals } from '../types';
import { Save, Key, Package, Globe, Check, Lock, Loader2, AlertTriangle, Zap, Palette, Shield, Search } from 'lucide-react';

export default function Settings() {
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
      setMessage({ type: 'success', text: 'Settings saved successfully!' });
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
        setTestResult({ success: true, message: `✅ Connected! Model: ${res.data.model}, Latency: ${res.data.latency_ms}ms` });
      } else {
        setTestResult({ success: false, message: `❌ Failed: ${res.data?.error || res.error || 'Unknown'}` });
      }
    } catch (err: any) {
      setTestResult({ success: false, message: `❌ Error: ${err.message}` });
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
            {settings?.is_mock_mode ? 'Mock AI Mode Active' : 'Real AI Mode Active'}
          </h3>
          <p className={`text-sm mt-1 ${settings?.is_mock_mode ? 'text-amber-700' : 'text-green-700'}`}>
            {settings?.is_mock_mode 
              ? 'Configure your AI API key below to use real AI analysis. All features work in Mock mode, but analysis results are generated locally.' 
              : 'AI API is configured. Analysis and email generation will use real AI models.'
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
            <h3 className="font-semibold text-slate-800">Product Configuration</h3>
            <p className="text-xs text-slate-500">Define what product you're exporting</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Product Name</label>
            <input
              type="text"
              value={form.product_name}
              onChange={(e) => updateField('product_name', e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Product Description</label>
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
            <h3 className="font-semibold text-slate-800">Target Markets</h3>
            <p className="text-xs text-slate-500">Comma-separated country names</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Target Countries</label>
            <textarea
              value={form.target_markets}
              onChange={(e) => updateField('target_markets', e.target.value)}
              rows={2}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none font-mono"
              placeholder="United States, Canada, Australia, United Kingdom, Germany"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Target Company Types</label>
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
            <h3 className="font-semibold text-slate-800">API Access Token</h3>
            <p className="text-xs text-slate-500">Bearer token required to call the API. Stored locally in your browser session only.</p>
          </div>
        </div>
        <div className="p-5 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Auth Token (Bearer)</label>
            <input
              type="password"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              placeholder="Enter your API token..."
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (apiToken.trim()) {
                  setAuthToken(apiToken.trim());
                  setTokenSavedMsg('✅ Token saved');
                } else {
                  clearAuthToken();
                  setTokenSavedMsg('Token cleared');
                }
                setTimeout(() => setTokenSavedMsg(''), 3000);
              }}
              className="px-4 py-2 bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-slate-900"
            >
              Save Token
            </button>
            {apiToken && (
              <button
                onClick={() => { setApiToken(''); clearAuthToken(); setTokenSavedMsg('Token cleared'); setTimeout(() => setTokenSavedMsg(''), 3000); }}
                className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100"
              >
                Clear
              </button>
            )}
            {tokenSavedMsg && <span className="text-sm text-green-600">{tokenSavedMsg}</span>}
          </div>
          <p className="text-xs text-slate-400">💡 This is the token your backend expects (set via Vercel env <code className="bg-slate-100 px-1 rounded">AUTH_TOKEN</code>). Without it, all API calls return 401.</p>
        </div>
      </div>

      {/* Serper Search API */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${serper?.configured ? 'bg-green-100' : 'bg-amber-100'}`}>
            <Search size={20} className={serper?.configured ? 'text-green-600' : 'text-amber-600'} />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-slate-800">Serper 搜索 API</h3>
            <p className="text-xs text-slate-500">AI 搜索真实买家的数据源（Google 搜索），Key 只存放在服务端环境变量</p>
          </div>
          {serperLoading ? (
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Loader2 size={12} className="animate-spin" /> 读取中...
            </span>
          ) : serper && (
            <span className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 ${
              serper.configured ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
            }`}>
              {serper.configured ? <Check size={12} /> : <AlertTriangle size={12} />}
              {serper.configured ? '已配置' : '未配置'}
            </span>
          )}
        </div>
        <div className="p-5 space-y-4">
          {serper && !serper.configured && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                未配置。需要在 Vercel 项目的环境变量中新增
                <code className="bg-amber-100 px-1 rounded mx-1">SERPER_API_KEY</code>
                后重新部署。未配置时搜索接口返回 503，且不会返回模拟数据。
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.searches ?? 0}</p>
              <p className="text-xs text-slate-500">累计搜索次数</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.api_requests ?? 0}</p>
              <p className="text-xs text-slate-500">累计 API 请求</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.results_found ?? 0}</p>
              <p className="text-xs text-slate-500">累计结果数</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-center">
              <p className="text-xl font-bold text-slate-800">{serper?.totals.results_imported ?? 0}</p>
              <p className="text-xs text-slate-500">累计导入数</p>
            </div>
          </div>
          <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100">
            🔒 出于安全考虑，这里不提供 API Key 输入框。Key 只允许配置在服务端环境变量
            <code className="bg-slate-100 px-1 rounded mx-1">SERPER_API_KEY</code>
            中，前端永远不会接触明文 Key。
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
            <h3 className="font-semibold text-slate-800">AI API Configuration</h3>
            <p className="text-xs text-slate-500">Configure your AI provider to enable real AI analysis</p>
          </div>
          {originalApiKeyConfigured && (
            <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium flex items-center gap-1">
              <Lock size={10} /> API Key Saved
            </span>
          )}
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-500 bg-blue-50 p-3 rounded-lg border border-blue-100">
            💡 兼容 OpenAI 格式的 API。支持 OpenAI、Azure OpenAI、Groq、Together AI 等。API Key 仅保存在后端，不会暴露给前端。
          </p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">API Base URL</label>
            <input
              type="text"
              value={form.api_base_url}
              onChange={(e) => updateField('api_base_url', e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">API Model</label>
            <input
              type="text"
              value={form.api_model}
              onChange={(e) => updateField('api_model', e.target.value)}
              placeholder="gpt-4o-mini or deepseek-chat"
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">API Key</label>
            <div className="relative">
              <input
                type="password"
                value={form.api_key}
                onChange={(e) => updateField('api_key', e.target.value)}
                placeholder={originalApiKeyConfigured ? 'Leave blank to keep existing key' : 'sk-...'}
                className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
              />
            </div>
            <p className="text-xs text-slate-500 mt-1">🔒 Your API Key is stored securely on the server and never sent to the browser.</p>
          </div>
        </div>
      </div>

      {/* Test Connection */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h4 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
          <Zap size={16} className="text-amber-600" />
          Test AI Connection
        </h4>
        <p className="text-xs text-slate-500 mb-3">Send a quick ping to your configured AI model to verify API key, endpoint, and network connectivity.</p>
        <div className="flex items-center gap-3">
          <button
            onClick={handleTestConnection}
            disabled={testing}
            className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 disabled:opacity-50 flex items-center gap-2"
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
            {testing ? 'Testing...' : 'Test Connection Now'}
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
            <h3 className="font-semibold text-slate-800">Email Writing Style</h3>
            <p className="text-xs text-slate-500">Choose how your development emails should sound</p>
          </div>
        </div>
        <div className="p-5">
          <select
            value={form.ai_email_style}
            onChange={(e) => updateField('ai_email_style', e.target.value)}
            className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="Professional">Professional — formal, traditional B2B tone</option>
            <option value="Concise">Concise — short, direct, no fluff</option>
            <option value="Consultative">Consultative — advisor-style, problem-solution focused</option>
            <option value="Friendly">Friendly — warmer, more conversational</option>
          </select>
        </div>
      </div>

      {/* Scoring Keywords */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h3 className="font-semibold text-slate-800">Scoring Keywords</h3>
          <p className="text-xs text-slate-500">Comma-separated keywords used in lead scoring. Adapt when switching products/industries.</p>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Product Match (30 pts)</label>
            <input
              type="text"
              value={form.product_keywords}
              onChange={(e) => updateField('product_keywords', e.target.value)}
              placeholder="leveling,hydraulic,rv,trailer..."
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Importer/Distributor (25 pts)</label>
            <input
              type="text"
              value={form.importer_keywords}
              onChange={(e) => updateField('importer_keywords', e.target.value)}
              placeholder="importer,distributor,wholesale..."
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Industry Relevance (20 pts)</label>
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

      {/* Save Button */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between">
        <div>
          <h4 className="font-semibold text-slate-800">Save Changes</h4>
          <p className="text-xs text-slate-500 mt-0.5">Save your configuration changes to the server</p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving}
          className="bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}
