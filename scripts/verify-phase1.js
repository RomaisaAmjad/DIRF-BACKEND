const assert = require('assert/strict');
const db = require('../database/models');
const { hashPassword } = require('../utils/hash-password.util');
const { createConsent, revokeConsent } = require('../services/user-consent.service');
const { verifyConsentToken } = require('../utils/consent-jwt.util');

async function verify() {
  const { User, ClientApplication, IdentitySubject, ConsentRecord, AuditLog, DataAccessLog } = db;
  const secret = 'verification-secret';
  const user = await User.create({ email: `verify-${Date.now()}@example.test`, passwordHash: 'verification-password' });
  const application = await ClientApplication.create({
    appKey: `verify-${Date.now()}`, name: 'Verification App', apiKey: `key-${Date.now()}`,
    apiSecretHash: secret,
  });
  const subject = await IdentitySubject.create({ externalRef: `external-${Date.now()}`, userId: user.id });
  const actor = { type: 'client_app', id: application.id };
  const consent = await createConsent({ subjectId: subject.id, requestingAppId: application.id, scope: 'voice_clone' }, actor);
  assert.ok(consent.jwtToken, 'expected a signed JWT to be stored on the consent record');
  assert.ok(consent.jwtJti, 'expected a jti to be stored on the consent record');
  const decoded = verifyConsentToken(consent.jwtToken);
  assert.equal(decoded.jti, consent.jwtJti, 'jti inside the JWT must match the jti stored on the record');
  assert.equal(decoded.sub, subject.id);
  assert.equal(decoded.app, application.id);
  assert.equal(decoded.scope, 'voice_clone');
  await revokeConsent(consent.id, actor);

  const auditLogs = await AuditLog.findAll({ where: { entityId: consent.id }, order: [['id', 'ASC']] });
  assert.equal(auditLogs.length, 2);
  assert.equal(auditLogs[1].previousHash, auditLogs[0].hash);
  assert.equal(auditLogs[0].hash.length, 64);
  assert.equal(auditLogs[1].hash.length, 64);
  await assert.rejects(() => auditLogs[0].update({ action: 'tampered' }), /append-only/);

  const accessLogs = await DataAccessLog.findAll({ where: { recordId: consent.id }, order: [['createdAt', 'ASC']] });
  assert.equal(accessLogs.length, 2);
  assert.deepEqual(accessLogs.map((entry) => [entry.operation, entry.actorType, entry.actorId]), [
    ['INSERT', 'client_app', application.id], ['UPDATE', 'client_app', application.id],
  ]);
  console.log('Phase 1 verification passed (including JWT consent signing)');
}

verify().catch((error) => {
  console.error('Phase 1 verification failed:', error.message);
  process.exitCode = 1;
}).finally(() => db.sequelize.close());