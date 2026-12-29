import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Clock3,
  Dumbbell,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Salad,
  Shield,
  Sun,
  User,
  UserCog,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import { getThemeConfig, saveThemeConfig } from '../lib/themeStore';
import { apiLogoutAuth } from '../lib/api';
import { hasRolePermission } from '../lib/roleAccess';

const navigation = [
  { to: '/', label: 'Dashboard', icon: Home, standalone: true, permission: 'dashboard' },
  { to: '/members', label: 'Members', icon: UsersRound, standalone: true, permission: 'members' },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck, standalone: true, permission: 'attendance' },
  {
    label: 'Gym operations',
    icon: Dumbbell,
    items: [
      { to: '/plans', label: 'Membership plans', icon: ClipboardList, permission: 'plans' },
      { to: '/diet-plans', label: 'Diet plans', icon: Salad, permission: 'dietPlans' },
      { to: '/trainers', label: 'Trainers', icon: UserCog, permission: 'trainerLookup' },
      { to: '/classes', label: 'Group classes', icon: Activity, permission: 'assignedClasses' },
      { to: '/equipment', label: 'Equipment', icon: Dumbbell, permission: 'resources' },
    ],
  },
  {
    label: 'Staff management',
    icon: UserCog,
    items: [
      { to: '/staff', label: 'Staff directory', icon: UsersRound, exact: true, permission: 'staffDirectory' },
      { to: '/staff/attendance', label: 'Staff attendance', icon: CalendarCheck, permission: 'staffOps' },
      { to: '/staff/attendance', label: 'My trainer attendance', icon: CalendarCheck, permission: 'trainerAttendance', roles: ['Trainer'] },
      { to: '/staff/leave', label: 'Leave management', icon: CalendarClock, permission: 'staffOps' },
      { to: '/staff/payroll', label: 'Payroll', icon: Wallet, permission: 'payroll' },
      { to: '/staff/shifts', label: 'Shifts', icon: Clock3, permission: 'staffOps' },
      { to: '/staff/roles', label: 'Roles & access', icon: Shield, permission: 'roleTemplates' },
    ],
  },
  {
    label: 'Finance',
    icon: Wallet,
    items: [
      { to: '/billing', label: 'Billing', icon: FileText, permission: 'billing' },
      { to: '/payments', label: 'Payments', icon: CreditCard, permission: 'payments' },
      { to: '/expenses/history', label: 'Expenses', icon: Wallet, permission: 'expenses' },
      { to: '/reports', label: 'Reports', icon: FileText, permission: 'reports' },
    ],
  },
];

const routeLabels = {
  members: 'Members',
  new: 'Add member',
  edit: 'Edit member',
  renew: 'Renew membership',
  attendance: 'Attendance',
  leave: 'Leave management',
  plans: 'Membership plans',
  'diet-plans': 'Diet plans',
  trainers: 'Trainers',
  staff: 'Staff management',
  classes: 'Group classes',
  equipment: 'Equipment',
  payments: 'Payments',
  billing: 'Billing',
  expenses: 'Expenses',
  add: 'Add expense',
  history: 'Expense history',
  reports: 'Reports',
  payroll: 'Payroll',
  shifts: 'Shifts',
  roles: 'Roles & access',
  memberships: 'Memberships',
};

