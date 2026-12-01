const {
  signConsentToken,
  verifyConsentToken,
} = require('../utils/consent-jwt.util');

describe('consent JWT configuration', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalConsentSecret = process.env.CONSENT_JWT_SECRET;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
    if (originalConsentSecret === undefined) delete process.env.CONSENT_JWT_SECRET;
    else process.env.CONSENT_JWT_SECRET = originalConsentSecret;
  });

  it('uses the configured consent secret', () => {
    process.env.NODE_ENV = 'test';
    process.env.CONSENT_JWT_SECRET = 'test-consent-jwt-secret';
    const { token } = signConsentToken({
      subjectId: 'subject-id',
      allowVoiceVerification: true,
    });

    expect(verifyConsentToken(token)).toMatchObject({
      sub: 'subject-id',
      allowVoiceVerification: true,
    });
  });

  it('requires a separate consent secret in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.CONSENT_JWT_SECRET = '';
    process.env.JWT_SECRET = 'a-valid-login-secret';

    expect(() => signConsentToken({ subjectId: 'subject-id' }))
      .toThrow('CONSENT_JWT_SECRET must be configured in production.');
  });
});
