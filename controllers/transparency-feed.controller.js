const asyncHandler = require('../middlewares/async-handler.middleware');
const { getFeedForUser, getFeedSummaryForUser, markAsRead } = require('../services/transparency-feed.service');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { NotFoundError } = require('../errors/error-classes.error');

/**
 * GET /api/transparency-feed
 * Query params (all optional):
 *   unreadOnly=true, decision=DENY, page=1, pageSize=20
 */
const getMyFeed = asyncHandler(async (req, res) => {
  const { unreadOnly, decision, page, pageSize } = req.query;

  const options = {
    unreadOnly: unreadOnly === 'true',
    decision: decision || null,
    page: page ? parseInt(page, 10) : 1,
    pageSize: pageSize ? parseInt(pageSize, 10) : 20,
  };

  const result = await getFeedForUser(req.actor.id, options);

  if (result === null) {
    throw new NotFoundError('Identity subject for this user');
  }

  res.status(HTTP_STATUSES.OK).json({
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    totalPages: result.totalPages,
    entries: result.entries,
  });
});

/**
 * GET /api/transparency-feed/summary
 * Lightweight counts for dashboard widgets — total, unread, and a
 * breakdown by decision type. Doesn't return the entries themselves.
 */
const getMyFeedSummary = asyncHandler(async (req, res) => {
  const summary = await getFeedSummaryForUser(req.actor.id);

  if (summary === null) {
    throw new NotFoundError('Identity subject for this user');
  }

  res.status(HTTP_STATUSES.OK).json(summary);
});

/**
 * PATCH /api/transparency-feed/:id/read
 */
const markEntryAsRead = asyncHandler(async (req, res) => {
  const entry = await markAsRead(req.params.id);

  if (!entry) {
    throw new NotFoundError('Transparency feed entry');
  }

  res.status(HTTP_STATUSES.OK).json(entry);
});

module.exports = { getMyFeed, getMyFeedSummary, markEntryAsRead };