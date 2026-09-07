const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const { getMyFeed, getMyFeedSummary, markEntryAsRead } = require('../controllers/transparency-feed.controller');

/**
 * GET /api/transparency-feed/summary
 * IMPORTANT: this must come BEFORE the '/:id/read' pattern-less base
 * route in terms of specificity isn't an issue here since paths
 * differ, but it's listed first for readability.
 */
router.get('/summary', authenticateUser, getMyFeedSummary);

/**
 * GET /api/transparency-feed
 */
router.get('/', authenticateUser, getMyFeed);

/**
 * PATCH /api/transparency-feed/:id/read
 */
router.patch('/:id/read', authenticateUser, markEntryAsRead);

module.exports = router;