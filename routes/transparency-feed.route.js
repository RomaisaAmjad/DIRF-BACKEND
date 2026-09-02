const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const { getMyFeed, markEntryAsRead } = require('../controllers/transparency-feed.controller');

/**
 * GET /api/transparency-feed
 * Requires: authenticated user.
 */
router.get('/', authenticateUser, getMyFeed);

/**
 * PATCH /api/transparency-feed/:id/read
 * Requires: authenticated user.
 */
router.patch('/:id/read', authenticateUser, markEntryAsRead);

module.exports = router;