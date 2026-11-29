'use strict';

const db = require('../database/models');
const { createAuditLog } = require('./audit-log.service');

/**
 * Creates a new pending royalty record.
 */
async function createPendingRoyalty({
  subjectId,
  auditLogId = null,
  amount = 0.05,
  usageType = 'voice_commercial_synthesis',
  rateFormula = 'standard_commercial_rate',
  actor = { type: 'system', id: 'royalty_engine' },
}) {
  if (!subjectId) {
    throw new Error('subjectId is required to generate a royalty record');
  }

  const record = await db.RoyaltyRecord.create({
    subjectId,
    auditLogId,
    amount,
    status: 'pending',
    usageType,
    rateFormula,
  });

  if (createAuditLog) {
    await createAuditLog({
      action: 'royalty.created',
      entityType: 'RoyaltyRecord',
      entityId: record.id,
      actorType: actor?.type || 'system',
      actorId: actor?.id || 'royalty_engine',
      details: {
        subjectId,
        amount,
        usageType,
        rateFormula,
      },
    });
  }

  return record;
}

/** Fetches all royalties for a given subject. */
async function getSubjectRoyalties(subjectId) {
  if (!subjectId) {
    throw new Error('subjectId is required');
  }
  return db.RoyaltyRecord.findAll({
    where: { subjectId },
    order: [['createdAt', 'DESC']],
  });
}

/** Fetches all royalty records, optionally filtered by status. */
async function getAllRoyalties(filters = {}) {
  const { status } = filters;
  const where = status ? { status } : undefined;
  return db.RoyaltyRecord.findAll({
    where,
    order: [['createdAt', 'DESC']],
  });
}

/** Updates the status of a royalty record. */
async function updateRoyaltyStatus(id, status, actor = { type: 'system', id: 'royalty_engine' }) {
  if (!['pending', 'paid', 'rejected'].includes(status)) {
    throw new Error('Invalid status');
  }
  const record = await db.RoyaltyRecord.findByPk(id);
  if (!record) {
    throw new Error(`RoyaltyRecord ${id} not found`);
  }
  record.status = status;
  await record.save();

  if (createAuditLog) {
    await createAuditLog({
      action: 'royalty.status_updated',
      entityType: 'RoyaltyRecord',
      entityId: record.id,
      actorType: actor?.type || 'system',
      actorId: actor?.id || 'royalty_engine',
      details: {
        subjectId: record.subjectId,
        newStatus: status,
      },
    });
  }

  return record;
}

module.exports = {
  createPendingRoyalty,
  getSubjectRoyalties,
  getAllRoyalties,
  updateRoyaltyStatus,
};
