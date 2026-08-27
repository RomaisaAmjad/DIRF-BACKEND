const crypto = require('crypto');

/**
 * Computes a SHA-256 hash for one audit log entry.
 * Combines the entry's own data with the hash of the entry before it,
 * so changing any past entry breaks every hash that comes after it.
 */
function computeEntryHash({ action, entityType = null, entityId = null, actorType = 'system', actorId = null, details, previousHash }) {
  const payload = previousHash + action + entityType + entityId + actorType + actorId + JSON.stringify(details);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

module.exports = { computeEntryHash };