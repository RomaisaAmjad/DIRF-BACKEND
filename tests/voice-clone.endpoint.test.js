jest.mock('../middlewares/authenticate-client-app.middleware', () => (req, res, next) => {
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

const request = require('supertest');
const app = require('../app');
const { createVoiceEmbedding } = require('../services/voice-embedding-client.service');
const {
  findClosestVoiceSubject,
  hasValidVoiceConsent,
} = require('../services/voice-clone-search.service');
const { createAuditLog } = require('../services/audit-log.service');
const { recordFeedEvent } = require('../services/transparency-feed.service');

const SUBJECT_ID = '00000000-0000-0000-0000-000000000002';
const embeddingResponse = {
  embedding: Array(192).fill(0),
  model: { name: 'test-model', version: 'v1' },
};

beforeEach(() => {
  jest.clearAllMocks();
  createVoiceEmbedding.mockResolvedValue(embeddingResponse);
  findClosestVoiceSubject.mockResolvedValue({ subjectId: SUBJECT_ID, similarity: 0.9 });
  hasValidVoiceConsent.mockResolvedValue(true);
  createAuditLog.mockResolvedValue({});
  recordFeedEvent.mockResolvedValue({});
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
    });
    expect(Object.keys(response.body).sort()).toEqual([
      'confidence', 'decision', 'match', 'model', 'processedAt', 'requestId',
      'similarity', 'subjectId', 'thresholds',
    ]);
    expect(recordFeedEvent).toHaveBeenCalledTimes(1);
  });

  it('returns ALLOW with a null subject when no embeddings exist', async () => {
    findClosestVoiceSubject.mockResolvedValue(null);

    const response = await request(app)
      .post('/api/clone-detection/verify')
      .attach('file', Buffer.from('audio'), 'sample.wav');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ subjectId: null, match: false, decision: 'ALLOW' });
    expect(hasValidVoiceConsent).not.toHaveBeenCalled();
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
});