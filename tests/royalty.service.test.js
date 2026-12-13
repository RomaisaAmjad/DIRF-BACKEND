'use strict';

jest.mock('../database/models', () => ({
  RoyaltyRecord: {
    create: jest.fn(),
    findOne: jest.fn(),
    findAndCountAll: jest.fn(),
    findAll: jest.fn(),
    findByPk: jest.fn(),
  },
  AssetRightsPolicy: {
    findOne: jest.fn(),
  },
  sequelize: {
    transaction: jest.fn(),
  },
}));

jest.mock('../config/royalty', () => ({
  getRoyaltyPricing: jest.fn(() => ({
    amount: '1.25',
    currency: 'USD',
    rateFormula: 'flat_per_usage_v1',
  })),
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

const db = require('../database/models');
const { getRoyaltyPricing } = require('../config/royalty');
const { createAuditLog } = require('../services/audit-log.service');
const {
  recordCommercialUsage,
  listRoyalties,
  getRoyaltyStats,
  settleRoyalty,
} = require('../services/royalty.service');
const { ConflictError } = require('../errors/error-classes.error');

const SUBJECT_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '44444444-4444-4444-8444-444444444444';
const EVENT_KEY = 'event-test-000001';

const activePolicy = (overrides = {}) => ({
  id: '55555555-5555-4555-8555-555555555555',
  subjectId: SUBJECT_ID,
  status: 'active',
  allowCommercialUse: true,
  royaltyRequired: true,
  ...overrides,
});

const makeRecord = (overrides = {}) => ({
  id: '66666666-6666-4666-8666-666666666666',
  subjectId: SUBJECT_ID,
  clientAppId: CLIENT_ID,
  idempotencyKey: EVENT_KEY,
  amount: '1.25',
  currency: 'USD',
  status: 'pending',
  usageType: 'voice_commercial_synthesis',
  save: jest.fn(async function save() { return this; }),
  ...overrides,
});

const transaction = { LOCK: { UPDATE: 'UPDATE' } };

beforeEach(() => {
  jest.clearAllMocks();
  db.sequelize.transaction.mockImplementation((callback) => callback(transaction));
  db.AssetRightsPolicy.findOne.mockResolvedValue(activePolicy());
  db.RoyaltyRecord.findOne.mockResolvedValue(null);
  db.RoyaltyRecord.create.mockResolvedValue(makeRecord());
  db.RoyaltyRecord.findByPk.mockResolvedValue(null);
  createAuditLog.mockResolvedValue({ id: 101 });
});

describe('Module 8 royalty lifecycle', () => {
  const usage = (overrides = {}) => ({
    subjectId: SUBJECT_ID,
    clientAppId: CLIENT_ID,
    idempotencyKey: EVENT_KEY,
    usageType: 'voice_commercial_synthesis',
    actor: { type: 'client_app', id: CLIENT_ID },
    ...overrides,
  });

  test('allowed commercial use with royalty required creates one pending record using configured pricing', async () => {
    const result = await recordCommercialUsage(usage());

    expect(result).toMatchObject({ allowed: true, royaltyRequired: true, duplicate: false });
    expect(db.RoyaltyRecord.create).toHaveBeenCalledTimes(1);
    expect(db.RoyaltyRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subjectId: SUBJECT_ID,
        clientAppId: CLIENT_ID,
        idempotencyKey: EVENT_KEY,
        isCommercial: true,
        amount: '1.25',
        currency: 'USD',
        status: 'pending',
        rateFormula: 'flat_per_usage_v1',
      }),
      { transaction }
    );
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'royalty.created', entityId: result.royalty.id }),
      { transaction }
    );
  });

  test('allowed commercial use with royaltyRequired false creates no royalty', async () => {
    db.AssetRightsPolicy.findOne.mockResolvedValue(activePolicy({ royaltyRequired: false }));

    const result = await recordCommercialUsage(usage());

    expect(result).toMatchObject({ allowed: true, royaltyRequired: false, royalty: null });
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
  });

  test('commercial use denied by policy creates no royalty', async () => {
    db.AssetRightsPolicy.findOne.mockResolvedValue(activePolicy({ allowCommercialUse: false }));

    const result = await recordCommercialUsage(usage());

    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/not allowed/i);
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'royalty.commercial_use_denied' }),
      { transaction }
    );
  });

  test('missing or revoked policy fails closed', async () => {
    db.AssetRightsPolicy.findOne.mockResolvedValue(null);

    const result = await recordCommercialUsage(usage());

    expect(result).toMatchObject({ allowed: false, policyId: null });
    expect(db.AssetRightsPolicy.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { subjectId: SUBJECT_ID, status: 'active' } })
    );
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
  });

  test('future-effective policy does not authorize commercial usage', async () => {
    db.AssetRightsPolicy.findOne.mockResolvedValue(
      activePolicy({ effectiveAt: new Date(Date.now() + 60_000) })
    );

    const result = await recordCommercialUsage(usage());

    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/not effective yet/i);
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
  });

  test('same event retry returns its existing record without creating a duplicate', async () => {
    const existing = makeRecord();
    db.RoyaltyRecord.findOne.mockResolvedValue(existing);

    const result = await recordCommercialUsage(usage());

    expect(result).toMatchObject({ allowed: true, royalty: existing, duplicate: true });
    expect(db.AssetRightsPolicy.findOne).not.toHaveBeenCalled();
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
  });

  test('reusing an event key for another subject or app conflicts', async () => {
    db.RoyaltyRecord.findOne.mockResolvedValue(makeRecord({ subjectId: 'other-subject' }));

    await expect(recordCommercialUsage(usage())).rejects.toBeInstanceOf(ConflictError);
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
  });

  test('pricing configuration failure does not create a royalty', async () => {
    getRoyaltyPricing.mockImplementationOnce(() => {
      throw new Error('pricing unavailable');
    });

    await expect(recordCommercialUsage(usage())).rejects.toThrow('pricing unavailable');
    expect(db.RoyaltyRecord.create).not.toHaveBeenCalled();
  });

  test('settlement only accepts pending records and second settlement fails', async () => {
    const record = makeRecord();
    db.RoyaltyRecord.findByPk.mockResolvedValue(record);

    const settled = await settleRoyalty(record.id, 'paid', { id: ACTOR_ID, type: 'staff' });
    expect(settled.record.status).toBe('paid');

    await expect(settleRoyalty(record.id, 'rejected', { id: ACTOR_ID, type: 'staff' }))
      .rejects.toBeInstanceOf(ConflictError);
  });

  test('settlement stores time and actor and appends an audit event', async () => {
    const record = makeRecord();
    db.RoyaltyRecord.findByPk.mockResolvedValue(record);

    const result = await settleRoyalty(record.id, 'paid', { id: ACTOR_ID, type: 'staff' });

    expect(record.settledAt).toBeInstanceOf(Date);
    expect(record.settledBy).toBe(ACTOR_ID);
    expect(record.paidAt).toBe(record.settledAt);
    expect(record.save).toHaveBeenCalledWith({ transaction });
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'royalty.settled',
        actorId: ACTOR_ID,
        details: expect.objectContaining({ newStatus: 'paid' }),
      }),
      { transaction }
    );
    expect(result.auditLogId).toBe(101);
  });

  test('stats aggregate pending and paid values for each currency', async () => {
    db.RoyaltyRecord.findAll.mockResolvedValue([
      { currency: 'USD', status: 'pending', count: '2', amount: '3.50' },
      { currency: 'USD', status: 'paid', count: '1', amount: '4.25' },
      { currency: 'USD', status: 'rejected', count: '1', amount: '10.00' },
    ]);

    const result = await getRoyaltyStats({ subjectId: SUBJECT_ID });

    expect(result.currencies.USD).toEqual({
      pending: { count: 2, amount: '3.50' },
      paid: { count: 1, amount: '4.25' },
      rejected: { count: 1, amount: '10.00' },
      totalAccrued: '7.75',
    });
    expect(db.RoyaltyRecord.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { subjectId: SUBJECT_ID },
        group: ['currency', 'status'],
      })
    );
  });

  test('list preserves subject scope and returns pagination metadata', async () => {
    db.RoyaltyRecord.findAndCountAll.mockResolvedValue({ rows: [], count: 0 });

    const result = await listRoyalties({ subjectId: SUBJECT_ID, page: 2, limit: 5 });

    expect(db.RoyaltyRecord.findAndCountAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { subjectId: SUBJECT_ID },
        limit: 5,
        offset: 5,
      })
    );
    expect(result.pagination).toMatchObject({ total: 0, page: 2, limit: 5 });
  });

  test('record detail omits idempotency and settlement internals', async () => {
    const { getRoyaltyById } = require('../services/royalty.service');
    db.RoyaltyRecord.findOne.mockResolvedValue(makeRecord({
      idempotencyKey: EVENT_KEY,
      settlementHash: 'internal-value',
    }));

    const result = await getRoyaltyById('royalty-id', SUBJECT_ID);

    expect(result.idempotencyKey).toBeUndefined();
    expect(result.settlementHash).toBeUndefined();
  });
});
