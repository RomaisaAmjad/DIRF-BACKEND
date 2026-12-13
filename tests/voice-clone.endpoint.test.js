let mockCommercialUseEnabled = false;

jest.mock('../middlewares/authenticate-client-app.middleware', () => (req, res, next) => {
  req.clientApp = {
    id: '00000000-0000-0000-0000-000000000001',
    commercialUseEnabled: mockCommercialUseEnabled,
  };
  req.actor = { type: 'client_app', id: '00000000-0000-0000-0000-000000000001' };
  next();
});

jest.mock('../database/models', () => ({}));

jest.mock('../services/voice-embedding-client.service', () => ({
  createVoiceEmbedding: jest.fn(),
}));

jest.mock('../services/voice-clone-search.service', () => ({
  findClosestVoiceSubject: jest.fn(),
  hasValidVoiceConsent: jest.fn(),
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

jest.mock('../services/transparency-feed.service', () => ({
  recordFeedEvent: jest.fn(),
}));

jest.mock('../services/source-ownership.service', () => ({
  buildProvenanceSummary: jest.fn(),
}));
jest.mock('../services/behavioral-memory.service', () => ({
  recordSnapshot: jest.fn().mockResolvedValue(null),
}));
jest.mock('../services/alertService', () => ({
  createAlert: jest.fn().mockResolvedValue(null),
  shouldTriggerAlert: jest.fn().mockReturnValue(false),
}));
jest.mock('../services/royalty.service', () => ({
  recordCommercialUsage: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const { createVoiceEmbedding } = require('../services/voice-embedding-client.service');
const {
  findClosestVoiceSubject,
  hasValidVoiceConsent,
} = require('../services/voice-clone-search.service');
const { createAuditLog } = require('../services/audit-log.service');
const { recordFeedEvent } = require('../services/transparency-feed.service');
const { buildProvenanceSummary } = require('../services/source-ownership.service');
const { ServiceUnavailableError } = require('../errors/error-classes.error');
const { recordCommercialUsage } = require('../services/royalty.service');

const SUBJECT_ID = '00000000-0000-0000-0000-000000000002';
const embeddingResponse = {
  embedding: Array(192).fill(0),
  model: { name: 'test-model', version: 'v1' },
};

beforeEach(() => {
  mockCommercialUseEnabled = false;
  jest.clearAllMocks();
  createVoiceEmbedding.mockResolvedValue(embeddingResponse);
  findClosestVoiceSubject.mockResolvedValue({ subjectId: SUBJECT_ID, similarity: 0.9 });
  hasValidVoiceConsent.mockResolvedValue(true);
  createAuditLog.mockResolvedValue({});
  recordFeedEvent.mockResolvedValue({});
  buildProvenanceSummary.mockResolvedValue({
    ownerDisplayName: 'Owner Name',
    ownerOrg: 'Test Org',
    sourceType: 'original_capture',
    capturedAt: '2026-09-04T12:00:00.000Z',
    chain: [{ sourceType: 'original_capture', capturedAt: '2026-09-04T12:00:00.000Z' }],
  });
  recordCommercialUsage.mockResolvedValue({
    allowed: true,
    policyId: '00000000-0000-0000-0000-000000000003',
    royaltyRequired: false,
    royalty: null,
  });
});

describe('POST /api/clone-detection/verify', () => {
  it('returns ALLOW for a consented match and only one subjectId', async () => {
    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      subjectId: SUBJECT_ID,
      match: true,
      decision: 'ALLOW',
      similarity: 0.9,
      confidence: 0.9,
      thresholds: { match: 0.82, borderline: 0.75 },
      model: embeddingResponse.model,
      provenance: {
        ownerDisplayName: 'Owner Name',
        ownerOrg: 'Test Org',
        sourceType: 'original_capture',
        capturedAt: '2026-09-04T12:00:00.000Z',
        chain: [{ sourceType: 'original_capture', capturedAt: '2026-09-04T12:00:00.000Z' }],
      },
    });
    expect(Object.keys(response.body).sort()).toEqual([
      'confidence', 'decision', 'match', 'model', 'processedAt', 'provenance', 'requestId',
      'similarity', 'subjectId', 'thresholds',
    ]);
    expect(recordFeedEvent).toHaveBeenCalledTimes(1);
    expect(buildProvenanceSummary).toHaveBeenCalledWith(SUBJECT_ID);
    expect(recordCommercialUsage).not.toHaveBeenCalled();
  });

  it('does not trust a client commercial flag when the app is not enabled', async () => {
    const response = await request(app)
      .post('/api/clone-detection/verify')
      .field('isCommercial', 'true')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(403);
    expect(createVoiceEmbedding).not.toHaveBeenCalled();
    expect(recordCommercialUsage).not.toHaveBeenCalled();
  });

  it('requires an idempotency key only when the request is marked commercial', async () => {
    mockCommercialUseEnabled = true;

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .field('isCommercial', 'true')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/Idempotency-Key/i);
    expect(createVoiceEmbedding).not.toHaveBeenCalled();
  });

  it('allows a non-commercial verification from a commercial-enabled app without an idempotency key', async () => {
    mockCommercialUseEnabled = true;

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .field('isCommercial', 'false')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      subjectId: SUBJECT_ID,
      match: true,
      decision: 'ALLOW',
    });
    expect(recordCommercialUsage).not.toHaveBeenCalled();
  });

  it('keeps commercial use separate from ALLOW and records eligible usage idempotently', async () => {
    mockCommercialUseEnabled = true;
    recordCommercialUsage.mockResolvedValue({
      allowed: true,
      policyId: '00000000-0000-0000-0000-000000000003',
      royaltyRequired: true,
      royalty: {
        id: '00000000-0000-0000-0000-000000000004',
        amount: '1.25',
        currency: 'USD',
        status: 'pending',
      },
      duplicate: false,
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set('Idempotency-Key', 'voice-event-test-00001')
      .field('isCommercial', 'true')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.decision).toBe('ALLOW');
    expect(response.body.commercialUse).toMatchObject({ allowed: true, royaltyRequired: true });
    expect(response.body.royalty).toMatchObject({ status: 'pending', amount: '1.25', currency: 'USD' });
    expect(recordCommercialUsage).toHaveBeenCalledWith(expect.objectContaining({
      subjectId: SUBJECT_ID,
      clientAppId: '00000000-0000-0000-0000-000000000001',
      idempotencyKey: 'voice-event-test-00001',
      usageType: 'voice_commercial_synthesis',
    }));
  });

  it('returns a commercial denial when Module 10 rejects an otherwise ALLOW decision', async () => {
    mockCommercialUseEnabled = true;
    recordCommercialUsage.mockResolvedValue({
      allowed: false,
      reason: 'No active asset rights policy allows commercial use',
      policyId: null,
      royalty: null,
      royaltyRequired: null,
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .set('Idempotency-Key', 'voice-event-test-00002')
      .field('isCommercial', 'true')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(403);
    expect(response.body.decision).toBe('ALLOW');
    expect(response.body.commercialUse.allowed).toBe(false);
    expect(response.body.royalty).toBeUndefined();
  });

  it('returns ALLOW with a null subject when no embeddings exist', async () => {
    findClosestVoiceSubject.mockResolvedValue(null);

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ subjectId: null, match: false, decision: 'ALLOW', provenance: null });
    expect(hasValidVoiceConsent).not.toHaveBeenCalled();
    expect(buildProvenanceSummary).not.toHaveBeenCalled();
  });

  it('returns BORDERLINE for an ambiguous best candidate', async () => {
    findClosestVoiceSubject.mockResolvedValue({ subjectId: SUBJECT_ID, similarity: 0.8 });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ subjectId: SUBJECT_ID, match: false, decision: 'BORDERLINE' });
  });

  it('returns DENY for a strong match without valid consent', async () => {
    hasValidVoiceConsent.mockResolvedValue(false);

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.decision).toBe('DENY');
  });

  it('returns null provenance when subjectId is null', async () => {
    findClosestVoiceSubject.mockResolvedValue(null);

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.subjectId).toBeNull();
    expect(response.body.provenance).toBeNull();
    expect(buildProvenanceSummary).not.toHaveBeenCalled();
  });

  it('returns active unchained provenance when subject has a single tag', async () => {
    buildProvenanceSummary.mockResolvedValueOnce({
      ownerDisplayName: 'Single Owner',
      ownerOrg: 'Single Org',
      sourceType: 'original_capture',
      capturedAt: '2026-09-04T12:00:00.000Z',
      chain: [{ sourceType: 'original_capture', capturedAt: '2026-09-04T12:00:00.000Z' }],
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.provenance).toEqual({
      ownerDisplayName: 'Single Owner',
      ownerOrg: 'Single Org',
      sourceType: 'original_capture',
      capturedAt: '2026-09-04T12:00:00.000Z',
      chain: [{ sourceType: 'original_capture', capturedAt: '2026-09-04T12:00:00.000Z' }],
    });
  });

  it('returns ordered chain links when subject has multi-link provenance', async () => {
    buildProvenanceSummary.mockResolvedValueOnce({
      ownerDisplayName: 'Derived Owner',
      ownerOrg: 'Derived Org',
      sourceType: 'derived',
      capturedAt: '2026-09-05T12:00:00.000Z',
      chain: [
        { sourceType: 'derived', capturedAt: '2026-09-05T12:00:00.000Z' },
        { sourceType: 'original_capture', capturedAt: '2026-09-01T12:00:00.000Z' },
      ],
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.provenance.chain).toEqual([
      { sourceType: 'derived', capturedAt: '2026-09-05T12:00:00.000Z' },
      { sourceType: 'original_capture', capturedAt: '2026-09-01T12:00:00.000Z' },
    ]);
  });

  it('returns no_source_tags marker when subject has no tags', async () => {
    buildProvenanceSummary.mockResolvedValueOnce({
      status: 'no_source_tags',
      chain: [],
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.provenance).toEqual({
      status: 'no_source_tags',
      chain: [],
    });
  });

  it('omits redacted fields when subject tag is redacted', async () => {
    buildProvenanceSummary.mockResolvedValueOnce({
      ownerDisplayName: 'Owner Name',
      sourceType: 'original_capture',
      capturedAt: '2026-09-04T12:00:00.000Z',
      chain: [{ sourceType: 'original_capture', capturedAt: '2026-09-04T12:00:00.000Z' }],
    });

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.provenance).not.toHaveProperty('ownerOrg');
    expect(response.body.provenance.ownerDisplayName).toBe('Owner Name');
  });

  it('rejects a request with missing audio', async () => {
    const response = await request(app).post('/api/clone-detection/verify');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Audio file is required');
  });

  it('returns the decision when audit or feed logging fails', async () => {
    createAuditLog.mockRejectedValue(new Error('audit unavailable'));
    recordFeedEvent.mockRejectedValue(new Error('feed unavailable'));

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.decision).toBe('ALLOW');
  });

  it('returns 200 with provenance null when provenance building throws', async () => {
    buildProvenanceSummary.mockRejectedValueOnce(new Error('provenance DB failure'));

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body.decision).toBe('ALLOW');
    expect(response.body.provenance).toBeNull();
  });

  it('returns 503 without a decision when the embedding service is unavailable', async () => {
    createVoiceEmbedding.mockRejectedValue(
      new ServiceUnavailableError('Voice embedding service is unavailable'),
    );

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      success: false,
      message: 'Voice embedding service is unavailable',
    });
    expect(response.body).not.toHaveProperty('decision');
  });
});