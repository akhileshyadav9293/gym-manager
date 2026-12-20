const assert = require('node:assert/strict');
const test = require('node:test');

process.env.TURSO_DATABASE_URL = 'file::memory:';
delete process.env.TURSO_AUTH_TOKEN;

const express = require('express');
const { db, initDB } = require('../db/database');
const gymRoutes = require('../routes/gym');

function shiftDate(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test('member registration, filtering, profile, renewal, status, attendance, and archive', async t => {
  await initDB();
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

  const created = await request('/members', 'POST', {
    name: 'Test Member',
    phone: '+91 9876543210',
    email: 'member@example.com',
    membershipPlanId: planId,
    startDate: shiftDate(-1),
    endDate: shiftDate(60),
    joiningDate: shiftDate(-1),
  });
  assert.equal(created.status, 201);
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
  const deniedCheckIn = await request('/attendance', 'POST', { memberId, date: shiftDate(0) });
  assert.equal(deniedCheckIn.status, 409);
  assert.equal((await request('/members/stats')).json.suspendedMembers, 1);
  const activated = await request(`/members/${memberId}/status`, 'PATCH', { status: 'active' });
  assert.equal(activated.json.status, 'active');

  const renewed = await request(`/members/${memberId}/renew`, 'POST', {
    membershipPlanId: planId,
    startDate: shiftDate(0),
    discount: 50,
  });
  assert.equal(renewed.status, 201);
  assert.equal(renewed.json.payment.amount, 450);
  assert.equal(renewed.json.member.status, 'active');
  const renewedProfile = await request(`/members/${memberId}`);
  assert.equal(renewedProfile.json.memberships.length, 2);
  assert.equal(renewedProfile.json.memberships.filter(item => item.status === 'expired').length, 1);
  assert.equal(renewedProfile.json.payments.length, 1);

  const checkedIn = await request('/attendance', 'POST', { memberId, date: shiftDate(0) });
  assert.equal(checkedIn.status, 201);
  assert.equal((await request(`/members/${memberId}/attendance`)).json.length, 1);

  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const today = new Date();
  const todayName = weekdays[today.getUTCDay()];
  const nextDayName = weekdays[(today.getUTCDay() + 1) % weekdays.length];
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
    activeMembers: 1,
    totalMembers: 1,
    todayVisits: 1,
    membersNotCheckedIn: 0,
    activeTrainers: 1,
    classesScheduledToday: 1,
    needsMaintenance: 2,
    damagedOrUnavailable: 1,
    monthlyCollections: 450,
    monthlyExpenses: 125,
    netBalance: 325,
  });
  assert.equal(dashboard.json.recentVisits[0].memberCode, created.json.memberCode);
  assert.equal((await request('/dashboard?date=not-a-date')).status, 400);
  assert.equal((await request('/dashboard?date=2026-02-31')).status, 400);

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
  const deniedPendingCheckIn = await request('/attendance', 'POST', { memberId: pending.json.id, date: shiftDate(0) });
  assert.equal(deniedPendingCheckIn.status, 409);

  const stats = await request('/members/stats');
  assert.deepEqual({
    totalMembers: stats.json.totalMembers,
    activeMembers: stats.json.activeMembers,
    expiredMembers: stats.json.expiredMembers,
    suspendedMembers: stats.json.suspendedMembers,
    pendingMembers: stats.json.pendingMembers,
  }, {
    totalMembers: 3,
    activeMembers: 1,
    expiredMembers: 1,
    suspendedMembers: 0,
    pendingMembers: 1,
  });

  const archived = await request(`/members/${expired.json.id}`, 'DELETE');
  assert.equal(archived.status, 200);
  assert.equal((await request(`/members/${expired.json.id}`)).status, 404);
  assert.equal((await request('/members?page=1&pageSize=10')).json.total, 2);
  assert.ok(Array.isArray((await request('/members')).json));
});
