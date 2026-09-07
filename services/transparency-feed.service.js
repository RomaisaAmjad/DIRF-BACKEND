const { TransparencyFeed, IdentitySubject } = require('../database/models');

/**
 * Human-readable labels for each decision type — used to make the
 * feed frontend-friendly, per Module 12's UI-facing API requirement.
 */
const DECISION_LABELS = {
  ALLOW: 'Verified successfully',
  DENY: 'Verification denied',
  BORDERLINE: 'Verification uncertain — under review',
};

/**
 * Records a new event into the transparency feed.
 */
async function recordFeedEvent({
  subjectId,
  sourceModule,
  action,
  decision,
  entityType = null,
  entityId = null,
  actorType = null,
  actorId = null,
  details = {},
  occurredAt = new Date(),
}) {
  const entry = await TransparencyFeed.create({
    subjectId,
    sourceModule,
    action,
    decision,
    entityType,
    entityId,
    actorType,
    actorId,
    details,
    occurredAt,
  });

  return entry;
}

/**
 * Adds a human-readable `label` field to a feed entry, without
 * mutating the original Sequelize instance.
 */
function withLabel(entry) {
  const plain = entry.toJSON ? entry.toJSON() : entry;
  return {
    ...plain,
    label: DECISION_LABELS[plain.decision] || plain.decision,
  };
}

/**
 * Fetches a subject's transparency feed, newest first, with
 * optional filtering and pagination. Each entry includes a
 * human-readable `label` for frontend display.
 */
async function getFeedForSubject(subjectId, options = {}) {
  const { unreadOnly = false, decision = null, page = 1, pageSize = 20 } = options;

  const where = { subjectId };
  if (unreadOnly) where.isRead = false;
  if (decision) where.decision = decision;

  const offset = (page - 1) * pageSize;

  const { rows, count } = await TransparencyFeed.findAndCountAll({
    where,
    order: [['occurredAt', 'DESC']],
    limit: pageSize,
    offset,
  });

  return {
    entries: rows.map(withLabel),
    total: count,
    page,
    pageSize,
    totalPages: Math.ceil(count / pageSize),
  };
}

/**
 * Given a logged-in user's ID, finds their IdentitySubject and
 * returns their feed (with optional filtering/pagination).
 * Returns null if the user has no IdentitySubject record yet.
 */
async function getFeedForUser(userId, options = {}) {
  const subject = await IdentitySubject.findOne({ where: { userId } });
  if (!subject) return null;

  return getFeedForSubject(subject.id, options);
}

/**
 * Lightweight summary for a subject's feed — total count, unread
 * count, and a breakdown by decision type. Meant for dashboard
 * badges/widgets that shouldn't need to fetch the full feed.
 */
async function getFeedSummaryForSubject(subjectId) {
  const [total, unread, allowCount, denyCount, borderlineCount] = await Promise.all([
    TransparencyFeed.count({ where: { subjectId } }),
    TransparencyFeed.count({ where: { subjectId, isRead: false } }),
    TransparencyFeed.count({ where: { subjectId, decision: 'ALLOW' } }),
    TransparencyFeed.count({ where: { subjectId, decision: 'DENY' } }),
    TransparencyFeed.count({ where: { subjectId, decision: 'BORDERLINE' } }),
  ]);

  return {
    total,
    unreadCount: unread,
    byDecision: {
      ALLOW: allowCount,
      DENY: denyCount,
      BORDERLINE: borderlineCount,
    },
  };
}

/**
 * Same as getFeedSummaryForSubject, but resolved from a logged-in
 * user's ID via their IdentitySubject.
 */
async function getFeedSummaryForUser(userId) {
  const subject = await IdentitySubject.findOne({ where: { userId } });
  if (!subject) return null;

  return getFeedSummaryForSubject(subject.id);
}

/**
 * Marks a single feed entry as read.
 */
async function markAsRead(id) {
  const entry = await TransparencyFeed.findByPk(id);
  if (!entry) return null;

  entry.isRead = true;
  await entry.save();
  return withLabel(entry);
}

module.exports = {
  recordFeedEvent,
  getFeedForSubject,
  getFeedForUser,
  getFeedSummaryForSubject,
  getFeedSummaryForUser,
  markAsRead,
};