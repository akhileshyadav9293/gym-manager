const express = require('express');
const { randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');
const { addDays, isValidDate } = require('../lib/gymJsonLogic');
const { canAccessMember } = require('../lib/memberAccess');

const router = express.Router();
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const fields = ['name', 'goal', 'description', 'meals'];

function validatePlan(body) {
  const data = Object.fromEntries(fields
    .filter(field => body[field] !== undefined)
    .map(field => [field, String(body[field] || '').trim()]));
  if (data.name !== undefined && (!data.name || data.name.length > 120)) {
    return { error: 'Diet plan name is required and must be 120 characters or fewer' };
  }
  for (const [field, maxLength] of [['goal', 100], ['description', 2000], ['meals', 6000]]) {
    if (data[field] !== undefined && data[field].length > maxLength) {
      return { error: `${field} cannot exceed ${maxLength} characters` };
    }
  }
  return { data };
}

function assignmentStatus(assignment, date = today()) {
  if (assignment.startDate > date) return 'scheduled';
  return assignment.endDate && assignment.endDate < date ? 'completed' : 'active';
}

function canEditPlan(user, plan) {
  return user.role !== 'Trainer' || Boolean(user.staffId && plan.createdByStaffId === user.staffId);
}

function publicPlan(user, { createdByStaffId, ...plan }) {
  return {
    ...plan,
    canEdit: canEditPlan(user, { ...plan, createdByStaffId }),
  };
}

router.get('/diet-plans', async (req, res) => {
  try {
    const state = await readState();
    const assignedMembers = new Map();
    for (const assignment of state.memberDietPlans) {
      const member = state.members.find(item => item.id === assignment.memberId && !item.deletedAt);
      if (assignmentStatus(assignment) === 'active' && member && canAccessMember(req.auth, member)) {
        assignedMembers.set(assignment.dietPlanId, (assignedMembers.get(assignment.dietPlanId) || 0) + 1);
      }
    }
    res.json(state.dietPlans
      .filter(plan => !plan.archivedAt)
      .sort((left, right) => String(left.name).localeCompare(String(right.name)))
      .map(plan => ({
        ...publicPlan(req.auth, plan),
        assignedMemberCount: assignedMembers.get(plan.id) || 0,
      })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/diet-plans', async (req, res) => {
  const validated = validatePlan(req.body || {});
  if (validated.error) return res.status(400).json({ error: validated.error });
  if (!validated.data.name) return res.status(400).json({ error: 'Diet plan name is required' });
  try {
    const created = await updateState(state => {
      const timestamp = now();
      const plan = {
        ...validated.data,
        id: randomUUID(),
        ...(req.auth.role === 'Trainer' ? { createdByStaffId: req.auth.staffId } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      state.dietPlans.push(plan);
      return plan;
    });
    res.status(201).json(publicPlan(req.auth, created));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/diet-plans/:id', async (req, res) => {
  try {
    const updated = await updateState(state => {
      const plan = state.dietPlans.find(item => item.id === req.params.id && !item.archivedAt);
      if (!plan) return { status: 404, error: 'Diet plan not found' };
      if (!canEditPlan(req.auth, plan)) return { status: 403, error: 'Trainers can only edit diet plans they created.' };
      const validated = validatePlan({ ...plan, ...(req.body || {}) });
      if (validated.error) return { status: 400, error: validated.error };
      if (!Object.keys(validated.data).length) return { status: 400, error: 'No diet plan fields supplied' };
      Object.assign(plan, validated.data, { updatedAt: now() });
      return { status: 200, plan };
    });
    if (updated.error) return res.status(updated.status).json({ error: updated.error });
    res.json(publicPlan(req.auth, updated.plan));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/diet-plans/:id', async (req, res) => {
  try {
    const archived = await updateState(state => {
      const plan = state.dietPlans.find(item => item.id === req.params.id && !item.archivedAt);
      if (!plan) return false;
      if (!canEditPlan(req.auth, plan)) return { status: 403, error: 'Trainers can only archive diet plans they created.' };
      plan.archivedAt = now();
      plan.updatedAt = plan.archivedAt;
      return true;
    });
    if (archived?.error) return res.status(archived.status).json({ error: archived.error });
    if (!archived) return res.status(404).json({ error: 'Diet plan not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/members/:memberId/diet-plans', async (req, res) => {
  try {
    const state = await readState();
    const member = state.members.find(item => item.id === req.params.memberId && !item.deletedAt);
    if (!member || !canAccessMember(req.auth, member)) return res.status(404).json({ error: 'Member not found' });
    const plansById = new Map(state.dietPlans.map(plan => [plan.id, plan]));
    res.json(state.memberDietPlans
      .filter(item => item.memberId === member.id)
      .sort((left, right) => String(right.startDate).localeCompare(String(left.startDate)))
      .map(assignment => ({
        ...assignment,
        status: assignmentStatus(assignment),
        plan: assignment.planSnapshot || plansById.get(assignment.dietPlanId) || null,
      })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/members/:memberId/diet-plans', async (req, res) => {
  const dietPlanId = String(req.body?.dietPlanId || '');
  const startDate = String(req.body?.startDate || today());
  const endDate = String(req.body?.endDate || '');
  if (!dietPlanId) return res.status(400).json({ error: 'Select a diet plan' });
  if (!isValidDate(startDate) || (endDate && !isValidDate(endDate))) {
    return res.status(400).json({ error: 'Diet plan dates must be valid dates' });
  }
  if (endDate && endDate < startDate) {
    return res.status(400).json({ error: 'Diet plan end date must be on or after the start date' });
  }

  try {
    const result = await updateState(state => {
      const member = state.members.find(item => item.id === req.params.memberId && !item.deletedAt);
      if (!member || !canAccessMember(req.auth, member)) return { status: 404, error: 'Member not found' };
      const plan = state.dietPlans.find(item => item.id === dietPlanId && !item.archivedAt);
      if (!plan) return { status: 404, error: 'Diet plan not found or archived' };
      const newEnd = endDate || '9999-12-31';
      for (const current of state.memberDietPlans.filter(item => item.memberId === member.id)) {
        const currentEnd = current.endDate || '9999-12-31';
        const overlaps = startDate <= currentEnd && current.startDate <= newEnd;
        if (!overlaps) continue;
        if (current.startDate >= startDate) {
          return { status: 409, error: 'This assignment overlaps an existing or scheduled diet plan' };
        }
        current.endDate = addDays(startDate, -1);
        current.updatedAt = now();
      }
      const timestamp = now();
      const assignment = {
        id: randomUUID(),
        memberId: member.id,
        dietPlanId: plan.id,
        startDate,
        endDate,
        planSnapshot: {
          name: plan.name,
          goal: plan.goal || '',
          description: plan.description || '',
          meals: plan.meals || '',
        },
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      state.memberDietPlans.push(assignment);
      return { status: 201, assignment: { ...assignment, status: assignmentStatus(assignment), plan: assignment.planSnapshot } };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.assignment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
