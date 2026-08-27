const { ConsentRecord } = require('../database/models');
const { createAuditLog } = require('./audit-log.service');
const { signConsentToken } = require('../utils/consent-jwt.util');

async function createConsent(values, actor) {
  const { token, jti } = signConsentToken({
    subjectId: values.subjectId,
    requestingAppId: values.requestingAppId,
    scope: values.scope,
    expiresAt: values.expiresAt,
  });
  const record = await ConsentRecord.create(
    { ...values, jwtToken: token, jwtJti: jti },
    actorOptions(actor)
  );
  await createAuditLog({
    action: 'consent.created', entityType: 'ConsentRecord', entityId: record.id,
    actorType: actor.type, actorId: actor.id, details: { status: record.status, scope: record.scope },
  });
  return record;
}

async function revokeConsent(id, actor) {
  const record = await ConsentRecord.findByPk(id);
  if (!record) return null;
  await record.update({ status: 'revoked', revokedAt: new Date() }, actorOptions(actor));
  await createAuditLog({
    action: 'consent.revoked', entityType: 'ConsentRecord', entityId: record.id,
    actorType: actor.type, actorId: actor.id, details: { status: record.status },
  });
  return record;
}

function actorOptions(actor) {
  return { actorType: actor.type, actorId: actor.id, clientAppId: actor.type === 'client_app' ? actor.id : null };
}

module.exports = { createConsent, revokeConsent };