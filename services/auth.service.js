const { User } = require('../database/models');
const { comparePassword } = require('../utils/hash-password.util');
const { signLoginToken } = require('../utils/auth-jwt.util');
const { UserExistsError, AuthenticationError } = require('../errors/error-classes.error');

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
  };
}

async function signupUser({ email, password }) {
  const existing = await User.findOne({ where: { email } });
  if (existing) {
    throw new UserExistsError('An account with this email already exists');
  }

  // passwordHash starts out holding the PLAIN password on purpose — the User
  // model's beforeCreate hook (database/models/user.js) hashes it automatically
  // before it ever reaches the database. Public signup always creates an
  // identity_subject account; staff/admin accounts are not self-service.
  const user = await User.create({ email, passwordHash: password });

  const token = signLoginToken(user);
  return { user: publicUser(user), token };
}

async function loginUser({ email, password }) {
  const user = await User.findOne({ where: { email } });
  if (!user || !user.isActive) {
    throw new AuthenticationError('Invalid email or password');
  }

  const passwordMatches = await comparePassword(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AuthenticationError('Invalid email or password');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signLoginToken(user);
  return { user: publicUser(user), token };
}

module.exports = { signupUser, loginUser };
