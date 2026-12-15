import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import { AlertCircle } from 'lucide-react';
import { useI18n } from '../i18n';

export default function Layout() {
  const { t } = useI18n();
  const location = useLocation();

  // pageTitles — use t() so switching language updates instantly
  const pageTitles: Record<string, { title: string; subtitle: string }> = {
    '/': { title: t('layout.dashboard_title'), subtitle: t('layout.dashboard_subtitle') },
    '/find-buyers': { title: t('layout.find_buyers_title'), subtitle: t('layout.find_buyers_subtitle') },
    '/analysis': { title: t('layout.analysis_title'), subtitle: t('layout.analysis_subtitle') },
    '/email': { title: t('layout.email_title'), subtitle: t('layout.email_subtitle') },
    '/crm': { title: t('layout.crm_title'), subtitle: t('layout.crm_subtitle') },
    '/settings': { title: t('layout.settings_title'), subtitle: t('layout.settings_subtitle') },
  };
  const current = pageTitles[location.pathname] || pageTitles['/'];

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      
      <main className="ml-64">
        {/* Top bar */}
        <header className="bg-white border-b border-slate-200 px-8 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-800">{current.title}</h2>
              <p className="text-sm text-slate-500">{current.subtitle}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="bg-amber-50 border border-amber-200 text-amber-700 px-3 py-1.5 rounded-lg text-xs flex items-center gap-2">
                <AlertCircle size={14} />
                {t('layout.mock_ai_active')}
              </div>
            </div>
          </div>
        </header>

        {/* Page content */}
        <div className="p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