function NavLink({ to, label, icon: Icon, onClick, exact = false }) {
  const { pathname } = useLocation();
  const active = pathname === to || (!exact && to !== '/' && pathname.startsWith(`${to}/`));
  return (
    <Link
      to={to}
      onClick={onClick}
      className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
        active
          ? 'bg-[var(--fitgm-accent-soft)] font-semibold text-[var(--fitgm-accent)] shadow-sm'
          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700/60'
      }`}
    >
      <Icon className="h-4.5 w-4.5" />
      {label}
    </Link>
  );
}

export default function Layout() {
  const location = useLocation();
  const [username, setUsername] = useState('Admin');
  const [role, setRole] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themeMode, setThemeMode] = useState('light');
  const [profileOpen, setProfileOpen] = useState(false);
  const [openSections, setOpenSections] = useState({ 'Gym operations': true, 'Staff management': true, Finance: true });
  const profileRef = useRef(null);

  useEffect(() => {
    setUsername(localStorage.getItem('app_display_name') || localStorage.getItem('app_username') || 'Admin');
    setRole(localStorage.getItem('app_role') || '');
    const isDark = document.documentElement.classList.contains('dark');
    setThemeMode(isDark ? 'dark' : 'light');

    getThemeConfig().then(config => {
      const mode = config.mode || 'light';
      setThemeMode(mode);
      document.documentElement.classList.toggle('dark', mode === 'dark');
    });

    const closeProfile = event => {
      if (profileRef.current && !profileRef.current.contains(event.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', closeProfile);
    return () => document.removeEventListener('mousedown', closeProfile);
  }, []);

  const toggleTheme = () => {
    const mode = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(mode);
    document.documentElement.classList.toggle('dark', mode === 'dark');
    localStorage.setItem('ssr_theme_mode', JSON.stringify({ mode }));
    saveThemeConfig({ mode });
  };

  const logout = async () => {
    try {
      await apiLogoutAuth();
    } catch (error) {
      console.error('Could not revoke the current sign-in session:', error.message);
    }
    localStorage.removeItem('auth_token');
    localStorage.removeItem('app_role');
    localStorage.removeItem('app_display_name');
    localStorage.removeItem('app_staff_id');
    localStorage.removeItem('app_trainer_id');
    localStorage.removeItem('is_authenticated');
    sessionStorage.removeItem('is_authenticated');
    window.location.href = '/';
  };

  const breadcrumbSegments = location.pathname.split('/').filter(Boolean);
  const breadcrumbs = location.pathname === '/'
    ? ['Dashboard']
    : breadcrumbSegments.map((segment, index) => {
      if (breadcrumbSegments[0] === 'members' && index === 1 && segment !== 'new') return 'Member profile';
      if (breadcrumbSegments[0] === 'members' && segment === 'memberships' && breadcrumbSegments[index + 1] === 'new') return 'Assign membership';
      if (breadcrumbSegments[0] === 'members' && segment === 'new' && breadcrumbSegments[index - 1] === 'memberships') return '';
      if (breadcrumbSegments[0] === 'plans' && index === 1 && segment === 'new') return 'New plan';
      if (breadcrumbSegments[0] === 'plans' && index === 1 && segment !== 'new') return 'Plan details';
      if (breadcrumbSegments[0] === 'plans' && segment === 'edit') return 'Edit plan';
      if (breadcrumbSegments[0] === 'attendance' && segment === 'history') return 'Attendance history';
      if (breadcrumbSegments[0] === 'attendance' && segment === 'reports') return 'Attendance reports';
      return routeLabels[segment] || segment;
    }).filter(Boolean);

  return (
    <div className="flex min-h-screen bg-[var(--fitgm-bg)] transition-colors">
      {sidebarOpen && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[var(--fitgm-border)] bg-[var(--fitgm-sidebar)] transition-transform md:sticky md:top-0 md:h-screen md:self-start md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between border-b border-[var(--fitgm-border)] p-5">
          <div className="flex items-center gap-3">
            <div className="fitgm-brand-mark flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--fitgm-accent)] text-[#141414] shadow-sm"><Dumbbell className="h-6 w-6" /></div>
            <div><h1 className="font-bold text-gray-900 dark:text-gray-100">FitGM</h1><p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Membership &amp; operations</p></div>
          </div>
          <button onClick={() => setSidebarOpen(false)} aria-label="Close menu" className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gym-700 md:hidden"><X className="h-5 w-5" /></button>
        </div>

        <nav className="flex-1 space-y-2 overflow-y-auto p-3">
          {navigation.map(section => {
            if (section.standalone) {
              return hasRolePermission(role, section.permission)
                ? <NavLink key={section.to} {...section} onClick={() => setSidebarOpen(false)} />
                : null;
            }
            const visibleItems = section.items.filter(item =>
              (!item.roles || item.roles.includes(role)) && hasRolePermission(role, item.permission)
            );
            if (!visibleItems.length) return null;
            return <div key={section.label}>
              <button onClick={() => setOpenSections(current => ({ ...current, [section.label]: !current[section.label] }))} className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[var(--fitgm-text-secondary)] hover:bg-[var(--fitgm-elevated)] hover:text-[var(--fitgm-text)]">
                <span className="flex items-center gap-3"><section.icon className="h-4.5 w-4.5 text-primary-600" />{section.label}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${openSections[section.label] ? 'rotate-180' : ''}`} />
              </button>
              {openSections[section.label] && <div className="mt-1 space-y-1 pl-3">{visibleItems.map(item => <NavLink key={item.to} {...item} onClick={() => setSidebarOpen(false)} />)}</div>}
            </div>;
          })}
        </nav>

        <div className="border-t border-[var(--fitgm-border)] p-4">
          <button onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--fitgm-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--fitgm-text-secondary)] hover:bg-[var(--fitgm-secondary)] hover:text-[var(--fitgm-text)]"><LogOut className="h-4 w-4" />Log out</button>
        </div>
      </aside>

      <main className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--fitgm-border)] bg-[var(--fitgm-header)]/95 px-4 py-3 backdrop-blur sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} aria-label="Open menu" className="rounded-xl p-2 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 md:hidden"><Menu className="h-5 w-5" /></button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 truncate text-sm">
              <Link to="/" className="text-gray-400 hover:text-primary-600"><Home className="h-4 w-4" /></Link>
              {breadcrumbs.map((crumb, index) => <span key={`${crumb}-${index}`} className="flex items-center gap-1.5"><ChevronRight className="h-3.5 w-3.5 text-gray-300" /><span className={`${index === breadcrumbs.length - 1 ? 'font-semibold text-gray-800 dark:text-gray-100' : 'text-gray-500'} truncate`}>{crumb}</span></span>)}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} aria-label={themeMode === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} className="rounded-xl border border-gray-200 p-2 text-gray-600 hover:bg-gray-50 dark:border-gym-700 dark:text-gray-300 dark:hover:bg-gym-800">{themeMode === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}</button>
            <div className="relative" ref={profileRef}>
              <button onClick={() => setProfileOpen(open => !open)} className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-gray-100 dark:hover:bg-gym-800">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-sm font-bold text-white">{username.charAt(0).toUpperCase()}</span>
                <span className="hidden text-sm font-medium text-gray-700 dark:text-gray-200 sm:block">{username}</span>
                <ChevronDown className="h-4 w-4 text-gray-400" />
              </button>
              {profileOpen && <div className="absolute right-0 mt-2 w-56 rounded-xl border border-gray-100 bg-white p-2 shadow-xl dark:border-gym-700 dark:bg-gym-800">
                <div className="border-b border-gray-100 px-3 py-2 dark:border-gym-700">
                  <p className="text-xs text-gray-500 dark:text-gray-400">Signed in as</p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{username}</p>
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700 dark:bg-primary-950/70 dark:text-primary-200"><Shield className="h-3.5 w-3.5" />{role || 'Unknown role'}</span>
                </div>
                <button onClick={() => { setProfileOpen(false); logout(); }} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"><User className="h-4 w-4" />Log out</button>
              </div>}
            </div>
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-7"><Outlet /></div>
        <footer className="border-t border-gray-200 px-4 py-4 text-center text-xs text-gray-400 dark:border-gym-800">FitGM · Intelligent gym operations · {new Date().getFullYear()}</footer>
      </main>
    </div>
  );
}
