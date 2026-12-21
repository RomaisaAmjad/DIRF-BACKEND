jest.mock('../database/models', () => ({
  User: {
    findByPk: jest.fn(),
  },
  ClientApplication: {
    findOne: jest.fn(),
  },
  IdentitySubject: {
    findByPk: jest.fn(),
  },
  Alert: {
    create: jest.fn(),
    findAll: jest.fn(),
    findByPk: jest.fn(),
    count: jest.fn(),
  },
}));

jest.mock('../utils/auth-jwt.util', () => ({
  verifyLoginToken: jest.fn(),
}));

jest.mock('../utils/hash-password.util', () => ({
  comparePassword: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const {
  User,
  ClientApplication,
  IdentitySubject,
  Alert,
} = require('../database/models');
const { verifyLoginToken } = require('../utils/auth-jwt.util');
const { comparePassword } = require('../utils/hash-password.util');
const alertRoutes = require('../routes/alertRoutes');
const errorHandler = require('../middlewares/global-error-handler.middleware');

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';
const ALERT_A_ID = '33333333-3333-4333-8333-333333333333';
const CLIENT_APP_ID = '44444444-4444-4444-8444-444444444444';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/alerts', alertRoutes);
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

function authenticateClient() {
  ClientApplication.findOne.mockResolvedValue({
    id: CLIENT_APP_ID,
    apiKey: 'test-client-key',
    apiSecretHash: 'hashed-secret',
    isActive: true,
  });
  comparePassword.mockResolvedValue(true);
}

describe('Alerts routes & controller authorization', () => {
  const app = buildApp();

  beforeEach(() => {
    jest.clearAllMocks();
    IdentitySubject.findByPk.mockResolvedValue(null);
  });

  it('returns 401 for unauthenticated alert reads', async () => {
    const [listRes, unreadRes, statsRes] = await Promise.all([
      request(app).get(`/api/alerts?userId=${USER_A_ID}`),
      request(app).get(`/api/alerts/unread?userId=${USER_A_ID}`),
      request(app).get(`/api/alerts/stats?userId=${USER_A_ID}`),
    ]);

    expect(listRes.status).toBe(401);
    expect(unreadRes.status).toBe(401);
    expect(statsRes.status).toBe(401);
    expect(Alert.findAll).not.toHaveBeenCalled();
    expect(Alert.count).not.toHaveBeenCalled();
  });

  it('returns 401 for unauthenticated mark-as-read requests', async () => {
    const [patchRes, putRes] = await Promise.all([
      request(app).patch(`/api/alerts/${ALERT_A_ID}/read`),
      request(app).put(`/api/alerts/${ALERT_A_ID}/read`),
    ]);

    expect(patchRes.status).toBe(401);
    expect(putRes.status).toBe(401);
    expect(Alert.findByPk).not.toHaveBeenCalled();
  });

  it('uses req.actor.id for authenticated reads even when a different userId query is supplied', async () => {
    authenticateAs(USER_A_ID);
    Alert.findAll.mockResolvedValue([{ id: ALERT_A_ID, user_id: USER_A_ID }]);
    Alert.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1);

    const listRes = await request(app)
      .get(`/api/alerts?userId=${USER_B_ID}`)
      .set('Authorization', 'Bearer valid-token');

    const unreadRes = await request(app)
      .get(`/api/alerts/unread?userId=${USER_B_ID}`)
      .set('Authorization', 'Bearer valid-token');

    const statsRes = await request(app)
      .get(`/api/alerts/stats?userId=${USER_B_ID}`)
      .set('Authorization', 'Bearer valid-token');

    expect(listRes.status).toBe(200);
    expect(unreadRes.status).toBe(200);
    expect(statsRes.status).toBe(200);

    expect(Alert.findAll).toHaveBeenNthCalledWith(1, {
      where: { user_id: USER_A_ID },
      order: [['createdAt', 'DESC']],
    });
    expect(Alert.findAll).toHaveBeenNthCalledWith(2, {
      where: { user_id: USER_A_ID, is_read: false },
      order: [['createdAt', 'DESC']],
    });
    expect(Alert.count).toHaveBeenNthCalledWith(1, {
      where: { user_id: USER_A_ID },
    });
  });

  it('allows a user to mark their own alert as read', async () => {
    authenticateAs(USER_A_ID);
    const alertRecord = {
      id: ALERT_A_ID,
      user_id: USER_A_ID,
      is_read: false,
      update: jest.fn().mockImplementation(async (fields) => {
        Object.assign(alertRecord, fields);
        return alertRecord;
      }),
    };
    Alert.findByPk.mockResolvedValue(alertRecord);

    const res = await request(app)
      .patch(`/api/alerts/${ALERT_A_ID}/read`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(alertRecord.update).toHaveBeenCalledWith({ is_read: true });
  });

  it('rejects marking another user alert as read with 403', async () => {
    authenticateAs(USER_B_ID);
    const alertRecord = {
      id: ALERT_A_ID,
      user_id: USER_A_ID,
      is_read: false,
      update: jest.fn(),
    };
    Alert.findByPk.mockResolvedValue(alertRecord);

    const res = await request(app)
      .patch(`/api/alerts/${ALERT_A_ID}/read`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(403);
    expect(alertRecord.update).not.toHaveBeenCalled();
  });

  it('returns 404 when marking a missing alert as read', async () => {
    authenticateAs(USER_A_ID);
    Alert.findByPk.mockResolvedValue(null);

    const res = await request(app)
      .patch(`/api/alerts/${ALERT_A_ID}/read`)
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(404);
  });

  it('returns 401 for unauthenticated trigger requests', async () => {
    const res = await request(app)
      .post('/api/alerts/trigger')
      .send({ userId: USER_A_ID, decision: 'DENY', message: 'Blocked' });

    expect(res.status).toBe(401);
    expect(Alert.create).not.toHaveBeenCalled();
  });

  it('preserves ALLOW suppression and DENY/BORDERLINE alert creation for authenticated client apps', async () => {
    authenticateClient();

    const allowRes = await request(app)
      .post('/api/alerts/trigger')
      .set('x-api-key', 'test-client-key')
      .set('x-api-secret', 'test-client-secret')
      .send({ userId: USER_A_ID, decision: 'ALLOW', message: 'Routine match' });

    expect(allowRes.status).toBe(200);
    expect(allowRes.body.triggered).toBe(false);
    expect(Alert.create).not.toHaveBeenCalled();

    Alert.create.mockResolvedValue({
      id: ALERT_A_ID,
      user_id: USER_A_ID,
      decision: 'DENY',
      severity: 'CRITICAL',
      message: 'Clone detected',
      is_read: false,
    });
    Alert.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1);

    const denyRes = await request(app)
      .post('/api/alerts/trigger')
      .set('x-api-key', 'test-client-key')
      .set('x-api-secret', 'test-client-secret')
      .send({ userId: USER_A_ID, decision: 'DENY', message: 'Clone detected' });

    expect(denyRes.status).toBe(201);
    expect(denyRes.body.triggered).toBe(true);
    expect(Alert.create).toHaveBeenCalledWith({
      user_id: USER_A_ID,
      decision: 'DENY',
      severity: 'CRITICAL',
      message: 'Clone detected',
      is_read: false,
    });

    Alert.create.mockResolvedValue({
      id: ALERT_A_ID,
      user_id: USER_A_ID,
      decision: 'BORDERLINE',
      severity: 'HIGH',
      message: 'Borderline match',
      is_read: false,
    });
    Alert.count
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2);

    const borderlineRes = await request(app)
      .post('/api/alerts/trigger')
      .set('x-api-key', 'test-client-key')
      .set('x-api-secret', 'test-client-secret')
      .send({ userId: USER_A_ID, decision: 'BORDERLINE', message: 'Borderline match' });

    expect(borderlineRes.status).toBe(201);
    expect(borderlineRes.body.triggered).toBe(true);
    expect(Alert.create).toHaveBeenCalledWith({
      user_id: USER_A_ID,
      decision: 'BORDERLINE',
      severity: 'HIGH',
      message: 'Borderline match',
      is_read: false,
    });
  });
});
