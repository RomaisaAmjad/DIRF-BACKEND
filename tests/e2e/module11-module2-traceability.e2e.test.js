const request = require('supertest');
const app = require('../../app');
const db = require('../../database/models');
const { hashPassword } = require('../../utils/hash-password.util');

// Mock voice embedding client to return deterministic vectors for the real pgvector similarity search
jest.mock('../../services/voice-embedding-client.service', () => ({
  createVoiceEmbedding: jest.fn(),
}));

const { createVoiceEmbedding } = require('../../services/voice-embedding-client.service');

describe('Module 11 <-> Module 2 E2E Traceability (Real Database)', () => {
  let clientApp;
  let testUser;
  let authHeaders;

  const testSubjects = [];
  const testTagIds = [];
  const testConsentIds = [];

  const createUniqueVector = (seed) => {
    const vec = Array.from({ length: 192 }, (_, i) => Math.sin((seed + 1) * (i + 1) * 997));
    const norm = Math.hypot(...vec);
    return vec.map((x) => x / norm);
  };

  const vector1 = createUniqueVector(101);
  const vector2 = createUniqueVector(202);
  const vector3 = createUniqueVector(303);
  const vector4 = createUniqueVector(404);
  const vector5 = createUniqueVector(505);
  const vectorNoMatch = createUniqueVector(999);

  beforeAll(async () => {
    // 1. Create a client application for real API authentication
    const rawSecret = 'e2e-secret-key';
    const secretHash = await hashPassword(rawSecret);

    clientApp = await db.ClientApplication.create({
      appKey: `e2e-app-${Date.now()}`,
      name: 'E2E Traceability Test App',
      apiKey: `e2e-key-${Date.now()}`,
      apiSecretHash: secretHash,
      isActive: true,
    }, { hooks: false });

    authHeaders = {
      'x-api-key': clientApp.apiKey,
      'x-api-secret': rawSecret,
    };

    // 2. Create a test User for ownerId references
    testUser = await db.User.create({
      email: `e2e-user-${Date.now()}@example.com`,
      passwordHash: 'password123',
      role: 'identity_subject',
      isActive: true,
    });
  }, 30000);

  afterAll(async () => {
    try {
      if (testTagIds.length > 0) {
        await db.SourceOwnershipTag.destroy({ where: { id: testTagIds } });
      }
      if (testConsentIds.length > 0) {
        await db.ConsentRecord.destroy({ where: { id: testConsentIds } });
      }
      for (const subject of testSubjects) {
        await db.DriftHistory.destroy({ where: { subjectId: subject.id } });
        await db.BehavioralSnapshot.destroy({ where: { subjectId: subject.id } });
        await db.TransparencyFeed.destroy({ where: { subjectId: subject.id } });
        await db.IdentitySubject.destroy({ where: { id: subject.id } });
      }
      if (clientApp) {
        await db.ClientApplication.destroy({ where: { id: clientApp.id } });
      }
      if (testUser) {
        await db.User.destroy({ where: { id: testUser.id } });
      }
    } catch (err) {
      console.error('E2E Cleanup error:', err.message);
    } finally {
      await db.sequelize.close();
    }
  }, 30000);

  // Helper to create subject and set pgvector embedding in real database
  async function createSubjectWithEmbedding(extSuffix, vector) {
    const subject = await db.IdentitySubject.create({
      externalRef: `e2e-subject-${extSuffix}-${Date.now()}`,
      displayName: `E2E Subject ${extSuffix}`,
    });
    testSubjects.push(subject);

    if (vector) {
      await db.sequelize.query(
        'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:emb AS vector) WHERE "id" = :id',
        { replacements: { emb: `[${vector.join(',')}]`, id: subject.id } }
      );
    }

    const consent = await db.ConsentRecord.create({
      subjectId: subject.id,
      requestingAppId: clientApp.id,
      status: 'granted',
      allowVoiceVerification: true,
      grantedAt: new Date(),
    });
    testConsentIds.push(consent.id);

    return subject;
  }

  it('1. Single unchained tag: returns provenance built from real row', async () => {
    const subject = await createSubjectWithEmbedding('single', vector1);

    const tag = await db.SourceOwnershipTag.create({
      subjectId: subject.id,
      ownerId: testUser.id,
      ownerDisplayName: 'Alice Single',
      ownerOrg: 'Alice Corp',
      sourceType: 'original_capture',
      contentHash: 'a'.repeat(64),
      capturedAt: new Date('2026-09-01T10:00:00.000Z'),
      status: 'active',
    });
    testTagIds.push(tag.id);

    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: vector1,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBe(subject.id);
    expect(response.body.match).toBe(true);
    expect(response.body.decision).toBe('ALLOW');
    expect(response.body.provenance).toEqual({
      ownerDisplayName: 'Alice Single',
      ownerOrg: 'Alice Corp',
      sourceType: 'original_capture',
      capturedAt: '2026-09-01T10:00:00.000Z',
      chain: [
        {
          sourceType: 'original_capture',
          capturedAt: '2026-09-01T10:00:00.000Z',
        },
      ],
    });
  }, 15000);

  it('ignores a closer voice embedding without valid consent', async () => {
    const requestVector = createUniqueVector(Date.now());
    const slightlyDifferentVector = requestVector.map((value, index) => value + (index === 0 ? 0.01 : 0));
    const norm = Math.hypot(...slightlyDifferentVector);
    const consentedVector = slightlyDifferentVector.map((value) => value / norm);
    const subject = await createSubjectWithEmbedding('consented-near-match', consentedVector);
    const unconsentedSubject = await db.IdentitySubject.create({
      externalRef: `e2e-subject-unconsented-${Date.now()}`,
      displayName: 'Unconsented E2E Subject',
    });
    testSubjects.push(unconsentedSubject);

    await db.sequelize.query(
      'UPDATE "IdentitySubjects" SET "voiceEmbedding" = CAST(:emb AS vector) WHERE "id" = :id',
      { replacements: { emb: `[${requestVector.join(',')}]`, id: unconsentedSubject.id } }
    );

    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: requestVector,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBe(subject.id);
    expect(response.body.decision).toBe('ALLOW');
  }, 15000);

  it('2. Multi-link chain: returns full chain in newest-first order', async () => {
    const subject = await createSubjectWithEmbedding('multi', vector2);

    const rootTag = await db.SourceOwnershipTag.create({
      subjectId: subject.id,
      ownerId: testUser.id,
      ownerDisplayName: 'Root Owner',
      ownerOrg: 'Root Org',
      sourceType: 'original_capture',
      contentHash: 'b'.repeat(64),
      capturedAt: new Date('2026-09-01T10:00:00.000Z'),
      status: 'active',
      parentTagId: null,
    });
    testTagIds.push(rootTag.id);

    const derivedTag = await db.SourceOwnershipTag.create({
      subjectId: subject.id,
      ownerId: testUser.id,
      ownerDisplayName: 'Derived Owner',
      ownerOrg: 'Derived Org',
      sourceType: 'derived',
      contentHash: 'c'.repeat(64),
      capturedAt: new Date('2026-09-02T10:00:00.000Z'),
      status: 'active',
      parentTagId: rootTag.id,
    });
    testTagIds.push(derivedTag.id);

    const licensedTag = await db.SourceOwnershipTag.create({
      subjectId: subject.id,
      ownerId: testUser.id,
      ownerDisplayName: 'Licensed Owner',
      ownerOrg: 'Licensed Org',
      sourceType: 'licensed',
      contentHash: 'd'.repeat(64),
      capturedAt: new Date('2026-09-03T10:00:00.000Z'),
      status: 'active',
      parentTagId: derivedTag.id,
    });
    testTagIds.push(licensedTag.id);

    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: vector2,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBe(subject.id);
    expect(response.body.provenance.ownerDisplayName).toBe('Licensed Owner');
    expect(response.body.provenance.ownerOrg).toBe('Licensed Org');
    expect(response.body.provenance.sourceType).toBe('licensed');
    expect(response.body.provenance.capturedAt).toBe('2026-09-03T10:00:00.000Z');
    expect(response.body.provenance.chain).toEqual([
      { sourceType: 'licensed', capturedAt: '2026-09-03T10:00:00.000Z' },
      { sourceType: 'derived', capturedAt: '2026-09-02T10:00:00.000Z' },
      { sourceType: 'original_capture', capturedAt: '2026-09-01T10:00:00.000Z' },
    ]);
  }, 15000);

  it('3. Redacted tag: never leaks redacted fields in real endpoint response', async () => {
    const subject = await createSubjectWithEmbedding('redacted', vector3);

    const redactedTag = await db.SourceOwnershipTag.create({
      subjectId: subject.id,
      ownerId: testUser.id,
      ownerDisplayName: 'Secret Owner',
      ownerOrg: 'Secret Org',
      sourceType: 'synthetic',
      contentHash: 'e'.repeat(64),
      capturedAt: new Date('2026-09-04T10:00:00.000Z'),
      status: 'redacted',
      redactedFields: ['ownerDisplayName', 'ownerOrg'],
    });
    testTagIds.push(redactedTag.id);

    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: vector3,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBe(subject.id);
    expect(response.body.provenance).toEqual({
      sourceType: 'synthetic',
      capturedAt: '2026-09-04T10:00:00.000Z',
      chain: [
        {
          sourceType: 'synthetic',
          capturedAt: '2026-09-04T10:00:00.000Z',
        },
      ],
    });
    expect(response.body.provenance).not.toHaveProperty('ownerDisplayName');
    expect(response.body.provenance).not.toHaveProperty('ownerOrg');
  }, 15000);

  it('4. Zero tags: returns { status: "no_source_tags", chain: [] } shape', async () => {
    const subject = await createSubjectWithEmbedding('zero-tags', vector4);

    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: vector4,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBe(subject.id);
    expect(response.body.provenance).toEqual({
      status: 'no_source_tags',
      chain: [],
    });
  }, 15000);

  it('5. MAX_CHAIN_DEPTH truncation with a REAL 55-link chain in test database', async () => {
    const crypto = require('crypto');
    const subject = await createSubjectWithEmbedding('deep-chain', vector5);

    let previousTagId = null;
    const TOTAL_LINKS = 55;
    const tagRows = [];

    for (let i = 1; i <= TOTAL_LINKS; i++) {
      const tagId = crypto.randomUUID();
      tagRows.push({
        id: tagId,
        subjectId: subject.id,
        ownerId: testUser.id,
        ownerDisplayName: `Owner Link ${i}`,
        ownerOrg: `Org Link ${i}`,
        sourceType: i === 1 ? 'original_capture' : 'derived',
        contentHash: String(i).padStart(64, '0'),
        capturedAt: new Date(Date.UTC(2026, 0, 1, 0, i, 0)),
        status: 'active',
        parentTagId: previousTagId,
      });
      testTagIds.push(tagId);
      previousTagId = tagId;
    }

    await db.SourceOwnershipTag.bulkCreate(tagRows);

    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: vector5,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBe(subject.id);
    expect(response.body.provenance.ownerDisplayName).toBe(`Owner Link ${TOTAL_LINKS}`);
    expect(response.body.provenance.chain.length).toBe(50); // Truncated at MAX_CHAIN_DEPTH
    expect(response.body.provenance.chain[0].sourceType).toBe('derived');
  }, 45000);

  it('6. No subject match: returns provenance: null against real database query', async () => {
    createVoiceEmbedding.mockResolvedValueOnce({
      embedding: vectorNoMatch,
      model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set(authHeaders)
      .attach('file', Buffer.from('dummy audio content'), 'audio.wav');

    expect(response.status).toBe(200);
    expect(response.body.match).toBe(false);
    expect(response.body.decision).toBe('ALLOW');
    expect(response.body.subjectId).toBeNull();
    expect(response.body.provenance).toBeNull();
  }, 15000);
});
