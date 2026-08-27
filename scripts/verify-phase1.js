const assert = require('assert/strict');
const db = require('../database/models');
const { hash } = require('../utils/password');
const { createConsent, revokeConsent } = require('../services/consentService');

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
  console.log('Phase 1 verification passed');
}

verify().catch((error) => {
  console.error('Phase 1 verification failed:', error.message);
  process.exitCode = 1;
}).finally(() => db.sequelize.close());