const { SourceOwnershipTag, IdentitySubject, sequelize } = require('../database/models');
const { createAuditLog } = require('./audit-log.service');

async function createSourceOwnershipTag(values, actor) {
  return sequelize.transaction(async (transaction) => {
    const tag = await SourceOwnershipTag.create({
      ...values,
      status: 'active',
    }, { transaction });

    const subject = await IdentitySubject.findByPk(values.subjectId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    const capturedAt = new Date(tag.capturedAt);
    const currentDataCapturedAt = subject?.dataCapturedAt
      ? new Date(subject.dataCapturedAt)
      : null;

    // Keep IdentitySubject.dataCapturedAt current for Module 7's freshness check
    // in utils/training-authorization.util.js without letting backfills move it backward.
    if (subject && (!currentDataCapturedAt || capturedAt > currentDataCapturedAt)) {
      await subject.update({ dataCapturedAt: tag.capturedAt }, { transaction });
    }

    await createAuditLog({
      action: 'sourcetag.created',
      entityType: 'SourceOwnershipTag',
      entityId: tag.id,
      actorType: actor.type,
      actorId: actor.id,
      details: {
        subjectId: tag.subjectId,
        ownerId: tag.ownerId,
        sourceType: tag.sourceType,
        contentHash: tag.contentHash,
        parentTagId: tag.parentTagId,
        consentRecordId: tag.consentRecordId,
      },
    }, { transaction });

    return tag;
  });
}

async function redactSourceOwnershipTag(id, fields, actor) {
  const tag = await SourceOwnershipTag.findByPk(id);
  if (!tag) return null;

  await tag.update({
    redactedFields: fields,
    status: 'redacted',
  });

  await createAuditLog({
    action: 'sourcetag.redacted',
    entityType: 'SourceOwnershipTag',
    entityId: tag.id,
    actorType: actor.type,
    actorId: actor.id,
    details: {
      redactedFields: tag.redactedFields,
      status: tag.status,
    },
  });

  return tag;
}

const MAX_CHAIN_DEPTH = 50;

async function getOwnershipChainForSubject(subjectId) {
  const latestTag = await SourceOwnershipTag.findOne({
    where: { subjectId },
    order: [['capturedAt', 'DESC'], ['createdAt', 'DESC']],
  });

  if (!latestTag) return [];

  const chain = [];
  const seenTagIds = new Set();
  let currentTag = latestTag;

  // Walk parentTagId back to the root.
  // Terminate if cycle detected or if chain depth reaches MAX_CHAIN_DEPTH (truncate partial chain).
  while (currentTag && !seenTagIds.has(currentTag.id) && chain.length < MAX_CHAIN_DEPTH) {
    chain.push(currentTag);
    seenTagIds.add(currentTag.id);

    if (!currentTag.parentTagId) break;
    currentTag = await SourceOwnershipTag.findByPk(currentTag.parentTagId);
  }

  return chain;
}

async function buildProvenanceSummary(subjectId) {
  if (!subjectId) return null;

  const chain = await getOwnershipChainForSubject(subjectId);
  if (!chain || chain.length === 0) {
    return { status: 'no_source_tags', chain: [] };
  }

  // chain[0] is the newest/most recent tag
  const latestTag = chain[0];
  const latestRedacted = latestTag.status === 'redacted' && Array.isArray(latestTag.redactedFields)
    ? latestTag.redactedFields
    : [];

  const provenance = {};
  if (!latestRedacted.includes('ownerDisplayName') && latestTag.ownerDisplayName !== undefined) {
    provenance.ownerDisplayName = latestTag.ownerDisplayName;
  }
  if (!latestRedacted.includes('ownerOrg') && latestTag.ownerOrg !== undefined) {
    provenance.ownerOrg = latestTag.ownerOrg;
  }
  if (!latestRedacted.includes('sourceType') && latestTag.sourceType !== undefined) {
    provenance.sourceType = latestTag.sourceType;
  }
  if (!latestRedacted.includes('capturedAt') && latestTag.capturedAt !== undefined) {
    provenance.capturedAt = latestTag.capturedAt;
  }

  provenance.chain = chain.map((tag) => {
    const tagRedacted = tag.status === 'redacted' && Array.isArray(tag.redactedFields)
      ? tag.redactedFields
      : [];
    const link = {};
    if (!tagRedacted.includes('sourceType') && tag.sourceType !== undefined) {
      link.sourceType = tag.sourceType;
    }
    if (!tagRedacted.includes('capturedAt') && tag.capturedAt !== undefined) {
      link.capturedAt = tag.capturedAt;
    }
    return link;
  });

  return provenance;
}

module.exports = {
  createSourceOwnershipTag,
  redactSourceOwnershipTag,
  getOwnershipChainForSubject,
  buildProvenanceSummary,
  MAX_CHAIN_DEPTH,
};

