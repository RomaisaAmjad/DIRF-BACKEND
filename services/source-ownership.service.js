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

async function getOwnershipChainForSubject(subjectId) {
  const latestTag = await SourceOwnershipTag.findOne({
    where: { subjectId },
    order: [['capturedAt', 'DESC'], ['createdAt', 'DESC']],
  });

  if (!latestTag) return [];

  const chain = [];
  const seenTagIds = new Set();
  let currentTag = latestTag;

  while (currentTag && !seenTagIds.has(currentTag.id)) {
    chain.push(currentTag);
    seenTagIds.add(currentTag.id);

    if (!currentTag.parentTagId) break;
    currentTag = await SourceOwnershipTag.findByPk(currentTag.parentTagId);
  }

  return chain;
}

module.exports = {
  createSourceOwnershipTag,
  redactSourceOwnershipTag,
  getOwnershipChainForSubject,
};
