'use strict';

/**
 * Module 5: Behavioral Memory Log
 *
 * Creates two tables:
 *
 *  1. BehavioralSnapshots — one row per Module 2 detection event.
 *     Stores the raw similarity score and context so Module 5 always
 *     has the primary time-series data, independent of Module 2's own
 *     audit trail.
 *
 *  2. DriftHistory — one row per snapshot (created right after the
 *     snapshot). Stores the drift score calculated at that moment,
 *     along with the rolling baseline that was used, so the
 *     calculation is always reproducible and auditable.
 */

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // ----------------------------------------------------------------
    // Table 1: BehavioralSnapshots
    // ----------------------------------------------------------------
    await queryInterface.createTable('BehavioralSnapshots', {
      id: {
        allowNull: false,
        primaryKey: true,
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
      },
      // Which identity did Module 2 match against?
      subjectId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'IdentitySubjects', key: 'id' },
        onDelete: 'RESTRICT',
      },
      // Module 2's own requestId — lets us trace back to the
      // original detection event and its audit log entry.
      requestId: {
        type: Sequelize.UUID,
        allowNull: false,
      },
      // The cosine similarity score (0–1) produced by Module 2.
      // This is the primary signal Module 5 tracks over time.
      similarity: {
        type: Sequelize.FLOAT,
        allowNull: false,
      },
      // The classification Module 2 assigned: ALLOW, DENY, or BORDERLINE.
      decision: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },
      // Which embedding model was used — important for comparing
      // across time, since a model change can itself cause apparent drift.
      modelName: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      modelVersion: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      // The exact timestamp from Module 2's processedAt field.
      // This is the "event time" (when the voice check happened),
      // distinct from createdAt (when we stored the snapshot).
      capturedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    // Index for the most common query pattern: all snapshots for one subject,
    // ordered by time (used when computing the rolling baseline).
    await queryInterface.addIndex('BehavioralSnapshots', ['subjectId', 'capturedAt']);
    // Index to look up whether we already recorded a given Module 2 request
    // (prevents duplicates if the listener fires more than once).
    await queryInterface.addIndex('BehavioralSnapshots', ['requestId'], { unique: true });

    // ----------------------------------------------------------------
    // Table 2: DriftHistory
    // ----------------------------------------------------------------
    await queryInterface.createTable('DriftHistory', {
      id: {
        allowNull: false,
        primaryKey: true,
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
      },
      subjectId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'IdentitySubjects', key: 'id' },
        onDelete: 'RESTRICT',
      },
      // The snapshot that triggered this drift calculation.
      // One-to-one: every snapshot produces exactly one drift row.
      snapshotId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'BehavioralSnapshots', key: 'id' },
        onDelete: 'RESTRICT',
        unique: true,
      },
      // |current_similarity - rollingBaseline|
      // Null when there is no prior data to compute a baseline from
      // (i.e., this is the very first reading for this subject).
      driftScore: {
        type: Sequelize.FLOAT,
        allowNull: true,
      },
      // Human-readable classification of the drift magnitude.
      // 'stable'   → driftScore 0.00–0.05
      // 'moderate' → driftScore 0.05–0.15
      // 'high'     → driftScore > 0.15
      // 'baseline' → first reading, no prior data
      driftLevel: {
        type: Sequelize.ENUM('stable', 'moderate', 'high', 'baseline'),
        allowNull: false,
        defaultValue: 'baseline',
      },
      // The average similarity of the N readings BEFORE this snapshot.
      // Null for the very first reading.
      rollingBaseline: {
        type: Sequelize.FLOAT,
        allowNull: true,
      },
      // How many prior readings were averaged to produce rollingBaseline.
      // 0 for the first reading.
      windowSize: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      // When the drift calculation was performed.
      computedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex('DriftHistory', ['subjectId', 'computedAt']);
    await queryInterface.addIndex('DriftHistory', ['driftLevel']);
  },

  async down(queryInterface) {
    // Drop DriftHistory first because it references BehavioralSnapshots.
    await queryInterface.dropTable('DriftHistory');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_DriftHistory_driftLevel";');
    await queryInterface.dropTable('BehavioralSnapshots');
  },
};
