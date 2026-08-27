const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Consent approvals default to a 30-day token lifetime when the consent record
// itself has no explicit expiry, so the JWT should never outlive the consent it represents.
const DEFAULT_CONSENT_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

function secret() {
  return process.env.JWT_SECRET || 'development-secret';
}

/**
 * Signs a JWT "receipt" for one consent approval and returns both the signed
 * token and its jti, so the caller can store both on the ConsentRecord row
 * (jwtToken / jwtJti) in the same insert.
 */
function signConsentToken({ subjectId, requestingAppId, scope, expiresAt }) {
  const jti = crypto.randomUUID();

  const payload = {
    type: 'consent',
    jti,
    sub: subjectId,
    app: requestingAppId,
    scope,
  };

  let expiresIn = DEFAULT_CONSENT_TOKEN_TTL_SECONDS;
  if (expiresAt) {
    const secondsUntilExpiry = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
    expiresIn = Math.max(1, secondsUntilExpiry);
  }

  const token = jwt.sign(payload, secret(), { issuer: 'dirf-gateway', expiresIn });
  return { token, jti };
}

/**
 * Verifies a presented consent JWT and returns its decoded payload.
 * Throws if the token is invalid, expired, or was not signed as a consent token.
 */
function verifyConsentToken(token) {
  const decoded = jwt.verify(token, secret(), { issuer: 'dirf-gateway' });
  if (decoded.type !== 'consent') {
    throw new Error('Token is not a consent token');
  }
  return decoded;
}

module.exports = { signConsentToken, verifyConsentToken, DEFAULT_CONSENT_TOKEN_TTL_SECONDS };
