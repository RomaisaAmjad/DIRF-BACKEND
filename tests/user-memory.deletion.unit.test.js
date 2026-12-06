'use strict';

const request = require('supertest');
const { computeEntryHash, verifyChain } = require('../utils/hash-chain.util');

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const SUBJ_A_ID = '22222222-2222-4222-8222-222222222222';
const REQ_A_ID = '33333333-3333-4333-8333-333333333333';
const REQ_B_ID = '44444444-4444-4444-8444-444444444444';

let mockActor = { type: 'identity_subject', id: USER_A_ID };
let mockUnauthenticated = false;
const callLog = [];

const mockDeletionRecord = {
  id: REQ_A_ID,
  subjectId: SUBJ_A_ID,
  userId: USER_A_ID,
  status: 'pending',
  reason: 'Privacy request',
  requestedAt: new Date('2026-12-06T12:00:00.000Z'),
  completedAt: null,
  summary: null,
  failureReason: null,
  update: jest.fn(async function update(values) {
    callLog.push(`DeletionRequest.update:${values.status}`);
    Object.assign(this, values);
    return this;
  }),
  reload: jest.fn(async function reload() {
    callLog.push('DeletionRequest.reload');
    return this;
  }),
  toJSON() {
    return {
      id: this.id,
      subjectId: this.subjectId,
      userId: this.userId,
      status: this.status,
      reason: this.reason,
      requestedAt: this.requestedAt,
      completedAt: this.completedAt,
      summary: this.summary,
      failureReason: this.failureReason,
      createdAt: this.requestedAt,
      updatedAt: this.completedAt || this.requestedAt,
    };
  },
};

jest.mock('../middlewares/authenticate-identity-user.middleware', () => (req, res, next) => {
  if (mockUnauthenticated) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (mockActor?.type !== 'identity_subject') {
    return res.status(403).json({ error: 'A signed-in user account is required' });
  }
  req.actor = mockActor;
  return next();
});

jest.mock('../database/models', () => ({
  User: {
    findByPk: jest.fn(),
    update: jest.fn(async () => {
      callLog.push('User.update');
      return [1];
    }),
  },
  IdentitySubject: {
    findOne: jest.fn(),
    update: jest.fn(async () => {
      callLog.push('IdentitySubject.update');
      return [1];
    }),
  },
  TextStyleProfile: {
    destroy: jest.fn(async () => {
      callLog.push('TextStyleProfile.destroy');
      return 1;
    }),
  },
  DriftHistory: {
    destroy: jest.fn(async () => {
      callLog.push('DriftHistory.destroy');
      return 2;
    }),
  },
  BehavioralSnapshot: {
    destroy: jest.fn(async () => {
      callLog.push('BehavioralSnapshot.destroy');
      return 2;
    }),
  },
  Alert: {
    destroy: jest.fn(async () => {
      callLog.push('Alert.destroy');
      return 1;
    }),
  },
  TransparencyFeed: {
    destroy: jest.fn(async () => {
      callLog.push('TransparencyFeed.destroy');
      return 3;
    }),
  },
  SourceOwnershipTag: {
    update: jest.fn(async () => {
      callLog.push('SourceOwnershipTag.update');
      return [1];
    }),
  },
  AssetRightsPolicy: {
    update: jest.fn(async () => {
      callLog.push('AssetRightsPolicy.update');
      return [1];
    }),
  },
  ConsentRecord: {
    findAll: jest.fn(async () => [{ id: 'consent-1' }]),
    update: jest.fn(async () => {
      callLog.push('ConsentRecord.update');
      return [1];
    }),
  },
  RoyaltyRecord: {
    count: jest.fn(async () => {
      callLog.push('RoyaltyRecord.count');
      return 2;
    }),
    update: jest.fn(),
    destroy: jest.fn(),
  },
  DataAccessLog: {
    create: jest.fn(async () => {
      callLog.push('DataAccessLog.create');
      return { id: 'dal-del-1' };
    }),
  },
  DeletionRequest: {
    findOne: jest.fn(),
    findAll: jest.fn(async () => []),
    create: jest.fn(async (values) => {
      callLog.push('DeletionRequest.create');
      Object.assign(mockDeletionRecord, {
        ...values,
        completedAt: null,
        summary: null,
        failureReason: null,
      });
      return mockDeletionRecord;
    }),
  },
  sequelize: {
    transaction: jest.fn(async (callback) => callback({ id: 'tx-1' })),
    query: jest.fn(async (sql) => {
      if (sql.includes('AssetRightsPolicies')) callLog.push('SQL:AssetRightsPolicies.allowCommercialUse');
      else if (sql.includes('DataAccessLogs')) callLog.push('SQL:DataAccessLogs.redact');
      else if (sql.includes('IdentitySubjects')) callLog.push('SQL:IdentitySubjects.voiceEmbeddingNull');
      return [[], { rowCount: 2 }];
    }),
  },
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(async (entry) => {
    const { computeEntryHash: mockComputeHash } = require('../utils/hash-chain.util');
    callLog.push(`AuditLog.create:${entry.action}`);
    const previousHash = '0'.repeat(64);
    return {
      id: 99,
      ...entry,
      previousHash,
      hash: mockComputeHash({ ...entry, previousHash }),
    };
  }),
}));

const app = require('../app');
const db = require('../database/models');

