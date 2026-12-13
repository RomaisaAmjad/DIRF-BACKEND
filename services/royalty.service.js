'use strict';

const { fn, col } = require('sequelize');
const db = require('../database/models');
const { getRoyaltyPricing } = require('../config/royalty');
const { createAuditLog } = require('./audit-log.service');
const {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} = require('../errors/error-classes.error');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');

const USAGE_TYPES = Object.freeze(['voice_commercial_synthesis']);

function actorAuditFields(actor) {
  return {
    actorType: actor?.type || 'system',
    actorId: actor?.id || null,
  };
}

function toPublicRoyalty(record) {
  const plain = typeof record.toJSON === 'function' ? record.toJSON() : { ...record };
  delete plain.idempotencyKey;
  delete plain.settlementHash;
  return plain;
}

function assertRetryMatches(existing, { subjectId, clientAppId, usageType }) {
  if (
    existing.subjectId !== subjectId
    || existing.clientAppId !== clientAppId
    || existing.usageType !== usageType
  ) {
    throw new ConflictError('Idempotency key is already associated with a different usage event');
  }
}

async function getExistingByIdempotencyKey(idempotencyKey, transaction) {
  return db.RoyaltyRecord.findOne({
    where: { idempotencyKey },
    transaction,
    ...(transaction?.LOCK ? { lock: transaction.LOCK.UPDATE } : {}),
  });
}

async function recordCommercialUsage({
  subjectId,
  auditLogId = null,
  clientAppId,
  idempotencyKey,
  usageType,
  actor,
}) {
  if (!subjectId || !clientAppId || !idempotencyKey || !usageType) {
    throw new ValidationError('Subject, client application, usage type, and idempotency key are required');
  }
  if (!USAGE_TYPES.includes(usageType)) {
    throw new ValidationError('Unsupported commercial usage type');
  }

  const createOrGetRecord = async (transaction) => {
    const existing = await getExistingByIdempotencyKey(idempotencyKey, transaction);
    if (existing) {
      assertRetryMatches(existing, { subjectId, clientAppId, usageType });
      return { allowed: true, royalty: existing, duplicate: true };
    }

    const policy = await db.AssetRightsPolicy.findOne({
      where: { subjectId, status: 'active' },
      order: [['createdAt', 'DESC']],
      transaction,
      ...(transaction?.LOCK ? { lock: transaction.LOCK.UPDATE } : {}),
    });

    const effectiveAt = policy?.effectiveAt ? new Date(policy.effectiveAt).getTime() : null;
    const policyIsEffective = effectiveAt === null || (
      Number.isFinite(effectiveAt) && effectiveAt <= Date.now()
    );
    if (!policy || !policyIsEffective || policy.allowCommercialUse !== true) {
      const reason = !policy
        ? 'No active asset rights policy allows commercial use'
        : !policyIsEffective
          ? 'The active asset rights policy is not effective yet'
          : 'Commercial use is not allowed by the active asset rights policy';
      await createAuditLog({
        action: 'royalty.commercial_use_denied',
        entityType: 'AssetRightsPolicy',
        entityId: policy?.id || null,
        ...actorAuditFields(actor),
        details: { subjectId, clientAppId, usageType, reason },
      }, { transaction });
      return {
        allowed: false,
        reason,
        policyId: policy?.id || null,
        royalty: null,
        royaltyRequired: null,
      };
    }

    if (!policy.royaltyRequired) {
      await createAuditLog({
        action: 'royalty.commercial_use_authorized',
        entityType: 'AssetRightsPolicy',
        entityId: policy.id,
        ...actorAuditFields(actor),
        details: { subjectId, clientAppId, usageType, royaltyRequired: false },
      }, { transaction });
      return { allowed: true, policyId: policy.id, royalty: null, royaltyRequired: false };
    }

    const pricing = getRoyaltyPricing();
    const record = await db.RoyaltyRecord.create({
      subjectId,
      auditLogId,
      clientAppId,
      isCommercial: true,
      idempotencyKey,
      amount: pricing.amount,
      currency: pricing.currency,
      status: 'pending',
      usageType,
      rateFormula: pricing.rateFormula,
    }, { transaction });

    const creationAudit = await createAuditLog({
      action: 'royalty.created',
      entityType: 'RoyaltyRecord',
      entityId: record.id,
      ...actorAuditFields(actor),
      details: {
        subjectId,
        clientAppId,
        usageType,
        amount: pricing.amount,
        currency: pricing.currency,
        rateFormula: pricing.rateFormula,
        auditLogId,
      },
    }, { transaction });

    return {
      allowed: true,
      policyId: policy.id,
      royalty: record,
      royaltyRequired: true,
      auditLogId: creationAudit.id,
      duplicate: false,
    };
  };

  try {
    return await db.sequelize.transaction(createOrGetRecord);
  } catch (error) {
    if (error.name !== 'SequelizeUniqueConstraintError') {
      throw error;
    }
    const existing = await getExistingByIdempotencyKey(idempotencyKey);
    if (!existing) throw error;
    assertRetryMatches(existing, { subjectId, clientAppId, usageType });
    return { allowed: true, royalty: existing, duplicate: true };
  }
}

