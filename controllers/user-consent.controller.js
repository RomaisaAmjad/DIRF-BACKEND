const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  grantConsent,
  getConsent,
  updateConsent,
  revokeConsent,
} = require('../services/user-consent.service');

/**
 * POST /consent
 * Grant consent for a subject with the chosen permission flags.
 */
const grant = asyncHandler(async (req, res) => {
  const record = await grantConsent(req.body, req.actor);
  return res.status(HTTP_STATUSES.CREATED).json(record);
});

/**
 * GET /consent/me
 * Fetch the current authenticated user's active consent record.
 * Derives subjectId from the authenticated actor.
 */
const getMyConsent = asyncHandler(async (req, res) => {
  const record = await getConsent(req.actor.id);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'No active consent record found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

/**
 * PATCH /consent/:id
 * Update the permission flags on an existing consent record.
 */
const update = asyncHandler(async (req, res) => {
  const record = await updateConsent(req.params.id, req.body, req.actor);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Consent record not found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

/**
 * PATCH /consent/:id/revoke
 * Revoke an existing consent record.
 */
const revoke = asyncHandler(async (req, res) => {
  const record = await revokeConsent(req.params.id, req.actor);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Consent record not found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

module.exports = { grant, getMyConsent, update, revoke };