const { ConsentRecord, IdentitySubject, sequelize } = require('../database/models');
const { createAuditLog } = require('./audit-log.service');
const { signConsentToken } = require('../utils/consent-jwt.util');
const { createVoiceEmbedding } = require('./voice-embedding-client.service');
const { BaseError } = require('../errors/error-classes.error');

/**
 * Grant (create) a new consent record for a subject.
 * Sets status to 'granted' and signs a consent JWT.
 */
async function grantConsent(values, actor = {}, options = {}) {
  const requestingAppId = values.requestingAppId || (actor && actor.type === 'client_app' ? actor.id : null);
  const transactionOptions = options.transaction ? { transaction: options.transaction } : {};
  const scope = values.scope || [
    values.allowVoiceVerification ? 'voice_clone:verify' : null,
    values.allowAiTraining ? 'ai_training:gate' : null,
    values.allowCommercialUse ? 'commercial:license' : null,
  ].filter(Boolean).join(',') || 'voice_clone';

  const { token, jti } = signConsentToken({
    subjectId: values.subjectId,
    requestingAppId,
    scope,
    allowVoiceVerification: values.allowVoiceVerification,
    allowAiTraining: values.allowAiTraining,
    allowCommercialUse: values.allowCommercialUse,
    expiresAt: values.expiresAt,
  });

  const record = await ConsentRecord.create(
    {
      ...values,
      requestingAppId,
      status: 'granted',
      grantedAt: new Date(),
      jwtToken: token,
      jwtJti: jti,
    },
    { ...actorOptions(actor), ...transactionOptions }
  );

  await createAuditLog({
    action: 'consent.granted',
    entityType: 'ConsentRecord',
    entityId: record.id,
    actorType: actor.type || 'system',
    actorId: actor.id || null,
    details: {
      status: record.status,
      allowVoiceVerification: record.allowVoiceVerification,
      allowAiTraining: record.allowAiTraining,
      allowCommercialUse: record.allowCommercialUse,
      jwtJti: jti,
      scope,
    },
  }, transactionOptions);

  return record;
}

/**
 * Fetch the most recent active consent record for a given subject.
 * Returns null if none exists.
 */
async function getConsent(subjectId) {
  const record = await ConsentRecord.findOne({
    where: { subjectId, status: 'granted' },
    order: [['createdAt', 'DESC']],
  });
  return record;
}

async function getConsentForUser(userId) {
  const subject = await IdentitySubject.findOne({ where: { userId } });
  if (!subject) return null;

  const record = await ConsentRecord.findOne({
    where: { subjectId: subject.id },
    order: [['createdAt', 'DESC']],
  });

  return {
    subjectId: subject.id,
    record,
    latestPermissions: record
      ? {
          voice: record.status === 'granted' && record.allowVoiceVerification,
          ai: record.status === 'granted' && record.allowAiTraining,
          comm: record.status === 'granted' && record.allowCommercialUse,
          status: record.status,
        }
      : null,
  };
}

function parseConsentBoolean(value, fieldName) {
  if (value === undefined || value === false || value === 'false') return false;
  if (value === true || value === 'true') return true;

  throw new BaseError(`${fieldName} must be true or false`, 'VoiceEnrollmentError', 400);
}

