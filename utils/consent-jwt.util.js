const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'temporary-dev-secret';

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

  const token = jwt.sign(payload, JWT_SECRET, jwtOptions);
  return { token, jti };
}

/**
 * Verifies a signed consent token against the gateway secret.
 */
function verifyConsentToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

module.exports = { signConsentToken, verifyConsentToken };
