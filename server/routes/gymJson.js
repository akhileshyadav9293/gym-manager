const express = require('express');
const { randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');
const { buildDashboard, resolveDashboardRange } = require('../lib/gymDashboard');

const router = express.Router();
const now = () => new Date().toISOString();
const resources = {
  members: { collection: 'members', fields: ['name', 'phone', 'email', 'membershipPlanId', 'startDate', 'endDate', 'status', 'trainerId', 'emergencyContact', 'notes'], required: ['name'] },
  plans: { collection: 'membershipPlans', fields: [], required: ['name'] },
  trainers: { collection: 'trainers', fields: ['name', 'phone', 'email', 'specialization', 'status', 'notes'], required: ['name'], references: [['members', 'trainerId'], ['classes', 'trainerId']] },
  classes: { collection: 'classes', fields: ['name', 'trainerId', 'schedule', 'capacity', 'room', 'status'], required: ['name'] },
  equipment: { collection: 'equipment', fields: ['name', 'category', 'quantity', 'condition', 'purchaseDate', 'notes'], required: ['name'] },
};

function publicMember(member) {
  const result = { ...member };
  delete result.qrToken;
  return result;
}

router.use('/attendance', require('./gymAttendanceJson'));
router.use('/staff', require('./gymStaffJson'));
router.use(require('./gymMembershipPlansJson'));
router.use(require('./gymDietPlansJson'));
router.use('/members', require('./gymMembersJson'));

router.get('/dashboard', async (req, res) => {
  const resolved = resolveDashboardRange(req.query);
  if (resolved.error) return res.status(400).json({ error: resolved.error });
  try {
    const state = await readState();
    res.json(buildDashboard(state, resolved.range, resolved.expiryDays));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:resource', async (req, res) => {
  const resource = resources[req.params.resource];
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });
  try {
    const state = await readState();
    let records = state[resource.collection];
    if (req.params.resource === 'plans') records = records.filter(plan => !plan.deletedAt);
    if (req.params.resource === 'classes' && req.auth.role === 'Trainer') {
      records = records.filter(item => item.trainerId === req.auth.trainerId);
      const trainersById = new Map(state.trainers.map(trainer => [trainer.id, trainer.name]));
      return res.json(records
        .sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')))
        .map(item => ({ ...item, trainerName: trainersById.get(item.trainerId) || '' })));
    }
    records = [...records].sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')));
    if (req.params.resource === 'trainers' && req.auth.role === 'Front Desk') {
      return res.json(records.map(({ id, name, status, specialization }) => ({
        id,
        name,
        status,
        specialization,
      })));
    }
    res.json(req.params.resource === 'members' ? records.map(publicMember) : records);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:resource', async (req, res) => {
  const resource = resources[req.params.resource];
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });
  if (req.params.resource === 'plans') return res.status(405).json({ error: 'Use the membership plans API to create plans' });
  if (!resource.required.every(field => String(req.body[field] || '').trim())) {
    return res.status(400).json({ error: 'Name is required' });
  }
  try {
    const fields = resource.fields.filter(field => req.body[field] !== undefined);
    const item = Object.fromEntries(fields.map(field => [field, req.body[field]]));
    item.id = randomUUID();
    item.createdAt = now();
    item.updatedAt = item.createdAt;
    await updateState(state => { state[resource.collection].push(item); });
    res.status(201).json(item);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:resource/:id', async (req, res) => {
  const resource = resources[req.params.resource];
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });
  if (req.params.resource === 'plans') return res.status(405).json({ error: 'Use the membership plans API to update plans' });
  if (!resource.required.every(field => String(req.body[field] || '').trim())) {
    return res.status(400).json({ error: 'Name is required' });
  }
  try {
    const fields = resource.fields.filter(field => req.body[field] !== undefined);
    if (!fields.length) return res.status(400).json({ error: 'No editable fields supplied' });
    const result = await updateState(state => {
      const item = state[resource.collection].find(record => record.id === req.params.id);
      if (!item) return null;
      for (const field of fields) item[field] = req.body[field];
      item.updatedAt = now();
      return { ...item };
    });
    if (!result) return res.status(404).json({ error: 'Record not found' });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:resource/:id', async (req, res) => {
  const resource = resources[req.params.resource];
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });
  if (req.params.resource === 'plans') return res.status(405).json({ error: 'Use the membership plans API to archive plans' });
  try {
    const result = await updateState(state => {
      if ((resource.references || []).some(([collection, field]) =>
        state[collection].some(record => record[field] === req.params.id))) return 'in-use';
      const index = state[resource.collection].findIndex(record => record.id === req.params.id);
      if (index < 0) return 'missing';
      state[resource.collection].splice(index, 1);
      return 'deleted';
    });
    if (result === 'in-use') return res.status(409).json({ error: 'This record is in use. Remove its assignments before deleting it.' });
    if (result === 'missing') return res.status(404).json({ error: 'Record not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
