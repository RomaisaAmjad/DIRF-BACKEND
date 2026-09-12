const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  createPolicy,
  getPolicy,
  updatePolicy,
  revokePolicy,
  checkPolicy,
  executeAction,
} = require('../services/asset-rights.service');

/**
 * POST /asset-rights
 * Create a new asset rights policy (resale/transfer permissions) for a subject.
 */
const create = asyncHandler(async (req, res) => {
  const record = await createPolicy(req.body, req.actor);
  return res.status(HTTP_STATUSES.CREATED).json(record);
});

/**
 * GET /asset-rights/me
 * Fetch the current authenticated user's active asset rights policy.
 */
const getMyPolicy = asyncHandler(async (req, res) => {
  const record = await getPolicy(req.actor.id);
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
  const result = await executeAction(req.params.subjectId, 'resale', req.actor);
  return res.status(HTTP_STATUSES.OK).json(result);
});

/**
 * POST /asset-rights/:subjectId/transfer
 * Perform a transfer of the subject's identity/clone to another app/model.
 * Blocked with a 403 unless their active policy allows transfer.
 */
const performTransfer = asyncHandler(async (req, res) => {
  const result = await executeAction(req.params.subjectId, 'transfer', req.actor);
  return res.status(HTTP_STATUSES.OK).json(result);
});

module.exports = { create, getMyPolicy, update, revoke, check, performResale, performTransfer };
