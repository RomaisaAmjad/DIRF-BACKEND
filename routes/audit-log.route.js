const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const optionalAuthenticateUser = authenticateUser.optionalAuthenticateUser || authenticateUser;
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

router.get('/data-access', optionalAuthInDev, getAccessLogs);

/**
 * GET /api/audit-log
 * Returns all audit log entries and whether the hash chain is intact.
 * Read-only compliance log supports authenticated and gateway queries.
 */
router.get('/', optionalAuthenticateUser, getAuditLogs);
router.post('/', authenticateUserOrApp, validateRequest(createAuditLogSchema), postAuditLog);

module.exports = router;
