const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { grantConsentSchema, updateConsentSchema } = require('../schemas/consent.schema');
const { grant, getMyConsent, update, revoke } = require('../controllers/user-consent.controller');

/**
 * POST /consent
 * Grant consent — creates a new ConsentRecord with the chosen permission flags.
 * Requires: authenticated user, valid request body.
 */
router.post('/', authenticateUser, validateRequest(grantConsentSchema), grant);

/**
 * GET /consent/me
 * Fetch the current user's latest active consent record.
 * Requires: authenticated user.
 */
router.get('/me', authenticateUser, getMyConsent);

/**
 * PATCH /consent/:id
 * Update permission flags on an existing consent record.
 * Requires: authenticated user, at least one boolean flag in the body.
 */
router.patch('/:id', authenticateUser, validateRequest(updateConsentSchema), update);

/**
 * PATCH /consent/:id/revoke
 * Revoke an existing consent record.
 * Requires: authenticated user.
 */
router.patch('/:id/revoke', authenticateUser, revoke);

module.exports = router;