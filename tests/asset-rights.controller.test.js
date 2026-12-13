jest.mock('../database/models', () => ({
  User: {
    findByPk: jest.fn(),
  },
  IdentitySubject: {
    findOne: jest.fn(),
  },
  AssetRightsPolicy: {
    create: jest.fn(),
    findOne: jest.fn(),
    findByPk: jest.fn(),
  },
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn().mockResolvedValue({}),
}));

jest.mock('../utils/auth-jwt.util', () => ({
  verifyLoginToken: jest.fn(),
}));

const { User, IdentitySubject, AssetRightsPolicy } = require('../database/models');
const { verifyLoginToken } = require('../utils/auth-jwt.util');
const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const errorHandler = require('../middlewares/global-error-handler.middleware');
const {
  createPolicySchema,
  updatePolicySchema,
  checkPolicySchema,
  subjectIdParamSchema,
} = require('../schemas/asset-rights.schema');
const controller = require('../controllers/asset-rights.controller');

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A_ID = '22222222-2222-4222-8222-222222222222';
const POLICY_A_ID = '33333333-3333-4333-8333-333333333333';

const USER_B_ID = '44444444-4444-4444-8444-444444444444';
const SUBJECT_B_ID = '55555555-5555-4555-8555-555555555555';
const POLICY_B_ID = '66666666-6666-4666-8666-666666666666';

const ADMIN_ID = '77777777-7777-4777-8777-777777777777';

function makePolicyRecord(overrides = {}) {
  const data = {
    id: POLICY_A_ID,
    subjectId: SUBJECT_A_ID,
    allowResale: false,
    allowTransfer: false,
    allowCommercialUse: false,
    royaltyRequired: true,
    status: 'active',
    policyVersion: 1,
    notes: null,
    ...overrides,
  };
  data.update = jest.fn(async (fields) => {
    Object.assign(data, fields);
    return data;
  });
  return data;
}

async function runRoute(middlewares, { headers = {}, body = {}, params = {}, query = {} } = {}) {
  const req = { headers, body, params, query };
  let statusCode = 200;
  let jsonBody = null;
  let settledResolve = null;

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      jsonBody = payload;
      if (settledResolve) settledResolve({ nextCalled: false, err: null, responded: true });
      return this;
    },
  };

  for (const mw of middlewares) {
    const step = await new Promise((resolve) => {
      settledResolve = resolve;
      Promise.resolve(
        mw(req, res, (err) => {
          resolve({ nextCalled: true, err: err || null, responded: false });
        })
      ).catch((err) => {
        resolve({ nextCalled: false, err, responded: false });
      });
    });
    settledResolve = null;

    if (step.err) {
      errorHandler(step.err, req, res, () => {});
      break;
    }
    if (step.responded || !step.nextCalled) {
      break;
    }
  }

  return { status: statusCode, body: jsonBody };
}

