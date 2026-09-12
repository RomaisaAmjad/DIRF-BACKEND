'use strict';

const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { getDriftHistory } = require('../services/behavioral-memory.service');
const { IdentitySubject } = require('../database/models');

/**
 * GET /api/behavioral-memory/:subjectId/drift-history
 *
 * Returns the computed drift history for a single identity subject,
 * newest entry first. Each entry includes the drift score, level,
 * rolling baseline, and the raw snapshot data that triggered it.
 *
 * Query parameters:
 *   page      (integer, default 1)       — which page of results
 *   pageSize  (integer, default 20, max 100) — entries per page
 *   driftLevel (string, optional)        — filter: stable|moderate|high|baseline
 */
const getDriftHistoryForSubject = asyncHandler(async (req, res) => {
  const { subjectId } = req.params;

  // ── Validate that the subjectId exists ─────────────────────────
  // This gives a clear 404 instead of an empty result, which is easier
  // to debug and is more semantically correct.
  const subject = await IdentitySubject.findByPk(subjectId, {
    attributes: ['id', 'externalRef', 'displayName'],
  });

  if (!subject) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({
      error: `No identity subject found with id: ${subjectId}`,
    });
  }

  // ── Parse and validate query parameters ────────────────────────
  const VALID_DRIFT_LEVELS = ['stable', 'moderate', 'high', 'baseline'];
  const ABSOLUTE_MAX_PAGE_SIZE = 100;

  const rawPage = parseInt(req.query.page, 10);
  const rawPageSize = parseInt(req.query.pageSize, 10);
  const rawDriftLevel = req.query.driftLevel ?? null;

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = Number.isFinite(rawPageSize) && rawPageSize > 0
    ? Math.min(rawPageSize, ABSOLUTE_MAX_PAGE_SIZE)
    : 20;

  if (rawDriftLevel && !VALID_DRIFT_LEVELS.includes(rawDriftLevel)) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({
      error: `Invalid driftLevel. Must be one of: ${VALID_DRIFT_LEVELS.join(', ')}`,
    });
  }

  // ── Fetch the drift history ─────────────────────────────────────
  const result = await getDriftHistory(subjectId, {
    driftLevel: rawDriftLevel,
    page,
    pageSize,
  });

  return res.status(HTTP_STATUSES.OK).json({
    subjectId: subject.id,
    subjectRef: subject.externalRef,
    subjectName: subject.displayName,
    ...result,
  });
});

module.exports = { getDriftHistoryForSubject };
