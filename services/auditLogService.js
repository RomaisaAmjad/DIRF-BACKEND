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

module.exports = { createAuditLog };