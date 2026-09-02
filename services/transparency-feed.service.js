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
 * Given a logged-in user's ID, finds their IdentitySubject and
 * returns their feed. Returns null if the user has no
 * IdentitySubject record yet.
 */
async function getFeedForUser(userId) {
  const subject = await IdentitySubject.findOne({ where: { userId } });
  if (!subject) return null;

  return getFeedForSubject(subject.id);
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