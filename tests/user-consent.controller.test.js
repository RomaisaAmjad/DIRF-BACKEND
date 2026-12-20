'use strict';

jest.mock('../database/models', () => ({
  ConsentRecord: {
    findByPk: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
  },
  IdentitySubject: {
    findOne: jest.fn(),
  },
  sequelize: {
    transaction: jest.fn(),
    query: jest.fn(),
  },
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn().mockResolvedValue({}),
}));

jest.mock('../services/voice-embedding-client.service', () => ({
  createVoiceEmbedding: jest.fn(),
}));

jest.mock('../utils/consent-jwt.util', () => ({
  signConsentToken: jest.fn().mockReturnValue({ token: 'signed-jwt', jti: 'jti-123' }),
}));

const { ConsentRecord, IdentitySubject } = require('../database/models');
const { createAuditLog } = require('../services/audit-log.service');
const errorHandler = require('../middlewares/global-error-handler.middleware');
const controller = require('../controllers/user-consent.controller');

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A_ID = '22222222-2222-4222-8222-222222222222';
const CONSENT_A_ID = '33333333-3333-4333-8333-333333333333';
const SUBJECT_B_ID = '44444444-4444-4444-8444-444444444444';

function makeConsentRecord(overrides = {}) {
  const rec = {
    id: CONSENT_A_ID,
    subjectId: SUBJECT_A_ID,
    requestingAppId: null,
    allowVoiceVerification: true,
    allowAiTraining: false,
    allowCommercialUse: true,
    status: 'granted',
    expiresAt: new Date('2027-12-01T23:59:59.000Z'),
    ...overrides,
  };
  rec.update = jest.fn(async (fields) => {
    Object.assign(rec, fields);
    return rec;
  });
  return rec;
}

async function runHandler(handler, reqOverrides = {}) {
  const req = {
    actor: { type: 'identity_subject', id: USER_A_ID },
    params: {},
    body: {},
    ...reqOverrides,
  };
  let statusCode = 200;
  let jsonBody = null;

  await new Promise((resolve) => {
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        jsonBody = payload;
        resolve();
        return this;
      },
    };
    Promise.resolve(
      handler(req, res, (err) => {
        if (err) {
          errorHandler(err, req, res, () => {});
        }
        resolve();
      })
    ).catch((err) => {
      errorHandler(err, req, res, () => {});
      resolve();
    });
  });

  return { status: statusCode, body: jsonBody };
}

describe('user-consent controller update/revoke/me', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    IdentitySubject.findOne.mockResolvedValue({ id: SUBJECT_A_ID, userId: USER_A_ID });
  });

  test('PATCH update reuses ownership record (single findByPk) and keeps granted status when all toggles are false', async () => {
    const record = makeConsentRecord();
    ConsentRecord.findByPk.mockResolvedValueOnce(record);

    const res = await runHandler(controller.update, {
      params: { id: CONSENT_A_ID },
      body: {
        allowVoiceVerification: false,
        allowAiTraining: false,
        allowCommercialUse: false,
      },
    });

    expect(res.status).toBe(200);
    expect(ConsentRecord.findByPk).toHaveBeenCalledTimes(1);
    expect(record.update).toHaveBeenCalledWith(
      expect.objectContaining({
        allowVoiceVerification: false,
        allowAiTraining: false,
        allowCommercialUse: false,
        jwtToken: 'signed-jwt',
        jwtJti: 'jti-123',
      }),
      expect.any(Object)
    );
    expect(res.body.status).toBe('granted');
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'consent.updated', entityId: CONSENT_A_ID })
    );
  });

  test('PATCH revoke reuses ownership record (single findByPk) and marks status revoked', async () => {
    const record = makeConsentRecord();
    ConsentRecord.findByPk.mockResolvedValueOnce(record);

    const res = await runHandler(controller.revoke, {
      params: { id: CONSENT_A_ID },
    });

    expect(res.status).toBe(200);
    expect(ConsentRecord.findByPk).toHaveBeenCalledTimes(1);
    expect(res.body.status).toBe('revoked');
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'consent.revoked', entityId: CONSENT_A_ID })
    );
  });

  test('rejects updating or revoking another user consent record with 403', async () => {
    const otherRecord = makeConsentRecord({ subjectId: SUBJECT_B_ID });
    ConsentRecord.findByPk.mockResolvedValue(otherRecord);

    const updateRes = await runHandler(controller.update, {
      params: { id: CONSENT_A_ID },
      body: { allowVoiceVerification: false },
    });
    expect(updateRes.status).toBe(403);
    expect(otherRecord.update).not.toHaveBeenCalled();

    const revokeRes = await runHandler(controller.revoke, {
      params: { id: CONSENT_A_ID },
    });
    expect(revokeRes.status).toBe(403);
    expect(otherRecord.update).not.toHaveBeenCalled();
  });

  test('GET /consent/me returns subjectId, record, and latestPermissions', async () => {
    const record = makeConsentRecord();
    ConsentRecord.findOne.mockResolvedValueOnce(record);

    const res = await runHandler(controller.getMyConsent);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      subjectId: SUBJECT_A_ID,
      record,
      latestPermissions: {
        voice: true,
        ai: false,
        comm: true,
        status: 'granted',
      },
    });
  });
});
