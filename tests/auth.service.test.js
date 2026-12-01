jest.mock('../database/models', () => ({
  sequelize: {
    transaction: jest.fn(async (callback) => callback({ id: 'transaction' })),
  },
  User: {
    findOne: jest.fn(),
    create: jest.fn(),
  },
  IdentitySubject: {
    findOne: jest.fn(),
    create: jest.fn(),
  },
}));

jest.mock('../utils/auth-jwt.util', () => ({
  signLoginToken: jest.fn().mockReturnValue('signed-token'),
}));

const { User, IdentitySubject } = require('../database/models');
const { signupUser } = require('../services/auth.service');

describe('signupUser', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    User.findOne.mockResolvedValue(null);
    User.create.mockResolvedValue({
      id: 'user-id',
      fullName: 'Jane Doe',
      email: 'jane@example.test',
      role: 'identity_subject',
      isActive: true,
      lastLoginAt: null,
    });
    IdentitySubject.findOne.mockResolvedValue(null);
    IdentitySubject.create.mockResolvedValue({
      id: 'subject-id',
      userId: 'user-id',
    });
  });

  it('persists and returns the supplied full name', async () => {
    const result = await signupUser({
      fullName: 'Jane Doe',
      email: 'jane@example.test',
      password: 'secure-password',
    });

    expect(User.create).toHaveBeenCalledWith(
      {
        fullName: 'Jane Doe',
        email: 'jane@example.test',
        passwordHash: 'secure-password',
      },
      { transaction: { id: 'transaction' } },
    );
    expect(IdentitySubject.create).toHaveBeenCalledWith(
      {
        userId: 'user-id',
        externalRef: 'user:user-id',
        displayName: 'Jane Doe',
      },
      { transaction: { id: 'transaction' } },
    );
    expect(result.user.fullName).toBe('Jane Doe');
    expect(result.user.subjectId).toBe('subject-id');
    expect(result.token).toBe('signed-token');
  });
});
