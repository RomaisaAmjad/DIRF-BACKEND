const { AuditLog, DataAccessLog } = require('../database/models');
const { verifyChain } = require('../utils/hash-chain.util');

/**
 * Creates a new tamper-evident audit log entry.
 * Automatically links it to the previous entry via hash chaining.
 */
async function createAuditLog({ action, actorId = null, details = {}, entityType = null, entityId = null, actorType = 'system' }, options = {}) {
  const newEntry = await AuditLog.create({
    action,
    entityType,
    entityId,
    actorType,
    actorId,
    details,
  }, options);

  return newEntry;
}

/**
 * Fetches all audit log entries and verifies the hash chain is intact.
 * Returns { entries, chainValid, brokenAtId?, reason? }
 */
async function getVerifiedAuditLogs() {
  const logs = await AuditLog.findAll({ order: [['id', 'ASC']] });
  const verification = verifyChain(logs);

  return {
    entries: logs,
    chainValid: verification.valid,
    ...(!verification.valid && {
      brokenAtId: verification.brokenAtId,
      reason: verification.reason,
    }),
  };
}

/**
 * Fetches low-level data access and mutation logs (Module 14).
 */
async function getDataAccessLogs(limit = 50) {
  const logs = await DataAccessLog.findAll({
    order: [['createdAt', 'DESC']],
    limit,
  });
  return logs;
}

module.exports = { createAuditLog, getVerifiedAuditLogs, getDataAccessLogs };
