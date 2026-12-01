const { User, IdentitySubject, sequelize } = require('../database/models');
const { comparePassword } = require('../utils/hash-password.util');
const { signLoginToken } = require('../utils/auth-jwt.util');
const { UserExistsError, AuthenticationError } = require('../errors/error-classes.error');

function publicUser(user, identitySubject) {
  return {
    id: user.id,
    subjectId: identitySubject ? identitySubject.id : null,
    fullName: user.fullName || null,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
  };
}

async function ensureIdentitySubject(user, transaction) {
  if (user.role !== 'identity_subject') return null;

  const existing = await IdentitySubject.findOne({
    where: { userId: user.id },
    transaction,
  });
  if (existing) return existing;

  return IdentitySubject.create({
    userId: user.id,
    externalRef: `user:${user.id}`,
    displayName: user.fullName || user.email,
  }, { transaction });
}

async function signupUser({ fullName, email, password }) {
  const result = await sequelize.transaction(async (transaction) => {
    const existing = await User.findOne({ where: { email }, transaction });
    if (existing) {
      throw new UserExistsError('An account with this email already exists');
    }

    // The model hashes passwordHash in its beforeCreate hook.
    const user = await User.create({
      ...(fullName ? { fullName } : {}),
      email,
      passwordHash: password,
    }, { transaction });
    const identitySubject = await ensureIdentitySubject(user, transaction);
    return { user, identitySubject };
  });

  const token = signLoginToken(result.user);
  return { user: publicUser(result.user, result.identitySubject), token };
}

async function loginUser({ email, password }) {
  const result = await sequelize.transaction(async (transaction) => {
    const user = await User.findOne({ where: { email }, transaction });
    if (!user || !user.isActive) {
      throw new AuthenticationError('Invalid email or password');
    }

    const passwordMatches = await comparePassword(password, user.passwordHash);
    if (!passwordMatches) {
      throw new AuthenticationError('Invalid email or password');
    }

    user.lastLoginAt = new Date();
    await user.save({ transaction });
    const identitySubject = await ensureIdentitySubject(user, transaction);
    return { user, identitySubject };
  });

  const token = signLoginToken(result.user);
  return { user: publicUser(result.user, result.identitySubject), token };
}

module.exports = { signupUser, loginUser };
