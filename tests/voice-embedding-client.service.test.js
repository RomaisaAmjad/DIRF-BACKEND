'use strict';

jest.setTimeout(30000);

const { createVoiceEmbedding } = require('../services/voice-embedding-client.service');

describe('Voice Embedding Client', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns a valid embedding from the model service', async () => {
    const mockEmbedding = Array.from({ length: 192 }, () => 0.05);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: mockEmbedding,
        dimension: 192,
        model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
      }),
    });

    const result = await createVoiceEmbedding(Buffer.from('sample audio'));

    expect(result.embedding).toEqual(mockEmbedding);
  });

  it('returns 503 instead of inventing an embedding when the service is unreachable', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));

    await expect(createVoiceEmbedding(Buffer.from('sample audio'))).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      statusCode: 503,
      message: 'Voice embedding service is unavailable',
    });
  });

  it('maps an upstream server error to 502', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'model failed' }),
    });

    await expect(createVoiceEmbedding(Buffer.from('sample audio'))).rejects.toMatchObject({
      name: 'BadGatewayError',
      statusCode: 502,
      message: 'model failed',
    });
  });

  it('rejects malformed embeddings from an otherwise successful response', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2] }),
    });

    await expect(createVoiceEmbedding(Buffer.from('sample audio'))).rejects.toMatchObject({
      name: 'BadGatewayError',
      statusCode: 502,
    });
  });

  it('rejects non-finite embedding values', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: Array(192).fill(Number.NaN) }),
    });

    await expect(createVoiceEmbedding(Buffer.from('sample audio'))).rejects.toMatchObject({
      name: 'BadGatewayError',
      statusCode: 502,
    });
  });

  it('maps unsupported audio to a validation error', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ detail: 'Unsupported audio format' }),
    });

    await expect(createVoiceEmbedding(Buffer.from('sample audio'))).rejects.toMatchObject({
      name: 'ValidationError',
      statusCode: 400,
      message: 'Unsupported audio format',
    });
  });
});
