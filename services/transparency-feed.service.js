const { TransparencyFeed } = require('../database/models');

/**
 * Records a new event into the transparency feed.
 * In production, this will be called by Module 2 whenever it makes
 * an ALLOW/DENY/BORDERLINE decision. For now (Module 2 isn't ready),
 * this is exercised with mock/dummy data to unblock schema work.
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
 * Fetches a subject's full transparency feed, newest first.
 */
async function getFeedForSubject(subjectId) {
  const entries = await TransparencyFeed.findAll({
    where: { subjectId },
    order: [['occurredAt', 'DESC']],
  });

  return entries;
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

module.exports = { recordFeedEvent, getFeedForSubject, markAsRead };