const crypto = require('crypto');

/**
 * Computes a SHA-256 hash for one audit log entry.
 * Combines the entry's own data with the hash of the entry before it,
 * so changing any past entry breaks every hash that comes after it.
 */
function computeEntryHash({ action, actorId, details, previousHash }) {
  const payload = JSON.stringify({ action, actorId, details, previousHash });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

module.exports = { computeEntryHash };