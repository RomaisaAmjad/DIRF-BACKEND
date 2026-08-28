const { createConsent, revokeConsent } = require('../services/user-consent.service');

async function create(req, res, next) {
  try {
    const record = await createConsent(req.body, req.actor);
    res.status(201).json(record);
  } catch (error) {
    next(error);
  }
}

async function revoke(req, res, next) {
  try {
    const record = await revokeConsent(req.params.id, req.actor);
    if (!record) return res.status(404).json({ error: 'Consent record not found' });
    res.json(record);
  } catch (error) {
    next(error);
  }
}

module.exports = { create, revoke };