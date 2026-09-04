const {
  evaluateTrainingAuthorization,
  CONSENT_MAX_AGE_DAYS,
  DATA_FRESHNESS_DAYS,
} = require('../utils/training-authorization.util');

const NOW = new Date('2026-09-01T12:00:00.000Z');

function daysAgo(n, from = NOW) {
  return new Date(from.getTime() - n * 24 * 60 * 60 * 1000);
}

function daysAhead(n, from = NOW) {
  return new Date(from.getTime() + n * 24 * 60 * 60 * 1000);
}

function validConsent(overrides = {}) {
  return {
    status: 'granted',
    allowAiTraining: true,
    grantedAt: daysAgo(30),
    expiresAt: daysAhead(365),
    ...overrides,
  };
}

function validSubject(overrides = {}) {
  return {
    dataCapturedAt: daysAgo(10),
    ...overrides,
  };
}

describe('evaluateTrainingAuthorization', () => {
  it('returns CONSENT_MISSING when no consent record exists', () => {
    const result = evaluateTrainingAuthorization(null, validSubject(), NOW);
    expect(result).toEqual({ allowed: false, reason: 'CONSENT_MISSING' });
  });

  it('returns CONSENT_NOT_GRANTED when status is not granted', () => {
    const result = evaluateTrainingAuthorization(
      validConsent({ status: 'revoked' }),
      validSubject(),
      NOW
    );
    expect(result).toEqual({ allowed: false, reason: 'CONSENT_NOT_GRANTED' });
  });

  it('returns TRAINING_NOT_PERMITTED when allowAiTraining is false', () => {
    const result = evaluateTrainingAuthorization(
      validConsent({ allowAiTraining: false }),
      validSubject(),
      NOW
    );
    expect(result).toEqual({ allowed: false, reason: 'TRAINING_NOT_PERMITTED' });
  });

  it('returns CONSENT_EXPIRED when now >= expiresAt', () => {
    const result = evaluateTrainingAuthorization(
      validConsent({ expiresAt: daysAgo(1) }),
      validSubject(),
      NOW
    );
    expect(result).toEqual({ allowed: false, reason: 'CONSENT_EXPIRED' });
  });

  it('returns CONSENT_STALE_REAFFIRM_REQUIRED when grantedAt exceeds max age', () => {
    const result = evaluateTrainingAuthorization(
      validConsent({ grantedAt: daysAgo(CONSENT_MAX_AGE_DAYS + 1) }),
      validSubject(),
      NOW
    );
    expect(result).toEqual({ allowed: false, reason: 'CONSENT_STALE_REAFFIRM_REQUIRED' });
  });

  it('returns DATA_STALE when dataCapturedAt is missing', () => {
    const result = evaluateTrainingAuthorization(
      validConsent(),
      { dataCapturedAt: null },
      NOW
    );
    expect(result).toEqual({ allowed: false, reason: 'DATA_STALE' });
  });

  it('returns DATA_STALE when dataCapturedAt exceeds freshness window', () => {
    const result = evaluateTrainingAuthorization(
      validConsent(),
      validSubject({ dataCapturedAt: daysAgo(DATA_FRESHNESS_DAYS + 1) }),
      NOW
    );
    expect(result).toEqual({ allowed: false, reason: 'DATA_STALE' });
  });

  it('returns allowed when all checks pass', () => {
    const result = evaluateTrainingAuthorization(validConsent(), validSubject(), NOW);
    expect(result).toEqual({ allowed: true, reason: null });
  });

  it('skips expiry check when expiresAt is null', () => {
    const result = evaluateTrainingAuthorization(
      validConsent({ expiresAt: null }),
      validSubject(),
      NOW
    );
    expect(result).toEqual({ allowed: true, reason: null });
  });
});
