const express = require('express');
const { randomInt, randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');
const { hashPin, revokeStaffSessions, verifyPin } = require('../lib/authSessions');
const { isValidDate } = require('../lib/gymJsonLogic');
const { sendStaffCredentialEmail } = require('../lib/staffCredentialEmail');

const router = express.Router();
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const roles = ['Owner/Admin', 'Manager', 'Front Desk', 'Trainer', 'Accountant'];
const roleScopes = {
  'Owner/Admin': ['All modules'],
  Manager: ['Members', 'Attendance', 'Memberships', 'Plans', 'Billing', 'Payments', 'Reports', 'Staff operations', 'Diet plans', 'Gym resources', 'SMS sending'],
  'Front Desk': ['Members', 'Memberships', 'Attendance', 'Plans', 'Billing', 'Payments', 'Trainer lookup', 'SMS sending'],
  Trainer: ['Trainer attendance', 'Assigned members', 'Membership plan lookup', 'Create and manage own diet plans', 'Assigned group classes', 'Message assigned members'],
  Accountant: ['Billing', 'Payments', 'Expenses', 'Payroll', 'Reports'],
};

function validateStaff(body, current = null, creating = false) {
  const name = String(body.name || '').trim();
  const role = String(body.role || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim();
  const loginUsername = String(body.loginUsername ?? current?.loginUsername ?? '').trim().toLowerCase();
  const loginPin = String(body.loginPin || '');
  const trainerId = String(body.trainerId ?? current?.trainerId ?? '').trim();
  const joiningDate = String(body.joiningDate || today());
  const salary = body.salary === '' || body.salary === undefined || body.salary === null ? 0 : Number(body.salary);
  const status = String(body.status || 'active').toLowerCase();
  const credentialsChanging = creating || Boolean(loginPin);
  if (!name || name.length > 120) return { error: 'Staff name is required and must be 120 characters or fewer' };
  if (!roles.includes(role)) return { error: 'Select a valid staff role' };
  if (!/^[a-z0-9._-]{3,30}$/.test(loginUsername)) return { error: 'Login username must be 3-30 letters, numbers, dots, underscores, or hyphens' };
  if (creating && !/^\d{4}$/.test(loginPin)) return { error: 'A new staff account requires a 4-digit login PIN' };
  if (loginPin && !/^\d{4}$/.test(loginPin)) return { error: 'Staff login PIN must be exactly 4 digits' };
  if (credentialsChanging && !phone) return { error: 'A mobile number is required to send staff login credentials' };
  if (credentialsChanging && !email) return { error: 'An email address is required to send staff login credentials' };
  if (phone && !/^\+?[\d ()-]{7,20}$/.test(phone)) return { error: 'Enter a valid phone number' };
  if (credentialsChanging && !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, '').slice(-10))) return { error: 'Enter a valid Indian mobile number to send staff login credentials by SMS' };
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { error: 'Enter a valid email address' };
  if (!isValidDate(joiningDate)) return { error: 'Joining date must be a valid YYYY-MM-DD date' };
  if (!Number.isFinite(salary) || salary < 0 || salary > 100000000) return { error: 'Salary must be between zero and 100000000' };
  if (!['active', 'inactive'].includes(status)) return { error: 'Staff status must be active or inactive' };
  return { data: { name, role, phone, email, loginUsername, trainerId, joiningDate, salary, status }, loginPin };
}

function publicStaff(staff, includeAccountDetails = false) {
  const result = { ...staff };
  result.hasLogin = Boolean(result.loginPinHash && result.loginPinSalt);
  if (!includeAccountDetails) delete result.loginUsername;
  delete result.loginPinHash;
  delete result.loginPinSalt;
  return result;
}

function timeIsValid(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
}

function serializeAttendance(state, record) {
  const staff = state.staff.find(item => item.id === record.staffId);
  return { ...record, staffName: staff?.name || '' };
}

