const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const {
  createSourceOwnershipTagSchema,
  redactSourceOwnershipTagSchema,
} = require('../schemas/source-ownership.schema');
const { create, getChain, redact } = require('../controllers/source-ownership.controller');

/**
 * POST /source-tags
 * Create a source ownership tag for identity data.
 * Requires: authenticated user, valid request body.
 */
router.post('/', authenticateUser, validateRequest(createSourceOwnershipTagSchema), create);

/**
 * GET /source-tags/:subjectId
 * Fetch the latest ownership chain for a subject.
 * Requires: authenticated user.
 */
router.get('/:subjectId', authenticateUser, getChain);

/**
 * PATCH /source-tags/:id/redact
 * Redact selected tag fields by tombstoning them.
 * Requires: authenticated user, fields array in request body.
 */
router.patch('/:id/redact', authenticateUser, validateRequest(redactSourceOwnershipTagSchema), redact);

module.exports = router;
