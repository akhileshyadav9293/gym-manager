const express = require('express');
const { randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');
const { canAccessMember, scopeMembers } = require('../lib/memberAccess');
const {
  MembershipError,
  createMemberSubscription,
  getMembershipStatus,
  isValidDate,
  serializeSubscription,
} = require('../lib/gymJsonLogic');

const router = express.Router();
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const allowedStatuses = new Set(['active', 'pending', 'suspended']);
const profileFields = [
  'name', 'phone', 'email', 'profilePhoto', 'gender', 'dateOfBirth', 'address', 'trainerId',
  'emergencyContactName', 'emergencyContactNumber', 'medicalNotes', 'notes', 'internalRemarks',
];

function validateProfile(body, creating = false) {
  const data = Object.fromEntries(profileFields
    .filter(field => body[field] !== undefined)
    .map(field => [field, typeof body[field] === 'string' ? body[field].trim() : body[field]]));
  if (creating && !data.name) return { error: 'Full name is required' };
  if (creating && !data.phone) return { error: 'Mobile number is required' };
  if (data.name !== undefined && (!data.name || data.name.length > 120)) return { error: 'Full name must be between 1 and 120 characters' };
  if (data.phone !== undefined && !/^\+?[\d ()-]{7,20}$/.test(data.phone)) return { error: 'Enter a valid mobile number' };
  if (data.emergencyContactNumber && !/^\+?[\d ()-]{7,20}$/.test(data.emergencyContactNumber)) {
    return { error: 'Enter a valid emergency contact number' };
  }
  if (data.email && (data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))) {
    return { error: 'Enter a valid email address' };
  }
  if (data.gender && !['male', 'female', 'other', 'prefer_not_to_say'].includes(data.gender)) {
    return { error: 'Select a valid gender' };
  }
  if (data.dateOfBirth && !isValidDate(data.dateOfBirth)) return { error: 'Date of birth must be a valid date' };
  if (data.profilePhoto && (data.profilePhoto.length > 2048 || !/^https:\/\/\S+$/i.test(data.profilePhoto))) {
    return { error: 'Profile photo must be a secure HTTPS image URL' };
  }
  for (const field of ['address', 'emergencyContactName', 'emergencyContactNumber', 'medicalNotes', 'notes', 'internalRemarks']) {
    if (data[field] && data[field].length > 2000) return { error: `${field} cannot exceed 2000 characters` };
  }
  return { data };
}

function publicMember(state, member) {
  if (!member) return null;
  const plan = state.membershipPlans.find(item => item.id === member.membershipPlanId);
  const result = {
    ...member,
    membershipPlanName: plan?.name || '',
    trainerName: state.trainers.find(trainer => trainer.id === member.trainerId)?.name || '',
    membershipStatus: getMembershipStatus(member, state.subscriptions),
    effectiveMembershipStatus: getMembershipStatus(member, state.subscriptions),
  };
  result.status = result.effectiveMembershipStatus;
  delete result.qrToken;
  return result;
}

function audit(state, memberId, action, changes) {
  state.memberAudit.push({ id: randomUUID(), memberId, action, changes, createdAt: now() });
}

function sortMembers(rows, sortBy, sortOrder) {
  return [...rows].sort((left, right) => {
    const leftValue = sortBy === 'name'
      ? String(left.name || '').toLocaleLowerCase()
      : String(left.joiningDate || left.createdAt || '').slice(0, 10);
    const rightValue = sortBy === 'name'
      ? String(right.name || '').toLocaleLowerCase()
      : String(right.joiningDate || right.createdAt || '').slice(0, 10);
    const comparison = leftValue.localeCompare(rightValue);
    return (sortOrder === 'asc' ? comparison : -comparison) || String(left.id).localeCompare(String(right.id));
  });
}

