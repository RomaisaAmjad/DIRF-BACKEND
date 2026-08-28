const assert = require('assert/strict');
const db = require('../database/models');
const { signupUser, loginUser } = require('../services/auth.service');
const { verifyLoginToken } = require('../utils/auth-jwt.util');

async function verify() {
  const email = `verify-auth-${Date.now()}@example.test`;
  const password = 'a-strong-password-1';

  // signup: creates the account and hands back a working login token
  const { user, token } = await signupUser({ email, password });
  assert.ok(user.id, 'expected a new user id');
  assert.equal(user.email, email);
  assert.equal(user.role, 'identity_subject', 'public signup should always default to identity_subject');
  assert.equal(user.isActive, true);
  assert.ok(token, 'expected a signed login token back from signup');

  const decoded = verifyLoginToken(token);
  assert.equal(decoded.user_id, user.id, 'token must identify the same user that was created');
  assert.equal(decoded.email, email);
  assert.equal(decoded.type, 'login');

  // signing up again with the same email must be rejected, not silently allowed
  await assert.rejects(
    () => signupUser({ email, password }),
    /already exists/,
    'expected duplicate signup to be rejected'
  );

  // login with the correct password succeeds and returns a fresh valid token
  const loginResult = await loginUser({ email, password });
  assert.ok(loginResult.token);
  const decodedLogin = verifyLoginToken(loginResult.token);
  assert.equal(decodedLogin.user_id, user.id);

  // lastLoginAt should now be set on the record after a successful login
  const dbUser = await db.User.findByPk(user.id);
  assert.ok(dbUser.lastLoginAt, 'expected lastLoginAt to be stamped after login');

  // login with the wrong password must be rejected
  await assert.rejects(
    () => loginUser({ email, password: 'totally-the-wrong-password' }),
    /Invalid email or password/,
    'expected wrong password to be rejected'
  );

  // login with an email that was never signed up must be rejected the same way
  // (not a different error — that would leak which emails exist)
  await assert.rejects(
    () => loginUser({ email: `nobody-${Date.now()}@example.test`, password }),
    /Invalid email or password/,
    'expected unknown email to be rejected with the same generic message'
  );

  console.log('Auth verification passed (signup + login + token round-trip + rejection paths)');
}

verify().catch((error) => {
  console.error('Auth verification failed:', error.message);
  process.exitCode = 1;
}).finally(() => db.sequelize.close());
