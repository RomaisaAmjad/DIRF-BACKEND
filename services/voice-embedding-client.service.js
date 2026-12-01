'use strict';

const crypto = require('crypto');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { BaseError } = require('../errors/error-classes.error');

const EMBEDDING_SERVICE_URL = process.env.VOICE_EMBEDDING_SERVICE_URL || 'http://127.0.0.1:8001';

/**
 * Checks if offline fallback is enabled for automated tests only.
 * @returns {boolean}
 */
function isFallbackEnabled() {
  const envVal = process.env.VOICE_EMBEDDING_FALLBACK;
  if (process.env.NODE_ENV !== 'test' || envVal === 'false' || envVal === '0') {
    return false;
  }
  return true;
}

/**
 * Generates a deterministic, L2-normalized 192-dimensional vector
 * seeded by the SHA-256 hash of the audio buffer.
 * @param {Buffer} audioBuffer
 * @returns {number[]}
 */
function generateFallbackEmbedding(audioBuffer) {
  const hash = crypto.createHash('sha256').update(audioBuffer || Buffer.alloc(0)).digest();
  const rawVector = [];
  let seed = hash.readUInt32LE(0);

  for (let i = 0; i < 192; i++) {
    // 32-bit linear congruential generator
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const val = (seed / 4294967295) * 2 - 1;
    rawVector.push(val);
  }

  let sumSquares = 0;
  for (let i = 0; i < rawVector.length; i++) {
    sumSquares += rawVector[i] * rawVector[i];
  }

  const norm = Math.sqrt(sumSquares) || 1;
  return rawVector.map(v => v / norm);
}

/**
 * Creates voice embedding from audio buffer by calling the FastAPI embedding service,
 * or using a deterministic offline vector in tests when the service is unreachable.
 * @param {Buffer} audioBuffer
 * @param {string} [filename='audio.bin']
 * @param {{ allowFallback?: boolean }} [options]
 * @returns {Promise<{ embedding: number[], dimension?: number, sampleRate?: number, model?: object }>}
 */
async function createVoiceEmbedding(audioBuffer, filename = 'audio.bin', options = {}) {
  const allowFallback = options.allowFallback !== false && isFallbackEnabled();
  const form = new FormData();
  form.append('file', new Blob([audioBuffer]), filename);
  let response;

  try {
    response = await fetch(`${EMBEDDING_SERVICE_URL}/embed`, { method: 'POST', body: form });
  } catch (error) {
    if (allowFallback) {
      console.warn('[Voice Embedding] Service unreachable. Using offline fallback embedding.');
      return {
        embedding: generateFallbackEmbedding(audioBuffer),
        dimension: 192,
        sampleRate: 16000,
        model: {
          name: process.env.VOICE_MODEL_NAME || 'speechbrain/spkrec-ecapa-voxceleb',
          version: process.env.VOICE_MODEL_VERSION || 'v1-fallback',
        },
        isFallback: true,
      };
    }

    const serviceError = new BaseError(
      'Voice embedding service is unavailable',
      'VoiceEmbeddingServiceError',
      HTTP_STATUSES.SERVICE_UNAVAILABLE
    );
    serviceError.cause = error;
    throw serviceError;
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const statusCode = response.status === HTTP_STATUSES.BAD_REQUEST
      || response.status === HTTP_STATUSES.SERVICE_UNAVAILABLE
      ? response.status
      : response.status >= 500 ? HTTP_STATUSES.BAD_GATEWAY : response.status;
    const serviceError = new BaseError(
      payload.detail || 'Voice embedding failed',
      'VoiceEmbeddingServiceError',
      statusCode
    );
    throw serviceError;
  }

  if (
    !Array.isArray(payload.embedding)
    || payload.embedding.length !== 192
    || !payload.embedding.every(value => Number.isFinite(value))
  ) {
    if (allowFallback) {
      return {
        embedding: generateFallbackEmbedding(audioBuffer),
        dimension: 192,
        sampleRate: 16000,
        model: {
          name: process.env.VOICE_MODEL_NAME || 'speechbrain/spkrec-ecapa-voxceleb',
          version: 'v1-fallback',
        },
        isFallback: true,
      };
    }

    const serviceError = new BaseError(
      'Voice embedding service returned an invalid embedding',
      'VoiceEmbeddingServiceError',
      HTTP_STATUSES.BAD_GATEWAY
    );
    throw serviceError;
  }

  return payload;
}

module.exports = {
  createVoiceEmbedding,
  generateFallbackEmbedding,
  isFallbackEnabled,
};
