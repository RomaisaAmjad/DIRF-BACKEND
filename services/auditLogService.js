const { AuditLog } = require('../database/models');
const { computeEntryHash } = require('../utils/hashChain');

/**
 * Creates a new tamper-evident audit log entry.
 * Automatically links it to the previous entry via hash chaining.
 */
async function createAuditLog({ action, actorId = null, details = {} }) {
  // 1. Find the most recent entry (if any)
  const lastEntry = await AuditLog.findOne({
    order: [['createdAt', 'DESC']],
  });

  // 2. Determine what "previous hash" this entry should link to
  const previousHash = lastEntry ? lastEntry.hash : 'GENESIS';

  // 3. Compute this entry's own hash
  const hash = computeEntryHash({ action, actorId, details, previousHash });

  // 4. Save the new entry
  const newEntry = await AuditLog.create({
    action,
    actorId,
    details,
    previousHash,
    hash,
  });

  return newEntry;
}

module.exports = { createAuditLog };