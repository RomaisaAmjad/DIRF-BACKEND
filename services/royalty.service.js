'use strict';

const db = require('../database/models');
const { createAuditLog } = require('./audit-log.service');

const RoyaltyRecord = db.RoyaltyRecord;

/**
 * Creates a new pending royalty record when a commercial usage of an identity clone is authorized.
 * 
 * @param {Object} params
 * @param {string} params.subjectId - UUID of the IdentitySubject
 * @param {number|null} [params.auditLogId] - Optional linked AuditLog ID
 * @param {number|string} [params.amount=0.05] - Royalty payout amount
 * @param {string} [params.usageType='voice_commercial_synthesis'] - Type of usage
 * @param {string} [params.rateFormula='standard_commercial_rate'] - Calculation formula
 * @param {Object} [params.actor] - Optional actor triggering the event
 * @returns {Promise<Object>} Created RoyaltyRecord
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

  const record = await RoyaltyRecord.create({
    subjectId,
    auditLogId,
    amount,
    status: 'pending',
    usageType,
    rateFormula,
  });

  try {
    await createAuditLog({
      action: 'royalty.pending_created',
      entityType: 'RoyaltyRecord',
      entityId: record.id,
      actorType: actor.type || 'system',
      actorId: actor.id || 'royalty_engine',
      details: {
        subjectId,
        amount,
        usageType,
        rateFormula,
        status: 'pending',
      },
    });
  } catch (err) {
    // Non-blocking for audit logging
    console.error('[Royalty Service] Failed to write audit log for royalty record:', err.message);
  }

  return record;
}

/**
 * Fetches all royalties for a given subject.
 * 
 * @param {string} subjectId - UUID of the IdentitySubject
 * @returns {Promise<Array>} List of royalty records
 */
async function getSubjectRoyalties(subjectId) {
  if (!subjectId) {
    throw new Error('subjectId is required');
  }

  return await RoyaltyRecord.findAll({
    where: { subjectId },
    order: [['createdAt', 'DESC']],
  });
}

/**
 * Fetches all royalty records (optionally filtered by status).
 * 
 * @param {Object} [filters]
 * @returns {Promise<Array>}
 */
async function getAllRoyalties(filters = {}) {
  const where = {};
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.subjectId) {
    where.subjectId = filters.subjectId;
  }

  return await RoyaltyRecord.findAll({
    where,
    order: [['createdAt', 'DESC']],
  });
}

/**
 * Updates status of a royalty record ('pending' -> 'paid' or 'rejected')
 * 
 * @param {string} id - RoyaltyRecord UUID
 * @param {string} status - New status
 * @param {Object} [actor] - Actor performing the update
 * @returns {Promise<Object>} Updated RoyaltyRecord
 */
async function updateRoyaltyStatus(id, status, actor = { type: 'system', id: 'royalty_engine' }) {
  const record = await RoyaltyRecord.findByPk(id);
  if (!record) {
    throw new Error(`RoyaltyRecord ${id} not found`);
  }

  record.status = status;
  await record.save();

  try {
    await createAuditLog({
      action: `royalty.status_${status}`,
      entityType: 'RoyaltyRecord',
      entityId: record.id,
      actorType: actor.type || 'system',
      actorId: actor.id || 'royalty_engine',
      details: {
        previousStatus: record.previous('status'),
        newStatus: status,
      },
    });
  } catch (err) {
    console.error('[Royalty Service] Failed to write audit log for status update:', err.message);
  }

  return record;
}

module.exports = {
  createPendingRoyalty,
  getSubjectRoyalties,
  getAllRoyalties,
  updateRoyaltyStatus,
};
