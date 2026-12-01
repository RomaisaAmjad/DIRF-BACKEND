const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Login sessions default to 8 hours — short enough that a stolen token
// doesn't stay useful for long, long enough someone isn't logged out mid-task.
const DEFAULT_LOGIN_TOKEN_TTL = '8h';
let developmentSecret;

function secret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production.');
  }
  developmentSecret ||= crypto.randomBytes(32).toString('hex');
  return developmentSecret;
}

function assertAuthSecretConfigured() {
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be configured in production.');
  }
}

function signLoginToken(user) {
  const payload = {
    type: 'login',
    user_id: user.id,
    email: user.email,
    role: user.role,
  };
  return jwt.sign(payload, secret(), { issuer: 'dirf-gateway', expiresIn: DEFAULT_LOGIN_TOKEN_TTL });
}

function verifyLoginToken(token) {
  const decoded = jwt.verify(token, secret(), { issuer: 'dirf-gateway' });
  if (decoded.type !== 'login') {
    throw new Error('Token is not a login token');
  }
  return decoded;
}

module.exports = {
  signLoginToken,
  verifyLoginToken,
  assertAuthSecretConfigured,
  DEFAULT_LOGIN_TOKEN_TTL,
};
