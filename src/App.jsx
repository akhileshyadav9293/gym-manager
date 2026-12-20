import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/auth/Login';
import AddExpense from './pages/expenses/AddExpense';
import ExpenseHistory from './pages/expenses/ExpenseHistory';
import Attendance from './pages/gym/Attendance';
import GymDashboard from './pages/gym/GymDashboard';
import MemberDetails from './pages/gym/MemberDetails';
import MemberForm from './pages/gym/MemberForm';
import MemberRenewal from './pages/gym/MemberRenewal';
import AttendanceHistory from './pages/gym/AttendanceHistory';
import AttendanceReports from './pages/gym/AttendanceReports';
import Members from './pages/gym/Members';
import Payments from './pages/gym/Payments';
import Reports from './pages/gym/Reports';
import ResourceManager from './pages/gym/ResourceManager';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const authStatus = localStorage.getItem('is_authenticated') || sessionStorage.getItem('is_authenticated');
    setIsAuthenticated(authStatus === 'true');
    setLoading(false);

    import('./lib/themeStore').then(({ getThemeConfig }) => {
      getThemeConfig().then(config => {
        document.documentElement.classList.toggle('dark', config.mode === 'dark');
      });
    });
  }, []);

  const handleLogin = () => {
    setIsAuthenticated(true);
    localStorage.setItem('is_authenticated', 'true');
    sessionStorage.setItem('is_authenticated', 'true');
  };

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-gray-500">Loading...</div>;
  }

  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<GymDashboard />} />
          <Route path="members" element={<Members />} />
          <Route path="members/new" element={<MemberForm />} />
          <Route path="members/:id/edit" element={<MemberForm />} />
          <Route path="members/:id/renew" element={<MemberRenewal />} />
          <Route path="members/:id" element={<MemberDetails />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="attendance/history" element={<AttendanceHistory />} />
          <Route path="attendance/reports" element={<AttendanceReports />} />
          <Route path="plans" element={<ResourceManager resource="plans" />} />
          <Route path="trainers" element={<ResourceManager resource="trainers" />} />
          <Route path="classes" element={<ResourceManager resource="classes" />} />
          <Route path="equipment" element={<ResourceManager resource="equipment" />} />
          <Route path="payments" element={<Payments />} />
          <Route path="expenses/add" element={<AddExpense />} />
          <Route path="expenses/history" element={<ExpenseHistory />} />
          <Route path="reports" element={<Reports />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
