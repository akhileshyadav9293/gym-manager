import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Dumbbell,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Sun,
  User,
  UserCog,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import { getThemeConfig, saveThemeConfig } from '../lib/themeStore';

const navigation = [
  { to: '/', label: 'Dashboard', icon: Home, standalone: true },
  { to: '/members', label: 'Members', icon: UsersRound, standalone: true },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck, standalone: true },
  {
    label: 'Gym operations',
    icon: Dumbbell,
    items: [
      { to: '/plans', label: 'Membership plans', icon: ClipboardList },
      { to: '/trainers', label: 'Trainers', icon: UserCog },
      { to: '/classes', label: 'Group classes', icon: Activity },
      { to: '/equipment', label: 'Equipment', icon: Dumbbell },
    ],
  },
  {
    label: 'Finance',
    icon: Wallet,
    items: [
      { to: '/payments', label: 'Payments', icon: CreditCard },
      { to: '/expenses/history', label: 'Expenses', icon: Wallet },
      { to: '/reports', label: 'Reports', icon: FileText },
    ],
  },
];

const routeLabels = {
  members: 'Members',
  new: 'Add member',
  edit: 'Edit member',
  renew: 'Renew membership',
  attendance: 'Attendance',
  plans: 'Membership plans',
  trainers: 'Trainers',
  classes: 'Group classes',
  equipment: 'Equipment',
  payments: 'Payments',
  expenses: 'Expenses',
  add: 'Add expense',
  history: 'Expense history',
  reports: 'Reports',
  memberships: 'Memberships',
};

function NavLink({ to, label, icon: Icon, onClick }) {
  const { pathname } = useLocation();
  const active = pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));
  return (
    <Link
      to={to}
      onClick={onClick}
      className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
        active
          ? 'bg-primary-600 font-semibold text-white shadow-sm'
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themeMode, setThemeMode] = useState('light');
  const [profileOpen, setProfileOpen] = useState(false);
  const [openSections, setOpenSections] = useState({ 'Gym operations': true, Finance: true });
  const profileRef = useRef(null);

  useEffect(() => {
    setUsername(localStorage.getItem('app_username') || 'Admin');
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

  const logout = () => {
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
    <div className="flex h-screen bg-gray-50 transition-colors dark:bg-gray-900">
      {sidebarOpen && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-gray-200 bg-white transition-transform dark:border-gray-700 dark:bg-gray-800 md:static md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between border-b border-gray-100 p-5 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 text-white shadow-sm"><Dumbbell className="h-6 w-6" /></div>
            <div><h1 className="font-bold text-gray-900 dark:text-gray-100">Gym Manager</h1><p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Membership &amp; operations</p></div>
          </div>
          <button onClick={() => setSidebarOpen(false)} aria-label="Close menu" className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 md:hidden"><X className="h-5 w-5" /></button>
        </div>

        <nav className="flex-1 space-y-2 overflow-y-auto p-3">
          {navigation.map(section => section.standalone ? (
            <NavLink key={section.to} {...section} onClick={() => setSidebarOpen(false)} />
          ) : (
            <div key={section.label}>
              <button onClick={() => setOpenSections(current => ({ ...current, [section.label]: !current[section.label] }))} className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700/60">
                <span className="flex items-center gap-3"><section.icon className="h-4.5 w-4.5 text-primary-600" />{section.label}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${openSections[section.label] ? 'rotate-180' : ''}`} />
              </button>
              {openSections[section.label] && <div className="mt-1 space-y-1 pl-3">{section.items.map(item => <NavLink key={item.to} {...item} onClick={() => setSidebarOpen(false)} />)}</div>}
            </div>
          ))}
        </nav>

        <div className="border-t border-gray-100 p-4 dark:border-gray-700">
          <button onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"><LogOut className="h-4 w-4" />Log out</button>
        </div>
      </aside>

      <main className="flex h-screen min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-gray-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-800/90 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} aria-label="Open menu" className="rounded-xl p-2 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 md:hidden"><Menu className="h-5 w-5" /></button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 truncate text-sm">
              <Link to="/" className="text-gray-400 hover:text-primary-600"><Home className="h-4 w-4" /></Link>
              {breadcrumbs.map((crumb, index) => <span key={`${crumb}-${index}`} className="flex items-center gap-1.5"><ChevronRight className="h-3.5 w-3.5 text-gray-300" /><span className={`${index === breadcrumbs.length - 1 ? 'font-semibold text-gray-800 dark:text-gray-100' : 'text-gray-500'} truncate`}>{crumb}</span></span>)}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} aria-label={themeMode === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} className="rounded-xl border border-gray-200 p-2 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-700">{themeMode === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}</button>
            <div className="relative" ref={profileRef}>
              <button onClick={() => setProfileOpen(open => !open)} className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-sm font-bold text-white">{username.charAt(0).toUpperCase()}</span>
                <span className="hidden text-sm font-medium text-gray-700 dark:text-gray-200 sm:block">{username}</span>
                <ChevronDown className="h-4 w-4 text-gray-400" />
              </button>
              {profileOpen && <div className="absolute right-0 mt-2 w-48 rounded-xl border border-gray-100 bg-white p-2 shadow-xl dark:border-gray-700 dark:bg-gray-800"><p className="px-3 py-2 text-xs text-gray-500">Signed in as {username}</p><button onClick={() => { setProfileOpen(false); logout(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"><User className="h-4 w-4" />Log out</button></div>}
            </div>
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-7"><Outlet /></div>
        <footer className="border-t border-gray-200 px-4 py-4 text-center text-xs text-gray-400 dark:border-gray-800">Gym Management System · {new Date().getFullYear()}</footer>
      </main>
    </div>
  );
}
