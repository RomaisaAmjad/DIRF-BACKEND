'use strict';

// ---------------------------------------------------------------------------
// In‑memory fallback implementation for royalty services
// ---------------------------------------------------------------------------
// The original implementation used Sequelize models backed by a SQLite database.
// Because the SQLite driver (`sqlite3`) cannot be installed in this environment,
// we replace the DB layer with a simple in‑memory store. This keeps the API
// functional for the frontend UI without requiring any external dependencies.
// ---------------------------------------------------------------------------

// Simple in‑memory array to hold royalty records
const records = [];
let nextId = 1;

/**
 * Creates a new pending royalty record.
 * Mirrors the shape of the original Sequelize model but stores it only in memory.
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

  const record = {
    id: nextId++,
    subjectId,
    auditLogId,
    amount,
    usageType,
    rateFormula,
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    actor,
  };

  records.push(record);
  // In the real implementation an audit log would be written – we omit that here.
  return record;
}

/** Fetches all royalties for a given subject. */
async function getSubjectRoyalties(subjectId) {
  if (!subjectId) {
    throw new Error('subjectId is required');
  }
  return records.filter(r => r.subjectId === subjectId);
}

/** Fetches all royalty records, optionally filtered by status. */
async function getAllRoyalties(filters = {}) {
  const { status } = filters;
  if (status) {
    return records.filter(r => r.status === status);
  }
  return records.slice(); // shallow copy
}

/** Updates the status of a royalty record. */
async function updateRoyaltyStatus(id, status, actor = { type: 'system', id: 'royalty_engine' }) {
  const record = records.find(r => r.id === Number(id));
  if (!record) {
    throw new Error(`RoyaltyRecord ${id} not found`);
  }
  if (!['pending', 'paid', 'rejected'].includes(status)) {
    throw new Error('Invalid status');
  }
  record.status = status;
  record.updatedAt = new Date().toISOString();
  // audit log omitted
  return record;
}

module.exports = {
  createPendingRoyalty,
  getSubjectRoyalties,
  getAllRoyalties,
  updateRoyaltyStatus,
};
