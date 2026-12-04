const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { IdentitySubject, AssetRightsPolicy } = require('../database/models');
const { ForbiddenError } = require('../errors/error-classes.error');
const {
  createPolicy,
  getPolicy,
  updatePolicy,
  revokePolicy,
  checkPolicy,
  executeAction,
} = require('../services/asset-rights.service');

/**
 * Resolve the IdentitySubject belonging to the authenticated user.
 * Note: authenticateUser sets req.actor.type to 'staff' for both staff and
 * admin roles without exposing user.role, so ownership is enforced uniformly
 * until an explicit staff/admin authorization policy is confirmed.
 */
async function findSubjectForActor(req) {
  if (!req.actor || !req.actor.id) {
    return null;
  }
  return IdentitySubject.findOne({ where: { userId: req.actor.id } });
}

async function assertSubjectOwnership(req, targetSubjectId, message) {
  const subject = await findSubjectForActor(req);
  if (!subject || targetSubjectId !== subject.id) {
    throw new ForbiddenError(message);
  }
  return subject;
}

async function assertPolicyOwnership(req, policyId) {
  const [subject, record] = await Promise.all([
    findSubjectForActor(req),
    AssetRightsPolicy.findByPk(policyId),
  ]);
  if (!subject) {
    throw new ForbiddenError('You can only manage your own asset rights policy');
  }
  if (!record) {
    return null;
  }
  if (record.subjectId !== subject.id) {
    throw new ForbiddenError('You can only manage your own asset rights policy');
  }
  return record;
}

/**
 * POST /asset-rights
 * Create a new asset rights policy (resale/transfer permissions) for a subject.
 */
const create = asyncHandler(async (req, res) => {
  await assertSubjectOwnership(
    req,
    req.body.subjectId,
    'You can only create an asset rights policy for your own identity subject'
  );
  const record = await createPolicy(req.body, req.actor);
  return res.status(HTTP_STATUSES.CREATED).json(record);
});

/**
 * GET /asset-rights/me
 * Fetch the current authenticated user's active asset rights policy.
 */
const getMyPolicy = asyncHandler(async (req, res) => {
  const subject = await findSubjectForActor(req);
  if (!subject) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'No identity subject is linked to this account' });
  }
  const record = await getPolicy(subject.id);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'No active asset rights policy found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

/**
 * PATCH /asset-rights/:id
 * Update the permission flags on an existing policy.
 */
const update = asyncHandler(async (req, res) => {
  const existing = await assertPolicyOwnership(req, req.params.id);
  if (!existing) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Asset rights policy not found' });
  }
  const record = await updatePolicy(req.params.id, req.body, req.actor);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Asset rights policy not found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

/**
 * PATCH /asset-rights/:id/revoke
 * Revoke an existing policy.
 */
const revoke = asyncHandler(async (req, res) => {
  const existing = await assertPolicyOwnership(req, req.params.id);
  if (!existing) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Asset rights policy not found' });
  }
  const record = await revokePolicy(req.params.id, req.actor);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Asset rights policy not found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

/**
 * POST /asset-rights/check
 * The rule-check: verify whether a resale or transfer action is permitted
 * for a subject before it is carried out.
 */
const check = asyncHandler(async (req, res) => {
  await assertSubjectOwnership(
    req,
    req.body.subjectId,
    'You can only check asset rights policies for your own identity subject'
  );
  const result = await checkPolicy(req.body.subjectId, req.body.action, req.actor);
  return res.status(HTTP_STATUSES.OK).json(result);
});

/**
 * POST /asset-rights/:subjectId/resale
 * Perform a resale of the subject's identity/clone right now.
 * Blocked with a 403 unless their active policy allows resale — the
 * rule-check runs as part of this call, not as a separate optional step.
 */
const performResale = asyncHandler(async (req, res) => {
  await assertSubjectOwnership(
    req,
    req.params.subjectId,
    'You can only execute asset rights actions for your own identity subject'
  );
  const result = await executeAction(req.params.subjectId, 'resale', req.actor);
  return res.status(HTTP_STATUSES.OK).json(result);
});

/**
 * POST /asset-rights/:subjectId/transfer
 * Perform a transfer of the subject's identity/clone to another app/model.
 * Blocked with a 403 unless their active policy allows transfer.
 */
const performTransfer = asyncHandler(async (req, res) => {
  await assertSubjectOwnership(
    req,
    req.params.subjectId,
    'You can only execute asset rights actions for your own identity subject'
  );
  const result = await executeAction(req.params.subjectId, 'transfer', req.actor);
  return res.status(HTTP_STATUSES.OK).json(result);
});

module.exports = { create, getMyPolicy, update, revoke, check, performResale, performTransfer };
