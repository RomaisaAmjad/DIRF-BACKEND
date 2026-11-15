const jwt = require('jsonwebtoken');

/**
 * TEMPORARY STUB — Consent module's real JWT signing logic is not
 * yet implemented (config/jwt.config.js and this file were both
 * missing). This unblocks local testing only. Whoever owns the
 * Consent module needs to replace this with the real implementation.
 */
function signConsentToken({ subjectId, requestingAppId, scope, expiresAt }) {
  const jti = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const token = jwt.sign(
    { subjectId, requestingAppId, scope, jti, sub: subjectId, app: requestingAppId },
    process.env.JWT_SECRET || 'temporary-dev-secret',
    { expiresIn: '1h' }
  );
  return { token, jti };
}

function verifyConsentToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET || 'temporary-dev-secret');
}

module.exports = { signConsentToken, verifyConsentToken };