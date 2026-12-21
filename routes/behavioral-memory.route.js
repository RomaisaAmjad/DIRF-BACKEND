'use strict';

const express = require('express');
const authenticateUser = require('../middlewares/authenticate-user.middleware');
const { getDriftHistoryForSubject } = require('../controllers/behavioral-memory.controller');

const router = express.Router();

/**
 * GET /api/behavioral-memory/:subjectId/drift-history
 *
 * Protected by user JWT authentication (authenticateUser) and subject
 * ownership verification in getDriftHistoryForSubject.
 *
 * Path parameter:
 *   subjectId — UUID of the IdentitySubject to query
 *
 * Query parameters (all optional):
 *   page        — page number (default: 1)
 *   pageSize    — results per page, max 100 (default: 20)
 *   driftLevel  — filter by level: stable | moderate | high | baseline
 */
router.get('/:subjectId/drift-history', authenticateUser, getDriftHistoryForSubject);

module.exports = router;
