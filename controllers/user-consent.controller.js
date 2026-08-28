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
async function grant(req, res, next) {
  try {
    const record = await grantConsent(req.body, req.actor);
    return res.status(201).json(record);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /consent/me
 * Fetch the current authenticated user's active consent record.
 * Derives subjectId from the authenticated actor.
 */
async function getMyConsent(req, res, next) {
  try {
    const record = await getConsent(req.actor.id);
    if (!record) {
      return res.status(404).json({ error: 'No active consent record found' });
    }
    return res.status(200).json(record);
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /consent/:id
 * Update the permission flags on an existing consent record.
 */
async function update(req, res, next) {
  try {
    const record = await updateConsent(req.params.id, req.body, req.actor);
    if (!record) {
      return res.status(404).json({ error: 'Consent record not found' });
    }
    return res.status(200).json(record);
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /consent/:id/revoke
 * Revoke an existing consent record.
 */
async function revoke(req, res, next) {
  try {
    const record = await revokeConsent(req.params.id, req.actor);
    if (!record) {
      return res.status(404).json({ error: 'Consent record not found' });
    }
    return res.status(200).json(record);
  } catch (error) {
    next(error);
  }
}

module.exports = { grant, getMyConsent, update, revoke };