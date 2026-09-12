jest.mock('../database/models', () => ({
  SourceOwnershipTag: {
    create: jest.fn(),
    findByPk: jest.fn(),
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
});
