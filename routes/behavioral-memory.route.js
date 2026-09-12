'use strict';

const express = require('express');
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const { getDriftHistoryForSubject } = require('../controllers/behavioral-memory.controller');

const router = express.Router();

/**
 * GET /api/behavioral-memory/:subjectId/drift-history
 *
 * Protected by the same client-app API key authentication that
 * Module 2's /clone-detection/verify endpoint uses.
 *
 * Path parameter:
 *   subjectId — UUID of the IdentitySubject to query
 *
 * Query parameters (all optional):
 *   page        — page number (default: 1)
 *   pageSize    — results per page, max 100 (default: 20)
 *   driftLevel  — filter by level: stable | moderate | high | baseline
 *
 * Example request:
 *   GET /api/behavioral-memory/abc123.../drift-history?driftLevel=high&page=1
 */
router.get('/:subjectId/drift-history', authenticateClientApp, getDriftHistoryForSubject);

module.exports = router;
