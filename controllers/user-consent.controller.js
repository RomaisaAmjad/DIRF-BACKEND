const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  grantConsent,
  getConsent,
  updateConsent,
  revokeConsent,
} = require('../services/user-consent.service');
const { ConsentRecord, IdentitySubject } = require('../database/models');
const { ForbiddenError } = require('../errors/error-classes.error');

async function assertConsentOwnership(req, consentId) {
  if (!req.user) return;

  const [subject, record] = await Promise.all([
    IdentitySubject.findOne({ where: { userId: req.user.id } }),
    ConsentRecord.findByPk(consentId),
  ]);
  if (!subject || !record || record.subjectId !== subject.id) {
    throw new ForbiddenError('You can only manage your own consent record');
  }
}

/**
 * POST /consent
 * Grant consent for a subject with the chosen permission flags.
 */
const grant = asyncHandler(async (req, res) => {
  let values = req.body;
  if (req.user) {
    const subject = await IdentitySubject.findOne({ where: { userId: req.user.id } });
    if (!subject) {
      throw new ForbiddenError('No identity subject is linked to this account');
    }
    values = { ...req.body, subjectId: subject.id };
  }
  const record = await grantConsent(values, req.actor);
  return res.status(HTTP_STATUSES.CREATED).json(record);
});

/**
 * GET /consent/me
 * Fetch the current authenticated user's active consent record.
 * Derives subjectId from the authenticated actor.
 */
const getMyConsent = asyncHandler(async (req, res) => {
  const subject = req.user
    ? await IdentitySubject.findOne({ where: { userId: req.user.id } })
    : null;
  if (req.user && !subject) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'No identity subject is linked to this account' });
  }
  const subjectId = req.user ? subject.id : req.actor.id;
  const record = await getConsent(subjectId);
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
  await assertConsentOwnership(req, req.params.id);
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
  await assertConsentOwnership(req, req.params.id);
  const record = await revokeConsent(req.params.id, req.actor);
  if (!record) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Consent record not found' });
  }
  return res.status(HTTP_STATUSES.OK).json(record);
});

module.exports = { grant, getMyConsent, update, revoke };