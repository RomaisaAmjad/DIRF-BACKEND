'use strict';

const crypto = require('crypto');
const request = require('supertest');

jest.mock('../services/voice-embedding-client.service', () => ({
  createVoiceEmbedding: jest.fn(),
}));

const app = require('../app');
const db = require('../database/models');
const { signLoginToken } = require('../utils/auth-jwt.util');
const { hashPassword } = require('../utils/hash-password.util');
const { computeEntryHash, verifyChain } = require('../utils/hash-chain.util');

jest.setTimeout(45000);

describe('Module 6: Deletion Request End-to-End Integration (Real Database)', () => {
  const createdUserIds = [];
  const createdSubjectIds = [];
  const createdClientAppIds = [];
  const createdExfiltrationIds = [];

  async function ensureDeletionTableExists() {
    const [rows] = await db.sequelize.query(
      'SELECT to_regclass(\'public."DeletionRequests"\') AS tbl'
    );
    if (!rows[0] || !rows[0].tbl) {
      throw new Error(
        'DeletionRequests table does not exist yet — run migration 20261206120000-create-deletion-requests.js first.'
      );
    }
  }

  async function createDisposableUser(suffix, fullName = 'Disposable Deletion User') {
    const email = `mod6-del-${suffix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.test`;
    const user = await db.User.create({
      fullName,
      email,
      passwordHash: 'DisposableSecretPass123!',
      role: 'identity_subject',
      isActive: true,
    });
    createdUserIds.push(user.id);

    const subject = await db.IdentitySubject.create({
      userId: user.id,
      externalRef: `mod6-del-ext-${user.id}`,
      displayName: fullName,
      dataCapturedAt: new Date('2026-11-01T10:00:00.000Z'),
    });
    createdSubjectIds.push(subject.id);

    const token = signLoginToken(user);
    return { user, subject, token, email, fullName };
  }

  beforeAll(async () => {
    await ensureDeletionTableExists();
  }, 30000);

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      const [tblRows] = await db.sequelize.query(
        'SELECT to_regclass(\'public."DeletionRequests"\') AS tbl'
      );
      const hasDeletionTable = Boolean(tblRows[0] && tblRows[0].tbl);

      if (createdExfiltrationIds.length > 0) {
        await db.sequelize.query(
          'DELETE FROM "ExfiltrationIncidents" WHERE "id" IN (:ids)',
          { replacements: { ids: createdExfiltrationIds } }
        );
      }

      for (const subjectId of createdSubjectIds) {
        if (hasDeletionTable) {
          await db.DeletionRequest.destroy({ where: { subjectId } });
        }
        await db.DriftHistory.destroy({ where: { subjectId } });
        await db.BehavioralSnapshot.destroy({ where: { subjectId } });
        await db.TextStyleProfile.destroy({ where: { subjectId } });
        await db.TransparencyFeed.destroy({ where: { subjectId } });
        await db.SourceOwnershipTag.destroy({ where: { subjectId } });
        await db.AssetRightsPolicy.destroy({ where: { subjectId } });
        await db.ConsentRecord.destroy({ where: { subjectId } });
        await db.RoyaltyRecord.destroy({ where: { subjectId } });
        await db.IdentitySubject.destroy({ where: { id: subjectId } });
      }
      if (createdUserIds.length > 0) {
        await db.Alert.destroy({ where: { user_id: createdUserIds } });
        await db.User.destroy({ where: { id: createdUserIds } });
      }
      if (createdClientAppIds.length > 0) {
        await db.ClientApplication.destroy({ where: { id: createdClientAppIds } });
      }
    } catch (error) {
      console.error('Module 6 deletion test cleanup error:', error.message);
    } finally {
      await db.sequelize.close();
    }
  }, 30000);

  it('enforces auth (401/403), validation (400), conflict (409), and ownership isolation (404)', async () => {
    expect((await request(app).post('/api/user-memory/me/deletion-requests').send({
      confirm: true,
      confirmationPhrase: 'DELETE MY DATA',
    })).status).toBe(401);

    const rawSecret = 'mod6-del-app-secret';
    const clientApp = await db.ClientApplication.create({
      appKey: `mod6-del-app-${Date.now()}`,
      name: 'Mod 6 Del Test App',
      apiKey: `mod6-del-key-${Date.now()}`,
      apiSecretHash: await hashPassword(rawSecret),
      isActive: true,
    }, { hooks: false });
    createdClientAppIds.push(clientApp.id);

    expect((await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .set({ 'x-api-key': clientApp.apiKey, 'x-api-secret': rawSecret })
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA' })).status).toBe(403);

    const userA = await createDisposableUser('isoA', 'Alice Del Iso');
    const userB = await createDisposableUser('isoB', 'Bob Del Iso');

    expect((await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirm: false, confirmationPhrase: 'DELETE MY DATA' })).status).toBe(400);

    expect((await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirm: true, confirmationPhrase: 'WRONG' })).status).toBe(400);

    const reqB = await db.DeletionRequest.create({
      subjectId: userB.subject.id,
      userId: userB.user.id,
      status: 'pending',
      requestedAt: new Date(),
    });

    // User A cannot see User B's deletion request
    const getBAsA = await request(app)
      .get(`/api/user-memory/me/deletion-requests/${reqB.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(getBAsA.status).toBe(404);

    // User B gets 409 Conflict when attempting a second request while one is pending
    const conflictRes = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA' });
    expect(conflictRes.status).toBe(409);
  });

  it('executes complete FK-safe deletion, retains royalties/exfiltration/audit certificate, redacts DataAccessLogs, and rejects old JWT afterwards', async () => {
    const target = await createDisposableUser('full', 'Full Deletion Subject');
    const vec = Array.from({ length: 192 }, (_, idx) => (idx === 0 ? 1 : 0));

    await db.sequelize.query(
      'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:emb AS vector) WHERE "id" = :id',
      { replacements: { emb: `[${vec.join(',')}]`, id: target.subject.id } }
    );

    await db.TextStyleProfile.create({
      subjectId: target.subject.id,
      profile: { avgSentenceLength: 11.4 },
      sampleText: 'CONFIDENTIAL_SAMPLE_TO_DELETE',
    });

    const snap = await db.BehavioralSnapshot.create({
      subjectId: target.subject.id,
      requestId: crypto.randomUUID(),
      similarity: 0.91,
      decision: 'ALLOW',
      modelName: 'speechbrain/spkrec-ecapa-voxceleb',
      modelVersion: 'v1',
      capturedAt: new Date('2026-11-05T10:00:00.000Z'),
    });
    await db.DriftHistory.create({
      subjectId: target.subject.id,
      snapshotId: snap.id,
      driftScore: null,
      driftLevel: 'baseline',
      rollingBaseline: null,
      windowSize: 0,
      computedAt: new Date('2026-11-05T10:00:01.000Z'),
    });

    await db.Alert.create({
      user_id: target.user.id,
      decision: 'DENY',
      severity: 'CRITICAL',
      message: 'Disposable alert to delete',
      is_read: false,
    });
    await db.TransparencyFeed.create({
      subjectId: target.subject.id,
      sourceModule: 'clone_detection',
      action: 'voice_verification',
      decision: 'ALLOW',
      occurredAt: new Date(),
    });

    const exfilId = crypto.randomUUID();
    createdExfiltrationIds.push(exfilId);
    await db.sequelize.query(
      `INSERT INTO "ExfiltrationIncidents" ("id", "actorId", "actorType", "ruleTriggered", "requestCount", "threshold", "windowSeconds", "severity", "status", "actionTaken", "evidence", "createdAt", "updatedAt")
       VALUES (:id, :actorId, 'identity_subject', 'test_rule', 20, 15, 60, 'HIGH', 'detected', 'logged', '{}'::jsonb, NOW(), NOW())`,
      { replacements: { id: exfilId, actorId: target.user.id } }
    );

    await db.SourceOwnershipTag.create({
      subjectId: target.subject.id,
      ownerId: target.user.id,
      ownerDisplayName: 'Full Deletion Subject',
      ownerOrg: 'Target Org',
      sourceType: 'original_capture',
      contentHash: 'c'.repeat(64),
      capturedAt: new Date('2026-11-01T10:00:00.000Z'),
      status: 'active',
    });

    await db.AssetRightsPolicy.create({
      subjectId: target.subject.id,
      allowResale: true,
      allowTransfer: true,
      royaltyRequired: true,
      status: 'active',
      notes: 'Sensitive negotiation note',
      metadata: { tier: 'gold' },
    });
    await db.sequelize.query(
      'UPDATE "AssetRightsPolicies" SET "allowCommercialUse" = true WHERE "subjectId" = :subjectId',
      { replacements: { subjectId: target.subject.id } }
    );

    const secretConsentJwt = 'consent-jwt-token-must-redact-9911';
    const secretConsentJti = `consent-jti-must-redact-${Date.now()}`;
    const consent = await db.ConsentRecord.create({
      subjectId: target.subject.id,
      allowVoiceVerification: true,
      allowAiTraining: true,
      allowCommercialUse: true,
      status: 'granted',
      grantedAt: new Date('2026-11-01T10:00:00.000Z'),
      expiresAt: new Date('2028-11-01T10:00:00.000Z'),
      jwtJti: secretConsentJti,
      jwtToken: secretConsentJwt,
    });

    const royalty = await db.RoyaltyRecord.create({
      subjectId: target.subject.id,
      amount: 12.50,
      currency: 'USD',
      status: 'pending',
      usageType: 'voice_commercial_synthesis',
      rateFormula: 'standard_commercial_rate',
    });

    const response = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .set('Authorization', `Bearer ${target.token}`)
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA', reason: 'GDPR exercise' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('completed');
    expect(response.body.summary.retained.royaltyRecords).toBe(1);
    expect(response.body.summary.auditCertificate).toMatchObject({
      action: 'user_memory.deletion_completed',
      entityType: 'DeletionRequest',
      entityId: response.body.id,
    });

    // Verify all tables in matrix
    expect(await db.TextStyleProfile.count({ where: { subjectId: target.subject.id } })).toBe(0);
    expect(await db.DriftHistory.count({ where: { subjectId: target.subject.id } })).toBe(0);
    expect(await db.BehavioralSnapshot.count({ where: { subjectId: target.subject.id } })).toBe(0);
    expect(await db.Alert.count({ where: { user_id: target.user.id } })).toBe(0);
    expect(await db.TransparencyFeed.count({ where: { subjectId: target.subject.id } })).toBe(0);

    const [exfilRows] = await db.sequelize.query(
      'SELECT "id" FROM "ExfiltrationIncidents" WHERE "id" = :id',
      { replacements: { id: exfilId } }
    );
    expect(exfilRows).toHaveLength(1);

    const tag = await db.SourceOwnershipTag.findOne({ where: { subjectId: target.subject.id } });
    expect(tag.ownerDisplayName).toBe('Deleted User');
    expect(tag.ownerOrg).toBeNull();
    expect(tag.status).toBe('redacted');
    expect(tag.redactedFields).toEqual(['ownerDisplayName', 'ownerOrg', 'capturedAt']);

    const [policyRows] = await db.sequelize.query(
      'SELECT "status", "revokedAt", "allowResale", "allowTransfer", "allowCommercialUse", "notes", "metadata" FROM "AssetRightsPolicies" WHERE "subjectId" = :subjectId',
      { replacements: { subjectId: target.subject.id } }
    );
    expect(policyRows[0]).toMatchObject({
      status: 'revoked',
      allowResale: false,
      allowTransfer: false,
      allowCommercialUse: false,
      notes: null,
      metadata: {},
    });
    expect(policyRows[0].revokedAt).not.toBeNull();

    const scrubbedConsent = await db.ConsentRecord.findByPk(consent.id);
    expect(scrubbedConsent.status).toBe('revoked');
    expect(scrubbedConsent.allowVoiceVerification).toBe(false);
    expect(scrubbedConsent.allowAiTraining).toBe(false);
    expect(scrubbedConsent.allowCommercialUse).toBe(false);
    expect(scrubbedConsent.jwtToken).toBeNull();
    expect(scrubbedConsent.jwtJti).toBeNull();
    expect(scrubbedConsent.metadata).toEqual({});

    const dalLogs = await db.DataAccessLog.findAll({
      where: { tableName: 'ConsentRecords', recordId: consent.id },
    });
    expect(dalLogs.length).toBeGreaterThan(0);
    for (const dal of dalLogs) {
      if (dal.newData && 'jwtToken' in dal.newData) {
        expect(dal.newData.jwtToken).toBe('[REDACTED]');
        expect(dal.newData.jwtJti).toBe('[REDACTED]');
      }
      expect(JSON.stringify(dal.toJSON())).not.toContain(secretConsentJwt);
      expect(JSON.stringify(dal.toJSON())).not.toContain(secretConsentJti);
    }

    const sanitizedDeletionDal = await db.DataAccessLog.findOne({
      where: { tableName: 'UserMemory', recordId: target.subject.id, operation: 'DELETE' },
    });
    expect(sanitizedDeletionDal).not.toBeNull();
    expect(sanitizedDeletionDal.oldData).toBeNull();
    expect(sanitizedDeletionDal.newData).toMatchObject({
      deletionRequestId: response.body.id,
      status: 'completed',
    });

    const retainedRoyalty = await db.RoyaltyRecord.findByPk(royalty.id);
    expect(retainedRoyalty).not.toBeNull();
    expect(Number(retainedRoyalty.amount)).toBe(12.5);
    expect(retainedRoyalty.status).toBe('pending');

    const [subjectRows] = await db.sequelize.query(
      'SELECT "displayName", "externalRef", "dataCapturedAt", ("voiceEmbedding" IS NULL) AS "voiceCleared" FROM "IdentitySubjects" WHERE "id" = :id',
      { replacements: { id: target.subject.id } }
    );
    expect(subjectRows[0]).toEqual({
      displayName: 'Deleted Subject',
      externalRef: `deleted:${target.subject.id}`,
      dataCapturedAt: null,
      voiceCleared: true,
    });

    const scrubbedUser = await db.User.findByPk(target.user.id);
    expect(scrubbedUser.isActive).toBe(false);
    expect(scrubbedUser.fullName).toBeNull();
    expect(scrubbedUser.email).toBe(`deleted+${target.user.id}@redacted.invalid`);
    expect(scrubbedUser.lastLoginAt).toBeNull();

    // Old JWT is rejected immediately
    const postDeleteRes = await request(app)
      .get('/api/user-memory/me')
      .set('Authorization', `Bearer ${target.token}`);
    expect(postDeleteRes.status).toBe(401);

    // AuditLog deletion certificate contains no PII and valid hash chain link
    const auditCert = await db.AuditLog.findByPk(response.body.summary.auditCertificate.auditLogId);
    expect(auditCert.action).toBe('user_memory.deletion_completed');
    expect(JSON.stringify(auditCert.details)).not.toContain(target.email);
    expect(JSON.stringify(auditCert.details)).not.toContain(target.fullName);
    expect(auditCert.hash).toBe(computeEntryHash({
      action: auditCert.action,
      entityType: auditCert.entityType,
      entityId: auditCert.entityId,
      actorType: auditCert.actorType,
      actorId: auditCert.actorId,
      details: auditCert.details,
      previousHash: auditCert.previousHash,
    }));
  });

  it('rolls back all changes and marks DeletionRequest as failed if a mid-transaction error occurs', async () => {
    const rollbackUser = await createDisposableUser('rollback', 'Rollback User');
    await db.TextStyleProfile.create({
      subjectId: rollbackUser.subject.id,
      profile: { avgSentenceLength: 9.1 },
      sampleText: 'Keep me intact on rollback',
    });

    jest.spyOn(db.IdentitySubject, 'update').mockRejectedValueOnce(new Error('Forced mid-tx failure'));

    const res = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .set('Authorization', `Bearer ${rollbackUser.token}`)
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA' });

    expect(res.status).toBe(500);

    const failedReq = await db.DeletionRequest.findOne({
      where: { subjectId: rollbackUser.subject.id },
      order: [['requestedAt', 'DESC']],
    });
    expect(failedReq.status).toBe('failed');
    expect(failedReq.failureReason).toContain('Forced mid-tx failure');

    // TextStyleProfile & User remain untouched because transaction rolled back
    expect(await db.TextStyleProfile.count({ where: { subjectId: rollbackUser.subject.id } })).toBe(1);
    const activeUser = await db.User.findByPk(rollbackUser.user.id);
    expect(activeUser.isActive).toBe(true);
    expect(activeUser.email).toBe(rollbackUser.email);

    // Overview & GET /deletion-requests/:id work and surface the failed status
    const getStatusRes = await request(app)
      .get(`/api/user-memory/me/deletion-requests/${failedReq.id}`)
      .set('Authorization', `Bearer ${rollbackUser.token}`);
    expect(getStatusRes.status).toBe(200);
    expect(getStatusRes.body.status).toBe('failed');

    const overviewRes = await request(app)
      .get('/api/user-memory/me')
      .set('Authorization', `Bearer ${rollbackUser.token}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.latestDeletionRequest.id).toBe(failedReq.id);
    expect(overviewRes.body.latestDeletionRequest.status).toBe('failed');
  });
});
