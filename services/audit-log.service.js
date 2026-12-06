const { AuditLog, DataAccessLog, IdentitySubject, ConsentRecord } = require('../database/models');
const { computeEntryHash, verifyChain } = require('../utils/hash-chain.util');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { buildConsentWhere, resolveScopedConsentIds } = require('../utils/consent-scope.util');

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
 * Verifies one entry's own cryptographic digest independently of the full table.
 */
function isEntryHashValid(entry) {
  const expectedHash = computeEntryHash({
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    actorType: entry.actorType,
    actorId: entry.actorId,
    details: entry.details,
    previousHash: entry.previousHash,
  });
  return expectedHash === entry.hash;
}

/**
 * Fetches paginated audit log entries (optionally scoped by consentId)
 * and verifies both per-entry hashes and global hash-chain integrity.
 */
async function getVerifiedAuditLogs({ consentId = null, actor = null, page = 1, limit = 10 } = {}) {
  const paginationParams = parsePagination({ page, limit });
  const scope = await resolveScopedConsentIds({
    actor,
    consentId,
    IdentitySubject,
    ConsentRecord,
  });

  if (scope.empty) {
    return {
      entries: [],
      total: 0,
      pagination: buildPaginationMeta({
        total: 0,
        page: paginationParams.page,
        limit: paginationParams.limit,
      }),
      chainValid: true,
    };
  }

  const where = buildConsentWhere({
    consentIds: scope.consentIds,
    entityTypeField: 'entityType',
    entityIdField: 'entityId',
    entityTypeValue: 'ConsentRecord',
  });

  const [{ rows, count }, allLogs] = await Promise.all([
    AuditLog.findAndCountAll({
      where,
      order: [['id', 'DESC']],
      limit: paginationParams.limit,
      offset: paginationParams.offset,
    }),
    AuditLog.findAll({ order: [['id', 'ASC']] }),
  ]);

  const verification = verifyChain(allLogs);
  const entries = rows.map((entry) => {
    const plain = typeof entry.toJSON === 'function' ? entry.toJSON() : { ...entry };
    return {
      ...plain,
      hashValid: isEntryHashValid(plain),
    };
  });

  return {
    entries,
    total: count,
    pagination: buildPaginationMeta({
      total: count,
      page: paginationParams.page,
      limit: paginationParams.limit,
    }),
    chainValid: verification.valid,
    ...(!verification.valid && {
      brokenAtId: verification.brokenAtId,
      reason: verification.reason,
    }),
  };
}

/**
 * Fetches paginated low-level data access and mutation logs (Module 14),
 * optionally scoped to a specific consentId.
 */
async function getDataAccessLogs({ consentId = null, actor = null, page = 1, limit = 10 } = {}) {
  const paginationParams = parsePagination({ page, limit });
  const scope = await resolveScopedConsentIds({
    actor,
    consentId,
    IdentitySubject,
    ConsentRecord,
  });

  if (scope.empty) {
    return {
      entries: [],
      total: 0,
      pagination: buildPaginationMeta({
        total: 0,
        page: paginationParams.page,
        limit: paginationParams.limit,
      }),
    };
  }

  const where = buildConsentWhere({
    consentIds: scope.consentIds,
    entityTypeField: 'tableName',
    entityIdField: 'recordId',
    entityTypeValue: 'ConsentRecords',
  });

  const { rows, count } = await DataAccessLog.findAndCountAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: paginationParams.limit,
    offset: paginationParams.offset,
  });

  return {
    entries: rows,
    total: count,
    pagination: buildPaginationMeta({
      total: count,
      page: paginationParams.page,
      limit: paginationParams.limit,
    }),
  };
}

module.exports = { createAuditLog, getVerifiedAuditLogs, getDataAccessLogs };
