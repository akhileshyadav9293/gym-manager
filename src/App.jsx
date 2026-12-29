import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/auth/Login';
import AddExpense from './pages/expenses/AddExpense';
import ExpenseHistory from './pages/expenses/ExpenseHistory';
import Attendance from './pages/gym/Attendance';
import GymDashboard from './pages/gym/GymDashboard';
import MemberDetails from './pages/gym/MemberDetails';
import MemberForm from './pages/gym/MemberForm';
import MemberRenewal from './pages/gym/MemberRenewal';
import MemberMembershipForm from './pages/gym/MemberMembershipForm';
import AttendanceHistory from './pages/gym/AttendanceHistory';
import AttendanceReports from './pages/gym/AttendanceReports';
import Billing from './pages/gym/Billing';
import DietPlans from './pages/gym/DietPlans';
import Members from './pages/gym/Members';
import MembershipPlanDetails from './pages/gym/MembershipPlanDetails';
import MembershipPlanForm from './pages/gym/MembershipPlanForm';
import MembershipPlans from './pages/gym/MembershipPlans';
import Payments from './pages/gym/Payments';
import Reports from './pages/gym/Reports';
import ResourceManager from './pages/gym/ResourceManager';
import StaffManagement from './pages/gym/StaffManagement';
import { canAccessPath, getRoleHome } from './lib/roleAccess';

function RoleGate() {
  const { pathname } = useLocation();
  const role = localStorage.getItem('app_role') || '';
  return canAccessPath(role, pathname)
    ? <Outlet />
    : <Navigate to={getRoleHome(role)} replace />;
}

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setIsAuthenticated(Boolean(localStorage.getItem('auth_token')));
    setLoading(false);
    document.documentElement.classList.add('dark');

    import('./lib/themeStore').then(({ getThemeConfig }) => {
      getThemeConfig().then(config => {
        document.documentElement.classList.toggle('dark', config.mode === 'dark');
      });
    });
  }, []);

  const handleLogin = user => {
    localStorage.setItem('auth_token', user.token);
    localStorage.setItem('app_username', user.username);
    localStorage.setItem('app_display_name', user.displayName || user.username);
    localStorage.setItem('app_role', user.role);
    if (user.staffId) localStorage.setItem('app_staff_id', user.staffId);
    else localStorage.removeItem('app_staff_id');
    if (user.trainerId) localStorage.setItem('app_trainer_id', user.trainerId);
    else localStorage.removeItem('app_trainer_id');
    setIsAuthenticated(true);
    localStorage.setItem('is_authenticated', 'true');
  };

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-gray-500">Loading...</div>;
  }

  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route element={<RoleGate />}>
          <Route index element={<GymDashboard />} />
          <Route path="members" element={<Members />} />
          <Route path="members/new" element={<MemberForm />} />
          <Route path="members/:id/edit" element={<MemberForm />} />
          <Route path="members/:id/renew" element={<MemberRenewal />} />
          <Route path="members/:id/memberships/new" element={<MemberMembershipForm />} />
          <Route path="members/:id" element={<MemberDetails />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="attendance/history" element={<AttendanceHistory />} />
          <Route path="attendance/reports" element={<AttendanceReports />} />
          <Route path="plans" element={<MembershipPlans />} />
          <Route path="plans/new" element={<MembershipPlanForm />} />
          <Route path="plans/:id/edit" element={<MembershipPlanForm />} />
          <Route path="plans/:id" element={<MembershipPlanDetails />} />
          <Route path="billing" element={<Billing />} />
          <Route path="diet-plans" element={<DietPlans />} />
          <Route path="staff" element={<StaffManagement />} />
          <Route path="staff/:section" element={<StaffManagement />} />
          <Route path="trainers" element={<ResourceManager resource="trainers" />} />
          <Route path="classes" element={<ResourceManager resource="classes" />} />
          <Route path="equipment" element={<ResourceManager resource="equipment" />} />
          <Route path="payments" element={<Payments />} />
          <Route path="expenses/add" element={<AddExpense />} />
          <Route path="expenses/history" element={<ExpenseHistory />} />
          <Route path="reports" element={<Reports />} />
          <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