function createTrainerProfile(staff, timestamp) {
  return {
    id: randomUUID(),
    name: staff.name,
    phone: staff.phone,
    email: staff.email,
    specialization: '',
    status: 'active',
    notes: '',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function removeStaffRecords(state, staffIds) {
  const removedStaff = state.staff.filter(staff => staffIds.has(staff.id));
  const trainerIds = new Set(removedStaff.map(staff => staff.trainerId).filter(Boolean));
  state.staff = state.staff.filter(staff => !staffIds.has(staff.id));
  state.staffAttendance = state.staffAttendance.filter(record => !staffIds.has(record.staffId));
  state.staffLeaveRequests = state.staffLeaveRequests.filter(record => !staffIds.has(record.staffId));
  state.staffPayroll = state.staffPayroll.filter(record => !staffIds.has(record.staffId));
  state.staffShifts = state.staffShifts.filter(record => !staffIds.has(record.staffId));
  state.trainers = state.trainers.filter(trainer => !trainerIds.has(trainer.id)
    || state.staff.some(staff => staff.trainerId === trainer.id)
    || state.members.some(member => member.trainerId === trainer.id)
    || state.classes.some(classItem => classItem.trainerId === trainer.id));
  return removedStaff;
}

function uniqueDemoUsername(base, usernames) {
  let username = base;
  let suffix = 2;
  while (usernames.has(username)) {
    username = `${base}.${suffix}`;
    suffix += 1;
  }
  usernames.add(username);
  return username;
}

const demoRoleAccounts = [
  { role: 'Trainer', name: 'Demo Trainer', salary: 30000 },
  { role: 'Manager', name: 'Demo Manager', salary: 45000 },
  { role: 'Accountant', name: 'Demo Accountant', salary: 35000 },
  { role: 'Front Desk', name: 'Demo Front Desk', salary: 25000 },
];

router.get('/roles', (req, res) => {
  res.json(roles.map(name => ({ name, suggestedAccess: roleScopes[name] })));
});

router.post('/demo-seed', async (req, res) => {
  try {
    const result = await updateState(state => {
      const oldDemoStaff = state.staff.filter(staff => staff.demoSource === 'role-demo-accounts');
      const removedStaff = removeStaffRecords(state, new Set(oldDemoStaff.map(staff => staff.id)));
      const usedUsernames = new Set([
        String(state.settings.app_username || '').toLowerCase(),
        ...state.staff.map(staff => String(staff.loginUsername || '').toLowerCase()),
      ]);
      const timestamp = now();
      const credentials = demoRoleAccounts.map(demo => {
        const id = randomUUID();
        const username = uniqueDemoUsername(`demo.${demo.role.toLowerCase().replace(/[^a-z]+/g, '.')}`, usedUsernames);
        const pin = String(randomInt(0, 10000)).padStart(4, '0');
        const hashedPin = hashPin(pin);
        let trainerId = '';
        if (demo.role === 'Trainer') {
          const trainer = createTrainerProfile({ ...demo, phone: '', email: '' }, timestamp);
          trainer.demoSource = 'role-demo-accounts';
          trainerId = trainer.id;
          state.trainers.push(trainer);
        }
        state.staff.push({
          id,
          name: demo.name,
          role: demo.role,
          phone: '',
          email: '',
          loginUsername: username,
          loginPinHash: hashedPin.hash,
          loginPinSalt: hashedPin.salt,
          trainerId,
          joiningDate: today(),
          salary: demo.salary,
          status: 'active',
          demoSource: 'role-demo-accounts',
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        return { name: demo.name, role: demo.role, username, pin };
      });
      return { removedStaff, credentials };
    });
    result.removedStaff.forEach(staff => revokeStaffSessions(staff.id));
    res.status(201).json({
      success: true,
      removedDemoAccounts: result.removedStaff.length,
      accounts: result.credentials,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const state = await readState();
    const records = [...state.staff].sort((a, b) => String(a.name).localeCompare(String(b.name)));
    if (req.auth.role === 'Accountant') {
      return res.json(records.map(staff => ({
        id: staff.id,
        name: staff.name,
        role: staff.role,
        salary: staff.salary,
        status: staff.status,
      })));
    }
    if (req.auth.role === 'Manager') {
      return res.json(records.map(staff => {
        const record = publicStaff(staff);
        delete record.salary;
        return record;
      }));
    }
    res.json(records.map(staff => publicStaff(staff, req.auth.role === 'Owner/Admin')));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const validated = validateStaff(req.body || {}, null, true);
  if (validated.error) return res.status(400).json({ error: validated.error });
  try {
    const result = await updateState(state => {
      const usernameTaken = state.staff.some(item => String(item.loginUsername || '').toLowerCase() === validated.data.loginUsername)
        || String(state.settings.app_username || '').toLowerCase() === validated.data.loginUsername;
      if (usernameTaken) return { error: 'That login username is already in use', status: 409 };
      let trainerId = validated.data.trainerId;
      if (validated.data.role === 'Trainer') {
        if (trainerId) {
          if (!state.trainers.some(trainer => trainer.id === trainerId && String(trainer.status || '').toLowerCase() === 'active')) {
            return { error: 'Select an active trainer profile for this Trainer account', status: 400 };
          }
        } else {
          const trainer = createTrainerProfile(validated.data, now());
          state.trainers.push(trainer);
          trainerId = trainer.id;
        }
      }
      const timestamp = now();
      const pin = hashPin(validated.loginPin);
      const record = {
        id: randomUUID(),
        ...validated.data,
        trainerId,
        loginPinHash: pin.hash,
        loginPinSalt: pin.salt,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      state.staff.push(record);
      return record;
    });
    if (result?.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(publicStaff(result, true));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await updateState(state => {
      const staff = state.staff.find(item => item.id === req.params.id);
      if (!staff) return null;
      const validated = validateStaff({ ...staff, ...(req.body || {}) }, staff);
      if (validated.error) return { error: validated.error };
      const usernameTaken = state.staff.some(item => item.id !== staff.id
        && String(item.loginUsername || '').toLowerCase() === validated.data.loginUsername)
        || String(state.settings.app_username || '').toLowerCase() === validated.data.loginUsername;
      if (usernameTaken) return { error: 'That login username is already in use', status: 409 };
      if (validated.data.role === 'Trainer') {
        if (validated.data.trainerId) {
          if (!state.trainers.some(trainer => trainer.id === validated.data.trainerId && String(trainer.status || '').toLowerCase() === 'active')) {
            return { error: 'Select an active trainer profile for this Trainer account', status: 400 };
          }
        } else {
          const trainer = createTrainerProfile(validated.data, now());
          state.trainers.push(trainer);
          validated.data.trainerId = trainer.id;
        }
      }
      Object.assign(staff, validated.data, { updatedAt: now() });
      if (validated.loginPin) {
        const pin = hashPin(validated.loginPin);
        staff.loginPinHash = pin.hash;
        staff.loginPinSalt = pin.salt;
      }
      return { staff: publicStaff(staff, true) };
    });
    if (!updated) return res.status(404).json({ error: 'Staff record not found' });
    if (updated.error) return res.status(updated.status || 400).json({ error: updated.error });
    revokeStaffSessions(updated.staff.id);
    res.json(updated.staff);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const removed = await updateState(state => {
      const staff = state.staff.find(item => item.id === req.params.id);
      if (!staff) return [];
      return removeStaffRecords(state, new Set([staff.id]));
    });
    if (!removed.length) return res.status(404).json({ error: 'Staff record not found' });
    removed.forEach(staff => revokeStaffSessions(staff.id));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/credentials-email', async (req, res) => {
  const pin = String(req.body?.pin || '');
  const signInUrl = String(req.body?.signInUrl || '').trim();
  if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'A valid 4-digit PIN is required' });
  if (!/^https?:\/\/\S+$/i.test(signInUrl)) return res.status(400).json({ error: 'A valid sign-in URL is required' });
  try {
    const state = await readState();
    const staff = state.staff.find(item => item.id === req.params.id);
    if (!staff) return res.status(404).json({ error: 'Staff record not found' });
    if (!staff.email) return res.status(400).json({ error: 'Add an email address before sending credentials' });
    if (!verifyPin(pin, staff.loginPinSalt, staff.loginPinHash)) {
      return res.status(400).json({ error: 'The PIN does not match the saved staff login PIN. Update the staff PIN and retry.' });
    }
    await sendStaffCredentialEmail({
      to: staff.email,
      name: staff.name,
      username: staff.loginUsername,
      pin,
      signInUrl,
    });
    res.json({ success: true, message: 'Staff login credentials sent by email.' });
  } catch (error) {
    console.error('Staff credentials email delivery failed:', error.message);
    res.status(error.code === 'SMTP_NOT_CONFIGURED' ? 503 : 502).json({
      error: error.message || 'Could not send staff login credentials by email.',
      code: error.code || 'STAFF_CREDENTIAL_EMAIL_FAILED',
    });
  }
});

router.get('/attendance', async (req, res) => {
  const date = String(req.query.date || '');
  if (date && !isValidDate(date)) return res.status(400).json({ error: 'Date must be a valid YYYY-MM-DD date' });
  const staffId = req.auth.role === 'Trainer' ? req.auth.staffId : req.query.staffId;
  if (req.auth.role === 'Trainer' && !staffId) {
    return res.status(403).json({ error: 'Your trainer account is not linked to a staff profile.' });
  }
  try {
    const state = await readState();
    const records = state.staffAttendance
      .filter(record => (!date || record.date === date) && (!staffId || record.staffId === staffId))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.checkIn).localeCompare(String(a.checkIn)));
    res.json(records.map(record => serializeAttendance(state, record)));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/attendance/check-in', async (req, res) => {
  const requestedStaffId = String(req.body.staffId || '');
  const staffId = req.auth.role === 'Trainer' ? req.auth.staffId : requestedStaffId;
  if (req.auth.role === 'Trainer' && requestedStaffId && requestedStaffId !== staffId) {
    return res.status(403).json({ error: 'Trainers can only check in for their own staff profile.' });
  }
  if (!staffId) return res.status(400).json({ error: 'Select a staff member' });
  try {
    const result = await updateState(state => {
      const staff = state.staff.find(item => item.id === staffId);
      if (!staff) return { status: 404, error: 'Staff record not found' };
      if (req.auth.role === 'Trainer' && staff.role !== 'Trainer') {
        return { status: 403, error: 'This account is not linked to a Trainer staff profile.' };
      }
      if (staff.status !== 'active') return { status: 409, error: 'Inactive staff cannot check in' };
      if (state.staffAttendance.some(item => item.staffId === staffId && item.status === 'checked_in' && !item.checkOut)) {
        return { status: 409, error: 'This staff member already has an active check-in' };
      }
      const timestamp = now();
      const record = {
        id: randomUUID(),
        staffId,
        date: timestamp.slice(0, 10),
        checkIn: timestamp,
        checkOut: null,
        durationMinutes: null,
        status: 'checked_in',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      state.staffAttendance.push(record);
      return { status: 201, record: serializeAttendance(state, record) };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.record);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/attendance/check-out', async (req, res) => {
  const attendanceId = String(req.body.attendanceId || '');
  if (!attendanceId) return res.status(400).json({ error: 'Attendance record is required' });
  if (req.auth.role === 'Trainer' && !req.auth.staffId) {
    return res.status(403).json({ error: 'Your trainer account is not linked to a staff profile.' });
  }
  try {
    const result = await updateState(state => {
      const record = state.staffAttendance.find(item => item.id === attendanceId
        && (req.auth.role !== 'Trainer' || item.staffId === req.auth.staffId));
      if (!record) return { status: 404, error: 'Attendance record not found' };
      if (record.status !== 'checked_in' || record.checkOut) return { status: 409, error: 'This record has already been checked out' };
      const checkedInAt = Date.parse(record.checkIn);
      const checkedOutAt = Date.now();
      if (!Number.isFinite(checkedInAt)) return { status: 409, error: 'Attendance timestamps are invalid' };
      record.checkOut = new Date(checkedOutAt).toISOString();
      record.durationMinutes = Math.max(0, Math.floor((checkedOutAt - checkedInAt) / 60000));
      record.status = 'checked_out';
      record.updatedAt = record.checkOut;
      return { status: 200, record: serializeAttendance(state, record) };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result.record);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/leave-requests', async (req, res) => {
  try {
    const state = await readState();
    const staffById = new Map(state.staff.map(staff => [staff.id, staff]));
    const records = [...state.staffLeaveRequests]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(record => ({ ...record, staffName: staffById.get(record.staffId)?.name || '' }));
    res.json(records);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/leave-requests', async (req, res) => {
  const staffId = String(req.body.staffId || '');
  const startDate = String(req.body.startDate || '');
  const endDate = String(req.body.endDate || '');
  const leaveType = String(req.body.leaveType || 'personal').trim();
  const reason = String(req.body.reason || '').trim();
  if (!staffId) return res.status(400).json({ error: 'Select a staff member' });
  if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
    return res.status(400).json({ error: 'Enter a valid leave date range' });
  }
  if (!['annual', 'sick', 'personal', 'unpaid'].includes(leaveType)) return res.status(400).json({ error: 'Select a valid leave type' });
  if (reason.length > 1000) return res.status(400).json({ error: 'Leave reason cannot exceed 1000 characters' });
  try {
    const result = await updateState(state => {
      const staff = state.staff.find(item => item.id === staffId);
      if (!staff) return { status: 404, error: 'Staff record not found' };
      const timestamp = now();
      const record = { id: randomUUID(), staffId, startDate, endDate, leaveType, reason, status: 'pending', createdAt: timestamp, updatedAt: timestamp };
      state.staffLeaveRequests.push(record);
      return { status: 201, record: { ...record, staffName: staff.name } };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.record);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/leave-requests/:id', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Leave status must be approved or rejected' });
  try {
    const result = await updateState(state => {
      const leave = state.staffLeaveRequests.find(item => item.id === req.params.id);
      if (!leave) return { status: 404, error: 'Leave request not found' };
      if (leave.status !== 'pending') return { status: 409, error: 'Only pending leave requests can be reviewed' };
      leave.status = status;
      leave.updatedAt = now();
      return { status: 200, leave };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result.leave);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/payroll', async (req, res) => {
  try {
    const state = await readState();
    const staffById = new Map(state.staff.map(staff => [staff.id, staff]));
    const records = [...state.staffPayroll]
      .sort((a, b) => String(b.period).localeCompare(String(a.period)) || String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(record => ({ ...record, staffName: staffById.get(record.staffId)?.name || '' }));
    res.json(records);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/payroll', async (req, res) => {
  const staffId = String(req.body.staffId || '');
  const period = String(req.body.period || '');
  const amount = Number(req.body.amount);
  if (!staffId) return res.status(400).json({ error: 'Select a staff member' });
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return res.status(400).json({ error: 'Payroll period must use YYYY-MM format' });
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return res.status(400).json({ error: 'Payroll amount must be greater than zero and at most 100000000' });
  try {
    const result = await updateState(state => {
      const staff = state.staff.find(item => item.id === staffId);
      if (!staff) return { status: 404, error: 'Staff record not found' };
      if (state.staffPayroll.some(item => item.staffId === staffId && item.period === period)) {
        return { status: 409, error: 'Payroll for this staff member and period already exists' };
      }
      const timestamp = now();
      const record = { id: randomUUID(), staffId, period, amount, status: 'pending', paidAt: null, createdAt: timestamp, updatedAt: timestamp };
      state.staffPayroll.push(record);
      return { status: 201, record: { ...record, staffName: staff.name } };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.record);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/payroll/:id/pay', async (req, res) => {
  try {
    const updated = await updateState(state => {
      const record = state.staffPayroll.find(item => item.id === req.params.id);
      if (!record) return { error: 'Payroll record not found', status: 404 };
      if (record.status === 'paid') return { record };
      record.status = 'paid';
      record.paidAt = now();
      record.updatedAt = record.paidAt;
      return { record };
    });
    if (updated.error) return res.status(updated.status).json({ error: updated.error });
    res.json(updated.record);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/shifts', async (req, res) => {
  try {
    const state = await readState();
    const staffById = new Map(state.staff.map(staff => [staff.id, staff]));
    const records = [...state.staffShifts]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.startTime).localeCompare(String(b.startTime)))
      .map(record => ({ ...record, staffName: staffById.get(record.staffId)?.name || '' }));
    res.json(records);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/shifts', async (req, res) => {
  const staffId = String(req.body.staffId || '');
  const date = String(req.body.date || '');
  const startTime = String(req.body.startTime || '');
  const endTime = String(req.body.endTime || '');
  const notes = String(req.body.notes || '').trim();
  if (!staffId) return res.status(400).json({ error: 'Select a staff member' });
  if (!isValidDate(date)) return res.status(400).json({ error: 'Shift date must be valid' });
  if (!timeIsValid(startTime) || !timeIsValid(endTime) || startTime >= endTime) {
    return res.status(400).json({ error: 'Enter a valid shift time range' });
  }
  if (notes.length > 500) return res.status(400).json({ error: 'Shift notes cannot exceed 500 characters' });
  try {
    const result = await updateState(state => {
      const staff = state.staff.find(item => item.id === staffId && item.status === 'active');
      if (!staff) return { status: 404, error: 'Active staff member not found' };
      const conflict = state.staffShifts.some(item => item.staffId === staffId && item.date === date
        && startTime < item.endTime && item.startTime < endTime);
      if (conflict) return { status: 409, error: 'This shift overlaps another scheduled shift for the staff member' };
      const timestamp = now();
      const record = { id: randomUUID(), staffId, date, startTime, endTime, notes, createdAt: timestamp, updatedAt: timestamp };
      state.staffShifts.push(record);
      return { status: 201, record: { ...record, staffName: staff.name } };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.record);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/shifts/:id', async (req, res) => {
  try {
    const removed = await updateState(state => {
      const index = state.staffShifts.findIndex(item => item.id === req.params.id);
      if (index < 0) return false;
      state.staffShifts.splice(index, 1);
      return true;
    });
    if (!removed) return res.status(404).json({ error: 'Shift not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
