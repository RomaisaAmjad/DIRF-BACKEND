'use strict';

jest.mock('../database/models', () => ({
  RoyaltyRecord: {
    create: jest.fn(),
    findAll: jest.fn(),
    findByPk: jest.fn(),
  },
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

const db = require('../database/models');
const { createAuditLog } = require('../services/audit-log.service');
const {
  createPendingRoyalty,
  getSubjectRoyalties,
  getAllRoyalties,
  updateRoyaltyStatus,
} = require('../services/royalty.service');

describe('Royalty Service (Module 8)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createPendingRoyalty', () => {
    it('creates a pending royalty record successfully with default amounts', async () => {
      const mockRecord = {
        id: 'royalty-uuid-1',
        subjectId: 'subject-uuid-1',
        auditLogId: 101,
        amount: 0.05,
        status: 'pending',
        usageType: 'voice_commercial_synthesis',
        rateFormula: 'standard_commercial_rate',
      };

      db.RoyaltyRecord.create.mockResolvedValue(mockRecord);

      const result = await createPendingRoyalty({
        subjectId: 'subject-uuid-1',
        auditLogId: 101,
      });

      expect(db.RoyaltyRecord.create).toHaveBeenCalledWith({
        subjectId: 'subject-uuid-1',
        auditLogId: 101,
        amount: 0.05,
        status: 'pending',
        usageType: 'voice_commercial_synthesis',
        rateFormula: 'standard_commercial_rate',
      });
      expect(createAuditLog).toHaveBeenCalled();
      expect(result).toEqual(mockRecord);
    });

    it('throws error when subjectId is omitted', async () => {
      await expect(createPendingRoyalty({})).rejects.toThrow('subjectId is required');
    });
  });

  describe('getSubjectRoyalties', () => {
    it('fetches royalties for a given subjectId ordered by createdAt DESC', async () => {
      const mockList = [
        { id: 'royalty-1', subjectId: 'subject-uuid-1', amount: 0.05, status: 'pending' },
        { id: 'royalty-2', subjectId: 'subject-uuid-1', amount: 0.10, status: 'paid' },
      ];
      db.RoyaltyRecord.findAll.mockResolvedValue(mockList);

      const result = await getSubjectRoyalties('subject-uuid-1');

      expect(db.RoyaltyRecord.findAll).toHaveBeenCalledWith({
        where: { subjectId: 'subject-uuid-1' },
        order: [['createdAt', 'DESC']],
      });
      expect(result).toHaveLength(2);
      expect(result).toEqual(mockList);
    });

    it('throws error when subjectId is not provided', async () => {
      await expect(getSubjectRoyalties()).rejects.toThrow('subjectId is required');
    });
  });

  describe('getAllRoyalties', () => {
    it('fetches all royalties with optional status filter', async () => {
      db.RoyaltyRecord.findAll.mockResolvedValue([]);
      await getAllRoyalties({ status: 'pending' });

      expect(db.RoyaltyRecord.findAll).toHaveBeenCalledWith({
        where: { status: 'pending' },
        order: [['createdAt', 'DESC']],
      });
    });
  });

  describe('updateRoyaltyStatus', () => {
    it('updates status of an existing royalty record', async () => {
      const mockRecord = {
        id: 'royalty-uuid-1',
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
        previous: jest.fn().mockReturnValue('pending'),
      };
      db.RoyaltyRecord.findByPk.mockResolvedValue(mockRecord);

      const updated = await updateRoyaltyStatus('royalty-uuid-1', 'paid');

      expect(db.RoyaltyRecord.findByPk).toHaveBeenCalledWith('royalty-uuid-1');
      expect(mockRecord.status).toBe('paid');
      expect(mockRecord.save).toHaveBeenCalled();
      expect(createAuditLog).toHaveBeenCalled();
      expect(updated.status).toBe('paid');
    });

    it('throws error if royalty record not found', async () => {
      db.RoyaltyRecord.findByPk.mockResolvedValue(null);
      await expect(updateRoyaltyStatus('non-existent', 'paid')).rejects.toThrow('not found');
    });
  });
});