async function listRoyalties({ subjectId = null, status = null, page = 1, limit = 10 } = {}) {
  const pagination = parsePagination({ page, limit });
  const where = {};
  if (subjectId) where.subjectId = subjectId;
  if (status) where.status = status;

  const result = await db.RoyaltyRecord.findAndCountAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: pagination.limit,
    offset: pagination.offset,
  });

  return {
    royalties: result.rows.map(toPublicRoyalty),
    count: result.count,
    pagination: buildPaginationMeta({
      total: result.count,
      page: pagination.page,
      limit: pagination.limit,
    }),
  };
}

async function getRoyaltyById(id, subjectId = null) {
  const where = { id };
  if (subjectId) where.subjectId = subjectId;
  const record = await db.RoyaltyRecord.findOne({ where });
  if (!record) throw new NotFoundError('Royalty record');
  return toPublicRoyalty(record);
}

function decimalToCents(value) {
  const match = String(value).match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error('Database returned an invalid royalty amount');
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0'));
}

function centsToDecimal(cents) {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

async function getRoyaltyStats({ subjectId = null } = {}) {
  const where = {};
  if (subjectId) where.subjectId = subjectId;

  const rows = await db.RoyaltyRecord.findAll({
    attributes: [
      'currency',
      'status',
      [fn('COUNT', col('id')), 'count'],
      [fn('SUM', col('amount')), 'amount'],
    ],
    where,
    group: ['currency', 'status'],
    raw: true,
  });

  const currencies = {};
  for (const row of rows) {
    const currency = row.currency;
    if (!currencies[currency]) {
      currencies[currency] = {
        pending: { count: 0, amount: '0.00' },
        paid: { count: 0, amount: '0.00' },
        rejected: { count: 0, amount: '0.00' },
        totalAccrued: '0.00',
      };
    }
    const bucket = currencies[currency][row.status];
    bucket.count = Number(row.count);
    bucket.amount = centsToDecimal(decimalToCents(row.amount || '0'));
  }

  for (const totals of Object.values(currencies)) {
    totals.totalAccrued = centsToDecimal(
      decimalToCents(totals.pending.amount) + decimalToCents(totals.paid.amount)
    );
  }

  return { currencies };
}

async function settleRoyalty(id, status, actor) {
  if (!['paid', 'rejected'].includes(status)) {
    throw new ValidationError("status must be 'paid' or 'rejected'");
  }
  if (!actor?.id) {
    throw new ForbiddenError('A settlement actor is required');
  }

  return db.sequelize.transaction(async (transaction) => {
    const record = await db.RoyaltyRecord.findByPk(id, {
      transaction,
      ...(transaction?.LOCK ? { lock: transaction.LOCK.UPDATE } : {}),
    });
    if (!record) throw new NotFoundError('Royalty record');
    if (record.status !== 'pending') {
      throw new ConflictError('Only pending royalty records can be settled');
    }

    const settledAt = new Date();
    record.status = status;
    record.settledAt = settledAt;
    record.settledBy = actor.id;
    record.paidAt = status === 'paid' ? settledAt : null;
    await record.save({ transaction });

    const audit = await createAuditLog({
      action: status === 'paid' ? 'royalty.settled' : 'royalty.rejected',
      entityType: 'RoyaltyRecord',
      entityId: record.id,
      ...actorAuditFields(actor),
      details: {
        subjectId: record.subjectId,
        previousStatus: 'pending',
        newStatus: status,
        settledAt: settledAt.toISOString(),
      },
    }, { transaction });

    return { record: toPublicRoyalty(record), auditLogId: audit.id };
  });
}

module.exports = {
  USAGE_TYPES,
  recordCommercialUsage,
  listRoyalties,
  getRoyaltyById,
  getRoyaltyStats,
  settleRoyalty,
};
