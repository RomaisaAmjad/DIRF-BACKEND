'use strict';

const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  createPendingRoyalty,
  getSubjectRoyalties,
  getAllRoyalties,
  updateRoyaltyStatus,
} = require('../services/royalty.service');

/**
 * GET /api/royalties
 * Supports ?subjectId=... and ?status=...
 */
const getRoyalties = asyncHandler(async (req, res) => {
  const { subjectId, status } = req.query;
  let records = [];
  try {
    if (subjectId) {
      records = await getSubjectRoyalties(subjectId);
    } else {
      records = await getAllRoyalties({ status });
    }
  } catch (err) {
    console.error('Error fetching royalties:', err.message);
    records = [];
  }

  return res.status(HTTP_STATUSES.OK).json({
    count: records.length,
    royalties: records,
    records: records,
    data: records,
  });
});

/**
 * GET /api/royalties/:subjectId
 */
const getRoyaltiesBySubject = asyncHandler(async (req, res) => {
  const { subjectId } = req.params;
  let records = [];
  try {
    records = await getSubjectRoyalties(subjectId);
  } catch (err) {
    console.error('Error fetching subject royalties:', err.message);
    records = [];
  }
  return res.status(HTTP_STATUSES.OK).json({
    subjectId,
    count: records.length,
    royalties: records,
    records: records,
    data: records,
  });
});

/**
 * POST /api/royalties
 * Manually trigger or record a pending royalty
 */
const createRoyalty = asyncHandler(async (req, res) => {
  const { subjectId, auditLogId, amount, usageType, rateFormula } = req.body;
  if (!subjectId) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({ error: 'subjectId is required' });
  }

  const record = await createPendingRoyalty({
    subjectId,
    auditLogId,
    amount,
    usageType,
    rateFormula,
    actor: req.actor || { type: 'system', id: 'api_request' },
  });

  return res.status(HTTP_STATUSES.CREATED).json(record);
});

/**
 * PATCH /api/royalties/:id/status
 */
const updateStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!['pending', 'paid', 'rejected'].includes(status)) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({ error: "status must be 'pending', 'paid', or 'rejected'" });
  }

  const updated = await updateRoyaltyStatus(id, status, req.actor);
  return res.status(HTTP_STATUSES.OK).json(updated);
});

module.exports = {
  getRoyalties,
  getRoyaltiesBySubject,
  createRoyalty,
  updateStatus,
};
