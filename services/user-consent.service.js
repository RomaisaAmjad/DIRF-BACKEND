const { ConsentRecord } = require('../database/models');
const { createAuditLog } = require('./audit-log.service');
const { signConsentToken } = require('../utils/consent-jwt.util');

/**
 * Grant (create) a new consent record for a subject.
 * Sets status to 'granted' and signs a consent JWT.
 */
async function grantConsent(values, actor = {}) {
  const requestingAppId = values.requestingAppId || (actor && actor.type === 'client_app' ? actor.id : null);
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
    actorOptions(actor)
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
  });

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
  updateConsent,
  revokeConsent,
};
