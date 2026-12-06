const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { isValidUuid, extractConsentId, buildConsentWhere } = require('../utils/consent-scope.util');
const { computeEntryHash } = require('../utils/hash-chain.util');

jest.mock('../database/models', () => ({
  AuditLog: {
    findAndCountAll: jest.fn(),
    findAll: jest.fn(),
    create: jest.fn(),
  },
  DataAccessLog: {
    findAndCountAll: jest.fn(),
  },
  IdentitySubject: {
    findOne: jest.fn(),
  },
  ConsentRecord: {
    findOne: jest.fn(),
    findAll: jest.fn(),
  },
}));

const { AuditLog, DataAccessLog, IdentitySubject, ConsentRecord } = require('../database/models');
const { getVerifiedAuditLogs, getDataAccessLogs } = require('../services/audit-log.service');

describe('Pagination & Consent Scope Utilities + Audit/Mutation Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('parsePagination clamps defaults and bounds', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(parsePagination({ page: '3', limit: '25' })).toEqual({ page: 3, limit: 25, offset: 50 });
    expect(parsePagination({ page: '-2', limit: '500' })).toEqual({ page: 1, limit: 100, offset: 0 });
  });

  test('buildPaginationMeta calculates totalPages and navigation flags', () => {
    expect(buildPaginationMeta({ total: 25, page: 2, limit: 10 })).toEqual({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });
    expect(buildPaginationMeta({ total: 0, page: 1, limit: 10 })).toEqual({
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  test('extractConsentId validates UUIDs and supports consentId / consent_id', () => {
    const validId = '11111111-1111-1111-1111-111111111111';
    expect(isValidUuid(validId)).toBe(true);
    expect(extractConsentId({})).toBeNull();
    expect(extractConsentId({ consentId: validId })).toBe(validId);
    expect(extractConsentId({ consent_id: validId })).toBe(validId);
    expect(() => extractConsentId({ consentId: 'not-a-uuid' })).toThrow('consentId must be a valid UUID');
  });

  test('buildConsentWhere creates scoped where clauses only when consentId is present', () => {
    const validId = '11111111-1111-1111-1111-111111111111';
    expect(buildConsentWhere({
      consentId: null,
      entityTypeField: 'entityType',
      entityIdField: 'entityId',
      entityTypeValue: 'ConsentRecord',
    })).toEqual({});

    expect(buildConsentWhere({
      consentId: validId,
      entityTypeField: 'tableName',
      entityIdField: 'recordId',
      entityTypeValue: 'ConsentRecords',
    })).toEqual({
      tableName: 'ConsentRecords',
      recordId: validId,
    });
  });

  test('getVerifiedAuditLogs filters by consentId, paginates, and attaches per-entry hashValid', async () => {
    const consentId = '11111111-1111-1111-1111-111111111111';
    const genesis = '0'.repeat(64);
    const details = { status: 'granted' };
    const hash = computeEntryHash({
      action: 'consent.granted',
      entityType: 'ConsentRecord',
      entityId: consentId,
      actorType: 'identity_subject',
      actorId: 'user-1',
      details,
      previousHash: genesis,
    });

    const row = {
      id: 1,
      action: 'consent.granted',
      entityType: 'ConsentRecord',
      entityId: consentId,
      actorType: 'identity_subject',
      actorId: 'user-1',
      details,
      previousHash: genesis,
      hash,
    };

    AuditLog.findAndCountAll.mockResolvedValue({ rows: [row], count: 1 });
    AuditLog.findAll.mockResolvedValue([row]);

    const result = await getVerifiedAuditLogs({ consentId, page: 1, limit: 10 });

    expect(AuditLog.findAndCountAll).toHaveBeenCalledWith({
      where: { entityType: 'ConsentRecord', entityId: consentId },
      order: [['id', 'DESC']],
      limit: 10,
      offset: 0,
    });
    expect(result.total).toBe(1);
    expect(result.chainValid).toBe(true);
    expect(result.entries[0].hashValid).toBe(true);
    expect(result.pagination.totalPages).toBe(1);
  });

  test('getDataAccessLogs filters by consentId and paginates', async () => {
    const consentId = '22222222-2222-2222-2222-222222222222';
    DataAccessLog.findAndCountAll.mockResolvedValue({
      rows: [{ id: 'log-1', tableName: 'ConsentRecords', recordId: consentId, operation: 'INSERT' }],
      count: 15,
    });

    const result = await getDataAccessLogs({ consentId, page: 2, limit: 5 });

    expect(DataAccessLog.findAndCountAll).toHaveBeenCalledWith({
      where: { tableName: 'ConsentRecords', recordId: consentId },
      order: [['createdAt', 'DESC']],
      limit: 5,
      offset: 5,
    });
    expect(result.total).toBe(15);
    expect(result.pagination).toEqual({
      total: 15,
      page: 2,
      limit: 5,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  test('identity_subject with no consent records receives empty audit and mutation logs', async () => {
    IdentitySubject.findOne.mockResolvedValue(null);

    const auditResult = await getVerifiedAuditLogs({
      actor: { type: 'identity_subject', id: 'new-user-1' },
      page: 1,
      limit: 10,
    });
    const mutationResult = await getDataAccessLogs({
      actor: { type: 'identity_subject', id: 'new-user-1' },
      page: 1,
      limit: 10,
    });

    expect(auditResult.total).toBe(0);
    expect(auditResult.entries).toEqual([]);
    expect(mutationResult.total).toBe(0);
    expect(mutationResult.entries).toEqual([]);
    expect(AuditLog.findAndCountAll).not.toHaveBeenCalled();
    expect(DataAccessLog.findAndCountAll).not.toHaveBeenCalled();
  });

  test('identity_subject cannot query another user consentId', async () => {
    IdentitySubject.findOne.mockResolvedValue({ id: 'subject-1' });
    ConsentRecord.findOne.mockResolvedValue(null);

    await expect(
      getVerifiedAuditLogs({
        consentId: '33333333-3333-3333-3333-333333333333',
        actor: { type: 'identity_subject', id: 'user-1' },
      })
    ).rejects.toThrow('You can only access logs for your own consent record');
  });
});
