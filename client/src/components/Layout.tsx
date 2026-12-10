import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import { AlertCircle } from 'lucide-react';

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Dashboard', subtitle: 'Overview of your lead generation pipeline' },
  '/find-buyers': { title: 'Find Buyers', subtitle: 'Add new potential customers to your pipeline' },
  '/analysis': { title: 'Lead Analysis', subtitle: 'AI-powered buyer research and scoring' },
  '/email': { title: 'Email Generator', subtitle: 'Generate personalized outreach emails' },
  '/crm': { title: 'CRM', subtitle: 'Manage and track all your leads' },
  '/settings': { title: 'Settings', subtitle: 'Configure your product and AI integration' },
};

export default function Layout() {
  const location = useLocation();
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
                Mock AI Mode Active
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
