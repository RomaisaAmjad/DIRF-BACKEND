const CONSENT_MAX_AGE_DAYS = Number(process.env.TRAINING_CONSENT_MAX_AGE_DAYS || 180);
const DATA_FRESHNESS_DAYS = Number(process.env.TRAINING_DATA_FRESHNESS_DAYS || 90);

const daysBetween = (a, b) => Math.abs(a - b) / (1000 * 60 * 60 * 24);

/**
 * Evaluate whether AI training on a subject's data is authorized.
 * Runs six checks in order; first failure wins (fail closed).
 */
function evaluateTrainingAuthorization(consentRecord, identitySubject, now = new Date()) {
  if (!consentRecord) {
    return { allowed: false, reason: 'CONSENT_MISSING' };
  }
  if (consentRecord.status !== 'granted') {
    return { allowed: false, reason: 'CONSENT_NOT_GRANTED' };
  }
  if (!consentRecord.allowAiTraining) {
    return { allowed: false, reason: 'TRAINING_NOT_PERMITTED' };
  }
  if (consentRecord.expiresAt && now >= new Date(consentRecord.expiresAt)) {
    return { allowed: false, reason: 'CONSENT_EXPIRED' };
  }
  if (daysBetween(now, new Date(consentRecord.grantedAt)) > CONSENT_MAX_AGE_DAYS) {
    return { allowed: false, reason: 'CONSENT_STALE_REAFFIRM_REQUIRED' };
  }
  const capturedAt = identitySubject?.dataCapturedAt;
  if (!capturedAt || daysBetween(now, new Date(capturedAt)) > DATA_FRESHNESS_DAYS) {
    return { allowed: false, reason: 'DATA_STALE' };
  }

  return { allowed: true, reason: null };
}

module.exports = { evaluateTrainingAuthorization, CONSENT_MAX_AGE_DAYS, DATA_FRESHNESS_DAYS };
