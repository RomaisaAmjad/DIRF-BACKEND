const { TransparencyFeed, IdentitySubject } = require('../database/models');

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
 * Fetches a subject's transparency feed, newest first, with
 * optional filtering and pagination.
 *
 * options:
 *   unreadOnly  - boolean, only return entries where isRead is false
 *   decision    - string ('ALLOW' | 'DENY' | 'BORDERLINE'), filter by decision
 *   page        - 1-based page number (default 1)
 *   pageSize    - entries per page (default 20)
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
    entries: rows,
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
 * Marks a single feed entry as read.
 */
async function markAsRead(id) {
  const entry = await TransparencyFeed.findByPk(id);
  if (!entry) return null;

  entry.isRead = true;
  await entry.save();
  return entry;
}

module.exports = { recordFeedEvent, getFeedForSubject, getFeedForUser, markAsRead };