'use strict';

jest.mock('../database/models', () => ({
  ConsentRecord: { create: jest.fn(), findOne: jest.fn() },
  IdentitySubject: { findOrCreate: jest.fn() },
  sequelize: {
    transaction: jest.fn(),
    query: jest.fn(),
  },
}));

jest.mock('../services/voice-embedding-client.service', () => ({
  createVoiceEmbedding: jest.fn(),
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

const { ConsentRecord, IdentitySubject, sequelize } = require('../database/models');
const { createVoiceEmbedding } = require('../services/voice-embedding-client.service');
const { enrollVoiceConsent } = require('../services/user-consent.service');

const USER_ID = '00000000-0000-4000-8000-000000000001';
const SUBJECT_ID = '00000000-0000-4000-8000-000000000002';
const VECTOR = Array(192).fill(0.05);

beforeEach(() => {
  jest.clearAllMocks();
  const transaction = { commit: jest.fn(), rollback: jest.fn() };
  sequelize.transaction.mockResolvedValue(transaction);
  sequelize.query.mockResolvedValue([[], 1]);
  IdentitySubject.findOrCreate.mockResolvedValue([
    { id: SUBJECT_ID, userId: USER_ID },
    true,
  ]);
  ConsentRecord.create.mockImplementation(async (values) => ({
    id: '00000000-0000-4000-8000-000000000003',
    ...values,
  }));
  createVoiceEmbedding.mockResolvedValue({
    embedding: VECTOR,
    model: { name: 'test-model', version: 'v1' },
  });
});

describe('voice consent enrollment', () => {
  it('stores the real embedding against the signed-in user subject and links consent to it', async () => {
    const result = await enrollVoiceConsent({
      audioBuffer: Buffer.from('audio'),
      filename: 'voice.wav',
      allowVoiceVerification: 'true',
      allowAiTraining: 'false',
      allowCommercialUse: 'false',
    }, { type: 'identity_subject', id: USER_ID });

    expect(createVoiceEmbedding).toHaveBeenCalledWith(
      expect.any(Buffer),
      'voice.wav',
      { allowFallback: false }
    );
    expect(IdentitySubject.findOrCreate).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: USER_ID },
    }));
    expect(sequelize.query).toHaveBeenCalledWith(
      expect.stringContaining('CAST(:embedding AS vector)'),
      expect.objectContaining({
        replacements: expect.objectContaining({
          embedding: `[${VECTOR.join(',')}]`,
          capturedAt: expect.any(Date),
          subjectId: SUBJECT_ID,
        }),
      })
    );
    expect(ConsentRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: SUBJECT_ID, allowVoiceVerification: true }),
      expect.objectContaining({ transaction: expect.any(Object) })
    );
    expect(result.subjectId).toBe(SUBJECT_ID);
    expect(result.record.subjectId).toBe(SUBJECT_ID);
  });

  it('reuses the existing subject when the user enrolls again', async () => {
    await enrollVoiceConsent({
      audioBuffer: Buffer.from('first'),
      filename: 'first.wav',
    }, { type: 'identity_subject', id: USER_ID });
    await enrollVoiceConsent({
      audioBuffer: Buffer.from('second'),
      filename: 'second.wav',
    }, { type: 'identity_subject', id: USER_ID });

    expect(IdentitySubject.findOrCreate).toHaveBeenCalledTimes(2);
    expect(sequelize.query).toHaveBeenCalledTimes(2);
    expect(IdentitySubject.findOrCreate).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { userId: USER_ID } })
    );
  });

  it('does not open a database transaction when the Python embedding service fails', async () => {
    createVoiceEmbedding.mockRejectedValueOnce(Object.assign(
      new Error('Voice embedding service is unavailable'),
      { statusCode: 503 }
    ));

    await expect(enrollVoiceConsent({
      audioBuffer: Buffer.from('audio'),
      filename: 'voice.wav',
    }, { type: 'identity_subject', id: USER_ID })).rejects.toMatchObject({
      statusCode: 503,
      message: 'Voice embedding service is unavailable',
    });

    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(IdentitySubject.findOrCreate).not.toHaveBeenCalled();
    expect(ConsentRecord.create).not.toHaveBeenCalled();
  });
});
