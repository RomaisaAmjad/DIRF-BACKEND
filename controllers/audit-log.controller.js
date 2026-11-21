const asyncHandler = require('../middlewares/async-handler.middleware');
const { getVerifiedAuditLogs, createAuditLog, getDataAccessLogs } = require('../services/audit-log.service');
const { HTTP_STATUSES } = require('../enums/http-status.enum');

/**
 * GET /api/audit-log
 * Returns all audit log entries and whether the hash chain is intact.
 */
const getAuditLogs = asyncHandler(async (req, res) => {
  const result = await getVerifiedAuditLogs();

  res.status(HTTP_STATUSES.OK).json({
    count: result.entries.length,
    chainValid: result.chainValid,
    ...(!result.chainValid && {
      brokenAtId: result.brokenAtId,
      reason: result.reason,
    }),
    logs: result.entries,
  });
});

/**
 * POST /api/audit-log
 * Creates a new audit log entry.
 */
const postAuditLog = asyncHandler(async (req, res) => {
  const entry = await createAuditLog(req.body);
  res.status(HTTP_STATUSES.CREATED).json(entry);
});

/**
 * GET /api/audit-log/data-access
 * Returns low-level forensic mutation logs (Module 14).
 */
const getAccessLogs = asyncHandler(async (req, res) => {
  const limit = req.query.limit ? parseInt(req.query.limit, 10) : 50;
  const logs = await getDataAccessLogs(limit);
  res.status(HTTP_STATUSES.OK).json({ count: logs.length, logs });
});

module.exports = { getAuditLogs, postAuditLog, getAccessLogs };
