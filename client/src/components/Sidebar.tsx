import { NavLink } from 'react-router-dom';
import { 
  LayoutDashboard, 
  UserPlus, 
  LineChart, 
  Mail, 
  Users, 
  Settings,
  ChevronRight,
  Sparkles,
  LogOut
} from 'lucide-react';
import { api } from '../api';

const navItems = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/find-buyers', icon: UserPlus, label: 'Find Buyers' },
  { path: '/analysis', icon: LineChart, label: 'Lead Analysis' },
  { path: '/email', icon: Mail, label: 'Email Generator' },
  { path: '/crm', icon: Users, label: 'CRM' },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export default function Sidebar() {
  return (
    <aside className="w-64 bg-primary-900 text-white flex flex-col h-screen fixed left-0 top-0">
      {/* Logo */}
      <div className="p-5 border-b border-primary-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-accent-500 rounded-lg flex items-center justify-center">
            <Sparkles size={22} className="text-white" />
          </div>
          <div>
            <h1 className="font-bold text-sm leading-tight">AI Export Lead</h1>
            <p className="text-xs text-primary-300">Agent V1.0</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3">
        <ul className="space-y-1">
          {navItems.map((item) => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors group ${
                    isActive
                      ? 'bg-primary-700 text-white'
                      : 'text-primary-200 hover:bg-primary-800 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon size={20} />
                    <span className="flex-1">{item.label}</span>
                    {isActive && <ChevronRight size={16} />}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-primary-800">
        <div className="bg-primary-800 rounded-lg p-3 text-xs mb-2">
          <p className="text-primary-200 mb-1">📦 Development Mode</p>
          <p className="text-primary-300">Mock AI enabled</p>
        </div>
        <button
          onClick={async () => {
            try { await api.logout(); } catch { /* noop */ }
            window.location.reload();
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-primary-200 hover:bg-primary-800 hover:text-white transition-colors"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
