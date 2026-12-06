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
const {
  buildUserMemoryExport,
  EXPORT_VERSION,
  SCHEMA_VERSION,
  EXPORT_BEHAVIORAL_LIMIT,
} = require('../services/user-memory.service');

jest.setTimeout(30000);

describe('Module 6: User Memory Export (GET /api/user-memory/me/export)', () => {
  const createdUserIds = [];
  const createdSubjectIds = [];
  const createdClientAppIds = [];

  async function createTestIdentityUser({
    suffix,
    role = 'identity_subject',
    withSubject = true,
    fullName = 'Export Test User',
  }) {
    const email = `mod6-export-${suffix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.test`;
    const user = await db.User.create({
      fullName,
      email,
      passwordHash: 'SuperSecretExportPassword123!',
      role,
      isActive: true,
    });
    createdUserIds.push(user.id);

    let subject = null;
    if (withSubject) {
      subject = await db.IdentitySubject.create({
        userId: user.id,
        externalRef: `mod6-exp-ext-${user.id}`,
        displayName: fullName,
      });
      createdSubjectIds.push(subject.id);
    }

    const token = signLoginToken(user);
    return { user, subject, token };
  }

  afterAll(async () => {
    try {
      for (const subjectId of createdSubjectIds) {
        await db.DriftHistory.destroy({ where: { subjectId } });
        await db.BehavioralSnapshot.destroy({ where: { subjectId } });
        await db.TextStyleProfile.destroy({ where: { subjectId } });
        await db.SourceOwnershipTag.destroy({ where: { subjectId } });
        await db.ConsentRecord.destroy({ where: { subjectId } });
        await db.IdentitySubject.destroy({ where: { id: subjectId } });
      }
      if (createdClientAppIds.length > 0) {
        await db.ClientApplication.destroy({ where: { id: createdClientAppIds } });
      }
      if (createdUserIds.length > 0) {
        await db.User.destroy({ where: { id: createdUserIds } });
      }
    } catch (error) {
      console.error('Module 6 export test cleanup failed:', error.message);
    } finally {
      await db.sequelize.close();
    }
  }, 30000);

  describe('Authentication & Authorization', () => {
    it('returns 401 when unauthenticated', async () => {
      const response = await request(app).get('/api/user-memory/me/export');
      expect(response.status).toBe(401);
    });

    it('returns 403 for client_app credentials', async () => {
      const rawSecret = 'mod6-export-client-secret';
      const clientApp = await db.ClientApplication.create({
        appKey: `mod6-exp-app-${Date.now()}`,
        name: 'Module 6 Export App Test',
        apiKey: `mod6-exp-key-${Date.now()}`,
        apiSecretHash: await hashPassword(rawSecret),
        isActive: true,
      }, { hooks: false });
      createdClientAppIds.push(clientApp.id);

      const response = await request(app)
        .get('/api/user-memory/me/export')
        .set({
          'x-api-key': clientApp.apiKey,
          'x-api-secret': rawSecret,
        });

      expect(response.status).toBe(403);
    });

    it('returns 403 for staff users', async () => {
      const staff = await createTestIdentityUser({
        suffix: 'staff',
        role: 'staff',
        withSubject: false,
      });

      const response = await request(app)
        .get('/api/user-memory/me/export')
        .set('Authorization', `Bearer ${staff.token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('User Isolation', () => {
    it('User A export never includes User B ids or records even when ?subjectId=<B> is passed', async () => {
      const userA = await createTestIdentityUser({ suffix: 'isoA', fullName: 'Alice Export' });
      const userB = await createTestIdentityUser({ suffix: 'isoB', fullName: 'Bob ExportSecret' });

      const userBConsent = await db.ConsentRecord.create({
        subjectId: userB.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: true,
        allowCommercialUse: false,
        status: 'granted',
        grantedAt: new Date('2026-10-01T10:00:00.000Z'),
        expiresAt: new Date('2028-10-01T10:00:00.000Z'),
        jwtJti: `jti-b-${Date.now()}`,
        jwtToken: 'userB-secret-consent-token',
      });

      const snapB = await db.BehavioralSnapshot.create({
        subjectId: userB.subject.id,
        requestId: crypto.randomUUID(),
        similarity: 0.91,
        decision: 'ALLOW',
        modelName: 'speechbrain/spkrec-ecapa-voxceleb',
        modelVersion: 'v1',
        capturedAt: new Date('2026-10-02T10:00:00.000Z'),
      });
      await db.DriftHistory.create({
        subjectId: userB.subject.id,
        snapshotId: snapB.id,
        driftScore: null,
        driftLevel: 'baseline',
        rollingBaseline: null,
        windowSize: 0,
        computedAt: new Date('2026-10-02T10:00:01.000Z'),
      });

      const response = await request(app)
        .get(`/api/user-memory/me/export?subjectId=${encodeURIComponent(userB.subject.id)}`)
        .set('Authorization', `Bearer ${userA.token}`);

      expect(response.status).toBe(200);
      expect(response.body.identityProfile.userId).toBe(userA.user.id);
      expect(response.body.identityProfile.subjectId).toBe(userA.subject.id);

      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain(userB.user.id);
      expect(serialized).not.toContain(userB.subject.id);
      expect(serialized).not.toContain(userBConsent.id);
      expect(serialized).not.toContain(snapB.id);
      expect(serialized).not.toContain('Bob ExportSecret');
    });
  });

  describe('Export Format, Headers, Secret Exclusion, Consent States & Audit Trail', () => {
    it('exports empty user cleanly with empty arrays and valid JSON/headers', async () => {
      const emptyUser = await createTestIdentityUser({ suffix: 'empty', fullName: 'Empty Export' });

      const response = await request(app)
        .get('/api/user-memory/me/export')
        .set('Authorization', `Bearer ${emptyUser.token}`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/json/i);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['content-disposition']).toMatch(
        /^attachment; filename="aegis-user-memory-export-[^:]+\.json"$/
      );

      expect(Object.keys(response.body).sort()).toEqual([
        'behavioralMemory',
        'consentRecords',
        'deletionRequests',
        'exportVersion',
        'exportedAt',
        'identityProfile',
        'modalities',
        'schemaVersion',
        'sourceOwnershipTags',
      ]);
      expect(response.body.exportVersion).toBe(EXPORT_VERSION);
      expect(response.body.schemaVersion).toBe(SCHEMA_VERSION);
      expect(response.body.consentRecords).toEqual([]);
      expect(response.body.behavioralMemory).toEqual({
        snapshotCount: 0,
        driftHistoryCount: 0,
        limit: EXPORT_BEHAVIORAL_LIMIT,
        truncated: false,
        snapshots: [],
        driftHistory: [],
      });
      expect(response.body.sourceOwnershipTags).toEqual([]);
      expect(response.body.deletionRequests).toEqual([]);
    });

    it('exports all categories, derives effectiveStatus for granted/expired/revoked, strips redacted tags, excludes secrets, and writes verifiable audit log', async () => {
      const fullUser = await createTestIdentityUser({ suffix: 'full', fullName: 'Full Export User' });
      const capturedAt = new Date('2026-11-01T08:00:00.000Z');
      const vec = Array.from({ length: 192 }, (_, idx) => (idx === 1 ? 1 : 0));

      await db.sequelize.query(
        'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:emb AS vector), "dataCapturedAt" = :capturedAt WHERE "id" = :id',
        { replacements: { emb: `[${vec.join(',')}]`, capturedAt, id: fullUser.subject.id } }
      );

      const secretSampleText = 'RAW_STYLE_SAMPLE_SECRET_TEXT_9988';
      await db.TextStyleProfile.create({
        subjectId: fullUser.subject.id,
        profile: { avgSentenceLength: 12.5 },
        sampleText: secretSampleText,
      });

      const secretJwt1 = 'eyJhbGciOiJIUzI1NiJ9.secret-granted-token.sig1';
      const secretJti1 = `jti-granted-${Date.now()}`;
      const secretJwt2 = 'eyJhbGciOiJIUzI1NiJ9.secret-expired-token.sig2';
      const secretJti2 = `jti-expired-${Date.now()}`;
      const secretJwt3 = 'eyJhbGciOiJIUzI1NiJ9.secret-revoked-token.sig3';
      const secretJti3 = `jti-revoked-${Date.now()}`;

      await db.ConsentRecord.create({
        subjectId: fullUser.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: false,
        allowCommercialUse: true,
        status: 'granted',
        grantedAt: new Date('2026-11-01T08:00:00.000Z'),
        expiresAt: new Date('2028-11-01T08:00:00.000Z'),
        jwtJti: secretJti1,
        jwtToken: secretJwt1,
      });
      await db.ConsentRecord.create({
        subjectId: fullUser.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: true,
        allowCommercialUse: false,
        status: 'granted',
        grantedAt: new Date('2025-01-01T08:00:00.000Z'),
        expiresAt: new Date('2025-06-01T08:00:00.000Z'),
        jwtJti: secretJti2,
        jwtToken: secretJwt2,
      });
      await db.ConsentRecord.create({
        subjectId: fullUser.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: false,
        allowCommercialUse: false,
        status: 'revoked',
        grantedAt: new Date('2026-09-01T08:00:00.000Z'),
        revokedAt: new Date('2026-09-15T08:00:00.000Z'),
        jwtJti: secretJti3,
        jwtToken: secretJwt3,
      });

      const snap = await db.BehavioralSnapshot.create({
        subjectId: fullUser.subject.id,
        requestId: crypto.randomUUID(),
        similarity: 0.94,
        decision: 'ALLOW',
        modelName: 'speechbrain/spkrec-ecapa-voxceleb',
        modelVersion: 'v1',
        capturedAt: new Date('2026-11-05T12:00:00.000Z'),
      });
      await db.DriftHistory.create({
        subjectId: fullUser.subject.id,
        snapshotId: snap.id,
        driftScore: null,
        driftLevel: 'baseline',
        rollingBaseline: null,
        windowSize: 0,
        computedAt: new Date('2026-11-05T12:00:01.000Z'),
      });

      await db.SourceOwnershipTag.create({
        subjectId: fullUser.subject.id,
        ownerId: fullUser.user.id,
        ownerDisplayName: 'SECRET_REDACTED_OWNER_NAME',
        ownerOrg: 'SECRET_REDACTED_ORG',
        sourceType: 'original_capture',
        contentHash: 'b'.repeat(64),
        capturedAt,
        status: 'redacted',
        redactedFields: ['ownerDisplayName', 'ownerOrg'],
      });

      const response = await request(app)
        .get('/api/user-memory/me/export')
        .set('Authorization', `Bearer ${fullUser.token}`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/json/i);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['content-disposition']).toMatch(
        /^attachment; filename="aegis-user-memory-export-[^:]+\.json"$/
      );

      expect(response.body.consentRecords).toHaveLength(3);
      const effectiveStatuses = response.body.consentRecords.map((c) => c.effectiveStatus).sort();
      expect(effectiveStatuses).toEqual(['expired', 'granted', 'revoked']);

      expect(response.body.modalities).toEqual({
        voice: {
          enrolled: true,
          vectorDimensions: 192,
          dataCapturedAt: capturedAt.toISOString(),
          rawEmbeddingOmitted: true,
        },
        text: {
          enrolled: true,
          updatedAt: expect.any(String),
          rawSampleOmitted: true,
        },
      });

      expect(response.body.behavioralMemory.snapshotCount).toBe(1);
      expect(response.body.behavioralMemory.driftHistoryCount).toBe(1);
      expect(response.body.behavioralMemory.truncated).toBe(false);
      expect(response.body.behavioralMemory.snapshots).toHaveLength(1);
      expect(response.body.behavioralMemory.driftHistory).toHaveLength(1);

      expect(response.body.sourceOwnershipTags).toHaveLength(1);
      expect(response.body.sourceOwnershipTags[0].ownerDisplayName).toBeNull();
      expect(response.body.sourceOwnershipTags[0].ownerOrg).toBeNull();

      const serialized = JSON.stringify(response.body);
      for (const forbidden of [
        'passwordHash',
        'SuperSecretExportPassword123!',
        'jwtToken',
        secretJwt1,
        secretJwt2,
        secretJwt3,
        'jwtJti',
        secretJti1,
        secretJti2,
        secretJti3,
        'voiceEmbedding',
        'sampleText',
        secretSampleText,
        'SECRET_REDACTED_OWNER_NAME',
        'SECRET_REDACTED_ORG',
      ]) {
        expect(serialized).not.toContain(forbidden);
      }

      const exportedAudit = await db.AuditLog.findOne({
        where: {
          action: 'user_memory.exported',
          actorId: fullUser.user.id,
        },
        order: [['id', 'DESC']],
      });
      expect(exportedAudit).not.toBeNull();
      expect(exportedAudit.actorType).toBe('identity_subject');
      expect(exportedAudit.entityId).toBe(fullUser.subject.id);
      expect(exportedAudit.details.counts).toEqual({
        consentRecords: 3,
        snapshotsTotal: 1,
        snapshotsExported: 1,
        driftHistoryTotal: 1,
        driftHistoryExported: 1,
        sourceOwnershipTags: 1,
        deletionRequests: 0,
      });
      expect(JSON.stringify(exportedAudit.details)).not.toContain(fullUser.user.email);
      expect(JSON.stringify(exportedAudit.details)).not.toContain('Full Export User');
      const expectedAuditDigest = computeEntryHash({
        action: exportedAudit.action,
        entityType: exportedAudit.entityType,
        entityId: exportedAudit.entityId,
        actorType: exportedAudit.actorType,
        actorId: exportedAudit.actorId,
        details: exportedAudit.details,
        previousHash: exportedAudit.previousHash,
      });
      expect(exportedAudit.hash).toBe(expectedAuditDigest);
      const immediatePrevAudit = await db.AuditLog.findOne({
        where: { id: { [db.Sequelize.Op.lt]: exportedAudit.id } },
        order: [['id', 'DESC']],
      });
      if (immediatePrevAudit) {
        expect(exportedAudit.previousHash).toBe(immediatePrevAudit.hash);
      }

      // Verify verifyChain accepts a properly genesis-rooted chain including an export audit entry
      const genesisHash = '0'.repeat(64);
      const syntheticAudit = {
        id: 1,
        action: exportedAudit.action,
        entityType: exportedAudit.entityType,
        entityId: exportedAudit.entityId,
        actorType: exportedAudit.actorType,
        actorId: exportedAudit.actorId,
        details: exportedAudit.details,
        previousHash: genesisHash,
        hash: computeEntryHash({
          action: exportedAudit.action,
          entityType: exportedAudit.entityType,
          entityId: exportedAudit.entityId,
          actorType: exportedAudit.actorType,
          actorId: exportedAudit.actorId,
          details: exportedAudit.details,
          previousHash: genesisHash,
        }),
      };
      expect(verifyChain([syntheticAudit])).toEqual({ valid: true });
    });

    it('marks truncated=true and includes total counts when snapshots exceed export limit', async () => {
      const boundedUser = await createTestIdentityUser({ suffix: 'bounded', fullName: 'Bounded User' });

      for (let i = 0; i < 3; i += 1) {
        const snap = await db.BehavioralSnapshot.create({
          subjectId: boundedUser.subject.id,
          requestId: crypto.randomUUID(),
          similarity: 0.9 + i * 0.01,
          decision: 'ALLOW',
          modelName: 'speechbrain/spkrec-ecapa-voxceleb',
          modelVersion: 'v1',
          capturedAt: new Date(Date.UTC(2026, 10, 10, 10, i, 0)),
        });
        await db.DriftHistory.create({
          subjectId: boundedUser.subject.id,
          snapshotId: snap.id,
          driftScore: i === 0 ? null : 0.01,
          driftLevel: i === 0 ? 'baseline' : 'stable',
          rollingBaseline: i === 0 ? null : 0.9,
          windowSize: i,
          computedAt: new Date(Date.UTC(2026, 10, 10, 10, i, 1)),
        });
      }

      const payload = await buildUserMemoryExport(boundedUser.user.id, { behavioralLimit: 2 });
      expect(payload.behavioralMemory.snapshotCount).toBe(3);
      expect(payload.behavioralMemory.driftHistoryCount).toBe(3);
      expect(payload.behavioralMemory.limit).toBe(2);
      expect(payload.behavioralMemory.truncated).toBe(true);
      expect(payload.behavioralMemory.snapshots).toHaveLength(2);
      expect(payload.behavioralMemory.driftHistory).toHaveLength(2);
    });
  });
});
