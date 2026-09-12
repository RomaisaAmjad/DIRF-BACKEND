'use strict';
const { Model } = require('sequelize');

/**
 * DriftHistory — Module 5: Behavioral Memory Log
 *
 * Each row is a computed drift score, created immediately after a
 * BehavioralSnapshot is saved. It answers the question:
 * "How different is this new reading compared to the average of
 *  the previous N readings for the same identity?"
 *
 * The one-to-one relationship with BehavioralSnapshot (via snapshotId
 * unique constraint) ensures every snapshot has exactly one drift row.
 */
module.exports = (sequelize, DataTypes) => {
  class DriftHistory extends Model {
    static associate(models) {
      // Each drift entry belongs to one identity subject.
      DriftHistory.belongsTo(models.IdentitySubject, {
        foreignKey: 'subjectId',
        as: 'subject',
      });

      // Each drift entry corresponds to exactly one snapshot.
      DriftHistory.belongsTo(models.BehavioralSnapshot, {
        foreignKey: 'snapshotId',
        as: 'snapshot',
      });
    }
  }

  DriftHistory.init(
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
      snapshotId: {
        type: DataTypes.UUID,
        allowNull: false,
        unique: true,
      },
      // The core drift metric:
      //   driftScore = |current_similarity - rollingBaseline|
      // Null when this is the very first reading and no baseline exists.
      driftScore: {
        type: DataTypes.FLOAT,
        allowNull: true,
      },
      // Plain-language classification of the drift magnitude:
      //   'baseline' — first ever reading for this subject (no prior data)
      //   'stable'   — driftScore 0.00 to 0.05 (normal variation)
      //   'moderate' — driftScore 0.05 to 0.15 (worth monitoring)
      //   'high'     — driftScore > 0.15 (significant change, flag for review)
      driftLevel: {
        type: DataTypes.ENUM('stable', 'moderate', 'high', 'baseline'),
        allowNull: false,
        defaultValue: 'baseline',
      },
      // The average similarity of the N readings that came BEFORE this one.
      // This is what we compare the current reading against.
      // Null for the first reading (nothing to average yet).
      rollingBaseline: {
        type: DataTypes.FLOAT,
        allowNull: true,
      },
      // How many prior readings were averaged to compute rollingBaseline.
      // Capped at ROLLING_WINDOW (10) once enough data exists.
      // 0 for the first reading.
      windowSize: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      // When this drift calculation was performed.
      computedAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'DriftHistory',
      tableName: 'DriftHistory',
      timestamps: true,
    }
  );

  return DriftHistory;
};
