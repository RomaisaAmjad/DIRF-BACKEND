const crypto = require('crypto');

/**
 * Deterministically stringifies an object by recursively sorting its keys.
 * This guarantees consistent SHA-256 digests across different JS engines,
 * database JSONB serializations, and network payloads.
 */
function canonicalStringify(obj) {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalStringify).join(',') + ']';
  }
  const sortedKeys = Object.keys(obj).sort();
  const items = sortedKeys.map(key => `${JSON.stringify(key)}:${canonicalStringify(obj[key])}`);
  return '{' + items.join(',') + '}';
}

/**
 * Computes a SHA-256 hash for one audit log entry.
 * Combines the entry's own data with the hash of the entry before it,
 * so changing any past entry breaks every hash that comes after it.
 */
function computeEntryHash({ action, entityType = null, entityId = null, actorType = 'system', actorId = null, details, previousHash }) {
  const detailsStr = canonicalStringify(details || {});
  const payload = (previousHash || '')
    + (action || '')
    + (entityType || '')
    + (entityId || '')
    + (actorType || 'system')
    + (actorId || '')
    + detailsStr;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Walks the audit log in order and verifies every hash link.
 * Returns { valid: true } if the whole chain is intact,
 * or { valid: false, brokenAtId: <id>, reason: <string> } otherwise.
 */
function verifyChain(logs) {
  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];

    if (i === 0 && entry.previousHash !== '0'.repeat(64)) {
      return {
        valid: false,
        brokenAtId: entry.id,
        reason: 'First entry does not reference the genesis hash',
      };
    }

    const expectedHash = computeEntryHash({
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      actorType: entry.actorType,
      actorId: entry.actorId,
      details: entry.details,
      previousHash: entry.previousHash,
    });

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

module.exports = { canonicalStringify, computeEntryHash, verifyChain };
