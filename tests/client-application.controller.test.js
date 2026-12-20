'use strict';

jest.mock('../database/models', () => ({
  User: { findByPk: jest.fn() },
  ClientApplication: { findByPk: jest.fn() },
  sequelize: { transaction: jest.fn() },
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

const { User, ClientApplication, sequelize } = require('../database/models');
const { createAuditLog } = require('../services/audit-log.service');
const { updateCommercialAccess } = require('../controllers/client-application.controller');

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const APP_ID = '22222222-2222-4222-8222-222222222222';
const transaction = { id: 'transaction' };

function invoke(req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        resolve(this);
        return this;
      },
    };
    updateCommercialAccess(req, res, reject);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  User.findByPk.mockResolvedValue({ id: ADMIN_ID, role: 'admin', isActive: true });
  const application = {
    id: APP_ID,
    name: 'Test App',
    apiKey: 'must-not-be-returned',
    apiSecretHash: 'must-not-be-returned',
    commercialUseEnabled: false,
    update: jest.fn(async function update(values) {
      Object.assign(this, values);
      return this;
    }),
  };
  ClientApplication.findByPk.mockResolvedValue(application);
  sequelize.transaction.mockImplementation((callback) => callback(transaction));
  createAuditLog.mockResolvedValue({ id: 101 });
});

describe('Client application commercial permission', () => {
  test('admin can enable commercial access and the update is audited without returning credentials', async () => {
    const response = await invoke({
      actor: { id: ADMIN_ID },
      params: { id: APP_ID },
      body: { enabled: true },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({
      id: APP_ID,
      name: 'Test App',
      commercialUseEnabled: true,
      auditLogId: 101,
    });
    expect(response.body.apiKey).toBeUndefined();
    expect(response.body.apiSecretHash).toBeUndefined();
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'client_application.commercial_access_updated',
        actorId: ADMIN_ID,
        details: { commercialUseEnabled: true },
      }),
      { transaction }
    );
  });

  test('non-admin users cannot change commercial access', async () => {
    User.findByPk.mockResolvedValue({ id: ADMIN_ID, role: 'identity_subject', isActive: true });

    await expect(invoke({
      actor: { id: ADMIN_ID },
      params: { id: APP_ID },
      body: { enabled: true },
    })).rejects.toMatchObject({ statusCode: 403 });

    expect(ClientApplication.findByPk).not.toHaveBeenCalled();
    expect(createAuditLog).not.toHaveBeenCalled();
  });
});
