'use strict';

const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { ForbiddenError } = require('../errors/error-classes.error');
const {
  listThreats,
  getThreatById,
  reactivateClientApplication,
  simulateAttack,
} = require('../services/exfiltration-detector.service');

function assertStaffActor(req) {
  if (req.actor && req.actor.type === 'identity_subject') {
    throw new ForbiddenError('Staff or administrator privileges are required for this action');
  }
  const enforceStaff = process.env.NODE_ENV === 'production' || process.env.ENFORCE_STAFF_ROLE === 'true';
  if (enforceStaff && (!req.actor || req.actor.type !== 'staff')) {
    throw new ForbiddenError('Staff or administrator privileges are required for this action');
  }
}

const getThreats = asyncHandler(async (req, res) => {
  assertStaffActor(req);
  const result = await listThreats(req.query);
  res.status(HTTP_STATUSES.OK).json({
    count: result.threats.length,
    ...result,
  });
});

const getThreat = asyncHandler(async (req, res) => {
  assertStaffActor(req);
  const incident = await getThreatById(req.params.id);
  res.status(HTTP_STATUSES.OK).json({ incident });
});

const reactivateClient = asyncHandler(async (req, res) => {
  assertStaffActor(req);
  const application = await reactivateClientApplication({
    clientAppId: req.params.id,
    actor: req.actor,
    notes: req.body?.notes || null,
  });
  res.status(HTTP_STATUSES.OK).json({
    message: 'Client application reactivated',
    clientApplication: {
      id: application.id,
      name: application.name,
      appKey: application.appKey,
      isActive: application.isActive,
    },
  });
});

const runSimulation = asyncHandler(async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    throw new ForbiddenError('Attack simulation is disabled in production');
  }
  assertStaffActor(req);

  const result = await simulateAttack({
    clientAppId: req.body?.clientAppId || null,
    actor: req.actor,
    targetUserId: req.body?.targetUserId || null,
    burstCount: req.body?.burstCount || 30,
    endpoint: req.body?.endpoint || '/api/consent',
  });

  res.status(HTTP_STATUSES.CREATED).json(result);
});

module.exports = {
  getThreats,
  getThreat,
  reactivateClient,
  runSimulation,
};
