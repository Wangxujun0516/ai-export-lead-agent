import { useState, useEffect } from 'react';
import { api } from '../api';
import type { AppSettings } from '../types';
import { Save, Key, Package, Globe, Check, Lock, Loader2, AlertTriangle } from 'lucide-react';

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
  });
  const [originalApiKeyConfigured, setOriginalApiKeyConfigured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    try {
      const res: any = await api.getSettings();
      if (res.success) {
        setSettings(res.data);
        setOriginalApiKeyConfigured(res.data.api_key_configured || false);
        setForm({
          api_base_url: res.data.api_base_url || '',
          api_model: res.data.api_model || '',
          api_key: '', // Don't load existing key
          product_name: res.data.product_name || '',
          product_description: res.data.product_description || '',
          target_markets: res.data.target_markets || '',
          target_company_types: res.data.target_company_types || '',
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
      };
      
      // Only update AI settings if they're filled out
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
