const rolePermissions = {
  'Owner/Admin': ['*'],
  Manager: ['dashboard', 'members', 'attendance', 'memberships', 'plans', 'billing', 'payments', 'reports', 'staffDirectory', 'staffOps', 'dietPlans', 'resources', 'smsSend', 'trainerLookup', 'assignedClasses'],
  'Front Desk': ['members', 'attendance', 'memberships', 'plans', 'billing', 'payments', 'smsSend', 'trainerLookup'],
  Trainer: ['assignedMembers', 'attendance', 'dietPlans', 'trainerAttendance', 'planLookup', 'assignedClasses', 'smsSend'],
  Accountant: ['dashboard', 'billing', 'payments', 'expenses', 'payroll', 'reports', 'staffDirectory'],
};

export function hasRolePermission(role, permission) {
  const permissions = rolePermissions[role] || [];
  return permissions.includes('*') || permissions.includes(permission);
}

export function getRoleHome(role) {
  if (role === 'Front Desk' || role === 'Trainer') return '/members';
  if (role === 'Accountant') return '/billing';
  return '/';
}

export function canAccessPath(role, pathname) {
  if (pathname === '/members/new' || /\/members\/[^/]+\/(?:edit|renew|memberships\/new)$/.test(pathname)) {
    return hasRolePermission(role, 'members');
  }
  if (pathname === '/') return hasRolePermission(role, 'dashboard');
  if (pathname === '/members' || pathname.startsWith('/members/')) {
    return hasRolePermission(role, 'members') || hasRolePermission(role, 'assignedMembers');
  }
  if (pathname.startsWith('/attendance')) return hasRolePermission(role, 'attendance');
  if (/^\/plans\/(?:new|[^/]+\/edit)$/.test(pathname)) {
    return role === 'Owner/Admin' || role === 'Manager';
  }
  if (pathname.startsWith('/plans')) return hasRolePermission(role, 'plans');
  if (pathname === '/billing') return hasRolePermission(role, 'billing');
  if (pathname.startsWith('/diet-plans')) return hasRolePermission(role, 'dietPlans');
  if (pathname === '/staff' || pathname === '/staff/directory') return hasRolePermission(role, 'staffDirectory');
  if (pathname === '/staff/attendance') {
    return hasRolePermission(role, 'staffOps') || hasRolePermission(role, 'trainerAttendance');
  }
  if (pathname === '/staff/payroll') return hasRolePermission(role, 'payroll');
  if (pathname === '/staff/roles') return hasRolePermission(role, 'roleTemplates');
  if (pathname.startsWith('/staff/')) return hasRolePermission(role, 'staffOps');
  if (pathname === '/trainers') return hasRolePermission(role, 'resources') || hasRolePermission(role, 'trainerLookup');
  if (pathname === '/classes') return hasRolePermission(role, 'resources') || hasRolePermission(role, 'assignedClasses');
  if (pathname === '/equipment') return hasRolePermission(role, 'resources');
  if (pathname === '/payments') return hasRolePermission(role, 'payments');
  if (pathname.startsWith('/expenses')) return hasRolePermission(role, 'expenses');
  if (pathname === '/reports') return hasRolePermission(role, 'reports');
  return false;
}
