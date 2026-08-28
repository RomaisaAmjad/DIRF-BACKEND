const asyncHandler = require('../middlewares/async-handler.middleware');
const { getVerifiedAuditLogs, createAuditLog } = require('../services/audit-log.service');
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

module.exports = { getAuditLogs, postAuditLog };