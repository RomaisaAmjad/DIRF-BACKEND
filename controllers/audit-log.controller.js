const asyncHandler = require('../middlewares/async-handler.middleware');
const { getVerifiedAuditLogs, createAuditLog, getDataAccessLogs } = require('../services/audit-log.service');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { parsePagination } = require('../utils/pagination.util');
const { extractConsentId } = require('../utils/consent-scope.util');

/**
 * GET /api/audit-log
 * Returns paginated audit log entries (optionally filtered by consentId)
 * and whether the hash chain is intact.
 */
const getAuditLogs = asyncHandler(async (req, res) => {
  const consentId = extractConsentId(req.query);
  const { page, limit } = parsePagination(req.query);
  const result = await getVerifiedAuditLogs({ consentId, actor: req.actor || null, page, limit });

  res.status(HTTP_STATUSES.OK).json({
    count: result.entries.length,
    total: result.total,
    pagination: result.pagination,
    consentId,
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
 * Returns paginated low-level forensic mutation logs (Module 14),
 * optionally filtered by consentId.
 */
const getAccessLogs = asyncHandler(async (req, res) => {
  const consentId = extractConsentId(req.query);
  const { page, limit } = parsePagination(req.query);
  const result = await getDataAccessLogs({ consentId, actor: req.actor || null, page, limit });

  res.status(HTTP_STATUSES.OK).json({
    count: result.entries.length,
    total: result.total,
    pagination: result.pagination,
    consentId,
    logs: result.entries,
  });
});

module.exports = { getAuditLogs, postAuditLog, getAccessLogs };
