'use strict';

const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  getUserMemoryOverview,
  buildUserMemoryExport,
  requestAndExecuteDeletion,
  getDeletionRequestById,
} = require('../services/user-memory.service');

/**
 * GET /api/user-memory/me
 * Returns the authenticated identity user's stored memory overview.
 * Subject ownership is strictly derived from req.actor.id.
 */
const getMyMemoryOverview = asyncHandler(async (req, res) => {
  const overview = await getUserMemoryOverview(req.actor.id);
  return res.status(HTTP_STATUSES.OK).json(overview);
});

/**
 * GET /api/user-memory/me/export
 * Generates and downloads the authenticated identity user's data export JSON.
 */
const exportMyMemory = asyncHandler(async (req, res) => {
  const exportPayload = await buildUserMemoryExport(req.actor.id);
  const safeTimestamp = exportPayload.exportedAt.replace(/[:.]/g, '-');

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="aegis-user-memory-export-${safeTimestamp}.json"`
  );
  res.setHeader('Cache-Control', 'no-store');

  return res.status(HTTP_STATUSES.OK).json(exportPayload);
});

/**
 * POST /api/user-memory/me/deletion-requests
 * Synchronously executes the authenticated user's data deletion workflow
 * and returns the completed DeletionRequest with audit certificate.
 */
const createMyDeletionRequest = asyncHandler(async (req, res) => {
  const result = await requestAndExecuteDeletion(req.actor.id, {
    reason: req.body?.reason,
  });
  return res.status(HTTP_STATUSES.CREATED).json(result);
});

/**
 * GET /api/user-memory/me/deletion-requests/:id
 * Fetches a deletion request strictly scoped to the authenticated subject.
 */
const getMyDeletionRequest = asyncHandler(async (req, res) => {
  const record = await getDeletionRequestById(req.actor.id, req.params.id);
  return res.status(HTTP_STATUSES.OK).json(record);
});

module.exports = {
  getMyMemoryOverview,
  exportMyMemory,
  createMyDeletionRequest,
  getMyDeletionRequest,
};
