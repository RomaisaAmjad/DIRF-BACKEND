const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  grantConsent,
  getConsentForUser,
  enrollVoiceConsent,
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
  const consent = await getConsentForUser(req.actor.id);
  if (!consent) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'No identity subject found for this user' });
  }
  return res.status(HTTP_STATUSES.OK).json(consent);
});

/**
 * POST /consent/enroll
 * Create or update the signed-in user's voiceprint and grant consent for it.
 */
const enrollVoice = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({ error: 'An audio file is required' });
  }

  const result = await enrollVoiceConsent({
    ...req.body,
    audioBuffer: req.file.buffer,
    filename: req.file.originalname,
  }, req.actor);

  return res.status(HTTP_STATUSES.CREATED).json(result);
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

module.exports = { grant, getMyConsent, enrollVoice, update, revoke };