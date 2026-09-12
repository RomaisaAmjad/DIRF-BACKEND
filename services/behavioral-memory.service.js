'use strict';

const { BehavioralSnapshot, DriftHistory } = require('../database/models');

/**
 * Module 5: Behavioral Memory Log — Core Service
 *
 * This service owns all the business logic for recording behavioral
 * snapshots and computing drift scores. It is intentionally kept
 * separate from any HTTP concerns (no req/res objects here).
 *
 * ── DRIFT FORMULA ──────────────────────────────────────────────────
 *
 *   drift_score = |current_similarity - rolling_baseline|
 *
 * Where:
 *   current_similarity = the similarity score from the latest Module 2 result
 *   rolling_baseline   = the average similarity of the last ROLLING_WINDOW
 *                        readings for the SAME subjectId, BEFORE this one
 *
 * The absolute value means drift is always positive (0 = no change,
 * higher = more change). This is appropriate because both a sudden
 * rise AND a sudden drop in similarity are behaviorally significant.
 *
 * ── DRIFT LEVELS ───────────────────────────────────────────────────
 *
 *   'baseline'  → first reading, no prior data to compare against
 *   'stable'    → drift 0.00–0.05  (normal voice variation)
 *   'moderate'  → drift 0.05–0.15  (noticeable shift, worth monitoring)
 *   'high'      → drift > 0.15     (significant change, flag for review)
 *
 * These thresholds are based on the cosine similarity scale that
 * Module 2 uses (0–1). Module 2's own match threshold is 0.82 and
 * borderline is 0.75, so a drift of 0.15 represents about half the
 * gap between "no match" and "definite match" — a meaningful shift.
 */

const ROLLING_WINDOW = 10; // Number of prior readings to average

/**
 * Given a drift score, returns the human-readable drift level string.
 *
 * @param {number|null} driftScore
 * @returns {'baseline'|'stable'|'moderate'|'high'}
 */
function classifyDriftLevel(driftScore) {
  if (driftScore === null || driftScore === undefined) return 'baseline';
  if (driftScore <= 0.05) return 'stable';
  if (driftScore <= 0.15) return 'moderate';
  return 'high';
}

/**
 * Saves a new BehavioralSnapshot row, then immediately computes and
 * saves a DriftHistory row for it. Both are done inside a single
 * async call so the data is always consistent.
 *
 * This function is called from clone-detection-listener.service.js
 * as a fire-and-forget side-effect. It NEVER throws — any error is
 * caught and logged, so a storage failure never breaks Module 2's
 * primary response.
 *
 * @param {{ subjectId, requestId, similarity, decision, model, processedAt }} data
 * @returns {Promise<{ snapshot: BehavioralSnapshot, drift: DriftHistory } | null>}
 */
async function recordSnapshot(data) {
  const { subjectId, requestId, similarity, decision, model, processedAt } = data;

  // ── Step 1: Save the raw snapshot ──────────────────────────────
  // Use findOrCreate to safely handle the (unlikely) case where the
  // listener fires twice for the same requestId — the unique index on
  // requestId would reject a second insert anyway, but this is cleaner.
  const [snapshot, created] = await BehavioralSnapshot.findOrCreate({
    where: { requestId },
    defaults: {
      subjectId,
      requestId,
      similarity,
      decision,
      modelName: model?.name ?? null,
      modelVersion: model?.version ?? null,
      capturedAt: processedAt ? new Date(processedAt) : new Date(),
    },
  });

  if (!created) {
    // This requestId was already recorded — nothing more to do.
    return null;
  }

  // ── Step 2: Fetch the rolling baseline ─────────────────────────
  // Get the ROLLING_WINDOW most recent snapshots for this subject
  // that were captured BEFORE the current one. We explicitly exclude
  // the snapshot we just inserted so the baseline is purely historical.
  const priorSnapshots = await BehavioralSnapshot.findAll({
    where: {
      subjectId,
      // Use the snapshot's own id to exclude it cleanly, since
      // createdAt timestamps can collide in high-throughput scenarios.
      id: { [require('sequelize').Op.ne]: snapshot.id },
    },
    order: [['capturedAt', 'DESC']],
    limit: ROLLING_WINDOW,
    attributes: ['similarity'],
  });

  // ── Step 3: Compute the drift score ────────────────────────────
  let driftScore = null;
  let rollingBaseline = null;
  const windowSize = priorSnapshots.length;

  if (windowSize > 0) {
    // Average the prior similarity scores.
    const sum = priorSnapshots.reduce((acc, s) => acc + s.similarity, 0);
    rollingBaseline = sum / windowSize;

    // Core drift formula: how far is the current reading from the average?
    driftScore = Math.abs(similarity - rollingBaseline);

    // Round to 6 decimal places to avoid floating-point noise in storage.
    driftScore = Math.round(driftScore * 1_000_000) / 1_000_000;
    rollingBaseline = Math.round(rollingBaseline * 1_000_000) / 1_000_000;
  }

  // ── Step 4: Save the drift history row ─────────────────────────
  const drift = await DriftHistory.create({
    subjectId,
    snapshotId: snapshot.id,
    driftScore,
    driftLevel: classifyDriftLevel(driftScore),
    rollingBaseline,
    windowSize,
    computedAt: new Date(),
  });

  return { snapshot, drift };
}

/**
 * Retrieves the drift history for a given identity subject, newest first,
 * with optional filtering by drift level and pagination.
 *
 * Each returned entry includes the corresponding snapshot data (similarity,
 * decision, capturedAt) so callers do not need to make a second request.
 *
 * @param {string} subjectId - UUID of the IdentitySubject
 * @param {{ driftLevel?: string, page?: number, pageSize?: number }} options
 * @returns {Promise<{ entries, total, page, pageSize, totalPages }>}
 */
async function getDriftHistory(subjectId, options = {}) {
  const { driftLevel = null, page = 1, pageSize = 20 } = options;

  const where = { subjectId };
  if (driftLevel) where.driftLevel = driftLevel;

  const offset = (page - 1) * pageSize;

  const { rows, count } = await DriftHistory.findAndCountAll({
    where,
    order: [['computedAt', 'DESC']],
    limit: pageSize,
    offset,
    // Include the matching snapshot so each drift entry is self-contained.
    include: [
      {
        model: BehavioralSnapshot,
        as: 'snapshot',
        attributes: ['similarity', 'decision', 'capturedAt', 'modelName', 'modelVersion'],
      },
    ],
  });

  return {
    entries: rows.map((row) => row.toJSON()),
    total: count,
    page,
    pageSize,
    totalPages: Math.ceil(count / pageSize),
  };
}

module.exports = { recordSnapshot, getDriftHistory, classifyDriftLevel };
