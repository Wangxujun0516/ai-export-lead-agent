import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import FindBuyers from './pages/FindBuyers';
import LeadAnalysis from './pages/LeadAnalysis';
import EmailGenerator from './pages/EmailGenerator';
import CRM from './pages/CRM';
import Settings from './pages/Settings';

function App() {
  return (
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
  );
}

export default App;