async function enrollVoiceConsent(values, actor = {}) {
  if (actor.type !== 'identity_subject' || !actor.id) {
    throw new BaseError('A signed-in user account is required', 'VoiceEnrollmentError', 401);
  }

  const permissions = {
    allowVoiceVerification: parseConsentBoolean(values.allowVoiceVerification, 'allowVoiceVerification'),
    allowAiTraining: parseConsentBoolean(values.allowAiTraining, 'allowAiTraining'),
    allowCommercialUse: parseConsentBoolean(values.allowCommercialUse, 'allowCommercialUse'),
  };
  let expiresAt = null;
  if (values.expiresAt !== undefined && values.expiresAt !== '') {
    expiresAt = new Date(values.expiresAt);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new BaseError('expiresAt must be a future date', 'VoiceEnrollmentError', 400);
    }
  }

  const embeddingResult = await createVoiceEmbedding(
    values.audioBuffer,
    values.filename,
    { allowFallback: false }
  );
  const embedding = embeddingResult.embedding;
  if (
    embeddingResult.isFallback
    || !Array.isArray(embedding)
    || embedding.length !== 192
    || !embedding.every(value => Number.isFinite(value))
  ) {
    throw new BaseError(
      'Voice embedding service returned an invalid embedding',
      'VoiceEnrollmentError',
      502
    );
  }

  const transaction = await sequelize.transaction();
  try {
    const [subject] = await IdentitySubject.findOrCreate({
      where: { userId: actor.id },
      defaults: {
        userId: actor.id,
        externalRef: `user-${actor.id}`,
      },
      transaction,
    });

    // await sequelize.query(
    //   'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:embedding AS vector), "updatedAt" = :updatedAt WHERE "id" = :subjectId',
    //   {
    //     replacements: {
    //       embedding: `[${embedding.join(',')}]`,
    //       updatedAt: new Date(),
    //       subjectId: subject.id,
    //     },
    //     transaction,
    //   }
    // );


    const capturedAt = new Date();

await sequelize.query(
  'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:embedding AS vector), "dataCapturedAt" = :capturedAt, "updatedAt" = :updatedAt WHERE "id" = :subjectId',
  {
    replacements: {
      embedding: `[${embedding.join(',')}]`,
      capturedAt,
      updatedAt: capturedAt,
      subjectId: subject.id,
    },
    transaction,
  }
);


    const record = await grantConsent(
      {
        subjectId: subject.id,
        ...permissions,
        expiresAt,
      },
      actor,
      { transaction }
    );

    await transaction.commit();
    return { subjectId: subject.id, record, model: embeddingResult.model };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

/**
 * Update the permission flags on an existing consent record.
 * Re-signs the consent JWT to reflect the new permissions.
 */
async function updateConsent(id, values, actor = {}) {
  const record = await ConsentRecord.findByPk(id);
  if (!record) return null;

  const updatedPermissions = {
    allowVoiceVerification:
      values.allowVoiceVerification !== undefined
        ? values.allowVoiceVerification
        : record.allowVoiceVerification,
    allowAiTraining:
      values.allowAiTraining !== undefined
        ? values.allowAiTraining
        : record.allowAiTraining,
    allowCommercialUse:
      values.allowCommercialUse !== undefined
        ? values.allowCommercialUse
        : record.allowCommercialUse,
  };

  const requestingAppId = values.requestingAppId || record.requestingAppId;
  const scope = values.scope || [
    updatedPermissions.allowVoiceVerification ? 'voice_clone:verify' : null,
    updatedPermissions.allowAiTraining ? 'ai_training:gate' : null,
    updatedPermissions.allowCommercialUse ? 'commercial:license' : null,
  ].filter(Boolean).join(',') || 'voice_clone';

  const { token, jti } = signConsentToken({
    subjectId: record.subjectId,
    requestingAppId,
    scope,
    ...updatedPermissions,
    expiresAt: record.expiresAt,
  });

  await record.update(
    { ...updatedPermissions, jwtToken: token, jwtJti: jti },
    actorOptions(actor)
  );

  await createAuditLog({
    action: 'consent.updated',
    entityType: 'ConsentRecord',
    entityId: record.id,
    actorType: actor.type || 'system',
    actorId: actor.id || null,
    details: { updatedFields: updatedPermissions, jwtJti: jti },
  });

  return record;
}

/**
 * Revoke an existing consent record.
 * Sets status to 'revoked' and records the revocation timestamp.
 */
async function revokeConsent(id, actor = {}) {
  const record = await ConsentRecord.findByPk(id);
  if (!record) return null;

  await record.update(
    { status: 'revoked', revokedAt: new Date() },
    actorOptions(actor)
  );

  await createAuditLog({
    action: 'consent.revoked',
    entityType: 'ConsentRecord',
    entityId: record.id,
    actorType: actor.type || 'system',
    actorId: actor.id || null,
    details: { status: record.status, revokedAt: record.revokedAt },
  });

  return record;
}

/**
 * Build Sequelize options that carry actor metadata into model hooks
 * (used by logDataAccess for the DataAccessLog).
 */
function actorOptions(actor = {}) {
  return {
    actorType: actor.type || null,
    actorId: actor.id || null,
    clientAppId: actor.type === 'client_app' ? actor.id : null,
  };
}

module.exports = {
  grantConsent,
  createConsent: grantConsent,
  getConsent,
  getConsentForUser,
  enrollVoiceConsent,
  updateConsent,
  revokeConsent,
};
