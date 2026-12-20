const assert = require('node:assert/strict');
const test = require('node:test');

process.env.TURSO_DATABASE_URL = 'file::memory:';
delete process.env.TURSO_AUTH_TOKEN;

const express = require('express');
const { db, initDB } = require('../db/database');
const gymRoutes = require('../routes/gym');

function shiftDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('member registration, filtering, profile, renewal, status, attendance, and archive', async t => {
  await db.execute(`CREATE TABLE gym_members (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    membershipPlanId TEXT DEFAULT '',
    startDate TEXT DEFAULT '',
    endDate TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    trainerId TEXT DEFAULT '',
    emergencyContact TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    qrToken TEXT DEFAULT '',
    createdAt TEXT,
    updatedAt TEXT
  )`);
  await db.execute({
    sql: `INSERT INTO gym_members (id, name, createdAt, updatedAt)
      VALUES ('legacy-member', 'Legacy Member', '2020-01-01', '2020-01-01')`,
  });
  await db.execute(`CREATE TABLE gym_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    durationDays INTEGER DEFAULT 30,
    price REAL DEFAULT 0,
    description TEXT DEFAULT '',
    active INTEGER DEFAULT 1,
    createdAt TEXT,
    updatedAt TEXT
  )`);
  await db.execute({
    sql: `INSERT INTO gym_plans (id, name, durationDays, price, active, createdAt, updatedAt)
      VALUES ('legacy-plan', 'Legacy Monthly', 30, 500, 1, '2020-01-01', '2020-01-01')`,
  });
  await db.execute(`CREATE TABLE gym_member_subscriptions (
    id TEXT PRIMARY KEY,
    memberId TEXT NOT NULL,
    membershipPlanId TEXT DEFAULT '',
    membershipPlanName TEXT DEFAULT '',
    startDate TEXT NOT NULL,
    endDate TEXT NOT NULL,
    amount REAL DEFAULT 0,
    discount REAL DEFAULT 0,
    status TEXT DEFAULT 'active',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY (memberId) REFERENCES gym_members(id)
  )`);
  await db.execute({
    sql: `INSERT INTO gym_member_subscriptions
      (id, memberId, membershipPlanId, membershipPlanName, startDate, endDate, amount, discount, status, createdAt, updatedAt)
      VALUES ('legacy-subscription', 'legacy-member', 'legacy-plan', 'Legacy Monthly', '2020-01-01', '2020-01-30', 500, 50, 'active', '2020-01-01', '2020-01-01')`,
  });
  await db.execute(`CREATE TABLE gym_attendance (
    id TEXT PRIMARY KEY,
    memberId TEXT NOT NULL,
    date TEXT NOT NULL,
    checkIn TEXT NOT NULL,
    checkOut TEXT DEFAULT '',
    status TEXT DEFAULT 'present',
    UNIQUE(memberId, date)
  )`);
  await db.execute({
    sql: `INSERT INTO gym_attendance (id, memberId, date, checkIn, checkOut, status)
      VALUES ('legacy-visit', 'legacy-member', '2020-01-01',
        '2020-01-01T10:00:00.000Z', '2020-01-01T11:00:00.000Z', 'present')`,
  });
  await db.execute({
    sql: `INSERT INTO gym_attendance (id, memberId, date, checkIn, checkOut, status)
      VALUES ('legacy-open-old', 'legacy-member', '2020-01-02', '2020-01-02T10:00:00.000Z', '', 'present'),
             ('legacy-open-new', 'legacy-member', '2020-01-03', '2020-01-03T10:00:00.000Z', '', 'present')`,
  });
  await initDB();
  const migratedPlan = await db.execute("SELECT basePrice, durationType, durationValue FROM gym_plans WHERE id = 'legacy-plan'");
  assert.deepEqual({
    basePrice: migratedPlan.rows[0].basePrice,
    durationType: migratedPlan.rows[0].durationType,
    durationValue: migratedPlan.rows[0].durationValue,
  }, { basePrice: 500, durationType: 'days', durationValue: 30 });
  const migratedSubscription = await db.execute(`
    SELECT baseAmount, discountAmount, finalAmount, paidAmount, paymentStatus
    FROM gym_member_subscriptions WHERE id = 'legacy-subscription'
  `);
  assert.deepEqual({
    baseAmount: migratedSubscription.rows[0].baseAmount,
    discountAmount: migratedSubscription.rows[0].discountAmount,
    finalAmount: migratedSubscription.rows[0].finalAmount,
    paidAmount: migratedSubscription.rows[0].paidAmount,
    paymentStatus: migratedSubscription.rows[0].paymentStatus,
  }, { baseAmount: 500, discountAmount: 50, finalAmount: 450, paidAmount: 0, paymentStatus: 'unpaid' });
  const migratedVisit = await db.execute({
    sql: "SELECT * FROM gym_attendance WHERE id = 'legacy-visit'",
  });
  assert.equal(migratedVisit.rows[0].status, 'checked_out');
  assert.equal(migratedVisit.rows[0].durationMinutes, 60);
  assert.equal(migratedVisit.rows[0].attendanceMethod, 'manual');
  const migratedOpenVisits = await db.execute({
    sql: "SELECT id, status FROM gym_attendance WHERE id IN ('legacy-open-old', 'legacy-open-new') ORDER BY id",
  });
  assert.deepEqual(migratedOpenVisits.rows.map(row => [row.id, row.status]), [
    ['legacy-open-new', 'checked_in'],
    ['legacy-open-old', 'checked_out'],
  ]);
  await db.execute("DELETE FROM gym_attendance WHERE memberId = 'legacy-member'");
  await db.execute({
    sql: "UPDATE gym_members SET deletedAt = '2020-01-02T00:00:00.000Z' WHERE id = 'legacy-member'",
  });

  const app = express();
  app.use(express.json());
  app.use('/api/gym', gymRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/gym`;
  const request = async (route, method = 'GET', body) => {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = await response.json();
    return { status: response.status, json };
  };
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    await db.close();
  });

  const planId = 'test-plan';
  await db.execute({
    sql: `INSERT INTO gym_plans (id, name, durationDays, price, active, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, 1, ?, ?)`,
    args: [planId, 'Monthly', 30, 500, new Date().toISOString(), new Date().toISOString()],
  });

  const managedPlan = await request('/membership-plans', 'POST', {
    name: 'Quarterly Plus',
    code: 'QUARTERLY-PLUS',
    category: 'premium',
    durationType: 'months',
    durationValue: 3,
    basePrice: 1000,
    discountType: 'percentage',
    discountValue: 10,
    taxRate: 18,
    taxInclusive: false,
    benefits: [{ name: 'Group classes', included: true, usageLimit: 12 }],
    maxMembers: 1,
    allowRenewal: true,
    activationPolicy: 'paid_only',
  });
  assert.equal(managedPlan.status, 201);
  const managedPlanId = managedPlan.json.id;
  assert.equal(managedPlan.json.durationDays, 90);
  assert.equal(managedPlan.json.benefits[0].name, 'Group classes');
  const pricingPreview = await request(`/membership-plans/${managedPlanId}`);
  assert.deepEqual(pricingPreview.json.pricing, {
    baseAmount: 1000,
    discountAmount: 100,
    taxAmount: 162,
    finalAmount: 1062,
    taxRate: 18,
    taxInclusive: false,
  });
  assert.equal((await request('/membership-plans', 'POST', {
    name: 'Invalid discount',
    durationType: 'days',
    durationValue: 30,
    basePrice: 10,
    discountType: 'fixed',
    discountValue: 11,
  })).status, 400);
  const planUpdate = await request(`/membership-plans/${managedPlanId}`, 'PATCH', { description: 'Updated package' });
  assert.equal(planUpdate.status, 200);
  assert.equal(planUpdate.json.description, 'Updated package');
  const duplicatePlan = await request(`/membership-plans/${managedPlanId}/duplicate`, 'POST', {});
  assert.equal(duplicatePlan.status, 201);
  assert.notEqual(duplicatePlan.json.id, managedPlanId);
  assert.notEqual(duplicatePlan.json.code, managedPlan.json.code);
  assert.equal((await request(`/membership-plans/${duplicatePlan.json.id}/status`, 'PATCH', { status: 'inactive' })).json.active, 0);
  assert.equal((await request(`/membership-plans/${duplicatePlan.json.id}/status`, 'PATCH', { status: 'active' })).json.active, 1);
  const managedPlanPage = await request('/membership-plans?page=1&pageSize=10&search=QUARTERLY-PLUS&sortBy=name&sortOrder=asc');
  assert.equal(managedPlanPage.json.total, 1);
  assert.equal(managedPlanPage.json.items[0].id, managedPlanId);

  const assignmentMember = await request('/members', 'POST', {
    name: 'Plan Assignment Member',
    phone: '+91 9876543211',
    membershipPlanId: planId,
    startDate: shiftDate(-100),
    joiningDate: shiftDate(-100),
  });
  assert.equal(assignmentMember.status, 201, JSON.stringify(assignmentMember.json));
  const unpaidAssignment = await request(`/members/${assignmentMember.json.id}/memberships`, 'POST', {
    membershipPlanId: managedPlanId,
    startDate: shiftDate(0),
    amountPaid: 0,
  });
  assert.equal(unpaidAssignment.status, 201);
  assert.equal(unpaidAssignment.json.subscription.endDate, shiftDate(89));
  assert.equal(unpaidAssignment.json.subscription.paymentStatus, 'unpaid');
  assert.equal(unpaidAssignment.json.subscription.subscriptionStatus, 'pending');
  assert.equal((await request('/attendance/check-in', 'POST', { memberId: assignmentMember.json.id })).status, 409);
  const partialMembershipPayment = await request(`/memberships/${unpaidAssignment.json.subscription.id}/payments`, 'POST', { amount: 500 });
  assert.equal(partialMembershipPayment.status, 201);
  assert.equal(partialMembershipPayment.json.paymentStatus, 'partial');
  assert.equal(partialMembershipPayment.json.subscriptionStatus, 'pending');
  const finalMembershipPayment = await request(`/memberships/${unpaidAssignment.json.subscription.id}/payments`, 'POST', { amount: 562 });
  assert.equal(finalMembershipPayment.status, 201, JSON.stringify(finalMembershipPayment.json));
  assert.equal(finalMembershipPayment.json.paymentStatus, 'paid');
  assert.equal(finalMembershipPayment.json.subscriptionStatus, 'active');
  assert.equal((await request('/attendance/check-in', 'POST', { memberId: assignmentMember.json.id })).status, 201);
  const capacityMember = await request('/members', 'POST', {
    name: 'Capacity Member',
    phone: '+91 9876543299',
    membershipPlanId: planId,
    startDate: shiftDate(-60),
    endDate: shiftDate(-30),
    joiningDate: shiftDate(-60),
  });
  assert.equal(capacityMember.status, 201);
  assert.equal((await request(`/members/${capacityMember.json.id}/memberships`, 'POST', {
    membershipPlanId: managedPlanId,
    startDate: shiftDate(0),
  })).status, 409);
  assert.equal((await request(`/members/${capacityMember.json.id}`, 'DELETE')).status, 200);
  assert.equal((await request(`/members/${assignmentMember.json.id}/memberships/renew`, 'POST', {
    membershipPlanId: managedPlanId,
    startDate: shiftDate(0),
  })).status, 409);
  assert.equal((await request(`/membership-plans/${managedPlanId}/status`, 'PATCH', { status: 'inactive' })).json.active, 0);
  const retainedSubscription = await request(`/memberships/${unpaidAssignment.json.subscription.id}`);
  assert.equal(retainedSubscription.json.planSnapshot.name, 'Quarterly Plus');
  assert.equal(retainedSubscription.json.finalAmount, 1062);
  assert.equal((await request(`/membership-plans/${managedPlanId}`, 'DELETE')).status, 200);
  assert.equal((await request(`/membership-plans/${managedPlanId}`)).status, 404);
  assert.equal((await request(`/members/${assignmentMember.json.id}/memberships`)).json.length, 2);

  const created = await request('/members', 'POST', {
    name: 'Test Member',
    phone: '+91 9876543210',
    email: 'member@example.com',
    membershipPlanId: planId,
    startDate: shiftDate(-1),
    endDate: shiftDate(60),
    joiningDate: shiftDate(-1),
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.match(created.json.memberCode, /^GYM-[A-F0-9]{12}$/);
  assert.equal(created.json.status, 'active');
  const memberId = created.json.id;

  const page = await request('/members?page=1&pageSize=1&search=9876543210');
  assert.equal(page.status, 200);
  assert.equal(page.json.total, 1);
  assert.equal(page.json.items[0].id, memberId);
  assert.equal(page.json.items[0].membershipPlanName, 'Monthly');

  const updated = await request(`/members/${memberId}`, 'PATCH', {
    address: '12 Test Road',
    medicalNotes: 'No known allergies',
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.address, '12 Test Road');
  const profile = await request(`/members/${memberId}`);
  assert.equal(profile.json.member.address, '12 Test Road');
  assert.ok(profile.json.audit.some(entry => entry.action === 'updated'));
  assert.equal(profile.json.memberships.length, 1);

  const suspended = await request(`/members/${memberId}/status`, 'PATCH', { status: 'suspended' });
  assert.equal(suspended.json.status, 'suspended');
  const deniedCheckIn = await request('/attendance/check-in', 'POST', { memberId });
  assert.equal(deniedCheckIn.status, 409);
  assert.equal((await request('/members/stats')).json.suspendedMembers, 1);
  const activated = await request(`/members/${memberId}/status`, 'PATCH', { status: 'active' });
  assert.equal(activated.json.status, 'active');

  const renewed = await request(`/members/${memberId}/renew`, 'POST', {
    membershipPlanId: planId,
    startDate: shiftDate(29),
    additionalDiscount: 50,
    amountPaid: 450,
  });
  assert.equal(renewed.status, 201, JSON.stringify(renewed.json));
  assert.equal(renewed.json.payment.amount, 450);
  assert.equal(renewed.json.member.status, 'active');
  const renewedProfile = await request(`/members/${memberId}`);
  assert.equal(renewedProfile.json.memberships.length, 2);
  assert.equal(renewedProfile.json.memberships.filter(item => item.status === 'active').length, 1);
  assert.equal(renewedProfile.json.memberships.filter(item => item.status === 'pending').length, 1);
  assert.equal(renewedProfile.json.payments.length, 1);

  const missingMemberCheckIn = await request('/attendance/check-in', 'POST', { memberId: 'missing-member' });
  assert.equal(missingMemberCheckIn.status, 404);
  const checkedIn = await request('/attendance/check-in', 'POST', { memberId });
  assert.equal(checkedIn.status, 201);
  assert.equal(checkedIn.json.attendance.status, 'checked_in');
  assert.equal(checkedIn.json.attendance.attendanceMethod, 'manual');
  assert.equal(checkedIn.json.attendance.date, shiftDate(0));
  assert.ok(checkedIn.json.attendance.checkIn);
  assert.equal((await request('/attendance/check-in', 'POST', { memberId })).status, 409);
  await db.execute({
    sql: 'UPDATE gym_attendance SET checkIn = ? WHERE id = ?',
    args: [new Date(Date.now() - 90_000).toISOString(), checkedIn.json.attendance.id],
  });
  const checkedOut = await request('/attendance/check-out', 'POST', { attendanceId: checkedIn.json.attendance.id });
  assert.equal(checkedOut.status, 200);
  assert.equal(checkedOut.json.attendance.status, 'checked_out');
  assert.ok(checkedOut.json.attendance.durationMinutes >= 1);
  assert.equal((await request('/attendance/check-out', 'POST', { attendanceId: checkedIn.json.attendance.id })).status, 409);
  assert.equal((await request('/attendance/check-out', 'POST', { attendanceId: 'missing-attendance' })).status, 404);
  assert.equal((await request(`/members/${memberId}/attendance`)).json.length, 1);

  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const today = new Date();
  const todayName = weekdays[today.getDay()];
  const nextDayName = weekdays[(today.getDay() + 1) % weekdays.length];
  await db.execute({
    sql: `INSERT INTO gym_trainers (id, name, status, createdAt, updatedAt)
      VALUES ('test-trainer', 'Test Trainer', 'active', ?, ?)`,
    args: [new Date().toISOString(), new Date().toISOString()],
  });
  await db.execute({
    sql: `INSERT INTO gym_classes (id, name, schedule, status, createdAt, updatedAt)
      VALUES ('test-class-today', 'Test Class Today', ?, 'active', ?, ?),
             ('test-class-tomorrow', 'Test Class Tomorrow', ?, 'active', ?, ?)`,
    args: [
      `${todayName} · 7:00 AM`,
      new Date().toISOString(),
      new Date().toISOString(),
      `${nextDayName} · 7:00 AM`,
      new Date().toISOString(),
      new Date().toISOString(),
    ],
  });
  await db.execute({
    sql: `INSERT INTO gym_equipment (id, name, condition, createdAt, updatedAt)
      VALUES ('test-equipment-maintenance', 'Treadmill', 'needs maintenance', ?, ?),
             ('test-equipment-unavailable', 'Bike', 'out of service', ?, ?)`,
    args: [
      new Date().toISOString(),
      new Date().toISOString(),
      new Date().toISOString(),
      new Date().toISOString(),
    ],
  });
  await db.execute({
    sql: `INSERT INTO expenses (id, amount, category, description, date, createdAt)
      VALUES ('test-expense', 125, 'supplies', 'Test expense', ?, ?)`,
    args: [shiftDate(0), new Date().toISOString()],
  });
  const dashboard = await request(`/dashboard?date=${shiftDate(0)}`);
  assert.equal(dashboard.status, 200);
  assert.deepEqual({
    activeMembers: dashboard.json.activeMembers,
    totalMembers: dashboard.json.totalMembers,
    todayVisits: dashboard.json.todayVisits,
    membersNotCheckedIn: dashboard.json.membersNotCheckedIn,
    activeTrainers: dashboard.json.activeTrainers,
    classesScheduledToday: dashboard.json.classesScheduledToday,
    needsMaintenance: dashboard.json.equipmentAlerts.needsMaintenance,
    damagedOrUnavailable: dashboard.json.equipmentAlerts.damagedOrUnavailable,
    monthlyCollections: dashboard.json.monthlyCollections,
    monthlyExpenses: dashboard.json.monthlyExpenses,
    netBalance: dashboard.json.netBalance,
  }, {
    activeMembers: 2,
    totalMembers: 2,
    todayVisits: 2,
    membersNotCheckedIn: 0,
    activeTrainers: 1,
    classesScheduledToday: 1,
    needsMaintenance: 2,
    damagedOrUnavailable: 1,
    monthlyCollections: 1512,
    monthlyExpenses: 125,
    netBalance: 1387,
  });
  assert.ok(dashboard.json.recentVisits.some(visit => visit.memberCode === created.json.memberCode));
  assert.equal((await request('/dashboard?date=not-a-date')).status, 400);
  assert.equal((await request('/dashboard?date=2026-02-31')).status, 400);

  const generatedQr = await request('/attendance/qr/generate', 'POST', { memberId });
  assert.equal(generatedQr.status, 201);
  assert.match(generatedQr.json.qrToken, /^[a-f0-9]{64}$/);
  assert.equal((await request(`/members/${memberId}`)).json.member.qrToken, undefined);
  const generalMembers = await request('/members');
  assert.equal(generalMembers.json[0].qrToken, undefined);
  const qrCheckIn = await request('/attendance/qr/scan', 'POST', { qrToken: generatedQr.json.qrToken });
  assert.equal(qrCheckIn.status, 201);
  assert.equal(qrCheckIn.json.action, 'checked_in');
  assert.equal(qrCheckIn.json.attendance.attendanceMethod, 'qr');
  const qrCheckOut = await request('/attendance/qr/scan', 'POST', { qrToken: generatedQr.json.qrToken });
  assert.equal(qrCheckOut.status, 200);
  assert.equal(qrCheckOut.json.action, 'checked_out');
  const explicitQrCheckIn = await request('/attendance/qr/check-in', 'POST', { qrToken: generatedQr.json.qrToken });
  assert.equal(explicitQrCheckIn.status, 201);
  const explicitQrCheckOut = await request('/attendance/qr/check-out', 'POST', { qrToken: generatedQr.json.qrToken });
  assert.equal(explicitQrCheckOut.status, 200);
  assert.equal((await request('/attendance/qr/scan', 'POST', { qrToken: 'invalid-token' })).status, 404);
  let rateLimited = false;
  for (let attempt = 0; attempt < 30 && !rateLimited; attempt += 1) {
    const qrAttempt = await request('/attendance/qr/check-in', 'POST', { qrToken: `invalid-${attempt}` });
    rateLimited = qrAttempt.status === 429;
  }
  assert.equal(rateLimited, true);

  const concurrentMember = await request('/members', 'POST', {
    name: 'Concurrent Member',
    phone: '+91 9876543213',
    membershipPlanId: planId,
    startDate: shiftDate(-1),
    endDate: shiftDate(30),
    joiningDate: shiftDate(0),
  });
  assert.equal(concurrentMember.status, 201);
  const concurrentCheckIns = await Promise.all([
    request('/attendance/check-in', 'POST', { memberId: concurrentMember.json.id }),
    request('/attendance/check-in', 'POST', { memberId: concurrentMember.json.id }),
  ]);
  assert.deepEqual(concurrentCheckIns.map(result => result.status).sort(), [201, 409]);

  const todayRows = await request(`/attendance/today?date=${shiftDate(0)}&search=Test&page=1&pageSize=1`);
  assert.equal(todayRows.status, 200);
  assert.equal(todayRows.json.total, 3);
  assert.equal(todayRows.json.items.length, 1);
  const history = await request(`/attendance/history?from=${shiftDate(0)}&to=${shiftDate(0)}&memberId=${memberId}&method=qr&status=checked_out&page=1&pageSize=10`);
  assert.equal(history.status, 200);
  assert.equal(history.json.total, 2);
  const memberHistory = await request(`/attendance/member/${memberId}?page=1&pageSize=2`);
  assert.equal(memberHistory.json.total, 3);
  assert.equal(memberHistory.json.items.length, 2);
  const attendanceStats = await request(`/attendance/stats?date=${shiftDate(0)}`);
  assert.deepEqual(attendanceStats.json, {
    date: shiftDate(0),
    todaysCheckIns: 5,
    currentlyInside: 2,
    membersNotCheckedIn: 0,
    totalVisitsThisMonth: 5,
  });
  await db.execute({
    sql: 'UPDATE gym_attendance SET checkIn = ? WHERE id = ?',
    args: [`${shiftDate(0)}T18:30:00.000Z`, checkedIn.json.attendance.id],
  });
  const reports = await request(`/attendance/reports?from=${shiftDate(0)}&to=${shiftDate(0)}&timezoneOffsetMinutes=-330`);
  assert.equal(reports.json.totalVisits, 5);
  assert.equal(reports.json.averageDailyVisits, 5);
  assert.equal(reports.json.mostFrequentVisitors[0].visits, 3);
  assert.ok(reports.json.peakHours.some(period => period.hour === 0));
  const csvResponse = await fetch(`${baseUrl}/attendance/history/export?from=${shiftDate(0)}&to=${shiftDate(0)}&memberId=${memberId}`);
  assert.equal(csvResponse.status, 200);
  assert.match(csvResponse.headers.get('content-type'), /text\/csv/);
  const csv = await csvResponse.text();
  assert.match(csv, /Member ID/);
  assert.match(csv, new RegExp(created.json.memberCode));

  const expired = await request('/members', 'POST', {
    name: 'Expired Member',
    phone: '+91 9876543211',
    membershipPlanId: planId,
    startDate: shiftDate(-90),
    endDate: shiftDate(-60),
    joiningDate: shiftDate(-90),
  });
  assert.equal(expired.json.status, 'expired');
  const expiredFilter = await request('/members?page=1&pageSize=10&status=expired');
  assert.equal(expiredFilter.json.total, 1);

  const pending = await request('/members', 'POST', {
    name: 'Pending Member',
    phone: '+91 9876543212',
    membershipPlanId: planId,
    startDate: shiftDate(5),
    endDate: shiftDate(35),
    joiningDate: shiftDate(0),
  });
  assert.equal(pending.json.status, 'pending');
  const deniedPendingCheckIn = await request('/attendance/check-in', 'POST', { memberId: pending.json.id });
  assert.equal(deniedPendingCheckIn.status, 409);

  const stats = await request('/members/stats');
  assert.deepEqual({
    totalMembers: stats.json.totalMembers,
    activeMembers: stats.json.activeMembers,
    expiredMembers: stats.json.expiredMembers,
    suspendedMembers: stats.json.suspendedMembers,
    pendingMembers: stats.json.pendingMembers,
  }, {
    totalMembers: 5,
    activeMembers: 3,
    expiredMembers: 1,
    suspendedMembers: 0,
    pendingMembers: 1,
  });

  const archived = await request(`/members/${expired.json.id}`, 'DELETE');
  assert.equal(archived.status, 200);
  assert.equal((await request(`/members/${expired.json.id}`)).status, 404);
  assert.equal((await request('/members?page=1&pageSize=10')).json.total, 4);
  assert.ok(Array.isArray((await request('/members')).json));
});
