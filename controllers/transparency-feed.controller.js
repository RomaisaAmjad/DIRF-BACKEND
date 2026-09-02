const asyncHandler = require('../middlewares/async-handler.middleware');
const { getFeedForUser, markAsRead } = require('../services/transparency-feed.service');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { NotFoundError } = require('../errors/error-classes.error');

/**
 * GET /api/transparency-feed
 * Returns the logged-in user's full transparency feed.
 */
const getMyFeed = asyncHandler(async (req, res) => {
  const feed = await getFeedForUser(req.actor.id);

  if (feed === null) {
    throw new NotFoundError('Identity subject for this user');
  }

  res.status(HTTP_STATUSES.OK).json({
    count: feed.length,
    unreadCount: feed.filter((e) => !e.isRead).length,
    entries: feed,
  });
});

/**
 * PATCH /api/transparency-feed/:id/read
 * Marks one feed entry as read.
 */
const markEntryAsRead = asyncHandler(async (req, res) => {
  const entry = await markAsRead(req.params.id);

  if (!entry) {
    throw new NotFoundError('Transparency feed entry');
  }

  res.status(HTTP_STATUSES.OK).json(entry);
});

module.exports = { getMyFeed, markEntryAsRead };