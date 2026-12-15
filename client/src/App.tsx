import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import FindBuyers from './pages/FindBuyers';
import LeadAnalysis from './pages/LeadAnalysis';
import EmailGenerator from './pages/EmailGenerator';
import CRM from './pages/CRM';
import Settings from './pages/Settings';
import { api, setUnauthorizedHandler } from './api';
import { Loader2 } from 'lucide-react';
import { I18nProvider } from './i18n';

function App() {
  // null = still checking session, false = needs login, true = authenticated
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    setUnauthorizedHandler(() => setAuthed(false));
    api.getSession()
      .then((res: any) => {
        const d = res?.data;
        // Production fail-closed (auth vars missing) → keep the login gate up;
        // the login page will surface the server's 503 explanation on submit.
        if (d?.fail_closed) { setAuthed(false); return; }
        // auth disabled on the server (local dev) → no login required
        setAuthed(!d?.auth_enabled || !!d?.authenticated);
      })
      .catch(() => setAuthed(false));
    return () => setUnauthorizedHandler(null);
  }, []);

  if (authed === null) {
    return (
      <I18nProvider>
        <div className="min-h-screen bg-primary-900 flex items-center justify-center">
          <Loader2 className="animate-spin text-white" size={32} />
        </div>
      </I18nProvider>
    );
  }

  if (!authed) {
    return <I18nProvider><Login onSuccess={() => setAuthed(true)} /></I18nProvider>;
  }

  return (
    <I18nProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/find-buyers" element={<FindBuyers />} />
            <Route path="/analysis" element={<LeadAnalysis />} />
            <Route path="/email" element={<EmailGenerator />} />
            <Route path="/crm" element={<CRM />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </I18nProvider>
  );
}

export default App;
