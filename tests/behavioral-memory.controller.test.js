jest.mock('../database/models', () => ({
  User: {
    findByPk: jest.fn(),
  },
  IdentitySubject: {
    findByPk: jest.fn(),
  },
  BehavioralSnapshot: {},
  DriftHistory: {
    findAndCountAll: jest.fn(),
  },
}));

jest.mock('../utils/auth-jwt.util', () => ({
  verifyLoginToken: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const {
  User,
  IdentitySubject,
  DriftHistory,
} = require('../database/models');
const { verifyLoginToken } = require('../utils/auth-jwt.util');
const behavioralMemoryRoutes = require('../routes/behavioral-memory.route');
const errorHandler = require('../middlewares/global-error-handler.middleware');

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';
const SUBJECT_A_ID = '33333333-3333-4333-8333-333333333333';
const SUBJECT_B_ID = '44444444-4444-4444-8444-444444444444';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/behavioral-memory', behavioralMemoryRoutes);
  app.use(errorHandler);
  return app;
}

function authenticateAs(userId, role = 'identity_subject') {
  verifyLoginToken.mockReturnValue({ user_id: userId });
  User.findByPk.mockResolvedValue({
    id: userId,
    role,
    isActive: true,
  });
}

describe('Behavioral Memory routes & controller authorization', () => {
  const app = buildApp();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 for unauthenticated requests', async () => {
    const res = await request(app).get(`/api/behavioral-memory/${SUBJECT_A_ID}/drift-history`);

    expect(res.status).toBe(401);
    expect(IdentitySubject.findByPk).not.toHaveBeenCalled();
    expect(DriftHistory.findAndCountAll).not.toHaveBeenCalled();
  });

  it('allows an authenticated user to read their own subject drift history', async () => {
    authenticateAs(USER_A_ID);
    IdentitySubject.findByPk.mockResolvedValue({
      id: SUBJECT_A_ID,
      userId: USER_A_ID,
      externalRef: 'ext-a',
      displayName: 'User A',
    });
    DriftHistory.findAndCountAll.mockResolvedValue({
      rows: [
        {
          toJSON: () => ({
            id: '55555555-5555-4555-8555-555555555555',
            subjectId: SUBJECT_A_ID,
            driftScore: 0.02,
            driftLevel: 'stable',
          }),
        },
      ],
      count: 1,
    });

    const res = await request(app)
      .get(`/api/behavioral-memory/${SUBJECT_A_ID}/drift-history`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(200);
    expect(res.body.subjectId).toBe(SUBJECT_A_ID);
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.total).toBe(1);
  });

  it('rejects reading another user subject drift history with 403', async () => {
    authenticateAs(USER_A_ID);
    IdentitySubject.findByPk.mockResolvedValue({
      id: SUBJECT_B_ID,
      userId: USER_B_ID,
      externalRef: 'ext-b',
      displayName: 'User B',
    });

    const res = await request(app)
      .get(`/api/behavioral-memory/${SUBJECT_B_ID}/drift-history`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(403);
    expect(DriftHistory.findAndCountAll).not.toHaveBeenCalled();
  });

  it('returns 404 for a nonexistent subject', async () => {
    authenticateAs(USER_A_ID);
    IdentitySubject.findByPk.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/behavioral-memory/${SUBJECT_A_ID}/drift-history`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(404);
    expect(DriftHistory.findAndCountAll).not.toHaveBeenCalled();
  });

  it('returns 400 for an invalid subjectId UUID', async () => {
    authenticateAs(USER_A_ID);

    const res = await request(app)
      .get('/api/behavioral-memory/not-a-uuid/drift-history')
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(400);
    expect(IdentitySubject.findByPk).not.toHaveBeenCalled();
  });

  it('returns 400 for an invalid driftLevel', async () => {
    authenticateAs(USER_A_ID);
    IdentitySubject.findByPk.mockResolvedValue({
      id: SUBJECT_A_ID,
      userId: USER_A_ID,
      externalRef: 'ext-a',
      displayName: 'User A',
    });

    const res = await request(app)
      .get(`/api/behavioral-memory/${SUBJECT_A_ID}/drift-history?driftLevel=extreme`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(400);
    expect(DriftHistory.findAndCountAll).not.toHaveBeenCalled();
  });

  it('preserves driftLevel filtering and pagination behavior', async () => {
    authenticateAs(USER_A_ID);
    IdentitySubject.findByPk.mockResolvedValue({
      id: SUBJECT_A_ID,
      userId: USER_A_ID,
      externalRef: 'ext-a',
      displayName: 'User A',
    });
    DriftHistory.findAndCountAll.mockResolvedValue({
      rows: [],
      count: 25,
    });

    const res = await request(app)
      .get(`/api/behavioral-memory/${SUBJECT_A_ID}/drift-history?driftLevel=high&page=2&pageSize=10`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(200);
    expect(DriftHistory.findAndCountAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { subjectId: SUBJECT_A_ID, driftLevel: 'high' },
        limit: 10,
        offset: 10,
      })
    );
    expect(res.body.page).toBe(2);
    expect(res.body.pageSize).toBe(10);
    expect(res.body.totalPages).toBe(3);
  });
});
