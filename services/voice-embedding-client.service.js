const { HTTP_STATUSES } = require('../enums/http-status.enum');

const EMBEDDING_SERVICE_URL = process.env.VOICE_EMBEDDING_SERVICE_URL || 'http://127.0.0.1:8001';

async function createVoiceEmbedding(audioBuffer, filename = 'audio.bin') {
  const form = new FormData();
  form.append('file', new Blob([audioBuffer]), filename);

  let response;
  try {
    response = await fetch(`${EMBEDDING_SERVICE_URL}/embed`, { method: 'POST', body: form });
  } catch (error) {
    const serviceError = new Error('Voice embedding service is unavailable');
    serviceError.statusCode = HTTP_STATUSES.SERVICE_UNAVAILABLE;
    serviceError.cause = error;
    throw serviceError;
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const serviceError = new Error(payload.detail || 'Voice embedding failed');
    serviceError.statusCode = response.status === HTTP_STATUSES.BAD_REQUEST
      ? HTTP_STATUSES.BAD_REQUEST
      : response.status >= 500 ? HTTP_STATUSES.BAD_GATEWAY : response.status;
    throw serviceError;
  }

  if (!Array.isArray(payload.embedding) || payload.embedding.length !== 192) {
    const serviceError = new Error('Voice embedding service returned an invalid embedding');
    serviceError.statusCode = HTTP_STATUSES.BAD_GATEWAY;
    throw serviceError;
  }

  return payload;
}

module.exports = { createVoiceEmbedding };