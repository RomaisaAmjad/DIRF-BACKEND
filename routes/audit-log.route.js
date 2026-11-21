const express = require('express');
const router = express.Router();

const authenticateUserOrApp = require('../middlewares/authenticate-user-or-app.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { createAuditLogSchema } = require('../schemas/audit-log.schema');
const { getAuditLogs, postAuditLog, getAccessLogs } = require('../controllers/audit-log.controller');

// Allow public/app dashboard read in non-production, otherwise authenticate
const optionalAuthInDev = (req, res, next) => {
  if (process.env.NODE_ENV !== 'production' && !req.headers.authorization && !req.headers['x-api-key']) {
    return next();
  }
  return authenticateUserOrApp(req, res, next);
};

/**
 * GET /api/audit-log/data-access
 * Returns low-level forensic data access & mutation logs (Module 14).
 */
router.get('/data-access', optionalAuthInDev, getAccessLogs);

/**
 * GET /api/audit-log
 * Returns all audit log entries and whether the hash chain is intact (Module 3).
 */
router.get('/', optionalAuthInDev, getAuditLogs);

/**
 * POST /api/audit-log
 * Creates a new audit log entry.
 */
router.post('/', authenticateUserOrApp, validateRequest(createAuditLogSchema), postAuditLog);

module.exports = router;
