'use strict';
const { Model } = require('sequelize');

/**
 * BehavioralSnapshot — Module 5: Behavioral Memory Log
 *
 * Each row is one raw data point received from Module 2's clone
 * detection result. Think of this as the "diary" of similarity
 * readings for every identity over time.
 *
 * This table is append-only in practice: once a Module 2 event is
 * recorded here it is never updated or deleted, because modifying
 * historical behavioral data would defeat the purpose of drift tracking.
 */
module.exports = (sequelize, DataTypes) => {
  class BehavioralSnapshot extends Model {
    static associate(models) {
      // Each snapshot belongs to one identity subject.
      BehavioralSnapshot.belongsTo(models.IdentitySubject, {
        foreignKey: 'subjectId',
        as: 'subject',
      });

      // Each snapshot produces exactly one drift calculation.
      BehavioralSnapshot.hasOne(models.DriftHistory, {
        foreignKey: 'snapshotId',
        as: 'drift',
      });
    }
  }

  BehavioralSnapshot.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      subjectId: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      // Module 2's requestId — the unique ID for the detection event.
      // We store this so you can cross-reference with the audit log.
      requestId: {
        type: DataTypes.UUID,
        allowNull: false,
        unique: true,
      },
      // The cosine similarity score (0 to 1) returned by Module 2.
      // This is the key number Module 5 is tracking over time.
      similarity: {
        type: DataTypes.FLOAT,
        allowNull: false,
      },
      // Module 2's decision: ALLOW, DENY, or BORDERLINE.
      decision: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      // Which AI model produced the embedding that was compared.
      // Stored because a model upgrade can shift similarity scores
      // and look like drift even when the voice hasn't changed.
      modelName: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      modelVersion: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      // The timestamp from Module 2's processedAt field —
      // when the actual voice comparison happened.
      capturedAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'BehavioralSnapshot',
      tableName: 'BehavioralSnapshots',
      timestamps: true,
    }
  );

  return BehavioralSnapshot;
};
