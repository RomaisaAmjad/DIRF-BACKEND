const express = require('express');
const router = express.Router();

const authenticateUserOrApp = require('../middlewares/authenticate-user-or-app.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { grantConsentSchema, updateConsentSchema } = require('../schemas/consent.schema');
const { grant, getMyConsent, update, revoke } = require('../controllers/user-consent.controller');

/**
 * POST /api/consent
 * Grant consent — creates a new ConsentRecord with chosen permission flags.
 * Accepts: authenticated user (Bearer JWT) OR client application (x-api-key / x-api-secret).
 */
router.post('/', authenticateUserOrApp, validateRequest(grantConsentSchema), grant);

/**
 * GET /api/consent/me
 * Fetch the current user's latest active consent record.
 */
router.get('/me', authenticateUserOrApp, getMyConsent);

/**
 * PATCH /api/consent/:id
 * Update permission flags on an existing consent record.
 */
router.patch('/:id', authenticateUserOrApp, validateRequest(updateConsentSchema), update);

/**
 * PATCH /api/consent/:id/revoke
 * Revoke an existing consent record.
 */
router.patch('/:id/revoke', authenticateUserOrApp, revoke);

module.exports = router;