describe('Module 6: Deletion Request Unit & Contract Tests (Mocked DB)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    callLog.length = 0;
    mockUnauthenticated = false;
    mockActor = { type: 'identity_subject', id: USER_A_ID };
    db.User.findByPk.mockResolvedValue({ id: USER_A_ID, isActive: true });
    db.IdentitySubject.findOne.mockResolvedValue({ id: SUBJ_A_ID });
    db.DeletionRequest.findOne.mockResolvedValue(null);
    db.IdentitySubject.update.mockImplementation(async () => {
      callLog.push('IdentitySubject.update');
      return [1];
    });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockUnauthenticated = true;
    const postRes = await request(app).post('/api/user-memory/me/deletion-requests').send({
      confirm: true,
      confirmationPhrase: 'DELETE MY DATA',
    });
    const getRes = await request(app).get(`/api/user-memory/me/deletion-requests/${REQ_A_ID}`);
    expect(postRes.status).toBe(401);
    expect(getRes.status).toBe(401);
  });

  it('rejects non-identity actors (client_app, staff) with 403', async () => {
    mockActor = { type: 'client_app', id: 'app-1' };
    expect((await request(app).post('/api/user-memory/me/deletion-requests').send({
      confirm: true,
      confirmationPhrase: 'DELETE MY DATA',
    })).status).toBe(403);

    mockActor = { type: 'staff', id: 'staff-1' };
    expect((await request(app).get(`/api/user-memory/me/deletion-requests/${REQ_A_ID}`)).status).toBe(403);
  });

  it('returns 400 on missing/invalid confirmation payload or invalid UUID param', async () => {
    const missingConfirm = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .send({ confirmationPhrase: 'DELETE MY DATA' });
    expect(missingConfirm.status).toBe(400);

    const wrongPhrase = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .send({ confirm: true, confirmationPhrase: 'delete' });
    expect(wrongPhrase.status).toBe(400);

    const badUuid = await request(app)
      .get('/api/user-memory/me/deletion-requests/not-a-uuid');
    expect(badUuid.status).toBe(400);
  });

  it('returns 409 when a deletion request already exists for the subject', async () => {
    db.DeletionRequest.findOne.mockResolvedValueOnce({ id: REQ_A_ID, status: 'completed' });
    const res = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA' });
    expect(res.status).toBe(409);
    expect(db.sequelize.transaction).not.toHaveBeenCalled();
  });

  it('returns 404 when User A requests a deletion ID belonging to User B', async () => {
    db.DeletionRequest.findOne.mockResolvedValueOnce(null);
    const res = await request(app)
      .get(`/api/user-memory/me/deletion-requests/${REQ_B_ID}`);
    expect(res.status).toBe(404);
    expect(db.DeletionRequest.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: REQ_B_ID, subjectId: SUBJ_A_ID },
    }));
  });

  it('executes deletion in strict FK-safe order inside one transaction and returns completed certificate', async () => {
    const res = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA', reason: 'Closing account' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('completed');
    expect(res.body.summary.retained.royaltyRecords).toBe(2);
    expect(res.body.summary.auditCertificate).toMatchObject({
      auditLogId: 99,
      action: 'user_memory.deletion_completed',
      entityType: 'DeletionRequest',
      entityId: REQ_A_ID,
    });
    expect(verifyChain([
      {
        id: 99,
        action: res.body.summary.auditCertificate.action,
        entityType: 'DeletionRequest',
        entityId: REQ_A_ID,
        actorType: 'identity_subject',
        actorId: USER_A_ID,
        details: {
          subjectId: SUBJ_A_ID,
          deletionRequestId: REQ_A_ID,
          deletedCounts: res.body.summary.deleted,
          anonymizedCounts: res.body.summary.anonymized,
          retainedCounts: res.body.summary.retained,
          categories: res.body.summary.categories,
          completedAt: res.body.summary.auditCertificate.issuedAt,
        },
        previousHash: res.body.summary.auditCertificate.previousHash,
        hash: res.body.summary.auditCertificate.hash,
      },
    ])).toEqual({ valid: true });

    expect(db.RoyaltyRecord.update).not.toHaveBeenCalled();
    expect(db.RoyaltyRecord.destroy).not.toHaveBeenCalled();

    // Check exact FK-safe ordering
    expect(callLog).toEqual([
      'DeletionRequest.create',
      'DeletionRequest.update:processing',
      'TextStyleProfile.destroy',
      'DriftHistory.destroy',
      'BehavioralSnapshot.destroy',
      'Alert.destroy',
      'TransparencyFeed.destroy',
      'SourceOwnershipTag.update',
      'AssetRightsPolicy.update',
      'SQL:AssetRightsPolicies.allowCommercialUse',
      'ConsentRecord.update',
      'SQL:DataAccessLogs.redact',
      'RoyaltyRecord.count',
      'IdentitySubject.update',
      'SQL:IdentitySubjects.voiceEmbeddingNull',
      'User.update',
      'AuditLog.create:user_memory.deletion_completed',
      'DataAccessLog.create',
      'DeletionRequest.update:completed',
      'DeletionRequest.reload',
    ]);
  });

  it('marks DeletionRequest failed with failureReason when transaction throws mid-workflow', async () => {
    db.IdentitySubject.update.mockRejectedValueOnce(new Error('Simulated DB constraint failure'));

    const res = await request(app)
      .post('/api/user-memory/me/deletion-requests')
      .send({ confirm: true, confirmationPhrase: 'DELETE MY DATA' });

    expect(res.status).toBe(500);
    expect(mockDeletionRecord.update).toHaveBeenCalledWith({
      status: 'failed',
      failureReason: 'Simulated DB constraint failure',
    });
    expect(db.User.update).not.toHaveBeenCalled();
  });
});
