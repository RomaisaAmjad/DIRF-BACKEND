const jwt = require('jsonwebtoken');
const crypto = require('crypto');

let developmentSecret;

function secret() {
  if (process.env.CONSENT_JWT_SECRET) return process.env.CONSENT_JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CONSENT_JWT_SECRET must be configured in production.');
  }
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  developmentSecret ||= crypto.randomBytes(32).toString('hex');
  return developmentSecret;
}

function assertConsentSecretConfigured() {
  if (process.env.NODE_ENV === 'production' && !process.env.CONSENT_JWT_SECRET) {
    throw new Error('CONSENT_JWT_SECRET must be configured in production.');
  }
}

/**
 * Signs a cryptographic consent JWT embedding identity subject,
 * requesting application, permission flags, and unique JTI token ID.
 */
function signConsentToken({
  subjectId,
  requestingAppId,
  scope,
  allowVoiceVerification,
  allowAiTraining,
  allowCommercialUse,
  expiresAt,
}) {
  const jti = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const payload = {
    jti,
    sub: subjectId,
    subjectId,
    app: requestingAppId || null,
    requestingAppId: requestingAppId || null,
    scope: scope || 'voice_clone',
    allowVoiceVerification: Boolean(allowVoiceVerification),
    allowAiTraining: Boolean(allowAiTraining),
    allowCommercialUse: Boolean(allowCommercialUse),
  };

  const jwtOptions = {
    issuer: 'aegis-dirf-gateway',
  };

  if (expiresAt) {
    const expUnix = Math.floor(new Date(expiresAt).getTime() / 1000);
    const nowUnix = Math.floor(Date.now() / 1000);
    if (expUnix > nowUnix) {
      jwtOptions.expiresIn = expUnix - nowUnix;
    } else {
      jwtOptions.expiresIn = '1h';
    }
  } else {
    jwtOptions.expiresIn = '365d';
  }

  const token = jwt.sign(payload, secret(), jwtOptions);
  return { token, jti };
}

/**
 * Verifies a signed consent token against the gateway secret.
 */
function verifyConsentToken(token) {
  return jwt.verify(token, secret());
}

module.exports = {
  signConsentToken,
  verifyConsentToken,
  assertConsentSecretConfigured,
};
