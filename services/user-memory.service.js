'use strict';

const { Op } = require('sequelize');
const {
  User,
  IdentitySubject,
  ConsentRecord,
  BehavioralSnapshot,
  DriftHistory,
  TextStyleProfile,
  SourceOwnershipTag,
  AssetRightsPolicy,
  RoyaltyRecord,
  TransparencyFeed,
  Alert,
  DataAccessLog,
  DeletionRequest,
  sequelize,
} = require('../database/models');
const { BaseError, NotFoundError } = require('../errors/error-classes.error');
const { createAuditLog } = require('./audit-log.service');

const RECENT_DRIFT_LIMIT = 5;
const EXPORT_VERSION = '1.0';
const SCHEMA_VERSION = 'module6.v1';
const parsedExportLimit = Number.parseInt(process.env.USER_MEMORY_EXPORT_LIMIT || '', 10);
const EXPORT_BEHAVIORAL_LIMIT =
  Number.isInteger(parsedExportLimit) && parsedExportLimit > 0 ? parsedExportLimit : 1000;

const DELETION_REQUEST_ATTRIBUTES = [
  'id',
  'subjectId',
  'userId',
  'status',
  'reason',
  'requestedAt',
  'completedAt',
  'summary',
  'failureReason',
  'createdAt',
  'updatedAt',
];

function isMissingDeletionTableError(error) {
  const code = error?.parent?.code || error?.original?.code;
  const message = error?.message || '';
  return code === '42P01' || /relation "DeletionRequests" does not exist/i.test(message);
}

