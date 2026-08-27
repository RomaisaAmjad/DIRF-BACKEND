const db = require('../database/models');
const { computeEntryHash } = require('../utils/hashChain');

/**
 * Walks the audit log in order and verifies every hash link.
 * Returns { valid: true } if the whole chain is intact,
 * or { valid: false, brokenAtId: <id> } pointing to the first broken entry.
 */
function verifyChain(logs) {
  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];

    // Recompute what this entry's hash SHOULD be, from its stored data
    const expectedHash = computeEntryHash({
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      actorType: entry.actorType,
      actorId: entry.actorId,
      details: entry.details,
      previousHash: entry.previousHash,
    });

    // Check 1: does the stored hash match what we'd expect from this entry's own data?
    if (expectedHash !== entry.hash) {
      return { valid: false, brokenAtId: entry.id, reason: 'Entry data does not match its own hash' };
    }

    // Check 2: does this entry's previousHash actually match the entry before it?
    if (i > 0) {
      const prevEntry = logs[i - 1];
      if (entry.previousHash !== prevEntry.hash) {
        return { valid: false, brokenAtId: entry.id, reason: 'previousHash does not match prior entry' };
      }
    }
  }

  return { valid: true };
}

async function getAuditLogs(req, res) {
  try {
    const logs = await db.AuditLog.findAll({
      order: [['id', 'ASC']],
    });

    const verification = verifyChain(logs);

    res.status(200).json({
      count: logs.length,
      chainValid: verification.valid,
      ...(!verification.valid && {
        brokenAtId: verification.brokenAtId,
        reason: verification.reason,
      }),
      logs,
    });
  } catch (err) {
    console.error('Failed to fetch audit logs:', err);
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
}

module.exports = { getAuditLogs };