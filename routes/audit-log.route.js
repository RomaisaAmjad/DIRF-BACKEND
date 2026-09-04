const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { createAuditLogSchema } = require('../schemas/audit-log.schema');
const { getAuditLogs, postAuditLog } = require('../controllers/audit-log.controller');

/**
 * GET /api/audit-log
 * Returns all audit log entries and whether the hash chain is intact.
 * Requires: authenticated user.
 */
router.get('/', authenticateUser, getAuditLogs);

/**
 * POST /api/audit-log
 * Creates a new audit log entry.
 * Requires: authenticated user, valid request body.
 */
router.post('/', authenticateUser, validateRequest(createAuditLogSchema), postAuditLog);

module.exports = router;