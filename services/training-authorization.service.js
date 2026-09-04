const { ConsentRecord, IdentitySubject, DataAccessLog } = require('../database/models');
const { getConsent } = require('./user-consent.service');
const { createAuditLog } = require('./audit-log.service');
const { evaluateTrainingAuthorization } = require('../utils/training-authorization.util');
const { TrainingNotAuthorizedError } = require('../errors/error-classes.error');

/**
 * Authorize AI training on a subject's data.
 * Wraps Module 1's consent lookup, then applies freshness/staleness checks.
 */
async function authorizeTraining(subjectId, clientAppId) {
  const [grantedConsent, identitySubject] = await Promise.all([
    getConsent(subjectId),
    IdentitySubject.findByPk(subjectId),
  ]);

  let consentRecord = grantedConsent;
  if (!consentRecord) {
    consentRecord = await ConsentRecord.findOne({
      where: { subjectId },
      order: [['createdAt', 'DESC']],
    });
  }

  const result = evaluateTrainingAuthorization(consentRecord, identitySubject);

  await createAuditLog({
    action: result.allowed ? 'training.authorized' : 'training.denied',
    entityType: 'ConsentRecord',
    entityId: consentRecord?.id ?? null,
    actorType: 'client_app',
    actorId: clientAppId,
    details: { subjectId, reason: result.reason },
  });

  if (!result.allowed) {
    throw new TrainingNotAuthorizedError(result.reason);
  }

  await DataAccessLog.create({
    tableName: 'ConsentRecords',
    recordId: consentRecord.id,
    operation: 'SELECT',
    actorType: 'client_app',
    actorId: clientAppId,
    clientAppId,
    newData: { accessType: 'ai_training' },
  });

  return consentRecord;
}

module.exports = { authorizeTraining };