describe('Module 10 Asset Rights Controller & Auth Integration', () => {
  let policies;
  let subjectsByUser;
  let usersById;

  beforeEach(() => {
    jest.clearAllMocks();

    policies = new Map();
    subjectsByUser = new Map([
      [USER_A_ID, { id: SUBJECT_A_ID, userId: USER_A_ID }],
      [USER_B_ID, { id: SUBJECT_B_ID, userId: USER_B_ID }],
    ]);
    usersById = new Map([
      [USER_A_ID, { id: USER_A_ID, role: 'identity_subject', isActive: true }],
      [USER_B_ID, { id: USER_B_ID, role: 'identity_subject', isActive: true }],
      [ADMIN_ID, { id: ADMIN_ID, role: 'admin', isActive: true }],
    ]);

    verifyLoginToken.mockImplementation((token) => ({ userId: token.replace('token-', '') }));
    User.findByPk.mockImplementation(async (id) => usersById.get(id) || null);
    IdentitySubject.findOne.mockImplementation(async ({ where }) => subjectsByUser.get(where.userId) || null);

    AssetRightsPolicy.create.mockImplementation(async (values) => {
      const rec = makePolicyRecord({
        id: values.subjectId === SUBJECT_B_ID ? POLICY_B_ID : POLICY_A_ID,
        ...values,
      });
      policies.set(rec.id, rec);
      return rec;
    });

    AssetRightsPolicy.findByPk.mockImplementation(async (id) => policies.get(id) || null);
    AssetRightsPolicy.findOne.mockImplementation(async ({ where }) => {
      const matches = [...policies.values()].filter(
        (p) => p.subjectId === where.subjectId && p.status === where.status
      );
      return matches[matches.length - 1] || null;
    });
  });

  test('10. Missing authentication returns 401 on all asset-rights routes', async () => {
    const routes = [
      [authenticateUser, controller.getMyPolicy],
      [authenticateUser, validateRequest(createPolicySchema), controller.create],
      [authenticateUser, validateRequest(updatePolicySchema), controller.update],
      [authenticateUser, controller.revoke],
      [authenticateUser, validateRequest(checkPolicySchema), controller.check],
      [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performResale],
      [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performTransfer],
    ];

    for (const chain of routes) {
      const res = await runRoute(chain, {
        body: { subjectId: SUBJECT_A_ID, action: 'resale', allowResale: true },
        params: { id: POLICY_A_ID, subjectId: SUBJECT_A_ID },
      });
      expect(res.status).toBe(401);
    }
  });

  test('1 & 2. GET /me resolves IdentitySubject by userId and handles missing policy clearly', async () => {
    const emptyRes = await runRoute([authenticateUser, controller.getMyPolicy], {
      headers: { authorization: `Bearer token-${USER_A_ID}` },
    });
    expect(emptyRes.status).toBe(404);
    expect(emptyRes.body).toEqual({ error: 'No active asset rights policy found' });

    const created = makePolicyRecord({
      id: POLICY_A_ID,
      subjectId: SUBJECT_A_ID,
      allowResale: true,
      royaltyRequired: true,
    });
    policies.set(POLICY_A_ID, created);

    const loadedRes = await runRoute([authenticateUser, controller.getMyPolicy], {
      headers: { authorization: `Bearer token-${USER_A_ID}` },
    });
    expect(loadedRes.status).toBe(200);
    expect(loadedRes.body.id).toBe(POLICY_A_ID);
    expect(loadedRes.body.subjectId).toBe(SUBJECT_A_ID);
    expect(loadedRes.body.policyVersion).toBe(1);
    expect(loadedRes.body.status).toBe('active');
    expect(loadedRes.body.royaltyRequired).toBe(true);
  });

  test('3, 4, 5, 6, 8. Resale and transfer checks/executions return ALLOWED/DENIED and royaltyRequired', async () => {
    policies.set(
      POLICY_A_ID,
      makePolicyRecord({
        id: POLICY_A_ID,
        subjectId: SUBJECT_A_ID,
        allowResale: true,
        allowTransfer: false,
        royaltyRequired: true,
      })
    );

    const resaleCheck = await runRoute(
      [authenticateUser, validateRequest(checkPolicySchema), controller.check],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        body: { subjectId: SUBJECT_A_ID, action: 'resale' },
      }
    );
    expect(resaleCheck.status).toBe(200);
    expect(resaleCheck.body).toMatchObject({ allowed: true, royaltyRequired: true });

    const transferCheck = await runRoute(
      [authenticateUser, validateRequest(checkPolicySchema), controller.check],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        body: { subjectId: SUBJECT_A_ID, action: 'transfer' },
      }
    );
    expect(transferCheck.status).toBe(200);
    expect(transferCheck.body).toMatchObject({ allowed: false, royaltyRequired: true });

    const resaleExec = await runRoute(
      [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performResale],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        params: { subjectId: SUBJECT_A_ID },
      }
    );
    expect(resaleExec.status).toBe(200);
    expect(resaleExec.body).toMatchObject({
      executed: true,
      action: 'resale',
      subjectId: SUBJECT_A_ID,
      royaltyRequired: true,
    });

    const transferExecBlocked = await runRoute(
      [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performTransfer],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        params: { subjectId: SUBJECT_A_ID },
      }
    );
    expect(transferExecBlocked.status).toBe(403);

    // Flip permissions to allow transfer and commercial use without royalty.
    const updated = await runRoute(
      [authenticateUser, validateRequest(updatePolicySchema), controller.update],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        params: { id: POLICY_A_ID },
        body: {
          allowResale: false,
          allowTransfer: true,
          allowCommercialUse: true,
          royaltyRequired: false,
        },
      }
    );
    expect(updated.status).toBe(200);
    expect(updated.body.policyVersion).toBe(2);
    expect(updated.body.royaltyRequired).toBe(false);
    expect(updated.body.allowCommercialUse).toBe(true);

    const resaleCheckBlocked = await runRoute(
      [authenticateUser, validateRequest(checkPolicySchema), controller.check],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        body: { subjectId: SUBJECT_A_ID, action: 'resale' },
      }
    );
    expect(resaleCheckBlocked.status).toBe(200);
    expect(resaleCheckBlocked.body).toMatchObject({ allowed: false, royaltyRequired: false });

    const transferExecAllowed = await runRoute(
      [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performTransfer],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        params: { subjectId: SUBJECT_A_ID },
      }
    );
    expect(transferExecAllowed.status).toBe(200);
    expect(transferExecAllowed.body).toMatchObject({
      executed: true,
      action: 'transfer',
      royaltyRequired: false,
    });
  });

  test('7. Revoked policy does not authorize checks or executions', async () => {
    policies.set(
      POLICY_A_ID,
      makePolicyRecord({
        id: POLICY_A_ID,
        subjectId: SUBJECT_A_ID,
        allowResale: true,
        allowTransfer: true,
        royaltyRequired: true,
      })
    );

    const revokeRes = await runRoute([authenticateUser, controller.revoke], {
      headers: { authorization: `Bearer token-${USER_A_ID}` },
      params: { id: POLICY_A_ID },
    });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.status).toBe('revoked');

    const checkRes = await runRoute(
      [authenticateUser, validateRequest(checkPolicySchema), controller.check],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        body: { subjectId: SUBJECT_A_ID, action: 'resale' },
      }
    );
    expect(checkRes.status).toBe(200);
    expect(checkRes.body).toMatchObject({ allowed: false, policyId: null });

    const execRes = await runRoute(
      [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performResale],
      {
        headers: { authorization: `Bearer token-${USER_A_ID}` },
        params: { subjectId: SUBJECT_A_ID },
      }
    );
    expect(execRes.status).toBe(403);
  });

  test('9. User cannot create, update, revoke, check, or execute actions for another user policy/subject', async () => {
    policies.set(
      POLICY_B_ID,
      makePolicyRecord({
        id: POLICY_B_ID,
        subjectId: SUBJECT_B_ID,
        allowResale: true,
        allowTransfer: true,
      })
    );

    const headersA = { authorization: `Bearer token-${USER_A_ID}` };

    expect(
      (
        await runRoute([authenticateUser, validateRequest(createPolicySchema), controller.create], {
          headers: headersA,
          body: { subjectId: SUBJECT_B_ID, allowResale: true },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await runRoute([authenticateUser, validateRequest(updatePolicySchema), controller.update], {
          headers: headersA,
          params: { id: POLICY_B_ID },
          body: { allowResale: false },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await runRoute([authenticateUser, controller.revoke], {
          headers: headersA,
          params: { id: POLICY_B_ID },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await runRoute([authenticateUser, validateRequest(checkPolicySchema), controller.check], {
          headers: headersA,
          body: { subjectId: SUBJECT_B_ID, action: 'resale' },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await runRoute(
          [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performResale],
          {
            headers: headersA,
            params: { subjectId: SUBJECT_B_ID },
          }
        )
      ).status
    ).toBe(403);

    expect(
      (
        await runRoute(
          [authenticateUser, validateRequest(subjectIdParamSchema, 'params'), controller.performTransfer],
          {
            headers: headersA,
            params: { subjectId: SUBJECT_B_ID },
          }
        )
      ).status
    ).toBe(403);
  });

  test('Admin/staff actor without explicit cross-subject policy is not granted broader access', async () => {
    policies.set(
      POLICY_B_ID,
      makePolicyRecord({
        id: POLICY_B_ID,
        subjectId: SUBJECT_B_ID,
        allowResale: true,
      })
    );

    const adminHeaders = { authorization: `Bearer token-${ADMIN_ID}` };
    const updateRes = await runRoute(
      [authenticateUser, validateRequest(updatePolicySchema), controller.update],
      {
        headers: adminHeaders,
        params: { id: POLICY_B_ID },
        body: { allowResale: false },
      }
    );
    expect(updateRes.status).toBe(403);
  });
});
