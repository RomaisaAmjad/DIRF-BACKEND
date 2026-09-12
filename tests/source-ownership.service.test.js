jest.mock('../database/models', () => ({
  SourceOwnershipTag: {
    create: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn(),
  },
  IdentitySubject: {
    findByPk: jest.fn(),
  },
  sequelize: {
    transaction: jest.fn(async (callback) => callback({
      LOCK: { UPDATE: 'UPDATE' },
    })),
  },
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

const { SourceOwnershipTag, IdentitySubject, sequelize } = require('../database/models');
const { createAuditLog } = require('../services/audit-log.service');
const {
  createSourceOwnershipTag,
  redactSourceOwnershipTag,
  getOwnershipChainForSubject,
  buildProvenanceSummary,
  MAX_CHAIN_DEPTH,
} = require('../services/source-ownership.service');

describe('source ownership service', () => {
  const actor = { type: 'identity_subject', id: 'actor-id' };
  const tagValues = {
    subjectId: 'subject-id',
    ownerId: 'owner-id',
    ownerDisplayName: 'Owner Name',
    sourceType: 'original_capture',
    contentHash: 'a'.repeat(64),
    capturedAt: new Date('2026-09-04T12:00:00.000Z'),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creating a tag with a newer capturedAt updates IdentitySubject.dataCapturedAt', async () => {
    const transaction = { LOCK: { UPDATE: 'UPDATE' } };
    sequelize.transaction.mockImplementationOnce(async (callback) => callback(transaction));

    const tag = { id: 'tag-id', ...tagValues };
    const subject = {
      dataCapturedAt: new Date('2026-09-03T12:00:00.000Z'),
      update: jest.fn(),
    };

    SourceOwnershipTag.create.mockResolvedValueOnce(tag);
    IdentitySubject.findByPk.mockResolvedValueOnce(subject);
    createAuditLog.mockResolvedValueOnce({});

    await createSourceOwnershipTag(tagValues, actor);

    expect(SourceOwnershipTag.create).toHaveBeenCalledWith(
      { ...tagValues, status: 'active' },
      { transaction }
    );
    expect(IdentitySubject.findByPk).toHaveBeenCalledWith(tagValues.subjectId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    expect(subject.update).toHaveBeenCalledWith(
      { dataCapturedAt: tagValues.capturedAt },
      { transaction }
    );
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'sourcetag.created',
      entityId: tag.id,
    }), { transaction });
  });

  it('creating a tag with an older capturedAt does not overwrite a newer existing value', async () => {
    const tag = { id: 'tag-id', ...tagValues };
    const subject = {
      dataCapturedAt: new Date('2026-09-05T12:00:00.000Z'),
      update: jest.fn(),
    };

    SourceOwnershipTag.create.mockResolvedValueOnce(tag);
    IdentitySubject.findByPk.mockResolvedValueOnce(subject);
    createAuditLog.mockResolvedValueOnce({});

    await createSourceOwnershipTag(tagValues, actor);

    expect(subject.update).not.toHaveBeenCalled();
  });

  it('redacting a tag does not touch IdentitySubject.dataCapturedAt', async () => {
    const tag = {
      id: 'tag-id',
      redactedFields: ['ownerOrg'],
      status: 'redacted',
      update: jest.fn(async function update(values) {
        Object.assign(this, values);
        return this;
      }),
    };

    SourceOwnershipTag.findByPk.mockResolvedValueOnce(tag);
    createAuditLog.mockResolvedValueOnce({});

    await redactSourceOwnershipTag(tag.id, ['ownerOrg'], actor);

    expect(tag.update).toHaveBeenCalledWith({
      redactedFields: ['ownerOrg'],
      status: 'redacted',
    });
    expect(IdentitySubject.findByPk).not.toHaveBeenCalled();
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });

  describe('getOwnershipChainForSubject', () => {
    it('returns empty array when no tag is found for subject', async () => {
      SourceOwnershipTag.findOne.mockResolvedValueOnce(null);

      const chain = await getOwnershipChainForSubject('subject-with-no-tags');
      expect(chain).toEqual([]);
      expect(SourceOwnershipTag.findOne).toHaveBeenCalledWith({
        where: { subjectId: 'subject-with-no-tags' },
        order: [['capturedAt', 'DESC'], ['createdAt', 'DESC']],
      });
    });

    it('traverses parent tags in newest-first order', async () => {
      const tag1 = { id: 'tag-1', parentTagId: 'tag-2', sourceType: 'derived' };
      const tag2 = { id: 'tag-2', parentTagId: null, sourceType: 'original_capture' };

      SourceOwnershipTag.findOne.mockResolvedValueOnce(tag1);
      SourceOwnershipTag.findByPk.mockResolvedValueOnce(tag2);

      const chain = await getOwnershipChainForSubject('subject-id');
      expect(chain).toEqual([tag1, tag2]);
      expect(SourceOwnershipTag.findByPk).toHaveBeenCalledWith('tag-2');
    });

    it('safely breaks out of circular parentTagId cycles without hanging', async () => {
      const tag1 = { id: 'tag-1', parentTagId: 'tag-2' };
      const tag2 = { id: 'tag-2', parentTagId: 'tag-1' }; // Cycle pointing back to tag-1

      SourceOwnershipTag.findOne.mockResolvedValueOnce(tag1);
      SourceOwnershipTag.findByPk
        .mockResolvedValueOnce(tag2)
        .mockResolvedValueOnce(tag1);

      const chain = await getOwnershipChainForSubject('subject-id');
      expect(chain).toEqual([tag1, tag2]);
    });

    it('truncates chain at MAX_CHAIN_DEPTH when chain depth exceeds 50', async () => {
      const rootTag = { id: 'tag-0', parentTagId: 'tag-1' };
      SourceOwnershipTag.findOne.mockResolvedValueOnce(rootTag);
      SourceOwnershipTag.findByPk.mockImplementation(async (id) => {
        const index = Number(id.split('-')[1]);
        return { id: `tag-${index}`, parentTagId: `tag-${index + 1}` };
      });

      const chain = await getOwnershipChainForSubject('deep-subject');
      expect(chain).toHaveLength(MAX_CHAIN_DEPTH);
      expect(chain.length).toBe(50);
    });
  });

  describe('buildProvenanceSummary', () => {
    it('returns null when subjectId is not provided', async () => {
      expect(await buildProvenanceSummary(null)).toBeNull();
      expect(await buildProvenanceSummary(undefined)).toBeNull();
    });

    it('returns no_source_tags marker when no tags exist for subject', async () => {
      SourceOwnershipTag.findOne.mockResolvedValueOnce(null);

      const result = await buildProvenanceSummary('subject-empty');
      expect(result).toEqual({ status: 'no_source_tags', chain: [] });
    });

    it('builds summary for active unchained tag', async () => {
      const tag = {
        id: 'tag-1',
        ownerDisplayName: 'Alice',
        ownerOrg: 'Alice Org',
        sourceType: 'original_capture',
        capturedAt: '2026-09-01T10:00:00.000Z',
        parentTagId: null,
        status: 'active',
        redactedFields: null,
      };
      SourceOwnershipTag.findOne.mockResolvedValueOnce(tag);

      const result = await buildProvenanceSummary('subject-1');
      expect(result).toEqual({
        ownerDisplayName: 'Alice',
        ownerOrg: 'Alice Org',
        sourceType: 'original_capture',
        capturedAt: '2026-09-01T10:00:00.000Z',
        chain: [{
          sourceType: 'original_capture',
          capturedAt: '2026-09-01T10:00:00.000Z',
        }],
      });
    });

    it('builds summary for multi-link chain walking parentTagId', async () => {
      const tagDerived = {
        id: 'tag-2',
        ownerDisplayName: 'Bob',
        ownerOrg: 'Bob Org',
        sourceType: 'derived',
        capturedAt: '2026-09-05T10:00:00.000Z',
        parentTagId: 'tag-1',
        status: 'active',
      };
      const tagRoot = {
        id: 'tag-1',
        ownerDisplayName: 'Alice',
        ownerOrg: 'Alice Org',
        sourceType: 'original_capture',
        capturedAt: '2026-09-01T10:00:00.000Z',
        parentTagId: null,
        status: 'active',
      };
      SourceOwnershipTag.findOne.mockResolvedValueOnce(tagDerived);
      SourceOwnershipTag.findByPk.mockResolvedValueOnce(tagRoot);

      const result = await buildProvenanceSummary('subject-2');
      expect(result).toEqual({
        ownerDisplayName: 'Bob',
        ownerOrg: 'Bob Org',
        sourceType: 'derived',
        capturedAt: '2026-09-05T10:00:00.000Z',
        chain: [
          { sourceType: 'derived', capturedAt: '2026-09-05T10:00:00.000Z' },
          { sourceType: 'original_capture', capturedAt: '2026-09-01T10:00:00.000Z' },
        ],
      });
    });

    it('omits redacted fields in latest tag and chain links', async () => {
      const tagRedacted = {
        id: 'tag-3',
        ownerDisplayName: 'Secret Owner',
        ownerOrg: 'Secret Org',
        sourceType: 'synthetic',
        capturedAt: '2026-09-06T10:00:00.000Z',
        parentTagId: null,
        status: 'redacted',
        redactedFields: ['ownerDisplayName', 'ownerOrg', 'capturedAt'],
      };
      SourceOwnershipTag.findOne.mockResolvedValueOnce(tagRedacted);

      const result = await buildProvenanceSummary('subject-redacted');
      expect(result).toEqual({
        sourceType: 'synthetic',
        chain: [{ sourceType: 'synthetic' }],
      });
      expect(result).not.toHaveProperty('ownerDisplayName');
      expect(result).not.toHaveProperty('ownerOrg');
      expect(result).not.toHaveProperty('capturedAt');
    });
  });
});

