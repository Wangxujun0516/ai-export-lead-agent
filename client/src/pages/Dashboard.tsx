import { useEffect, useState } from 'react';
import { api, setAuthToken, getAuthToken } from '../api';
import type { StatsOverview } from '../types';
import { useI18n } from '../i18n';
import { 
  Users, Star, AlertCircle, MailCheck, Reply, 
  TrendingUp, Trophy, Loader2 
} from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Dashboard() {
  const { t } = useI18n();

  const statCards = [
    { key: 'total_leads', label: t('dash.total_leads'), icon: Users, color: 'bg-blue-500', lightBg: 'bg-blue-50' },
    { key: 'grade_a', label: t('dash.a_grade'), icon: Star, color: 'bg-green-500', lightBg: 'bg-green-50' },
    { key: 'grade_b', label: t('dash.grade_b'), icon: Star, color: 'bg-amber-500', lightBg: 'bg-amber-50' },
    { key: 'grade_c', label: t('dash.grade_c'), icon: Star, color: 'bg-slate-400', lightBg: 'bg-slate-50' },
    { key: 'ready_to_contact', label: t('dash.ready_contact_count'), icon: Users, color: 'bg-indigo-500', lightBg: 'bg-indigo-50' },
    { key: 'pending_followups', label: t('dash.pending_followups'), icon: AlertCircle, color: 'bg-orange-500', lightBg: 'bg-orange-50' },
    { key: 'contacted_leads', label: t('dash.contacted_leads'), icon: MailCheck, color: 'bg-purple-500', lightBg: 'bg-purple-50' },
    { key: 'replied_leads', label: t('dash.replied_leads'), icon: Reply, color: 'bg-cyan-500', lightBg: 'bg-cyan-50' },
    { key: 'won', label: t('dash.won_deals'), icon: Trophy, color: 'bg-emerald-500', lightBg: 'bg-emerald-50' },
  ];
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState(getAuthToken());

  useEffect(() => {
    loadStats();
  }, []);

  async function loadStats() {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getStats() as any;
      setStats(res.data);
    } catch (err: any) {
      const msg = err?.message || 'Unknown error';
      setError(msg);
      console.error('Failed to load stats:', err);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-primary-600" size={32} />
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="max-w-md mx-auto mt-16 bg-red-50 border border-red-200 rounded-xl p-8 text-center">
        <AlertCircle size={40} className="mx-auto text-red-500 mb-3" />
        <h3 className="font-semibold text-red-700 mb-1">{t('dash.load_failed')}</h3>
        <p className="text-sm text-red-600 mb-4">{t('dash.api_request_failed')}: {error}</p>
        {(error || '').toLowerCase().includes('unauthorized') && (
          <div className="mb-4 text-left bg-white rounded-lg border border-red-200 p-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('dash.api_token')}</label>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder={t('dash.token_paste_hint')}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono mb-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={() => {
                if (tokenInput.trim()) { setAuthToken(tokenInput.trim()); loadStats(); }
              }}
              className="w-full px-4 py-2 bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-slate-900"
            >
              {t('dash.save_retry')}
            </button>
          </div>
        )}
        <button
          onClick={loadStats}
          className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
        >
          {t('dash.retry')}
        </button>
      </div>
    );
  }

  if (!stats) {
    return <div className="text-center py-16 text-slate-500">{t('dash.no_data_available')}</div>;
  }

  const maxCountry = stats.country_distribution[0]?.count || 1;
  const maxStatus = Math.max(...stats.status_distribution.map(s => s.count), 1);

  return (
    <div className="space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          const value = (stats as any)[card.key] || 0;
          return (
            <div key={card.key} className="bg-white rounded-xl border border-slate-200 p-5 card-hover">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">{card.label}</p>
                  <p className="text-3xl font-bold text-slate-800 mt-1">{value}</p>
                </div>
                <div className={`${card.lightBg} p-3 rounded-lg`}>
                  <Icon size={22} className={`text-white ${card.color.replace('bg-', 'text-')}`} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Country Distribution */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h3 className="font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <TrendingUp size={18} className="text-primary-600" />
            {t('dash.country_dist')}
          </h3>
          {stats.country_distribution.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">{t('dash.no_data')}</div>
          ) : (
            <div className="space-y-3">
              {stats.country_distribution.map((c) => (
                <div key={c.country}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">{c.country || t('dash.unknown')}</span>
                    <span className="font-medium text-slate-800">{c.count}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-primary-500 rounded-full transition-all"
                      style={{ width: `${(c.count / maxCountry) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Status Distribution */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h3 className="font-semibold text-slate-800 mb-4">{t('dash.lead_status')}</h3>
          {stats.status_distribution.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm">{t('dash.no_data')}</div>
          ) : (
            <div className="space-y-3">
              {stats.status_distribution.map((s) => (
                <div key={s.status}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">{s.status}</span>
                    <span className="font-medium text-slate-800">{s.count}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-accent-500 rounded-full transition-all"
                      style={{ width: `${(s.count / maxStatus) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Conversion Overview */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h3 className="font-semibold text-slate-800 mb-4">{t('dash.conversion')}</h3>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-50 rounded-lg flex items-center justify-center">
                <Users className="text-blue-600" size={22} />
              </div>
              <div className="flex-1">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">{t('dash.contact_rate')}</span>
                  <span className="font-semibold text-slate-800">
                    {stats.total_leads > 0 ? Math.round((stats.contacted_leads / stats.total_leads) * 100) : 0}%
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full mt-1">
                  <div className="h-full bg-blue-500 rounded-full" style={{ width: `${stats.total_leads > 0 ? (stats.contacted_leads / stats.total_leads) * 100 : 0}%` }} />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-cyan-50 rounded-lg flex items-center justify-center">
                <Reply className="text-cyan-600" size={22} />
              </div>
              <div className="flex-1">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">{t('dash.reply_rate')}</span>
                  <span className="font-semibold text-slate-800">
                    {stats.contacted_leads > 0 ? Math.round((stats.replied_leads / stats.contacted_leads) * 100) : 0}%
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full mt-1">
                  <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${stats.contacted_leads > 0 ? (stats.replied_leads / stats.contacted_leads) * 100 : 0}%` }} />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-50 rounded-lg flex items-center justify-center">
                <Trophy className="text-emerald-600" size={22} />
              </div>
              <div className="flex-1">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">{t('dash.win_rate')}</span>
                  <span className="font-semibold text-slate-800">
                    {stats.replied_leads > 0 ? Math.round((stats.won / stats.replied_leads) * 100) : 0}%
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full mt-1">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${stats.replied_leads > 0 ? (stats.won / stats.replied_leads) * 100 : 0}%` }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Leads */}
      <div className="bg-white rounded-xl border border-slate-200">
        <div className="p-6 border-b border-slate-200 flex justify-between items-center">
          <h3 className="font-semibold text-slate-800">{t('dash.recent_leads')}</h3>
          <Link to="/crm" className="text-sm text-primary-600 hover:text-primary-700 font-medium">
            {t('dash.view_all')}
          </Link>
        </div>
        <div className="p-6">
          {stats.recent_leads.length === 0 ? (
            <div className="text-center py-12">
              <Users size={48} className="mx-auto text-slate-300 mb-4" />
              <p className="text-slate-500 mb-4">{t('dash.no_leads_yet_pipeline')}</p>
              <Link to="/find-buyers" className="inline-block bg-primary-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors">
                {t('dash.add_first_lead')}
              </Link>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100">
                  <th className="pb-3 font-medium">{t('crm.col_company')}</th>
                  <th className="pb-3 font-medium">{t('crm.col_country')}</th>
                  <th className="pb-3 font-medium">{t('crm.col_grade')}</th>
                  <th className="pb-3 font-medium">{t('crm.col_status')}</th>
                  <th className="pb-3 font-medium">{t('crm.col_score')}</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent_leads.map((lead) => (
                  <tr key={lead.id} className="border-b border-slate-50 hover:bg-slate-50">
                    <td className="py-3 font-medium text-slate-800">{lead.company_name}</td>
                    <td className="py-3 text-slate-600">{lead.country || '-'}</td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        lead.lead_grade === 'A' ? 'bg-green-100 text-green-700' :
                        lead.lead_grade === 'B' ? 'bg-amber-100 text-amber-700' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {lead.lead_grade}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className="px-2 py-0.5 bg-primary-50 text-primary-700 rounded text-xs">
                        {lead.lead_status}
                      </span>
                    </td>
                    <td className="py-3 font-semibold text-slate-700">{lead.lead_score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
