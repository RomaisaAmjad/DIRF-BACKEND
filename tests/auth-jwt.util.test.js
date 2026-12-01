const {
  signLoginToken,
  verifyLoginToken,
} = require('../utils/auth-jwt.util');

describe('login JWT configuration', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  it('signs and verifies login tokens with the configured secret', () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-jwt-secret-for-auth-util';
    const user = {
      id: 'user-id',
      email: 'person@example.test',
      role: 'identity_subject',
    };

    const token = signLoginToken(user);

    expect(verifyLoginToken(token)).toMatchObject({
      type: 'login',
      user_id: user.id,
      email: user.email,
      role: user.role,
    });
  });

  it('does not use a built-in secret in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;

    expect(() => signLoginToken({ id: 'user-id', email: 'person@example.test' }))
      .toThrow('JWT_SECRET must be configured in production.');
  });
});
