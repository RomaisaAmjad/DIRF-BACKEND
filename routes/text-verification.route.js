'use strict';

const express = require('express');
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const { verifyText } = require('../controllers/text-verification.controller');

const router = express.Router();

// Mount on root (e.g., POST /api/text-verify) and /verify (POST /api/text-verify/verify)
router.post('/', authenticateClientApp, verifyText);
router.post('/verify', authenticateClientApp, verifyText);

module.exports = router;

