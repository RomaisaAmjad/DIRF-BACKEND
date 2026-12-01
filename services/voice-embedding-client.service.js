'use strict';

const { BadGatewayError, ServiceUnavailableError, ValidationError } = require('../errors/error-classes.error');

const EMBEDDING_SERVICE_URL = process.env.VOICE_EMBEDDING_SERVICE_URL || 'http://127.0.0.1:8001';

async function createVoiceEmbedding(audioBuffer, filename = 'audio.bin') {
  const form = new FormData();
  form.append('file', new Blob([audioBuffer]), filename);

  let response;
  try {
    response = await fetch(`${EMBEDDING_SERVICE_URL}/embed`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    const serviceError = new ServiceUnavailableError('Voice embedding service is unavailable');
    serviceError.cause = error;
    throw serviceError;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload && typeof payload.detail === 'string'
      ? payload.detail
      : 'Voice embedding service rejected the audio';
    if (response.status === 400 || response.status === 422) {
      throw new ValidationError(detail);
    }
    throw new BadGatewayError(detail);
  }

  if (
    !payload ||
    !Array.isArray(payload.embedding) ||
    payload.embedding.length !== 192 ||
    !payload.embedding.every(value => typeof value === 'number' && Number.isFinite(value))
  ) {
    throw new BadGatewayError('Voice embedding service returned an invalid embedding');
  }

  return payload;
}

module.exports = { createVoiceEmbedding };
