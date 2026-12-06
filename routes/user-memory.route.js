'use strict';

const express = require('express');
const authenticateIdentityUser = require('../middlewares/authenticate-identity-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const {
  createDeletionRequestSchema,
  deletionRequestParamsSchema,
} = require('../schemas/user-memory.schema');
const {
  getMyMemoryOverview,
  exportMyMemory,
  createMyDeletionRequest,
  getMyDeletionRequest,
} = require('../controllers/user-memory.controller');

const router = express.Router();

/**
 * GET /api/user-memory/me
 * Protected by authenticateIdentityUser; never accepts a client-supplied subjectId.
 */
router.get('/me', authenticateIdentityUser, getMyMemoryOverview);

/**
 * GET /api/user-memory/me/export
 * Protected by authenticateIdentityUser; exports only the authenticated user's data.
 */
router.get('/me/export', authenticateIdentityUser, exportMyMemory);

/**
 * POST /api/user-memory/me/deletion-requests
 * Protected by authenticateIdentityUser; requires explicit confirmation payload.
 */
router.post(
  '/me/deletion-requests',
  authenticateIdentityUser,
  validateRequest(createDeletionRequestSchema, 'body'),
  createMyDeletionRequest
);

/**
 * GET /api/user-memory/me/deletion-requests/:id
 * Protected by authenticateIdentityUser; scoped strictly to req.actor.id's subject.
 */
router.get(
  '/me/deletion-requests/:id',
  authenticateIdentityUser,
  validateRequest(deletionRequestParamsSchema, 'params'),
  getMyDeletionRequest
);

module.exports = router;
