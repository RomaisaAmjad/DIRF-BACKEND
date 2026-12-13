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
const { deriveConsentSummary } = require('../services/user-memory.service');

jest.setTimeout(30000);

describe('Module 6: User Memory Overview (GET /api/user-memory/me)', () => {
  const createdUserIds = [];
  const createdSubjectIds = [];
  const createdClientAppIds = [];

  async function createTestIdentityUser({
    suffix,
    role = 'identity_subject',
    withSubject = true,
    fullName = 'Test Identity User',
  }) {
    const email = `mod6-overview-${suffix}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.test`;
    const user = await db.User.create({
      fullName,
      email,
      passwordHash: 'SuperSecretPassword123!',
      role,
      isActive: true,
    });
    createdUserIds.push(user.id);

    let subject = null;
    if (withSubject) {
      subject = await db.IdentitySubject.create({
        userId: user.id,
        externalRef: `mod6-ext-${user.id}`,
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
      console.error('Module 6 test cleanup failed:', error.message);
    } finally {
      await db.sequelize.close();
    }
  }, 30000);

  describe('Authentication & Authorization', () => {
    it('returns 401 when no authentication credentials are provided', async () => {
      const response = await request(app).get('/api/user-memory/me');
      expect(response.status).toBe(401);
    });

    it('returns 403 when called with client_app API credentials instead of an identity user JWT', async () => {
      const rawSecret = 'mod6-client-secret';
      const clientApp = await db.ClientApplication.create({
        appKey: `mod6-app-${Date.now()}`,
        name: 'Module 6 Forbidden App Test',
        apiKey: `mod6-key-${Date.now()}`,
        apiSecretHash: await hashPassword(rawSecret),
        isActive: true,
      }, { hooks: false });
      createdClientAppIds.push(clientApp.id);

      const response = await request(app)
        .get('/api/user-memory/me')
        .set({
          'x-api-key': clientApp.apiKey,
          'x-api-secret': rawSecret,
        });

      expect(response.status).toBe(403);
      expect(response.body.error).toMatch(/signed-in user account/i);
    });

    it('returns 403 when called by a staff or admin user rather than identity_subject', async () => {
      const staff = await createTestIdentityUser({
        suffix: 'staff',
        role: 'staff',
        withSubject: false,
      });

      const response = await request(app)
        .get('/api/user-memory/me')
        .set('Authorization', `Bearer ${staff.token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('Subject isolation (User A cannot see User B data)', () => {
    it('returns only User A data and ignores any client-supplied subjectId for User B', async () => {
      const userA = await createTestIdentityUser({ suffix: 'userA', fullName: 'Alice Isolation' });
      const userB = await createTestIdentityUser({ suffix: 'userB', fullName: 'Bob Isolation' });

      await db.ConsentRecord.create({
        subjectId: userB.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: true,
        allowCommercialUse: true,
        status: 'granted',
        grantedAt: new Date('2026-10-01T10:00:00.000Z'),
        expiresAt: new Date('2028-10-01T10:00:00.000Z'),
        jwtJti: `jti-userb-${Date.now()}`,
        jwtToken: 'secret-userb-jwt-token',
      });

      const snapshotB = await db.BehavioralSnapshot.create({
        subjectId: userB.subject.id,
        requestId: crypto.randomUUID(),
        similarity: 0.94,
        decision: 'ALLOW',
        modelName: 'speechbrain/spkrec-ecapa-voxceleb',
        modelVersion: 'v1',
        capturedAt: new Date('2026-10-02T10:00:00.000Z'),
      });
      await db.DriftHistory.create({
        subjectId: userB.subject.id,
        snapshotId: snapshotB.id,
        driftScore: null,
        driftLevel: 'baseline',
        rollingBaseline: null,
        windowSize: 0,
        computedAt: new Date('2026-10-02T10:00:01.000Z'),
      });

      const response = await request(app)
        .get(`/api/user-memory/me?subjectId=${encodeURIComponent(userB.subject.id)}`)
        .set('Authorization', `Bearer ${userA.token}`);

      expect(response.status).toBe(200);
      expect(response.body.identityProfile.userId).toBe(userA.user.id);
      expect(response.body.identityProfile.subjectId).toBe(userA.subject.id);
      expect(response.body.identityProfile.fullName).toBe('Alice Isolation');
      expect(response.body.identityProfile.subjectId).not.toBe(userB.subject.id);
      expect(response.body.consent.effectiveStatus).toBe('none');
      expect(response.body.behavioralMemory.snapshotCount).toBe(0);
    });
  });

  describe('Empty state, modality presence & secret exclusion', () => {
    it('returns a safe empty overview when user has no consent, modalities, snapshots, or tags', async () => {
      const emptyUser = await createTestIdentityUser({ suffix: 'empty', fullName: 'Empty State User' });

      const response = await request(app)
        .get('/api/user-memory/me')
        .set('Authorization', `Bearer ${emptyUser.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        identityProfile: {
          userId: emptyUser.user.id,
          subjectId: emptyUser.subject.id,
          fullName: 'Empty State User',
          email: emptyUser.user.email,
          displayName: 'Empty State User',
          externalRef: emptyUser.subject.externalRef,
          accountActive: true,
          createdAt: expect.any(String),
          dataCapturedAt: null,
        },
        consent: {
          hasRecord: false,
          consentId: null,
          storedStatus: null,
          effectiveStatus: 'none',
          consentVersion: null,
          grantedAt: null,
          expiresAt: null,
          revokedAt: null,
          permissions: {
            voiceVerification: false,
            aiTraining: false,
            commercialUse: false,
          },
        },
        modalities: {
          voice: { enrolled: false, capturedAt: null },
          text: { enrolled: false, updatedAt: null },
        },
        behavioralMemory: {
          snapshotCount: 0,
          latestDriftLevel: null,
          latestDriftScore: null,
          latestSimilarity: null,
          latestDecision: null,
          lastCapturedAt: null,
          recentHistory: [],
        },
        provenanceSummary: {
          tagCount: 0,
          latestCapturedAt: null,
        },
        latestDeletionRequest: null,
      });
    });

    it('reports voice/text presence, behavioural summary, and excludes all secrets', async () => {
      const richUser = await createTestIdentityUser({ suffix: 'rich', fullName: 'Rich Memory User' });
      const capturedAt = new Date('2026-11-01T09:00:00.000Z');
      const vec = Array.from({ length: 192 }, (_, idx) => (idx === 0 ? 1 : 0));

      await db.sequelize.query(
        'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:emb AS vector), "dataCapturedAt" = :capturedAt WHERE "id" = :id',
        { replacements: { emb: `[${vec.join(',')}]`, capturedAt, id: richUser.subject.id } }
      );

      await db.TextStyleProfile.create({
        subjectId: richUser.subject.id,
        profile: { avgSentenceLength: 14.2, vocabularyDiversity: 0.72 },
        sampleText: 'CONFIDENTIAL_RAW_WRITING_SAMPLE_SHOULD_NEVER_LEAK',
      });

      const secretJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret-consent-payload.sig';
      const secretJti = `jti-secret-${Date.now()}`;
      await db.ConsentRecord.create({
        subjectId: richUser.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: false,
        allowCommercialUse: true,
        status: 'granted',
        grantedAt: new Date('2026-11-01T09:05:00.000Z'),
        expiresAt: new Date('2028-11-01T09:05:00.000Z'),
        jwtJti: secretJti,
        jwtToken: secretJwt,
      });

      const snap1 = await db.BehavioralSnapshot.create({
        subjectId: richUser.subject.id,
        requestId: crypto.randomUUID(),
        similarity: 0.90,
        decision: 'ALLOW',
        modelName: 'speechbrain/spkrec-ecapa-voxceleb',
        modelVersion: 'v1',
        capturedAt: new Date('2026-11-02T10:00:00.000Z'),
      });
      await db.DriftHistory.create({
        subjectId: richUser.subject.id,
        snapshotId: snap1.id,
        driftScore: null,
        driftLevel: 'baseline',
        rollingBaseline: null,
        windowSize: 0,
        computedAt: new Date('2026-11-02T10:00:01.000Z'),
      });

      const snap2 = await db.BehavioralSnapshot.create({
        subjectId: richUser.subject.id,
        requestId: crypto.randomUUID(),
        similarity: 0.925,
        decision: 'ALLOW',
        modelName: 'speechbrain/spkrec-ecapa-voxceleb',
        modelVersion: 'v1',
        capturedAt: new Date('2026-11-03T10:00:00.000Z'),
      });
      await db.DriftHistory.create({
        subjectId: richUser.subject.id,
        snapshotId: snap2.id,
        driftScore: 0.025,
        driftLevel: 'stable',
        rollingBaseline: 0.90,
        windowSize: 1,
        computedAt: new Date('2026-11-03T10:00:01.000Z'),
      });

      await db.SourceOwnershipTag.create({
        subjectId: richUser.subject.id,
        ownerId: richUser.user.id,
        ownerDisplayName: 'Rich Memory User',
        sourceType: 'original_capture',
        contentHash: 'a'.repeat(64),
        capturedAt,
        status: 'active',
      });

      const response = await request(app)
        .get('/api/user-memory/me')
        .set('Authorization', `Bearer ${richUser.token}`);

      expect(response.status).toBe(200);
      expect(response.body.modalities.voice).toEqual({
        enrolled: true,
        capturedAt: capturedAt.toISOString(),
      });
      expect(response.body.modalities.text.enrolled).toBe(true);
      expect(typeof response.body.modalities.text.updatedAt).toBe('string');

      expect(response.body.consent.effectiveStatus).toBe('granted');
      expect(response.body.consent.permissions).toEqual({
        voiceVerification: true,
        aiTraining: false,
        commercialUse: true,
      });

      expect(response.body.behavioralMemory.snapshotCount).toBe(2);
      expect(response.body.behavioralMemory.latestDriftLevel).toBe('stable');
      expect(response.body.behavioralMemory.latestDriftScore).toBe(0.025);
      expect(response.body.behavioralMemory.latestSimilarity).toBe(0.925);
      expect(response.body.behavioralMemory.latestDecision).toBe('ALLOW');
      expect(response.body.behavioralMemory.recentHistory).toHaveLength(2);
      expect(response.body.provenanceSummary.tagCount).toBe(1);

      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('SuperSecretPassword123!');
      expect(serialized).not.toContain('jwtToken');
      expect(serialized).not.toContain(secretJwt);
      expect(serialized).not.toContain('jwtJti');
      expect(serialized).not.toContain(secretJti);
      expect(serialized).not.toContain('voiceEmbedding');
      expect(serialized).not.toContain('sampleText');
      expect(serialized).not.toContain('CONFIDENTIAL_RAW_WRITING_SAMPLE_SHOULD_NEVER_LEAK');
    });
  });

  describe('Consent state derivation (none / granted / expired / revoked)', () => {
    it('derives expired even if stored status is granted when expiresAt is in the past', async () => {
      const expiredUser = await createTestIdentityUser({ suffix: 'expired' });
      await db.ConsentRecord.create({
        subjectId: expiredUser.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: true,
        allowCommercialUse: true,
        status: 'granted',
        grantedAt: new Date('2025-01-01T00:00:00.000Z'),
        expiresAt: new Date('2025-06-01T00:00:00.000Z'),
        jwtJti: `jti-exp-${Date.now()}`,
        jwtToken: 'expired-jwt-token',
      });

      const response = await request(app)
        .get('/api/user-memory/me')
        .set('Authorization', `Bearer ${expiredUser.token}`);

      expect(response.status).toBe(200);
      expect(response.body.consent.storedStatus).toBe('granted');
      expect(response.body.consent.effectiveStatus).toBe('expired');
      expect(response.body.consent.permissions).toEqual({
        voiceVerification: false,
        aiTraining: false,
        commercialUse: false,
      });
    });

    it('derives revoked and zeroes effective permissions when latest record is revoked', async () => {
      const revokedUser = await createTestIdentityUser({ suffix: 'revoked' });
      await db.ConsentRecord.create({
        subjectId: revokedUser.subject.id,
        allowVoiceVerification: true,
        allowAiTraining: true,
        allowCommercialUse: false,
        status: 'revoked',
        grantedAt: new Date('2026-01-01T00:00:00.000Z'),
        revokedAt: new Date('2026-02-01T00:00:00.000Z'),
        jwtJti: `jti-rev-${Date.now()}`,
        jwtToken: 'revoked-jwt-token',
      });

      const response = await request(app)
        .get('/api/user-memory/me')
        .set('Authorization', `Bearer ${revokedUser.token}`);

      expect(response.status).toBe(200);
      expect(response.body.consent.storedStatus).toBe('revoked');
      expect(response.body.consent.effectiveStatus).toBe('revoked');
      expect(response.body.consent.revokedAt).toBe('2026-02-01T00:00:00.000Z');
      expect(response.body.consent.permissions).toEqual({
        voiceVerification: false,
        aiTraining: false,
        commercialUse: false,
      });
    });

    it('deriveConsentSummary unit-checks none, granted, expired, and revoked accurately', () => {
      const now = new Date('2026-12-06T12:00:00.000Z');
      expect(deriveConsentSummary(null, now).effectiveStatus).toBe('none');
      expect(deriveConsentSummary({
        id: 'c1',
        status: 'granted',
        allowVoiceVerification: true,
        allowAiTraining: false,
        allowCommercialUse: true,
        expiresAt: '2027-01-01T00:00:00.000Z',
      }, now)).toMatchObject({
        effectiveStatus: 'granted',
        permissions: { voiceVerification: true, aiTraining: false, commercialUse: true },
      });
      expect(deriveConsentSummary({
        id: 'c2',
        status: 'granted',
        allowVoiceVerification: true,
        expiresAt: '2026-01-01T00:00:00.000Z',
      }, now)).toMatchObject({
        effectiveStatus: 'expired',
        permissions: { voiceVerification: false, aiTraining: false, commercialUse: false },
      });
      expect(deriveConsentSummary({
        id: 'c3',
        status: 'revoked',
        allowVoiceVerification: true,
        revokedAt: '2026-11-01T00:00:00.000Z',
      }, now)).toMatchObject({
        effectiveStatus: 'revoked',
        permissions: { voiceVerification: false, aiTraining: false, commercialUse: false },
      });
    });
  });
});