router.get('/', async (req, res) => {
  try {
    const options = ['page', 'pageSize', 'search', 'status', 'membershipPlanId', 'joiningFrom', 'joiningTo', 'expiryFrom', 'expiryTo', 'sortBy', 'sortOrder'];
    const paginated = options.some(key => req.query[key] !== undefined);
    const state = await readState();
    let rows = scopeMembers(req.auth, state.members.filter(member => !member.deletedAt));
    if (!paginated) return res.json(rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(member => publicMember(state, member)));

    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return res.status(400).json({ error: 'Page must be positive and pageSize must be between 1 and 100' });
    }
    for (const key of ['joiningFrom', 'joiningTo', 'expiryFrom', 'expiryTo']) {
      if (req.query[key] && !isValidDate(String(req.query[key]))) {
        return res.status(400).json({ error: `${key} must be a valid YYYY-MM-DD date` });
      }
    }
    const status = String(req.query.status || '');
    if (status && status !== 'all' && !['active', 'expired', 'suspended', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Membership status is invalid' });
    }
    const sortBy = String(req.query.sortBy || 'joiningDate');
    const sortOrder = String(req.query.sortOrder || 'desc').toLowerCase();
    if (!['name', 'joiningDate'].includes(sortBy) || !['asc', 'desc'].includes(sortOrder)) {
      return res.status(400).json({ error: 'Sort field or direction is invalid' });
    }
    const search = String(req.query.search || '').trim().toLowerCase();
    rows = rows.filter(member => {
      const membershipStatus = getMembershipStatus(member, state.subscriptions);
      const joiningDate = String(member.joiningDate || member.createdAt || '').slice(0, 10);
      return (!search || [member.name, member.phone, member.memberCode].some(value => String(value || '').toLowerCase().includes(search)))
        && (!req.query.membershipPlanId || member.membershipPlanId === String(req.query.membershipPlanId))
        && (!status || status === 'all' || membershipStatus === status)
        && (!req.query.joiningFrom || joiningDate >= req.query.joiningFrom)
        && (!req.query.joiningTo || joiningDate <= req.query.joiningTo)
        && (!req.query.expiryFrom || String(member.endDate || '') >= req.query.expiryFrom)
        && (!req.query.expiryTo || String(member.endDate || '') <= req.query.expiryTo);
    });
    const total = rows.length;
    rows = sortMembers(rows, sortBy, sortOrder)
      .slice((page - 1) * pageSize, page * pageSize)
      .map(member => publicMember(state, member));
    res.json({ items: rows, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/stats', async (req, res) => {
  try {
    const state = await readState();
    const members = scopeMembers(req.auth, state.members.filter(member => !member.deletedAt));
    const stats = { totalMembers: members.length, activeMembers: 0, expiredMembers: 0, suspendedMembers: 0, pendingMembers: 0 };
    for (const member of members) {
      const status = getMembershipStatus(member, state.subscriptions);
      if (status === 'active') stats.activeMembers += 1;
      else if (status === 'expired') stats.expiredMembers += 1;
      else if (status === 'suspended') stats.suspendedMembers += 1;
      else if (status === 'pending') stats.pendingMembers += 1;
    }
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const validated = validateProfile(req.body, true);
  if (validated.error) return res.status(400).json({ error: validated.error });
  const membershipPlanId = String(req.body.membershipPlanId || '');
  const requestedStatus = String(req.body.status || 'active').toLowerCase();
  if (!membershipPlanId) return res.status(400).json({ error: 'Membership plan is required' });
  if (!allowedStatuses.has(requestedStatus)) return res.status(400).json({ error: 'Membership status is invalid' });
  const startDate = String(req.body.startDate || today());
  const joiningDate = String(req.body.joiningDate || today());
  if (!isValidDate(startDate)) return res.status(400).json({ error: 'Membership start date must be valid' });
  if (!isValidDate(joiningDate)) return res.status(400).json({ error: 'Joining date must be valid' });
  try {
    const result = await updateState(state => {
      if (validated.data.trainerId
        && !state.trainers.some(trainer => trainer.id === validated.data.trainerId
          && String(trainer.status || '').toLowerCase() === 'active')) {
        throw new MembershipError(400, 'Select an active personal trainer');
      }
      const id = randomUUID();
      const createdAt = now();
      const member = {
        ...validated.data,
        id,
        memberCode: `GYM-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
        membershipPlanId,
        startDate,
        endDate: '',
        joiningDate,
        status: requestedStatus,
        emergencyContact: validated.data.emergencyContactNumber || '',
        qrToken: randomUUID(),
        createdAt,
        updatedAt: createdAt,
      };
      state.members.push(member);
      const membership = createMemberSubscription(state, id, {
        membershipPlanId,
        startDate,
        amountPaid: req.body.amountPaid || 0,
      });
      if (requestedStatus === 'suspended') {
        membership.subscription.subscriptionStatus = 'suspended';
        membership.subscription.status = 'suspended';
        member.status = 'suspended';
      } else if (requestedStatus === 'pending') {
        membership.subscription.subscriptionStatus = 'pending';
        membership.subscription.status = 'pending';
        membership.subscription.pendingReason = 'manual';
        member.status = 'pending';
      }
      audit(state, id, 'created', ['member', 'membership']);
      return publicMember(state, member);
    });
    res.status(201).json(result);
  } catch (error) {
    res.status(error instanceof MembershipError ? error.status : 500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const state = await readState();
    const member = state.members.find(item => item.id === req.params.id && !item.deletedAt);
    if (member && !canAccessMember(req.auth, member)) return res.status(404).json({ error: 'Member not found' });
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const byDate = (left, right) => String(right.date || right.startDate || '').localeCompare(String(left.date || left.startDate || ''));
    const response = {
      member: publicMember(state, member),
      attendance: state.attendance.filter(item => item.memberId === member.id)
        .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.checkIn).localeCompare(String(a.checkIn)))
        .slice(0, 100),
    };
    if (req.auth.role !== 'Trainer') {
      response.memberships = state.subscriptions.filter(item => item.memberId === member.id).sort(byDate).map(serializeSubscription);
      response.payments = state.membershipPayments.filter(item => item.customerId === member.id).sort(byDate);
      response.audit = state.memberAudit.filter(item => item.memberId === member.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 50);
    }
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

async function updateMember(req, res) {
  const validated = validateProfile(req.body);
  if (validated.error) return res.status(400).json({ error: validated.error });
  const fields = Object.keys(validated.data);
  if (!fields.length) return res.status(400).json({ error: 'No editable fields supplied' });
  try {
    const result = await updateState(state => {
      const member = state.members.find(item => item.id === req.params.id && !item.deletedAt);
      if (!member || !canAccessMember(req.auth, member)) return null;
      if (validated.data.trainerId && validated.data.trainerId !== member.trainerId
        && !state.trainers.some(trainer => trainer.id === validated.data.trainerId
          && String(trainer.status || '').toLowerCase() === 'active')) {
        throw new MembershipError(400, 'Select an active personal trainer');
      }
      const changes = fields.filter(field => String(member[field] || '') !== String(validated.data[field] || ''));
      if (!changes.length) return publicMember(state, member);
      Object.assign(member, validated.data, { updatedAt: now() });
      if (fields.includes('emergencyContactNumber')) member.emergencyContact = validated.data.emergencyContactNumber || '';
      audit(state, member.id, 'updated', changes);
      return publicMember(state, member);
    });
    if (!result) return res.status(404).json({ error: 'Member not found' });
    res.json(result);
  } catch (error) {
    res.status(error instanceof MembershipError ? error.status : 500).json({ error: error.message });
  }
}

router.patch('/:id', updateMember);
router.put('/:id', updateMember);

router.patch('/:id/status', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!allowedStatuses.has(status)) return res.status(400).json({ error: 'Status must be active, pending, or suspended' });
  try {
    const result = await updateState(state => {
      const member = state.members.find(item => item.id === req.params.id && !item.deletedAt);
      if (!member || !canAccessMember(req.auth, member)) return null;
      const oldStatus = member.status;
      member.status = status;
      member.updatedAt = now();
      for (const subscription of state.subscriptions.filter(item => item.memberId === member.id
        && ['active', 'pending', 'suspended'].includes(item.subscriptionStatus || item.status)
        && item.startDate <= today()
        && item.endDate >= today())) {
        if (status === 'suspended') {
          subscription.subscriptionStatus = 'suspended';
          subscription.status = 'suspended';
        } else {
          subscription.subscriptionStatus = status === 'active'
            && subscription.activationPolicy === 'paid_only'
            && subscription.paymentStatus !== 'paid' ? 'pending' : status;
          subscription.status = subscription.subscriptionStatus;
          subscription.pendingReason = subscription.subscriptionStatus === 'pending'
            ? status === 'pending' ? 'manual' : 'payment'
            : '';
        }
        subscription.updatedAt = member.updatedAt;
      }
      audit(state, member.id, 'status_changed', { from: oldStatus, to: status });
      return publicMember(state, member);
    });
    if (!result) return res.status(404).json({ error: 'Member not found' });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const archived = await updateState(state => {
      const member = state.members.find(item => item.id === req.params.id && !item.deletedAt);
      if (!member || !canAccessMember(req.auth, member)) return false;
      member.deletedAt = now();
      member.updatedAt = member.deletedAt;
      audit(state, member.id, 'archived', ['deletedAt']);
      return true;
    });
    if (!archived) return res.status(404).json({ error: 'Member not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/memberships', async (req, res) => {
  try {
    const state = await readState();
    if (!state.members.some(item => item.id === req.params.id && !item.deletedAt && canAccessMember(req.auth, item))) {
      return res.status(404).json({ error: 'Member not found' });
    }
    res.json(state.subscriptions.filter(item => item.memberId === req.params.id)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))
      .map(serializeSubscription));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/renew', async (req, res) => {
  try {
    const result = await updateState(state => {
      const member = state.members.find(item => item.id === req.params.id && !item.deletedAt);
      if (!member || !canAccessMember(req.auth, member)) throw new MembershipError(404, 'Member not found');
      const membership = createMemberSubscription(state, req.params.id, req.body, true);
      return {
        member: publicMember(state, state.members.find(item => item.id === req.params.id)),
        membership: serializeSubscription(membership.subscription),
        payment: membership.payment,
      };
    });
    res.status(201).json(result);
  } catch (error) {
    res.status(error instanceof MembershipError ? error.status : 500).json({ error: error.message });
  }
});

router.get('/:id/payments', async (req, res) => {
  try {
    const state = await readState();
    if (!state.members.some(item => item.id === req.params.id && !item.deletedAt && canAccessMember(req.auth, item))) {
      return res.status(404).json({ error: 'Member not found' });
    }
    res.json(state.membershipPayments.filter(item => item.customerId === req.params.id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date))));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/attendance', async (req, res) => {
  try {
    const state = await readState();
    if (!state.members.some(item => item.id === req.params.id && !item.deletedAt && canAccessMember(req.auth, item))) {
      return res.status(404).json({ error: 'Member not found' });
    }
    res.json(state.attendance.filter(item => item.memberId === req.params.id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.checkIn).localeCompare(String(a.checkIn)))
      .slice(0, 100));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
