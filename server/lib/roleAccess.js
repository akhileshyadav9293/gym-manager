const rolePermissions = {
  'Owner/Admin': ['*'],
  Manager: ['dashboard', 'members', 'attendance', 'memberships', 'plans', 'billing', 'payments', 'reports', 'staffDirectory', 'staffOps', 'dietPlans', 'resources', 'smsSend', 'trainerLookup', 'assignedClasses'],
  'Front Desk': ['members', 'attendance', 'memberships', 'plans', 'billing', 'payments', 'smsSend', 'trainerLookup'],
  Trainer: ['assignedMembers', 'attendance', 'dietPlans', 'trainerAttendance', 'planLookup', 'assignedClasses', 'smsSend'],
  Accountant: ['dashboard', 'billing', 'payments', 'expenses', 'payroll', 'reports', 'staffDirectory'],
};

function classifyRequest(req) {
  const pathname = req.originalUrl.split('?')[0].replace(/^\/api/, '');
  const method = req.method.toUpperCase();

  if (pathname === '/gym/dashboard' || pathname.startsWith('/gym/dashboard/')) return 'dashboard';
  if (/^\/gym\/staff\/[^/]+\/credentials-email$/.test(pathname)) return 'staffAdmin';
  if (pathname.startsWith('/gym/staff/attendance')) {
    return req.auth.role === 'Trainer' ? 'trainerAttendance' : 'staffOps';
  }
  if (pathname.startsWith('/gym/staff/roles')) return 'roleTemplates';
  if (pathname.startsWith('/gym/staff/payroll')) return 'payroll';
  if (pathname === '/gym/staff' || /^\/gym\/staff\/[^/]+$/.test(pathname)) {
    return method === 'GET' ? 'staffDirectory' : 'staffAdmin';
  }
  if (pathname.startsWith('/gym/staff/')) return 'staffOps';
  if (pathname.startsWith('/gym/attendance')) return 'attendance';
  if (pathname === '/gym/trainers' && method === 'GET') return 'trainerLookup';
  if (pathname === '/gym/plans' && method === 'GET' && req.auth.role === 'Trainer') return 'planLookup';
  if (/^\/gym\/members\/[^/]+\/payments(?:\/|$)/.test(pathname)) return 'payments';
  if (/^\/gym\/members\/[^/]+\/(?:memberships|renew)(?:\/|$)/.test(pathname)) return 'memberships';
  if (pathname.startsWith('/gym/memberships/billing')) return 'billing';
  if (/^\/gym\/memberships\/[^/]+\/payments/.test(pathname)) return 'payments';
  if (pathname.startsWith('/gym/memberships')) return 'memberships';
  if (pathname.startsWith('/gym/membership-plans') || pathname === '/gym/plans') return 'plans';
  if (pathname.startsWith('/gym/diet-plans') || /\/diet-plans(?:\/|$)/.test(pathname)) return 'dietPlans';
  if (pathname.startsWith('/gym/members')) return req.auth.role === 'Trainer' ? 'assignedMembers' : 'members';
  if (pathname === '/gym/classes' && method === 'GET' && req.auth.role === 'Trainer') return 'assignedClasses';
  if (/^\/gym\/(trainers|classes|equipment)(?:\/|$)/.test(pathname)) return 'resources';
  if (pathname.startsWith('/expenses')) return 'expenses';
  if (pathname.startsWith('/payments')) return 'payments';
  if (pathname === '/sms/config') return method === 'GET' ? 'smsSend' : 'smsAdmin';
  if (pathname === '/sms/send') return 'smsSend';
  return 'adminOnly';
}

function authorizeApiRequest(req, res, next) {
  const permission = classifyRequest(req);
  const permissions = rolePermissions[req.auth.role] || [];
  const pathname = req.originalUrl.split('?')[0].replace(/^\/api/, '');
  const method = req.method.toUpperCase();
  const memberDietPlanPath = /^\/gym\/members\/[^/]+\/diet-plans(?:\/|$)/.test(pathname);
  const permitted = req.auth.role === 'Owner/Admin'
    || permissions.includes(permission);
  if (!permitted) {
    return res.status(403).json({
      error: `Your ${req.auth.role} role does not have access to this feature.`,
      code: 'ROLE_FORBIDDEN',
    });
  }

  if (req.auth.role === 'Trainer' && pathname.startsWith('/gym/members')
    && method !== 'GET' && !(memberDietPlanPath && method === 'POST')) {
    return res.status(403).json({
      error: 'Trainers can view assigned members but cannot change member profiles or memberships.',
      code: 'ROLE_FORBIDDEN',
    });
  }

  if (permission === 'staffAdmin' && req.auth.role !== 'Owner/Admin') {
    return res.status(403).json({
      error: 'Only an Owner/Admin can create or update staff accounts.',
      code: 'ROLE_FORBIDDEN',
    });
  }
  if ((permission === 'roleTemplates' || permission === 'smsAdmin') && req.auth.role !== 'Owner/Admin') {
    return res.status(403).json({
      error: 'Only an Owner/Admin can manage role templates or SMS settings.',
      code: 'ROLE_FORBIDDEN',
    });
  }
  if (permission === 'plans' && method !== 'GET'
    && !['Owner/Admin', 'Manager'].includes(req.auth.role)) {
    return res.status(403).json({
      error: 'Only an Owner/Admin or Manager can change membership plans.',
      code: 'ROLE_FORBIDDEN',
    });
  }
  return next();
}

module.exports = { authorizeApiRequest, rolePermissions };
