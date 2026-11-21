const assert = require('assert/strict');
const db = require('../database/models');
const { createConsent, revokeConsent } = require('../services/user-consent.service');
const { verifyConsentToken } = require('../utils/consent-jwt.util');
const { verifyChain } = require('../utils/hash-chain.util');

async function verify() {
  const { User, ClientApplication, IdentitySubject, ConsentRecord, AuditLog, DataAccessLog } = db;
  const timestamp = Date.now();
  const secret = 'verification-secret';

  const user = await User.create({
    email: `verify-${timestamp}@example.test`,
    passwordHash: 'verification-password',
  });

  const application = await ClientApplication.create({
    appKey: `verify-${timestamp}`,
    name: 'Verification App',
    apiKey: `key-${timestamp}`,
    apiSecretHash: secret,
  });

  const subject = await IdentitySubject.create({
    externalRef: `external-${timestamp}`,
    userId: user.id,
  });

  const actor = { type: 'client_app', id: application.id };

  console.log('Step 1: Creating consent record with signed JWT...');
  const consent = await createConsent(
    { subjectId: subject.id, requestingAppId: application.id, scope: 'voice_clone' },
    actor
  );

  assert.ok(consent.jwtToken, 'expected a signed JWT to be stored on the consent record');
  assert.ok(consent.jwtJti, 'expected a jti to be stored on the consent record');

  const decoded = verifyConsentToken(consent.jwtToken);
  assert.equal(decoded.jti, consent.jwtJti, 'jti inside the JWT must match the jti stored on the record');
  assert.equal(decoded.sub, subject.id);
  assert.equal(decoded.app, application.id);
  assert.equal(decoded.scope, 'voice_clone');
  console.log('✔ Consent record and JWT claims verified.');

  console.log('Step 2: Revoking consent...');
  await revokeConsent(consent.id, actor);
  console.log('✔ Consent revoked successfully.');

  console.log('Step 3: Verifying Module 3 Audit Logs (tamper-evident hash chain)...');
  const auditLogs = await AuditLog.findAll({ where: { entityId: consent.id }, order: [['id', 'ASC']] });
  assert.equal(auditLogs.length, 2, 'expected exactly 2 audit log entries (grant & revoke)');
  assert.equal(auditLogs[1].previousHash, auditLogs[0].hash, 'second log previousHash must match first log hash');
  assert.equal(auditLogs[0].hash.length, 64, 'hash must be 64-char sha256 hex');
  assert.equal(auditLogs[1].hash.length, 64, 'hash must be 64-char sha256 hex');

  const chainCheck = verifyChain(auditLogs);
  assert.ok(chainCheck.valid, 'verifyChain must validate entire hash chain');

  // Verify append-only enforcement (modifying log must reject)
  await assert.rejects(
    () => auditLogs[0].update({ action: 'tampered' }),
    /append-only/,
    'audit log update must be blocked by append-only hook'
  );
  console.log('✔ Audit log hash chain and append-only enforcement verified.');

  console.log('Step 4: Verifying Module 14 Data Access Logs...');
  const accessLogs = await DataAccessLog.findAll({ where: { recordId: consent.id }, order: [['createdAt', 'ASC']] });
  assert.equal(accessLogs.length, 2, 'expected 2 data access logs (INSERT & UPDATE)');
  assert.deepEqual(
    accessLogs.map((entry) => [entry.operation, entry.actorType, entry.actorId]),
    [
      ['INSERT', 'client_app', application.id],
      ['UPDATE', 'client_app', application.id],
    ]
  );
  console.log('✔ Data access and mutation log verified.');

  // Clean up in reverse dependency order
  console.log('Step 5: Cleaning up test artifacts...');
  await DataAccessLog.destroy({ where: { recordId: consent.id } });
  // Cannot delete AuditLog via ORM because of append-only hook, but that is intended by design!
  await ConsentRecord.destroy({ where: { id: consent.id } });
  await IdentitySubject.destroy({ where: { id: subject.id } });
  await ClientApplication.destroy({ where: { id: application.id } });
  await User.destroy({ where: { id: user.id } });

  console.log('\n======================================================');
  console.log('🎉 ALL PHASE 1 CHECKS PASSED SUCCESSFULLY!');
  console.log('   - Module 1 (Consent Gateway & JWT Signing): OK');
  console.log('   - Module 3 (Tamper-Evident SHA-256 Audit Log): OK');
  console.log('   - Module 14 (Data Access & Mutation Log): OK');
  console.log('======================================================');
}

verify()
  .catch((error) => {
    console.error('\n❌ Phase 1 verification failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());