function formatDeletionRequest(record) {
  if (!record) return null;
  const plain = typeof record.toJSON === 'function' ? record.toJSON() : { ...record };
  return {
    id: plain.id,
    subjectId: plain.subjectId,
    userId: plain.userId,
    status: plain.status,
    reason: plain.reason ?? null,
    requestedAt: plain.requestedAt || null,
    completedAt: plain.completedAt || null,
    summary: plain.summary ?? null,
    failureReason: plain.failureReason ?? null,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
}

async function fetchDeletionRequestsForSubject(subjectId) {
  if (!DeletionRequest || typeof DeletionRequest.findAll !== 'function') {
    return [];
  }
  try {
    const rows = await DeletionRequest.findAll({
      where: { subjectId },
      attributes: DELETION_REQUEST_ATTRIBUTES,
      order: [['requestedAt', 'DESC'], ['createdAt', 'DESC']],
    });
    return rows.map(formatDeletionRequest);
  } catch (error) {
    if (isMissingDeletionTableError(error)) {
      return [];
    }
    throw error;
  }
}

/**
 * Derives the effective consent state from a ConsentRecord row without trusting
 * stale stored flags alone (specifically checking expiresAt and revokedAt).
 */
function deriveConsentSummary(record, now = new Date()) {
  if (!record) {
    return {
      hasRecord: false,
      consentId: null,
      storedStatus: null,
      effectiveStatus: 'none',
      consentVersion: null,
      grantedAt: null,
      expiresAt: null,
      revokedAt: null,
      permissions: {
        voiceVerification: false,
        aiTraining: false,
        commercialUse: false,
      },
    };
  }

  let effectiveStatus = 'granted';
  if (record.status === 'revoked' || record.revokedAt) {
    effectiveStatus = 'revoked';
  } else if (
    record.status === 'expired'
    || (record.expiresAt && new Date(record.expiresAt) <= now)
  ) {
    effectiveStatus = 'expired';
  } else if (record.status !== 'granted') {
    effectiveStatus = 'revoked';
  }

  const isGranted = effectiveStatus === 'granted';

  return {
    hasRecord: true,
    consentId: record.id,
    storedStatus: record.status,
    effectiveStatus,
    consentVersion: record.consentVersion ?? null,
    grantedAt: record.grantedAt || null,
    expiresAt: record.expiresAt || null,
    revokedAt: record.revokedAt || null,
    permissions: {
      voiceVerification: isGranted && Boolean(record.allowVoiceVerification),
      aiTraining: isGranted && Boolean(record.allowAiTraining),
      commercialUse: isGranted && Boolean(record.allowCommercialUse),
    },
  };
}

/**
 * Checks whether a pgvector voice embedding exists on IdentitySubjects without
 * selecting or returning the 192-float vector itself.
 */
async function hasVoiceEmbeddingStored(subjectId) {
  const [rows] = await sequelize.query(
    'SELECT ("voiceEmbedding" IS NOT NULL) AS "hasVoiceEmbedding" FROM "IdentitySubjects" WHERE "id" = :subjectId LIMIT 1',
    { replacements: { subjectId } }
  );

  const row = Array.isArray(rows) ? rows[0] : null;
  return Boolean(row && row.hasVoiceEmbedding);
}

/**
 * Builds the Module 6 user-memory overview strictly scoped to the authenticated
 * user (`userId` resolved from `req.actor.id`).
 */
async function getUserMemoryOverview(userId, now = new Date()) {
  const user = await User.findByPk(userId, {
    attributes: ['id', 'fullName', 'email', 'role', 'isActive', 'createdAt'],
  });
  if (!user) {
    throw new NotFoundError('User');
  }

  const subject = await IdentitySubject.findOne({
    where: { userId: user.id },
    attributes: ['id', 'externalRef', 'displayName', 'userId', 'dataCapturedAt', 'createdAt'],
  });

  if (!subject) {
    return {
      identityProfile: {
        userId: user.id,
        subjectId: null,
        fullName: user.fullName ?? null,
        email: user.email,
        displayName: user.fullName ?? null,
        externalRef: null,
        accountActive: Boolean(user.isActive),
        createdAt: user.createdAt || null,
        dataCapturedAt: null,
      },
      consent: deriveConsentSummary(null, now),
      modalities: {
        voice: {
          enrolled: false,
          capturedAt: null,
        },
        text: {
          enrolled: false,
          updatedAt: null,
        },
      },
      behavioralMemory: {
        snapshotCount: 0,
        latestDriftLevel: null,
        latestDriftScore: null,
        latestSimilarity: null,
        latestDecision: null,
        lastCapturedAt: null,
        recentHistory: [],
      },
      provenanceSummary: {
        tagCount: 0,
        latestCapturedAt: null,
      },
      latestDeletionRequest: null,
    };
  }

  const [
    latestConsent,
    voiceEnrolled,
    textProfile,
    snapshotCount,
    recentDriftRows,
    tagCount,
    latestTag,
    deletionRequests,
  ] = await Promise.all([
    ConsentRecord.findOne({
      where: { subjectId: subject.id },
      attributes: [
        'id',
        'status',
        'allowVoiceVerification',
        'allowAiTraining',
        'allowCommercialUse',
        'consentVersion',
        'grantedAt',
        'expiresAt',
        'revokedAt',
        'createdAt',
      ],
      order: [['createdAt', 'DESC']],
    }),
    hasVoiceEmbeddingStored(subject.id),
    TextStyleProfile
      ? TextStyleProfile.findOne({
          where: { subjectId: subject.id },
          attributes: ['id', 'updatedAt'],
        })
      : Promise.resolve(null),
    BehavioralSnapshot.count({ where: { subjectId: subject.id } }),
    DriftHistory.findAll({
      where: { subjectId: subject.id },
      attributes: ['id', 'snapshotId', 'driftScore', 'driftLevel', 'rollingBaseline', 'windowSize', 'computedAt'],
      order: [['computedAt', 'DESC']],
      limit: RECENT_DRIFT_LIMIT,
      include: [
        {
          model: BehavioralSnapshot,
          as: 'snapshot',
          attributes: ['similarity', 'decision', 'modelName', 'modelVersion', 'capturedAt'],
        },
      ],
    }),
    SourceOwnershipTag.count({ where: { subjectId: subject.id } }),
    SourceOwnershipTag.findOne({
      where: { subjectId: subject.id },
      attributes: ['capturedAt', 'status', 'redactedFields'],
      order: [['capturedAt', 'DESC'], ['createdAt', 'DESC']],
    }),
    fetchDeletionRequestsForSubject(subject.id),
  ]);

  const recentHistory = recentDriftRows.map((row) => {
    const plain = typeof row.toJSON === 'function' ? row.toJSON() : { ...row };
    return {
      id: plain.id,
      snapshotId: plain.snapshotId,
      driftScore: plain.driftScore ?? null,
      driftLevel: plain.driftLevel,
      rollingBaseline: plain.rollingBaseline ?? null,
      windowSize: plain.windowSize,
      computedAt: plain.computedAt || null,
      snapshot: plain.snapshot
        ? {
            similarity: plain.snapshot.similarity,
            decision: plain.snapshot.decision,
            modelName: plain.snapshot.modelName ?? null,
            modelVersion: plain.snapshot.modelVersion ?? null,
            capturedAt: plain.snapshot.capturedAt || null,
          }
        : null,
    };
  });

  const latestDrift = recentHistory[0] || null;
  const tagRedactedFields =
    latestTag && latestTag.status === 'redacted' && Array.isArray(latestTag.redactedFields)
      ? latestTag.redactedFields
      : [];
  const latestTagCapturedAt =
    latestTag && !tagRedactedFields.includes('capturedAt')
      ? (latestTag.capturedAt || null)
      : null;

  return {
    identityProfile: {
      userId: user.id,
      subjectId: subject.id,
      fullName: user.fullName ?? null,
      email: user.email,
      displayName: subject.displayName ?? null,
      externalRef: subject.externalRef,
      accountActive: Boolean(user.isActive),
      createdAt: subject.createdAt || null,
      dataCapturedAt: subject.dataCapturedAt || null,
    },
    consent: deriveConsentSummary(latestConsent, now),
    modalities: {
      voice: {
        enrolled: voiceEnrolled,
        capturedAt: voiceEnrolled ? (subject.dataCapturedAt || null) : null,
      },
      text: {
        enrolled: Boolean(textProfile),
        updatedAt: textProfile ? (textProfile.updatedAt || null) : null,
      },
    },
    behavioralMemory: {
      snapshotCount,
      latestDriftLevel: latestDrift ? latestDrift.driftLevel : null,
      latestDriftScore: latestDrift ? latestDrift.driftScore : null,
      latestSimilarity: latestDrift?.snapshot ? latestDrift.snapshot.similarity : null,
      latestDecision: latestDrift?.snapshot ? latestDrift.snapshot.decision : null,
      lastCapturedAt: latestDrift?.snapshot ? latestDrift.snapshot.capturedAt : null,
      recentHistory,
    },
    provenanceSummary: {
      tagCount,
      latestCapturedAt: latestTagCapturedAt,
    },
    latestDeletionRequest: deletionRequests[0] || null,
  };
}

function formatExportedSourceTag(tag) {
  const redactedSet = new Set(
    tag.status === 'redacted' && Array.isArray(tag.redactedFields)
      ? tag.redactedFields
      : []
  );

  return {
    id: tag.id,
    ownerDisplayName: redactedSet.has('ownerDisplayName') ? null : tag.ownerDisplayName,
    ownerOrg: redactedSet.has('ownerOrg') ? null : (tag.ownerOrg ?? null),
    sourceType: redactedSet.has('sourceType') ? null : tag.sourceType,
    contentHash: tag.contentHash,
    parentTagId: tag.parentTagId ?? null,
    consentRecordId: tag.consentRecordId ?? null,
    capturedAt: redactedSet.has('capturedAt') ? null : (tag.capturedAt || null),
    status: tag.status,
    redactedFields: tag.redactedFields ?? null,
  };
}

/**
 * Builds and audits a structured Module 6 JSON export strictly scoped to the
 * authenticated user (`userId`). Excludes passwordHash, jwtToken, jwtJti,
 * raw voiceEmbedding vectors, and raw TextStyleProfile.sampleText.
 */
async function buildUserMemoryExport(userId, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const behavioralLimit =
    Number.isInteger(options.behavioralLimit) && options.behavioralLimit > 0
      ? options.behavioralLimit
      : EXPORT_BEHAVIORAL_LIMIT;

  const user = await User.findByPk(userId, {
    attributes: ['id', 'fullName', 'email', 'role', 'isActive', 'lastLoginAt', 'createdAt'],
  });
  if (!user) {
    throw new NotFoundError('User');
  }

  const subject = await IdentitySubject.findOne({
    where: { userId: user.id },
    attributes: ['id', 'externalRef', 'displayName', 'userId', 'dataCapturedAt', 'createdAt'],
  });

  const exportedAt = now.toISOString();

  let consentRecords = [];
  let voiceEnrolled = false;
  let textProfile = null;
  let snapshotCount = 0;
  let driftHistoryCount = 0;
  let snapshots = [];
  let driftHistory = [];
  let sourceOwnershipTags = [];
  let deletionRequests = [];

  if (subject) {
    const [
      consentRows,
      hasVoice,
      textRow,
      totalSnapshots,
      snapshotRows,
      totalDrift,
      driftRows,
      tagRows,
      deletionRows,
    ] = await Promise.all([
      ConsentRecord.findAll({
        where: { subjectId: subject.id },
        attributes: [
          'id',
          'status',
          'allowVoiceVerification',
          'allowAiTraining',
          'allowCommercialUse',
          'consentVersion',
          'grantedAt',
          'expiresAt',
          'revokedAt',
          'createdAt',
        ],
        order: [['createdAt', 'DESC']],
      }),
      hasVoiceEmbeddingStored(subject.id),
      TextStyleProfile
        ? TextStyleProfile.findOne({
            where: { subjectId: subject.id },
            attributes: ['id', 'updatedAt'],
          })
        : Promise.resolve(null),
      BehavioralSnapshot.count({ where: { subjectId: subject.id } }),
      BehavioralSnapshot.findAll({
        where: { subjectId: subject.id },
        attributes: ['id', 'requestId', 'similarity', 'decision', 'modelName', 'modelVersion', 'capturedAt'],
        order: [['capturedAt', 'DESC']],
        limit: behavioralLimit,
      }),
      DriftHistory.count({ where: { subjectId: subject.id } }),
      DriftHistory.findAll({
        where: { subjectId: subject.id },
        attributes: ['id', 'snapshotId', 'driftScore', 'driftLevel', 'rollingBaseline', 'windowSize', 'computedAt'],
        order: [['computedAt', 'DESC']],
        limit: behavioralLimit,
      }),
      SourceOwnershipTag.findAll({
        where: { subjectId: subject.id },
        attributes: [
          'id',
          'ownerDisplayName',
          'ownerOrg',
          'sourceType',
          'contentHash',
          'parentTagId',
          'consentRecordId',
          'capturedAt',
          'status',
          'redactedFields',
        ],
        order: [['capturedAt', 'DESC'], ['createdAt', 'DESC']],
      }),
      fetchDeletionRequestsForSubject(subject.id),
    ]);

    voiceEnrolled = hasVoice;
    textProfile = textRow;
    snapshotCount = totalSnapshots;
    driftHistoryCount = totalDrift;
    deletionRequests = deletionRows;

    consentRecords = consentRows.map((record) => {
      const summary = deriveConsentSummary(record, now);
      return {
        id: record.id,
        storedStatus: summary.storedStatus,
        effectiveStatus: summary.effectiveStatus,
        allowVoiceVerification: Boolean(record.allowVoiceVerification),
        allowAiTraining: Boolean(record.allowAiTraining),
        allowCommercialUse: Boolean(record.allowCommercialUse),
        consentVersion: record.consentVersion ?? null,
        grantedAt: record.grantedAt || null,
        expiresAt: record.expiresAt || null,
        revokedAt: record.revokedAt || null,
        createdAt: record.createdAt || null,
      };
    });

    snapshots = snapshotRows.map((row) => ({
      id: row.id,
      requestId: row.requestId,
      similarity: row.similarity,
      decision: row.decision,
      modelName: row.modelName ?? null,
      modelVersion: row.modelVersion ?? null,
      capturedAt: row.capturedAt || null,
    }));

    driftHistory = driftRows.map((row) => ({
      id: row.id,
      snapshotId: row.snapshotId,
      driftScore: row.driftScore ?? null,
      driftLevel: row.driftLevel,
      rollingBaseline: row.rollingBaseline ?? null,
      windowSize: row.windowSize,
      computedAt: row.computedAt || null,
    }));

    sourceOwnershipTags = tagRows.map(formatExportedSourceTag);
  }

  const truncated = snapshotCount > behavioralLimit || driftHistoryCount > behavioralLimit;

  const exportPayload = {
    exportVersion: EXPORT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    identityProfile: {
      userId: user.id,
      subjectId: subject ? subject.id : null,
      fullName: user.fullName ?? null,
      email: user.email,
      displayName: subject ? (subject.displayName ?? null) : (user.fullName ?? null),
      externalRef: subject ? subject.externalRef : null,
      role: user.role,
      accountActive: Boolean(user.isActive),
      lastLoginAt: user.lastLoginAt || null,
      createdAt: user.createdAt || null,
      dataCapturedAt: subject ? (subject.dataCapturedAt || null) : null,
    },
    consentRecords,
    modalities: {
      voice: {
        enrolled: voiceEnrolled,
        vectorDimensions: voiceEnrolled ? 192 : null,
        dataCapturedAt: voiceEnrolled && subject ? (subject.dataCapturedAt || null) : null,
        rawEmbeddingOmitted: true,
      },
      text: {
        enrolled: Boolean(textProfile),
        updatedAt: textProfile ? (textProfile.updatedAt || null) : null,
        rawSampleOmitted: true,
      },
    },
    behavioralMemory: {
      snapshotCount,
      driftHistoryCount,
      limit: behavioralLimit,
      truncated,
      snapshots,
      driftHistory,
    },
    sourceOwnershipTags,
    deletionRequests,
  };

  await sequelize.transaction(async (transaction) => {
    await createAuditLog({
      action: 'user_memory.exported',
      entityType: 'IdentitySubject',
      entityId: subject ? subject.id : null,
      actorType: 'identity_subject',
      actorId: user.id,
      details: {
        exportVersion: EXPORT_VERSION,
        schemaVersion: SCHEMA_VERSION,
        exportedAt,
        truncated,
        behavioralLimit,
        counts: {
          consentRecords: consentRecords.length,
          snapshotsTotal: snapshotCount,
          snapshotsExported: snapshots.length,
          driftHistoryTotal: driftHistoryCount,
          driftHistoryExported: driftHistory.length,
          sourceOwnershipTags: sourceOwnershipTags.length,
          deletionRequests: deletionRequests.length,
        },
      },
    }, { transaction });
  });

  return exportPayload;
}

const DATA_ACCESS_REDACT_SQL = `
UPDATE "DataAccessLogs"
SET
  "oldData" = CASE
    WHEN "oldData" IS NULL THEN NULL
    ELSE (
      CASE
        WHEN "oldData" ? 'jwtJti' THEN jsonb_set(
          CASE WHEN "oldData" ? 'jwtToken' THEN jsonb_set("oldData", '{jwtToken}', '"[REDACTED]"'::jsonb, false) ELSE "oldData" END,
          '{jwtJti}', '"[REDACTED]"'::jsonb, false
        )
        WHEN "oldData" ? 'jwtToken' THEN jsonb_set("oldData", '{jwtToken}', '"[REDACTED]"'::jsonb, false)
        ELSE "oldData"
      END
    )
  END,
  "newData" = CASE
    WHEN "newData" IS NULL THEN NULL
    ELSE (
      CASE
        WHEN "newData" ? 'jwtJti' THEN jsonb_set(
          CASE WHEN "newData" ? 'jwtToken' THEN jsonb_set("newData", '{jwtToken}', '"[REDACTED]"'::jsonb, false) ELSE "newData" END,
          '{jwtJti}', '"[REDACTED]"'::jsonb, false
        )
        WHEN "newData" ? 'jwtToken' THEN jsonb_set("newData", '{jwtToken}', '"[REDACTED]"'::jsonb, false)
        ELSE "newData"
      END
    )
  END,
  "updatedAt" = :updatedAt
WHERE "tableName" = 'ConsentRecords'
  AND "recordId" IN (:consentIds)
  AND (
    ("oldData" IS NOT NULL AND ("oldData" ? 'jwtToken' OR "oldData" ? 'jwtJti'))
    OR
    ("newData" IS NOT NULL AND ("newData" ? 'jwtToken' OR "newData" ? 'jwtJti'))
  )
`;

/**
 * Synchronously executes a subject's data-deletion request inside one atomic,
 * FK-safe transaction, retaining only minimized tombstone/financial/audit records
 * and writing an append-only 'user_memory.deletion_completed' audit certificate.
 */
async function requestAndExecuteDeletion(userId, { reason = null } = {}) {
  const user = await User.findByPk(userId, {
    attributes: ['id', 'isActive'],
  });
  if (!user) {
    throw new NotFoundError('User');
  }

  const subject = await IdentitySubject.findOne({
    where: { userId: user.id },
    attributes: ['id'],
  });
  if (!subject) {
    throw new NotFoundError('Identity subject');
  }

  const existing = await DeletionRequest.findOne({
    where: {
      subjectId: subject.id,
      status: { [Op.in]: ['pending', 'processing', 'completed'] },
    },
    attributes: ['id', 'status'],
    order: [['requestedAt', 'DESC']],
  });
  if (existing) {
    throw new BaseError(
      'A data deletion request already exists for this identity subject',
      'DeletionConflictError',
      409
    );
  }

  const requestedAt = new Date();
  const normalizedReason = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
  const deletionRequest = await DeletionRequest.create({
    subjectId: subject.id,
    userId: user.id,
    status: 'pending',
    reason: normalizedReason,
    requestedAt,
  });

  await deletionRequest.update({ status: 'processing' });

  try {
    await sequelize.transaction(async (transaction) => {
      const completionTime = new Date();

      // 1. TextStyleProfiles: delete
      const deletedTextProfiles = TextStyleProfile
        ? await TextStyleProfile.destroy({ where: { subjectId: subject.id }, transaction })
        : 0;

      // 2. DriftHistory BEFORE BehavioralSnapshots (DriftHistory.snapshotId FK is RESTRICT)
      const deletedDriftHistory = await DriftHistory.destroy({
        where: { subjectId: subject.id },
        transaction,
      });

      // 3. BehavioralSnapshots: delete
      const deletedBehavioralSnapshots = await BehavioralSnapshot.destroy({
        where: { subjectId: subject.id },
        transaction,
      });

      // 4. Alerts & TransparencyFeeds: delete for user/subject (ExfiltrationIncidents untouched)
      const deletedAlerts = Alert
        ? await Alert.destroy({
            where: { user_id: { [Op.in]: [user.id, subject.id] } },
            transaction,
          })
        : 0;

      const deletedFeeds = TransparencyFeed
        ? await TransparencyFeed.destroy({
            where: { subjectId: subject.id },
            transaction,
          })
        : 0;

      // 5. SourceOwnershipTags: anonymize PII while preserving lineage FKs
      const [anonymizedTags] = await SourceOwnershipTag.update(
        {
          ownerDisplayName: 'Deleted User',
          ownerOrg: null,
          status: 'redacted',
          redactedFields: ['ownerDisplayName', 'ownerOrg', 'capturedAt'],
        },
        {
          where: {
            [Op.or]: [{ subjectId: subject.id }, { ownerId: user.id }],
          },
          transaction,
        }
      );

      // 6. AssetRightsPolicies: bulk revoke/scrub (skips non-transactional instance hook)
      //    plus raw SQL for live-DB-only column allowCommercialUse.
      const [revokedPolicies] = AssetRightsPolicy
        ? await AssetRightsPolicy.update(
            {
              status: 'revoked',
              revokedAt: completionTime,
              allowResale: false,
              allowTransfer: false,
              notes: null,
              metadata: {},
            },
            {
              where: { subjectId: subject.id },
              transaction,
            }
          )
        : [0];

      await sequelize.query(
        'UPDATE "AssetRightsPolicies" SET "allowCommercialUse" = false, "updatedAt" = :updatedAt WHERE "subjectId" = :subjectId',
        { replacements: { updatedAt: completionTime, subjectId: subject.id }, transaction }
      );

      // 7. ConsentRecords: gather IDs first, then bulk revoke/scrub tokens
      const consentRows = await ConsentRecord.findAll({
        where: { subjectId: subject.id },
        attributes: ['id'],
        transaction,
      });
      const consentIds = consentRows.map((row) => row.id);

      const [revokedConsents] = await ConsentRecord.update(
        {
          status: 'revoked',
          revokedAt: completionTime,
          allowVoiceVerification: false,
          allowAiTraining: false,
          allowCommercialUse: false,
          jwtToken: null,
          jwtJti: null,
          metadata: {},
        },
        {
          where: { subjectId: subject.id },
          transaction,
        }
      );

      // 8. DataAccessLogs: redact only jwtToken/jwtJti values for this subject's ConsentRecords
      let redactedDataAccessLogs = 0;
      if (consentIds.length > 0) {
        const [, dalMeta] = await sequelize.query(DATA_ACCESS_REDACT_SQL, {
          replacements: { updatedAt: completionTime, consentIds },
          transaction,
        });
        redactedDataAccessLogs = Number.isInteger(dalMeta?.rowCount) ? dalMeta.rowCount : 0;
      }

      // 9. RoyaltyRecords: retain unchanged (financial history)
      const retainedRoyaltyCount = RoyaltyRecord
        ? await RoyaltyRecord.count({ where: { subjectId: subject.id }, transaction })
        : 0;

      // 10. IdentitySubject: scrub metadata and NULL out pgvector voiceEmbedding
      await IdentitySubject.update(
        {
          displayName: 'Deleted Subject',
          externalRef: `deleted:${subject.id}`,
          dataCapturedAt: null,
        },
        {
          where: { id: subject.id },
          transaction,
        }
      );

      await sequelize.query(
        'UPDATE "IdentitySubjects" SET "voiceEmbedding" = NULL, "updatedAt" = :updatedAt WHERE "id" = :subjectId',
        { replacements: { updatedAt: completionTime, subjectId: subject.id }, transaction }
      );

      // 11. Users: deactivate and scrub email/fullName/lastLoginAt (immediately rejects JWTs)
      await User.update(
        {
          isActive: false,
          fullName: null,
          email: `deleted+${user.id}@redacted.invalid`,
          lastLoginAt: null,
        },
        {
          where: { id: user.id },
          transaction,
        }
      );

      const deletedCounts = {
        textStyleProfiles: deletedTextProfiles,
        driftHistory: deletedDriftHistory,
        behavioralSnapshots: deletedBehavioralSnapshots,
        alerts: deletedAlerts,
        transparencyFeedEntries: deletedFeeds,
      };
      const anonymizedCounts = {
        sourceOwnershipTags: anonymizedTags,
        assetRightsPoliciesRevoked: revokedPolicies,
        consentRecordsRevoked: revokedConsents,
        dataAccessLogsRedacted: redactedDataAccessLogs,
        identitySubjectScrubbed: 1,
        userDeactivated: 1,
      };
      const retainedCounts = {
        royaltyRecords: retainedRoyaltyCount,
      };
      const categories = {
        deleted: [
          'text_style_profiles',
          'drift_history',
          'behavioral_snapshots',
          'alerts',
          'transparency_feeds',
        ],
        anonymized: [
          'source_ownership_tags',
          'asset_rights_policies',
          'consent_records',
          'consent_data_access_tokens',
          'identity_subject',
          'user_account',
        ],
        retained: ['royalty_records', 'audit_logs'],
      };

      // 12. AuditLogs: append one deletion certificate with counts/categories only (no PII)
      const auditEntry = await createAuditLog(
        {
          action: 'user_memory.deletion_completed',
          entityType: 'DeletionRequest',
          entityId: deletionRequest.id,
          actorType: 'identity_subject',
          actorId: user.id,
          details: {
            subjectId: subject.id,
            deletionRequestId: deletionRequest.id,
            deletedCounts,
            anonymizedCounts,
            retainedCounts,
            categories,
            completedAt: completionTime.toISOString(),
          },
        },
        { transaction }
      );

      // 13. DataAccessLog: write one sanitized entry for the deletion itself (no oldData tokens)
      if (DataAccessLog && typeof DataAccessLog.create === 'function') {
        await DataAccessLog.create(
          {
            tableName: 'UserMemory',
            recordId: subject.id,
            operation: 'DELETE',
            actorType: 'identity_subject',
            actorId: user.id,
            oldData: null,
            newData: {
              deletionRequestId: deletionRequest.id,
              status: 'completed',
              deletedCategories: categories.deleted,
              anonymizedCategories: categories.anonymized,
              retainedCategories: categories.retained,
            },
          },
          { transaction }
        );
      }

      const summary = {
        deleted: deletedCounts,
        anonymized: anonymizedCounts,
        retained: retainedCounts,
        categories,
        auditCertificate: {
          auditLogId: auditEntry.id,
          action: auditEntry.action,
          entityType: auditEntry.entityType,
          entityId: auditEntry.entityId,
          hash: auditEntry.hash,
          previousHash: auditEntry.previousHash,
          issuedAt: completionTime.toISOString(),
        },
      };

      await deletionRequest.update(
        {
          status: 'completed',
          completedAt: completionTime,
          summary,
        },
        { transaction }
      );
    });

    await deletionRequest.reload({ attributes: DELETION_REQUEST_ATTRIBUTES });
    return formatDeletionRequest(deletionRequest);
  } catch (error) {
    const failureReason = (error && error.message ? error.message : 'Deletion workflow failed').slice(0, 1000);
    await deletionRequest.update({
      status: 'failed',
      failureReason,
    }).catch(() => null);
    throw error;
  }
}

/**
 * Retrieves one DeletionRequest owned by the authenticated user (`userId`).
 * Returns 404 if the user has no subject or the request does not belong to them.
 */
async function getDeletionRequestById(userId, requestId) {
  const subject = await IdentitySubject.findOne({
    where: { userId },
    attributes: ['id'],
  });
  if (!subject) {
    throw new NotFoundError('Deletion request');
  }

  const record = await DeletionRequest.findOne({
    where: { id: requestId, subjectId: subject.id },
    attributes: DELETION_REQUEST_ATTRIBUTES,
  });
  if (!record) {
    throw new NotFoundError('Deletion request');
  }

  return formatDeletionRequest(record);
}

module.exports = {
  getUserMemoryOverview,
  buildUserMemoryExport,
  requestAndExecuteDeletion,
  getDeletionRequestById,
  deriveConsentSummary,
  EXPORT_VERSION,
  SCHEMA_VERSION,
  EXPORT_BEHAVIORAL_LIMIT,
};
