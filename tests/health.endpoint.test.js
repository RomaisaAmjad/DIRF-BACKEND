jest.mock('../database/models', () => ({
  sequelize: {
    authenticate: jest.fn(),
  },
}));

const request = require('supertest');
const app = require('../app');
const { sequelize } = require('../database/models');

describe('GET /api/health', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports readiness when the database is reachable', async () => {
    sequelize.authenticate.mockResolvedValue(undefined);

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      dependencies: { database: 'ok' },
    });
  });

  it('reports an unavailable database as not ready', async () => {
    sequelize.authenticate.mockRejectedValue(new Error('connection refused'));

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      status: 'degraded',
      dependencies: { database: 'unavailable' },
    });
    expect(response.body).not.toHaveProperty('error');
  });

  it('keeps liveness healthy when the database is down', async () => {
    sequelize.authenticate.mockRejectedValue(new Error('connection refused'));

    const response = await request(app).get('/api/health/live');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });
});
