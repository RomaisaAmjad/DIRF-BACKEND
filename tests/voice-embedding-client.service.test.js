'use strict';

jest.setTimeout(30000);

const {
  createVoiceEmbedding,
  generateFallbackEmbedding,
} = require('../services/voice-embedding-client.service');

describe('Voice Embedding Client Fallback', () => {
  const originalEnv = process.env.VOICE_EMBEDDING_FALLBACK;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.VOICE_EMBEDDING_FALLBACK = 'true';
  });

  afterEach(() => {
    process.env.VOICE_EMBEDDING_FALLBACK = originalEnv;
    process.env.NODE_ENV = originalNodeEnv;
    global.fetch = originalFetch;
  });

  it('generates a deterministic 192-dimensional L2-normalized vector from buffer', () => {
    const audioA = Buffer.from('audio_sample_bytes_alpha_123');
    const audioB = Buffer.from('audio_sample_bytes_alpha_123');
    const audioC = Buffer.from('audio_sample_bytes_beta_456');

    const vecA = generateFallbackEmbedding(audioA);
    const vecB = generateFallbackEmbedding(audioB);
    const vecC = generateFallbackEmbedding(audioC);

    expect(Array.isArray(vecA)).toBe(true);
    expect(vecA.length).toBe(192);
    expect(vecB.length).toBe(192);

    // Same input produces exact same output
    expect(vecA).toEqual(vecB);

    // Different input produces different output
    expect(vecA).not.toEqual(vecC);

    // L2 norm must be approximately 1.0
    const norm = Math.sqrt(vecA.reduce((sum, val) => sum + val * val, 0));
    expect(norm).toBeCloseTo(1.0, 5);
  });

  it('uses offline fallback and logs warning when Python server is unreachable', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    // Simulate connection failure (e.g., connection refused)
    global.fetch = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:8001'));

    const audio = Buffer.from('recorded voice clip test');
    const result = await createVoiceEmbedding(audio, 'clip.wav');

    expect(result).toBeDefined();
    expect(Array.isArray(result.embedding)).toBe(true);
    expect(result.embedding.length).toBe(192);
    expect(result.isFallback).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Using offline fallback embedding')
    );

    warnSpy.mockRestore();
  });

  it('produces identical vectors across calls when offline', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Network timeout'));

    const audio = Buffer.from('deterministic audio data');
    const result1 = await createVoiceEmbedding(audio);
    const result2 = await createVoiceEmbedding(audio);

    expect(result1.embedding).toEqual(result2.embedding);
  });

  it('throws 503 when VOICE_EMBEDDING_FALLBACK is set to false and server is unreachable', async () => {
    process.env.VOICE_EMBEDDING_FALLBACK = 'false';
    global.fetch = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:8001'));

    const audio = Buffer.from('test audio');
    await expect(createVoiceEmbedding(audio)).rejects.toMatchObject({
      message: 'Voice embedding service is unavailable',
      statusCode: 503,
    });
  });

  it('does not use the offline fallback when explicitly disabled for enrollment', async () => {
    process.env.VOICE_EMBEDDING_FALLBACK = 'true';
    global.fetch = jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:8001'));

    await expect(
      createVoiceEmbedding(Buffer.from('test audio'), 'clip.wav', { allowFallback: false })
    ).rejects.toMatchObject({
      message: 'Voice embedding service is unavailable',
      statusCode: 503,
    });
  });

  it('does not use the offline fallback outside automated tests', async () => {
    process.env.NODE_ENV = 'development';
    process.env.VOICE_EMBEDDING_FALLBACK = 'true';
    global.fetch = jest.fn().mockRejectedValue(new Error('connection refused'));

    await expect(createVoiceEmbedding(Buffer.from('test audio'))).rejects.toMatchObject({
      message: 'Voice embedding service is unavailable',
      statusCode: 503,
    });
  });

  it('rejects invalid service output when fallback is disabled', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: Array(192).fill(Number.NaN) }),
    });

    await expect(
      createVoiceEmbedding(Buffer.from('test audio'), 'clip.wav', { allowFallback: false })
    ).rejects.toMatchObject({
      message: 'Voice embedding service returned an invalid embedding',
      statusCode: 502,
    });
  });

  it('uses normal server response when Python server is running', async () => {
    const mockEmbedding = Array.from({ length: 192 }, () => 0.05);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: mockEmbedding,
        dimension: 192,
        model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
      }),
    });

    const audio = Buffer.from('sample audio');
    const result = await createVoiceEmbedding(audio);

    expect(result.embedding).toEqual(mockEmbedding);
    expect(result.isFallback).toBeUndefined();
  });
});

