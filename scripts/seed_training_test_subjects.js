const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const db = require('../database/models');
const { signConsentToken } = require('../utils/consent-jwt.util');
const { evaluateTrainingAuthorization } = require('../utils/training-authorization.util');

async function seed() {
  await db.sequelize.authenticate();
  console.log('DB connected');

  // Find a valid ClientApplication to use as requestingAppId
  const clientApp = await db.ClientApplication.findOne();
  if (!clientApp) {
    console.error('No ClientApplication found in database. Cannot create consent records.');
    process.exit(1);
  }
  console.log(`Using ClientApplication: ${clientApp.id} (${clientApp.appName})`);

  // Clean up the orphaned subject from the failed first run (no consent record)
  const orphan = await db.IdentitySubject.findOne({
    where: { externalRef: { [db.Sequelize.Op.like]: 'test-m7-authorized-%' } },
  });
  if (orphan) {
    const orphanConsent = await db.ConsentRecord.findOne({ where: { subjectId: orphan.id } });
    if (!orphanConsent) {
      await orphan.destroy();
      console.log(`Cleaned up orphaned subject ${orphan.id}`);
    }
  }

  const now = new Date();
  const appId = clientApp.id;

  // ───────────────── 1. AUTHORIZED (all checks pass) ─────────────────
  const subj1 = await db.IdentitySubject.create({
    externalRef: `test-m7-authorized-${Date.now()}`,
    displayName: '[TEST] M7 Authorized Subject',
    dataCapturedAt: now,
  });
  const { token: t1, jti: j1 } = signConsentToken({
    subjectId: subj1.id,
    allowVoiceVerification: true,
    allowAiTraining: true,
    allowCommercialUse: true,
  });
  await db.ConsentRecord.create({
    subjectId: subj1.id,
    requestingAppId: appId,
    status: 'granted',
    allowVoiceVerification: true,
    allowAiTraining: true,
    allowCommercialUse: true,
    grantedAt: now,
    expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
    jwtToken: t1,
    jwtJti: j1,
  });
  console.log(`✅ AUTHORIZED subject: ${subj1.id}`);

  // ───────────────── 2. CONSENT_MISSING (no consent record) ─────────────────
  const subj2 = await db.IdentitySubject.create({
    externalRef: `test-m7-no-consent-${Date.now()}`,
    displayName: '[TEST] M7 No Consent Subject',
    dataCapturedAt: now,
  });
  console.log(`✅ CONSENT_MISSING subject: ${subj2.id}`);

  // ───────────────── 3. CONSENT_NOT_GRANTED / REVOKED ─────────────────
  const subj3 = await db.IdentitySubject.create({
    externalRef: `test-m7-revoked-${Date.now()}`,
    displayName: '[TEST] M7 Revoked Consent Subject',
    dataCapturedAt: now,
  });
  const { token: t3, jti: j3 } = signConsentToken({
    subjectId: subj3.id,
    allowAiTraining: true,
  });
  await db.ConsentRecord.create({
    subjectId: subj3.id,
    requestingAppId: appId,
    status: 'revoked',
    allowVoiceVerification: false,
    allowAiTraining: true,
    allowCommercialUse: false,
    grantedAt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
    revokedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
    jwtToken: t3,
    jwtJti: j3,
  });
  console.log(`✅ CONSENT_NOT_GRANTED (revoked) subject: ${subj3.id}`);

  // ───────────────── 4. CONSENT_EXPIRED ─────────────────
  const subj4 = await db.IdentitySubject.create({
    externalRef: `test-m7-expired-${Date.now()}`,
    displayName: '[TEST] M7 Expired Consent Subject',
    dataCapturedAt: now,
  });
  const { token: t4, jti: j4 } = signConsentToken({
    subjectId: subj4.id,
    allowAiTraining: true,
  });
  await db.ConsentRecord.create({
    subjectId: subj4.id,
    requestingAppId: appId,
    status: 'granted',
    allowVoiceVerification: true,
    allowAiTraining: true,
    allowCommercialUse: false,
    grantedAt: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000),
    expiresAt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
    jwtToken: t4,
    jwtJti: j4,
  });
  console.log(`✅ CONSENT_EXPIRED subject: ${subj4.id}`);

  // ───────────────── 5. DATA_STALE (consent valid but data > 90 days old) ─────────────────
  const subj5 = await db.IdentitySubject.create({
    externalRef: `test-m7-stale-data-${Date.now()}`,
    displayName: '[TEST] M7 Stale Data Subject',
    dataCapturedAt: new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000),
  });
  const { token: t5, jti: j5 } = signConsentToken({
    subjectId: subj5.id,
    allowAiTraining: true,
  });
  await db.ConsentRecord.create({
    subjectId: subj5.id,
    requestingAppId: appId,
    status: 'granted',
    allowVoiceVerification: true,
    allowAiTraining: true,
    allowCommercialUse: true,
    grantedAt: now,
    expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
    jwtToken: t5,
    jwtJti: j5,
  });
  console.log(`✅ DATA_STALE subject: ${subj5.id}`);

  // ───────────────── Verify all 5 ─────────────────
  console.log('\n========== VERIFICATION ==========');
  for (const subj of [subj1, subj2, subj3, subj4, subj5]) {
    const consent = await db.ConsentRecord.findOne({
      where: { subjectId: subj.id },
      order: [['createdAt', 'DESC']],
    });
    const result = evaluateTrainingAuthorization(consent, subj);
    const verdict = result.allowed ? '✅ AUTHORIZED' : `❌ ${result.reason}`;
    console.log(`${subj.displayName}`);
    console.log(`  UUID: ${subj.id}`);
    console.log(`  Gate: ${verdict}`);
    console.log('');
  }

  process.exit(0);
}

seed().catch(err => {
  console.error('Seed failed:', err.message || err);
  process.exit(1);
});
