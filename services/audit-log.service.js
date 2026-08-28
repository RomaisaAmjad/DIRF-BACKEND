const { AuditLog } = require('../database/models');

/**
 * Creates a new tamper-evident audit log entry.
 * Automatically links it to the previous entry via hash chaining.
 */
async function createAuditLog({ action, actorId = null, details = {}, entityType = null, entityId = null, actorType = 'system' }) {
  const newEntry = await AuditLog.create({
    action,
    entityType,
    entityId,
    actorType,
    actorId,
    details,
  });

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
 * Walks the audit log in order and verifies every hash link.
 */
function verifyChain(logs) {
  const crypto = require('crypto');

  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];
    const payload = entry.previousHash + entry.action + entry.entityType + entry.entityId + entry.actorType + entry.actorId + JSON.stringify(entry.details);
    const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');

    if (expectedHash !== entry.hash) {
      return { valid: false, brokenAtId: entry.id, reason: 'Entry data does not match its own hash' };
    }

    if (i > 0) {
      const prevEntry = logs[i - 1];
      if (entry.previousHash !== prevEntry.hash) {
        return { valid: false, brokenAtId: entry.id, reason: 'previousHash does not match prior entry' };
      }
    }
  }

  return { valid: true };
}

module.exports = { createAuditLog, getVerifiedAuditLogs };