'use strict';

jest.mock('../database/models', () => ({
  User: { findByPk: jest.fn() },
  IdentitySubject: { findOne: jest.fn() },
}));

jest.mock('../services/royalty.service', () => ({
  listRoyalties: jest.fn(),
  getRoyaltyById: jest.fn(),
  getRoyaltyStats: jest.fn(),
  settleRoyalty: jest.fn(),
}));

const { User, IdentitySubject } = require('../database/models');
const royaltyService = require('../services/royalty.service');
const controller = require('../controllers/royalty.controller');
const express = require('express');
const request = require('supertest');
const royaltyRoutes = require('../routes/royalty.route');

const USER_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A = '22222222-2222-4222-8222-222222222222';
const USER_B = '33333333-3333-4333-8333-333333333333';
const SUBJECT_B = '44444444-4444-4444-8444-444444444444';
const RECORD_B = '55555555-5555-4555-8555-555555555555';
const routeApp = express();
routeApp.use('/api/royalties', royaltyRoutes);

function invoke(handler, req) {
  return new Promise((resolve, reject) => {
    const response = {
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
    handler(req, response, reject);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  User.findByPk.mockImplementation(async (id) => {
    if (id === USER_A) return { id: USER_A, role: 'identity_subject', isActive: true };
    if (id === USER_B) return { id: USER_B, role: 'identity_subject', isActive: true };
    return null;
  });
  IdentitySubject.findOne.mockImplementation(async ({ where }) => {
    if (where.userId === USER_A) return { id: SUBJECT_A, userId: USER_A };
    if (where.userId === USER_B) return { id: SUBJECT_B, userId: USER_B };
    return null;
  });
  royaltyService.listRoyalties.mockResolvedValue({
    count: 0,
    royalties: [],
    pagination: { total: 0, page: 1, limit: 10, totalPages: 1 },
  });
  royaltyService.getRoyaltyById.mockImplementation(async (id, subjectId) => {
    if (id === RECORD_B && subjectId === SUBJECT_B) return { id, subjectId };
    throw Object.assign(new Error('Royalty record not found'), { statusCode: 404 });
  });
});

describe('Module 8 ledger authorization', () => {
  test('ledger endpoints require a user JWT', async () => {
    const response = await request(routeApp).get('/api/royalties');
    expect(response.status).toBe(401);
    expect(royaltyService.listRoyalties).not.toHaveBeenCalled();
  });

  test('User A list is scoped to User A even when no subject is sent', async () => {
    await invoke(controller.getRoyalties, {
      actor: { id: USER_A },
      query: {},
    });

    expect(royaltyService.listRoyalties).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: SUBJECT_A })
    );
  });

  test('User A cannot request User B list or detail scope', async () => {
    await expect(invoke(controller.getRoyalties, {
      actor: { id: USER_A },
      query: { subjectId: SUBJECT_B },
    })).rejects.toMatchObject({ statusCode: 403 });

    await expect(invoke(controller.getRoyalty, {
      actor: { id: USER_A },
      params: { id: RECORD_B },
      query: {},
    })).rejects.toMatchObject({ statusCode: 404 });
  });

  test('ordinary users cannot settle another subject record', async () => {
    await expect(invoke(controller.settle, {
      actor: { id: USER_A },
      params: { id: RECORD_B },
      body: { status: 'paid' },
    })).rejects.toMatchObject({ statusCode: 403 });
    expect(royaltyService.settleRoyalty).not.toHaveBeenCalled();
  });

  test('only an admin can call settlement service', async () => {
    User.findByPk.mockResolvedValue({ id: USER_A, role: 'admin', isActive: true });
    royaltyService.settleRoyalty.mockResolvedValue({
      record: { id: RECORD_B, status: 'paid', settledAt: new Date(), settledBy: USER_A },
      auditLogId: 99,
    });

    const result = await invoke(controller.settle, {
      actor: { id: USER_A },
      params: { id: RECORD_B },
      body: { status: 'paid' },
    });

    expect(result.statusCode).toBe(200);
    expect(royaltyService.settleRoyalty).toHaveBeenCalledWith(RECORD_B, 'paid', { id: USER_A });
    expect(result.body.settlement.paymentTransferConfirmed).toBe(false);
  });
});
