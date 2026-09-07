const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { createPolicySchema, updatePolicySchema, checkPolicySchema, subjectIdParamSchema } = require('../schemas/asset-rights.schema');
const { create, getMyPolicy, update, revoke, check, performResale, performTransfer } = require('../controllers/asset-rights.controller');

/**
 * POST /asset-rights
 * Create a new asset rights policy — resale/transfer permissions for a subject.
 */
router.post('/', authenticateUser, validateRequest(createPolicySchema), create);

/**
 * GET /asset-rights/me
 * Fetch the current user's active asset rights policy.
 */
router.get('/me', authenticateUser, getMyPolicy);

/**
 * PATCH /asset-rights/:id
 * Update permission flags on an existing policy.
 */
router.patch('/:id', authenticateUser, validateRequest(updatePolicySchema), update);

/**
 * PATCH /asset-rights/:id/revoke
 * Revoke an existing policy.
 */
router.patch('/:id/revoke', authenticateUser, revoke);

/**
 * POST /asset-rights/check
 * The rule-check: verify whether a resale or transfer action is permitted
 * for a subject before it is carried out. Any module about to perform a
 * commercial resale/transfer action on someone's identity calls this first.
 */
router.post('/check', authenticateUser, validateRequest(checkPolicySchema), check);

/**
 * POST /asset-rights/:subjectId/resale
 * Perform a resale action. This is where the rule-check is actually wired
 * in front of a real commercial action — the request cannot succeed unless
 * the subject's active policy allows it (403 otherwise).
 */
router.post('/:subjectId/resale', authenticateUser, validateRequest(subjectIdParamSchema, 'params'), performResale);

/**
 * POST /asset-rights/:subjectId/transfer
 * Perform a transfer action, gated the same way as resale above.
 */
router.post('/:subjectId/transfer', authenticateUser, validateRequest(subjectIdParamSchema, 'params'), performTransfer);

module.exports = router;
