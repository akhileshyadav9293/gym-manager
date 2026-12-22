const assert = require('node:assert/strict');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const nodemailer = require('nodemailer');

const dataDirectory = fsSync.mkdtempSync(path.join(os.tmpdir(), 'fitgm-json-test-'));
process.env.LOCAL_DATA_DIR = dataDirectory;

const express = require('express');
const { initializeLocalData, dataFile, updateState } = require('../lib/jsonStore');
const gymRoutes = require('../routes/gymJson');
const authRoutes = require('../routes/auth');
const expensesRoutes = require('../routes/expenses');
const paymentsRoutes = require('../routes/payments');
const smsRoutes = require('../routes/sms');
const { authenticateRequest } = require('../lib/authSessions');
const { authorizeApiRequest } = require('../lib/roleAccess');

test('gym APIs persist members, attendance, membership payments, finance, and settings as JSON', async t => {
  await initializeLocalData();
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api', authenticateRequest, authorizeApiRequest);
  app.use('/api/gym', gymRoutes);
  app.use('/api/expenses', expensesRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/sms', smsRoutes);

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await fs.rm(dataDirectory, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  let authToken = '';
  const request = async (route, method = 'GET', body) => {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = await response.json();
    return { status: response.status, json };
  };

  assert.equal((await request('/gym/membership-plans')).status, 401);
  const setup = await request('/auth/setup', 'POST', { username: 'Test Admin', pin: '1234' });
  assert.equal(setup.status, 201);
  authToken = setup.json.token;
  assert.equal((await request('/sms/send', 'POST', { phone: '0000000000', message: 'Test' })).status, 400);
  const originalSmsKey = process.env.FAST2SMS_API_KEY;
  const originalFetch = global.fetch;
  const providerAuthorizations = [];
  try {
    process.env.FAST2SMS_API_KEY = 'stale-environment-key';
    global.fetch = (url, options) => {
      if (String(url).includes('fast2sms.com')) {
        providerAuthorizations.push(options.headers.authorization);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ return: false, message: ['Invalid Authentication, Please Check Your API Key'] }),
        });
      }
      return originalFetch(url, options);
    };

    const savedKey = await request('/sms/config', 'POST', { apiKey: 'replacement-key-123' });
    assert.equal(savedKey.status, 200);
    const smsConfig = await request('/sms/config');
    assert.equal(smsConfig.json.keySource, 'settings');
    assert.equal(smsConfig.json.credentialValid, false);
    assert.match(smsConfig.json.validationMessage, /rejected this API key/i);

    const rejectedSend = await request('/sms/send', 'POST', { phone: '9876543210', message: 'Test bill' });
    assert.equal(rejectedSend.status, 401);
    assert.equal(rejectedSend.json.code, 'FAST2SMS_INVALID_KEY');
    assert.equal(providerAuthorizations.every(key => key === 'replacement-key-123'), true);
  } finally {
    global.fetch = originalFetch;
    if (originalSmsKey === undefined) delete process.env.FAST2SMS_API_KEY;
    else process.env.FAST2SMS_API_KEY = originalSmsKey;
  }

  const login = await request('/auth/login', 'POST', { username: 'Test Admin', pin: '1234' });
  assert.equal(login.json.success, true);
  assert.ok(login.json.token);
  authToken = login.json.token;

  const plan = await request('/gym/membership-plans', 'POST', {
    name: 'Monthly',
    durationType: 'days',
    durationValue: 30,
    basePrice: 500,
    discountType: 'none',
    taxRate: 0,
    taxInclusive: true,
    allowRenewal: true,
    activationPolicy: 'immediate',
    benefits: [{ name: 'Gym access', included: true }],
  });
  assert.equal(plan.status, 201);
  assert.equal(plan.json.benefits[0].name, 'Gym access');

  const date = new Date().toISOString().slice(0, 10);
  const emptyDashboard = await request(`/gym/dashboard?date=${date}`);
  assert.equal(emptyDashboard.status, 200);
  assert.equal(emptyDashboard.json.totalMembers, 0);
  assert.equal(emptyDashboard.json.inactiveMembers, 0);
  assert.equal(emptyDashboard.json.todayAttendance, 0);
  assert.equal(emptyDashboard.json.monthlyRevenue, 0);
  assert.equal(emptyDashboard.json.pendingPayments, 0);
  assert.equal(emptyDashboard.json.monthlyExpenses, 0);
  assert.equal(emptyDashboard.json.netProfit, 0);
  assert.deepEqual(emptyDashboard.json.upcomingMembershipExpiries, []);
  assert.deepEqual(emptyDashboard.json.recentTransactions, []);
  assert.deepEqual(emptyDashboard.json.revenueTrend[0].revenue, 0);
  assert.equal(emptyDashboard.json.activity.length, 0);

  const trainer = await request('/gym/trainers', 'POST', { name: 'Coach', status: 'ACTIVE' });
  assert.equal(trainer.status, 201);
  assert.equal((await request('/gym/trainers')).json[0].name, 'Coach');
  const trainerClass = await request('/gym/classes', 'POST', {
    name: 'Coach Strength Class',
    trainerId: trainer.json.id,
    schedule: 'Mon · 7:00 AM',
    status: 'active',
  });
  assert.equal(trainerClass.status, 201);
  const unassignedClass = await request('/gym/classes', 'POST', {
    name: 'Unassigned Class',
    schedule: 'Tue · 7:00 AM',
    status: 'active',
  });
  assert.equal(unassignedClass.status, 201);
  const staffRoles = await request('/gym/staff/roles');
  assert.ok(staffRoles.json.some(role => role.name === 'Accountant'));
  const trainerRole = staffRoles.json.find(role => role.name === 'Trainer');
  assert.ok(trainerRole.suggestedAccess.includes('Membership plan lookup'));
  assert.ok(trainerRole.suggestedAccess.includes('Assigned group classes'));
  const staff = await request('/gym/staff', 'POST', {
    name: 'Test Staff',
    role: 'Trainer',
    loginUsername: 'test.coach',
    loginPin: '5678',
    trainerId: trainer.json.id,
    phone: '9876543210',
    email: 'coach@example.com',
    joiningDate: date,
    salary: 25000,
    status: 'active',
  });
  assert.equal(staff.status, 201);
  assert.equal(staff.json.hasLogin, true);
  assert.equal('loginPinHash' in staff.json, false);
  assert.equal('loginPinSalt' in staff.json, false);
  assert.equal((await request('/gym/staff', 'POST', {
    name: 'Missing Email User',
    role: 'Manager',
    loginUsername: 'missing.email',
    loginPin: '1234',
    phone: '9876543214',
  })).status, 400);
  assert.equal((await request('/gym/staff', 'POST', {
    name: 'Missing Phone User',
    role: 'Manager',
    loginUsername: 'missing.phone',
    loginPin: '1234',
    email: 'missing.phone@example.com',
  })).status, 400);
  const smtpKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SMTP_SECURE'];
  const originalSmtpConfig = Object.fromEntries(smtpKeys.map(key => [key, process.env[key]]));
  const originalCreateTransport = nodemailer.createTransport;
  const sentEmails = [];
  try {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'gym@example.com';
    process.env.SMTP_PASSWORD = 'test-password';
    delete process.env.SMTP_FROM;
    process.env.SMTP_SECURE = 'false';
    nodemailer.createTransport = config => ({
      sendMail: async message => {
        sentEmails.push({ config, message });
        return { messageId: 'test-message' };
      },
    });

    const sentCredentialEmail = await request(`/gym/staff/${staff.json.id}/credentials-email`, 'POST', {
      pin: '5678',
      signInUrl: 'http://localhost:5173',
    });
    assert.equal(sentCredentialEmail.status, 200);
    assert.equal('pin' in sentCredentialEmail.json, false);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].config.secure, false);
    assert.equal(sentEmails[0].message.to, 'coach@example.com');
    assert.match(sentEmails[0].message.text, /Username: test\.coach/);
    assert.match(sentEmails[0].message.text, /4-digit PIN: 5678/);
    assert.match(sentEmails[0].message.text, /http:\/\/localhost:5173/);
    const incorrectCredentialPin = await request(`/gym/staff/${staff.json.id}/credentials-email`, 'POST', {
      pin: '1234',
      signInUrl: 'http://localhost:5173',
    });
    assert.equal(incorrectCredentialPin.status, 400);
    assert.equal(sentEmails.length, 1);

    for (const key of smtpKeys) delete process.env[key];
    const unconfiguredCredentialEmail = await request(`/gym/staff/${staff.json.id}/credentials-email`, 'POST', {
      pin: '5678',
      signInUrl: 'http://localhost:5173',
    });
    assert.equal(unconfiguredCredentialEmail.status, 503);
    assert.equal(unconfiguredCredentialEmail.json.code, 'SMTP_NOT_CONFIGURED');
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    for (const key of smtpKeys) {
      if (originalSmtpConfig[key] === undefined) delete process.env[key];
      else process.env[key] = originalSmtpConfig[key];
    }
  }
  assert.equal((await request('/gym/staff', 'POST', {
    name: 'Duplicate User',
    role: 'Manager',
    loginUsername: 'test.coach',
    loginPin: '1234',
    phone: '9876543211',
    email: 'duplicate@example.com',
    joiningDate: date,
    status: 'active',
  })).status, 409);
  assert.equal((await request('/gym/staff', 'POST', {
    name: 'Invalid PIN User',
    role: 'Manager',
    loginUsername: 'invalid.pin',
    loginPin: '12ab',
    joiningDate: date,
    status: 'active',
  })).status, 400);
  const unlinkedTrainer = await request('/gym/staff', 'POST', {
    name: 'Unlinked Trainer',
    role: 'Trainer',
    loginUsername: 'unlinked.coach',
    loginPin: '1234',
    phone: '9876543212',
    email: 'unlinked@example.com',
    joiningDate: date,
    status: 'active',
  });
  assert.equal(unlinkedTrainer.status, 201);
  assert.ok(unlinkedTrainer.json.trainerId);
  assert.ok((await request('/gym/trainers')).json.some(item => item.id === unlinkedTrainer.json.trainerId && item.name === 'Unlinked Trainer'));
  await updateState(state => {
    const account = state.staff.find(item => item.id === unlinkedTrainer.json.id);
    delete account.loginUsername;
    delete account.loginPinHash;
    delete account.loginPinSalt;
    delete account.phone;
    delete account.email;
  });
  assert.equal((await request('/auth/login', 'POST', { username: 'unlinked.coach', pin: '1234' })).status, 401);
  assert.equal((await request('/gym/staff')).json.find(item => item.id === unlinkedTrainer.json.id).hasLogin, false);
  assert.equal((await request(`/gym/staff/${unlinkedTrainer.json.id}`, 'PATCH', {
    loginUsername: 'unlinked.coach',
    loginPin: '4321',
  })).status, 400);
  const repairedStaff = await request(`/gym/staff/${unlinkedTrainer.json.id}`, 'PATCH', {
    loginUsername: 'unlinked.coach',
    loginPin: '4321',
    phone: '9876543215',
    email: 'unlinked@example.com',
  });
  assert.equal(repairedStaff.status, 200);
  assert.equal(repairedStaff.json.hasLogin, true);
  const repairedTrainerLogin = await request('/auth/login', 'POST', { username: 'unlinked.coach', pin: '4321' });
  assert.equal(repairedTrainerLogin.status, 200);
  assert.equal(repairedTrainerLogin.json.trainerId, unlinkedTrainer.json.trainerId);
  const firstDemoSeed = await request('/gym/staff/demo-seed', 'POST', {});
  assert.equal(firstDemoSeed.status, 201);
  assert.deepEqual(firstDemoSeed.json.accounts.map(account => account.role).sort(), ['Accountant', 'Front Desk', 'Manager', 'Trainer']);
  const firstStaffRows = (await request('/gym/staff')).json;
  const firstDemoRows = firstStaffRows.filter(person => person.demoSource === 'role-demo-accounts');
  assert.equal(firstDemoRows.length, 4);
  assert.ok(firstStaffRows.some(person => person.id === staff.json.id));
  let firstDemoManagerToken = '';
  for (const account of firstDemoSeed.json.accounts) {
    assert.match(account.pin, /^\d{4}$/);
    const demoLogin = await request('/auth/login', 'POST', { username: account.username, pin: account.pin });
    assert.equal(demoLogin.status, 200);
    assert.equal(demoLogin.json.role, account.role);
    if (account.role === 'Manager') firstDemoManagerToken = demoLogin.json.token;
  }
  const secondDemoSeed = await request('/gym/staff/demo-seed', 'POST', {});
  assert.equal(secondDemoSeed.status, 201);
  assert.equal(secondDemoSeed.json.removedDemoAccounts, 4);
  authToken = firstDemoManagerToken;
  assert.equal((await request('/gym/staff')).status, 401);
  authToken = login.json.token;
  const secondStaffRows = (await request('/gym/staff')).json;
  const secondDemoRows = secondStaffRows.filter(person => person.demoSource === 'role-demo-accounts');
  assert.equal(secondDemoRows.length, 4);
  assert.ok(secondStaffRows.some(person => person.id === staff.json.id));
  const demoTrainer = secondDemoRows.find(person => person.role === 'Trainer');
  assert.ok(demoTrainer.trainerId);
  const demoManagerCredentials = secondDemoSeed.json.accounts.find(account => account.role === 'Manager');
  const demoManagerLogin = await request('/auth/login', 'POST', {
    username: demoManagerCredentials.username,
    pin: demoManagerCredentials.pin,
  });
  assert.equal(demoManagerLogin.status, 200);
  const demoAttendance = await request('/gym/staff/attendance/check-in', 'POST', { staffId: demoTrainer.id });
  assert.equal(demoAttendance.status, 201);
  const demoLeave = await request('/gym/staff/leave-requests', 'POST', {
    staffId: demoTrainer.id,
    startDate: date,
    endDate: date,
    leaveType: 'personal',
  });
  assert.equal(demoLeave.status, 201);
  const demoPayroll = await request('/gym/staff/payroll', 'POST', {
    staffId: demoTrainer.id,
    period: date.slice(0, 7),
    amount: 30000,
  });
  assert.equal(demoPayroll.status, 201);
  const demoShift = await request('/gym/staff/shifts', 'POST', {
    staffId: demoTrainer.id,
    date,
    startTime: '18:00',
    endTime: '19:00',
  });
  assert.equal(demoShift.status, 201);
  for (const demoAccount of secondDemoRows) {
    assert.equal((await request(`/gym/staff/${demoAccount.id}`, 'DELETE')).status, 200);
  }
  authToken = demoManagerLogin.json.token;
  assert.equal((await request('/gym/staff')).status, 401);
  authToken = login.json.token;
  const afterDemoDelete = JSON.parse(await fs.readFile(dataFile, 'utf8'));
  assert.equal(afterDemoDelete.staff.some(person => person.demoSource === 'role-demo-accounts'), false);
  assert.equal(afterDemoDelete.staffAttendance.some(record => record.staffId === demoTrainer.id), false);
  assert.equal(afterDemoDelete.staffLeaveRequests.some(record => record.staffId === demoTrainer.id), false);
  assert.equal(afterDemoDelete.staffPayroll.some(record => record.staffId === demoTrainer.id), false);
  assert.equal(afterDemoDelete.staffShifts.some(record => record.staffId === demoTrainer.id), false);
  const { canAccessPath, hasRolePermission } = await import('../../src/lib/roleAccess.js');
  assert.equal(canAccessPath('Front Desk', '/trainers'), true);
  assert.equal(canAccessPath('Front Desk', '/classes'), false);
  assert.equal(canAccessPath('Manager', '/trainers'), true);
  assert.equal(hasRolePermission('Trainer', 'planLookup'), true);
  assert.equal(hasRolePermission('Trainer', 'assignedClasses'), true);
  assert.equal(hasRolePermission('Trainer', 'smsSend'), true);
  assert.equal(hasRolePermission('Trainer', 'smsAdmin'), false);
  assert.equal(canAccessPath('Trainer', '/diet-plans'), true);
  assert.equal(canAccessPath('Trainer', '/classes'), true);
  assert.equal(canAccessPath('Trainer', '/billing'), false);
  assert.equal(hasRolePermission('Trainer', 'plans'), false);
  assert.equal((await request('/gym/staff', 'POST', {
    name: 'Unknown Role User',
    role: 'Owner',
    loginUsername: 'unknown.role',
    loginPin: '1234',
    joiningDate: date,
    status: 'active',
  })).status, 400);
  const staffAttendance = await request('/gym/staff/attendance/check-in', 'POST', { staffId: staff.json.id });
  assert.equal(staffAttendance.status, 201);
  assert.equal((await request('/gym/staff/attendance/check-in', 'POST', { staffId: staff.json.id })).status, 409);
  assert.equal((await request('/gym/staff/attendance/check-out', 'POST', { attendanceId: staffAttendance.json.id })).status, 200);
  assert.equal((await request(`/gym/staff/attendance?date=${date}`)).json[0].staffName, 'Test Staff');
  const leave = await request('/gym/staff/leave-requests', 'POST', {
    staffId: staff.json.id,
    startDate: date,
    endDate: date,
    leaveType: 'annual',
    reason: 'Personal leave',
  });
  assert.equal(leave.status, 201);
  assert.equal((await request(`/gym/staff/leave-requests/${leave.json.id}`, 'PATCH', { status: 'approved' })).json.status, 'approved');
  const payrollPeriod = date.slice(0, 7);
  const payroll = await request('/gym/staff/payroll', 'POST', { staffId: staff.json.id, period: payrollPeriod, amount: 25000 });
  assert.equal(payroll.status, 201);
  assert.equal((await request('/gym/staff/payroll', 'POST', { staffId: staff.json.id, period: payrollPeriod, amount: 25000 })).status, 409);
  assert.equal((await request(`/gym/staff/payroll/${payroll.json.id}/pay`, 'PATCH', {})).json.status, 'paid');
  const shift = await request('/gym/staff/shifts', 'POST', {
    staffId: staff.json.id,
    date,
    startTime: '09:00',
    endTime: '17:00',
    notes: 'Morning shift',
  });
  assert.equal(shift.status, 201);
  assert.equal((await request('/gym/staff/shifts', 'POST', {
    staffId: staff.json.id,
    date,
    startTime: '16:00',
    endTime: '18:00',
  })).status, 409);
  assert.equal((await request(`/gym/staff/shifts/${shift.json.id}`, 'DELETE')).status, 200);
  const staffLogin = await request('/auth/login', 'POST', { username: 'test.coach', pin: '5678' });
  assert.equal(staffLogin.status, 200);
  const adminToken = authToken;
  assert.equal((await request(`/gym/staff/${staff.json.id}`, 'PATCH', { status: 'inactive' })).status, 200);
  authToken = staffLogin.json.token;
  assert.equal((await request('/gym/members')).status, 401);
  authToken = adminToken;
  assert.equal((await request('/gym/staff/attendance/check-in', 'POST', { staffId: staff.json.id })).status, 409);
  const member = await request('/gym/members', 'POST', {
    name: 'Test Member',
    phone: '9876543212',
    trainerId: trainer.json.id,
    membershipPlanId: plan.json.id,
    startDate: date,
    joiningDate: date,
  });
  assert.equal(member.status, 201);
  assert.equal(member.json.status, 'active');
  assert.equal(member.json.trainerName, 'Coach');
  assert.equal('qrToken' in member.json, false);
  const inactiveTrainer = await request('/gym/trainers', 'POST', { name: 'Inactive Coach', status: 'inactive' });
  const rejectedTrainerAssignment = await request(`/gym/members/${member.json.id}`, 'PATCH', { trainerId: inactiveTrainer.json.id });
  assert.equal(rejectedTrainerAssignment.status, 400);
  const clearedTrainer = await request(`/gym/members/${member.json.id}`, 'PATCH', { trainerId: '' });
  assert.equal(clearedTrainer.status, 200);
  assert.equal(clearedTrainer.json.trainerName, '');
  await request(`/gym/members/${member.json.id}`, 'PATCH', { trainerId: trainer.json.id });

  const dietPlan = await request('/gym/diet-plans', 'POST', {
    name: 'Balanced plan',
    goal: 'General fitness',
    description: 'Balanced meals for daily training.',
    meals: 'Breakfast: oats\\nLunch: rice and vegetables',
  });
  assert.equal(dietPlan.status, 201);
  const dietAssignment = await request(`/gym/members/${member.json.id}/diet-plans`, 'POST', {
    dietPlanId: dietPlan.json.id,
    startDate: date,
  });
  assert.equal(dietAssignment.status, 201);
  assert.equal(dietAssignment.json.status, 'active');
  assert.equal(dietAssignment.json.plan.name, 'Balanced plan');
  assert.equal((await request(`/gym/members/${member.json.id}/diet-plans`)).json.length, 1);
  const overlappingDietPlan = await request(`/gym/members/${member.json.id}/diet-plans`, 'POST', {
    dietPlanId: dietPlan.json.id,
    startDate: date,
  });
  assert.equal(overlappingDietPlan.status, 409);
  assert.equal((await request(`/gym/diet-plans/${dietPlan.json.id}`, 'DELETE')).status, 200);
  assert.equal((await request('/gym/diet-plans')).json.length, 0);
  assert.equal((await request(`/gym/members/${member.json.id}/diet-plans`)).json[0].plan.name, 'Balanced plan');
  const sharedDietPlan = await request('/gym/diet-plans', 'POST', { name: 'Shared role plan' });
  assert.equal(sharedDietPlan.status, 201);

  const checkIn = await request('/gym/attendance/check-in', 'POST', { memberId: member.json.id });
  assert.equal(checkIn.status, 201);
  assert.equal(checkIn.json.attendance.memberName, 'Test Member');
  assert.equal((await request('/gym/attendance/check-in', 'POST', { memberId: member.json.id })).status, 409);

  const membership = await request(`/gym/members/${member.json.id}/memberships`);
  assert.equal(membership.status, 200);
  const subscriptionId = membership.json[0].id;
  const payment = await request(`/gym/memberships/${subscriptionId}/payments`, 'POST', { amount: 100 });
  assert.equal(payment.status, 201);
  assert.equal(payment.json.paidAmount, 100);
  const billingDues = await request('/gym/memberships/billing');
  assert.equal(billingDues.status, 200);
  assert.equal(billingDues.json.currency, 'INR');
  assert.equal(billingDues.json.items.length, 1);
  assert.equal(billingDues.json.items[0].memberId, member.json.id);
  assert.equal(billingDues.json.items[0].balance, 400);

  const attendanceId = checkIn.json.attendance.id;
  const checkout = await request('/gym/attendance/check-out', 'POST', { attendanceId });
  assert.equal(checkout.status, 200);
  assert.equal(checkout.json.attendance.status, 'checked_out');

  const expense = await request('/expenses', 'POST', {
    amount: 50,
    category: 'maintenance',
    description: 'Equipment service',
    date,
  });
  assert.equal(expense.status, 201);
  assert.equal((await request('/expenses', 'POST', { amount: 0, category: 'rent', date })).status, 400);
  assert.equal((await request('/expenses')).json[0].id, expense.json.id);
  const updatedExpense = await request(`/expenses/${expense.json.id}`, 'PUT', {
    amount: 80,
    category: 'maintenance',
    description: 'Updated equipment service',
    date,
  });
  assert.equal(updatedExpense.status, 200);
  assert.equal(updatedExpense.json.amount, 80);
  assert.equal((await request(`/expenses/${expense.json.id}`, 'PUT', {
    amount: -1,
    category: 'maintenance',
    description: 'Invalid',
    date,
  })).status, 400);

  const dashboard = await request(`/gym/dashboard?date=${date}`);
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.json.totalMembers, 1);
  assert.equal(dashboard.json.activeMembers, 1);
  assert.equal(dashboard.json.inactiveMembers, 0);
  assert.equal(dashboard.json.todayAttendance, 1);
  assert.equal(dashboard.json.monthlyCollections, 100);
  assert.equal(dashboard.json.monthlyRevenue, 100);
  assert.equal(dashboard.json.pendingPayments, 400);
  assert.equal(dashboard.json.pendingPaymentCount, 1);
  assert.equal(dashboard.json.monthlyExpenses, 80);
  assert.equal(dashboard.json.netProfit, 20);
  assert.equal(dashboard.json.upcomingMembershipExpiries.length, 1);
  assert.equal(dashboard.json.upcomingMembershipExpiries[0].memberName, 'Test Member');
  assert.equal(dashboard.json.recentTransactions.length, 1);
  assert.equal(dashboard.json.recentTransactions[0].method, 'Not recorded');
  assert.equal(dashboard.json.recentTransactions[0].status, 'recorded');
  assert.equal(dashboard.json.revenueTrend[0].revenue, 100);
  assert.equal(dashboard.json.attendanceTrend[0].uniqueMembers, 1);
  assert.equal(dashboard.json.membershipTrend[0].newMembers, 1);
  assert.equal(dashboard.json.expenseBreakdown[0].category, 'maintenance');
  assert.ok(dashboard.json.activity.some(item => item.type === 'attendance'));
  assert.ok(dashboard.json.activity.some(item => item.type === 'membership_payment_received'));
  const beyondRange = new Date(`${date}T00:00:00.000Z`);
  beyondRange.setUTCDate(beyondRange.getUTCDate() + 366);
  assert.equal((await request(`/gym/dashboard?from=${date}&to=${beyondRange.toISOString().slice(0, 10)}`)).status, 400);
  assert.equal((await request(`/gym/dashboard?from=${date}&to=${date}&expiryDays=14`)).status, 400);
  assert.equal((await request(`/gym/dashboard?from=${date}&to=${date}&expiryDays=0`)).json.upcomingMembershipExpiries.length, 0);

  await updateState(state => {
    state.membershipPayments[0].status = 'failed';
  });
  const failedPaymentDashboard = await request(`/gym/dashboard?date=${date}`);
  assert.equal(failedPaymentDashboard.json.revenue, 0);
  assert.equal(failedPaymentDashboard.json.recentTransactions.length, 0);
  await updateState(state => {
    delete state.membershipPayments[0].status;
  });

  const { apiGetAttendanceCsv, apiGetGymDashboard } = await import('../../src/lib/api.js');
  const nativeFetch = global.fetch;
  const nativeLocalStorage = global.localStorage;
  global.localStorage = {
    getItem: key => key === 'auth_token' ? authToken : null,
    removeItem: () => {},
  };
  try {
    global.fetch = (url, options) => nativeFetch(new URL(url, baseUrl), options);
    const frontendDashboard = await apiGetGymDashboard({ from: date, to: date, expiryDays: 30 });
    assert.equal(frontendDashboard.totalMembers, 1);
    const attendanceCsv = await apiGetAttendanceCsv({ from: date, to: date });
    assert.match(attendanceCsv.filename, new RegExp(`attendance-${date}-${date}\\.csv`));
    assert.match(await attendanceCsv.blob.text(), /Test Member/);

    global.fetch = async () => new Response('upstream unavailable', { status: 502 });
    await assert.rejects(apiGetGymDashboard(date), /temporarily unavailable/);

    global.fetch = async () => new Response('rate limited', { status: 429 });
    await assert.rejects(apiGetGymDashboard(date), /temporarily unavailable/);

    global.fetch = async () => new Response('not found', { status: 404 });
    await assert.rejects(apiGetGymDashboard(date), /dashboard API is unavailable/);

    global.fetch = async () => new Response(JSON.stringify({ activeMembers: 1 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(apiGetGymDashboard(date), /incomplete or invalid/);
  } finally {
    global.fetch = nativeFetch;
    if (nativeLocalStorage === undefined) delete global.localStorage;
    else global.localStorage = nativeLocalStorage;
  }

  await request(`/gym/staff/${staff.json.id}`, 'PATCH', { status: 'active' });
  const unassignedMember = await request('/gym/members', 'POST', {
    name: 'Unassigned Member',
    phone: '1234567891',
    membershipPlanId: plan.json.id,
    startDate: date,
    joiningDate: date,
  });
  assert.equal(unassignedMember.status, 201);
  const trainerLogin = await request('/auth/login', 'POST', { username: 'test.coach', pin: '5678' });
  assert.equal(trainerLogin.status, 200);
  assert.equal(trainerLogin.json.role, 'Trainer');
  assert.equal(trainerLogin.json.username, 'test.coach');
  assert.equal(trainerLogin.json.displayName, 'Test Staff');
  assert.equal(trainerLogin.json.staffId, staff.json.id);
  assert.equal(trainerLogin.json.trainerId, trainer.json.id);
  authToken = trainerLogin.json.token;
  assert.equal((await request('/gym/plans')).status, 200);
  assert.equal((await request('/gym/plans', 'POST', { name: 'Trainer-created plan' })).status, 403);
  const trainerClasses = await request('/gym/classes');
  assert.equal(trainerClasses.status, 200);
  assert.deepEqual(trainerClasses.json.map(item => item.id), [trainerClass.json.id]);
  assert.equal(trainerClasses.json[0].trainerName, 'Coach');
  assert.equal((await request('/gym/classes', 'POST', { name: 'Unauthorized class' })).status, 403);
  const trainerStaffAttendance = await request(`/gym/staff/attendance?date=${date}&staffId=someone-else`);
  assert.equal(trainerStaffAttendance.status, 200);
  assert.ok(trainerStaffAttendance.json.every(record => record.staffId === staff.json.id));
  const trainerShift = await request('/gym/staff/attendance/check-in', 'POST', { staffId: staff.json.id });
  assert.equal(trainerShift.status, 201);
  assert.equal((await request('/gym/staff/attendance/check-in', 'POST', { staffId: 'someone-else' })).status, 403);
  assert.equal((await request('/gym/staff/attendance/check-out', 'POST', { attendanceId: 'someone-elses-shift' })).status, 404);
  assert.equal((await request('/gym/staff/attendance/check-out', 'POST', { attendanceId: trainerShift.json.id })).status, 200);
  const assignedMembers = await request('/gym/members');
  assert.equal(assignedMembers.status, 200);
  assert.deepEqual(assignedMembers.json.map(item => item.id), [member.json.id]);
  assert.equal((await request(`/gym/members/${unassignedMember.json.id}`)).status, 404);
  const trainerMember = await request(`/gym/members/${member.json.id}`);
  assert.equal('payments' in trainerMember.json, false);
  assert.equal('memberships' in trainerMember.json, false);
  assert.equal((await request(`/gym/members/${member.json.id}/payments`)).status, 403);
  assert.equal((await request(`/gym/members/${member.json.id}`, 'PATCH', { name: 'Changed by Trainer' })).status, 403);
  assert.equal((await request('/gym/staff/roles')).status, 403);
  const sharedDietPlans = await request('/gym/diet-plans');
  assert.equal(sharedDietPlans.status, 200);
  assert.equal(sharedDietPlans.json.find(item => item.id === sharedDietPlan.json.id).canEdit, false);
  assert.equal((await request(`/gym/diet-plans/${sharedDietPlan.json.id}`, 'PATCH', { name: 'Changed shared plan' })).status, 403);
  assert.equal((await request(`/gym/diet-plans/${sharedDietPlan.json.id}`, 'DELETE')).status, 403);
  const trainerDietPlan = await request('/gym/diet-plans', 'POST', {
    name: 'Coach personal meal plan',
    goal: 'Strength training',
    meals: 'Breakfast: eggs and oats',
  });
  assert.equal(trainerDietPlan.status, 201);
  const listedTrainerPlan = (await request('/gym/diet-plans')).json
    .find(item => item.id === trainerDietPlan.json.id);
  assert.equal(listedTrainerPlan.canEdit, true);
  const trainerPlanStart = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const trainerPlanAssignment = await request(`/gym/members/${member.json.id}/diet-plans`, 'POST', {
    dietPlanId: trainerDietPlan.json.id,
    startDate: trainerPlanStart,
  });
  assert.equal(trainerPlanAssignment.status, 201);
  assert.equal((await request(`/gym/diet-plans/${trainerDietPlan.json.id}`, 'PATCH', {
    goal: 'Updated strength training',
  })).status, 200);
  assert.equal((await request(`/gym/diet-plans/${trainerDietPlan.json.id}`, 'DELETE')).status, 200);
  const archivedTrainerAssignment = (await request(`/gym/members/${member.json.id}/diet-plans`)).json
    .find(item => item.id === trainerPlanAssignment.json.id);
  assert.equal(archivedTrainerAssignment.plan.name, 'Coach personal meal plan');

  const smsFetch = global.fetch;
  const smsRequests = [];
  global.fetch = (url, options) => {
    if (String(url).includes('fast2sms.com/dev/bulkV2')) {
      smsRequests.push({ authorization: options.headers.authorization, body: JSON.parse(options.body) });
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ return: true, request_id: 'test-sms-1' }),
      });
    }
    return smsFetch(url, options);
  };
  try {
    const sentSms = await request('/sms/send', 'POST', {
      phone: member.json.phone,
      message: 'Training update 🙏',
    });
    assert.equal(sentSms.status, 200);
    assert.equal(smsRequests[0].authorization, 'replacement-key-123');
    assert.equal(smsRequests[0].body.numbers, member.json.phone);
    assert.equal(smsRequests[0].body.language, 'unicode');
    const sentEnglishSms = await request('/sms/send', 'POST', {
      phone: member.json.phone,
      message: 'Session moved to 7 PM',
    });
    assert.equal(sentEnglishSms.status, 200);
    assert.equal(smsRequests[1].body.language, 'english');
    assert.equal((await request('/sms/send', 'POST', {
      phone: '9876543215',
      message: 'Unassigned message',
    })).status, 403);
  } finally {
    global.fetch = smsFetch;
  }
  const trainerAttendance = await request(`/gym/attendance?date=${date}`);
  assert.equal(trainerAttendance.status, 200);
  assert.ok(trainerAttendance.json.every(item => item.memberId === member.json.id));
  assert.equal((await request('/gym/attendance/check-in', 'POST', { memberId: unassignedMember.json.id })).status, 404);

  authToken = login.json.token;
  const frontDesk = await request('/gym/staff', 'POST', {
    name: 'Front Desk User',
    role: 'Front Desk',
    loginUsername: 'test.front',
    loginPin: '2468',
    phone: '9876543213',
    email: 'frontdesk@example.com',
    joiningDate: date,
    status: 'active',
  });
  assert.equal(frontDesk.status, 201);
  const frontDeskLogin = await request('/auth/login', 'POST', { username: 'test.front', pin: '2468' });
  assert.equal(frontDeskLogin.status, 200);
  authToken = frontDeskLogin.json.token;
  assert.equal((await request(`/gym/staff/${staff.json.id}/credentials-email`, 'POST', {
    pin: '5678',
    signInUrl: 'http://localhost:5173',
  })).status, 403);
  assert.equal((await request(`/gym/staff/${staff.json.id}`, 'DELETE')).status, 403);
  assert.equal((await request('/gym/staff/demo-seed', 'POST', {})).status, 403);
  assert.equal((await request('/gym/plans')).status, 200);
  assert.equal((await request('/gym/membership-plans', 'POST', { name: 'Front desk plan' })).status, 403);
  const trainerLookups = await request('/gym/trainers');
  assert.equal(trainerLookups.status, 200);
  const coachLookup = trainerLookups.json.find(item => item.name === 'Coach');
  assert.ok(coachLookup);
  assert.equal('phone' in coachLookup, false);
  assert.equal((await request('/expenses')).status, 403);

  const state = JSON.parse(await fs.readFile(dataFile, 'utf8'));
  assert.equal(state.members.length, 2);
  assert.equal(state.attendance.length, 1);
  assert.equal(state.membershipPayments.length, 1);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.trainers.length, 3);
  assert.equal(state.staff.length, 3);
  assert.equal(state.staffAttendance.length, 2);
  assert.equal(state.staffLeaveRequests.length, 1);
  assert.equal(state.staffPayroll.length, 1);
  assert.equal(state.staffShifts.length, 0);
});
