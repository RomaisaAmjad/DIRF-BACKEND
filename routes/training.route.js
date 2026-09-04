const express = require('express');
const router = express.Router();

const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const authorizeTraining = require('../middlewares/authorize-training.middleware');
const { authorizeTrainingHandler } = require('../controllers/training-authorization.controller');

/**
 * POST /training/authorize
 * Gate endpoint for third-party AI vendors to verify training authorization.
 * Requires: authenticated client app, subjectId in request body.
 */
router.post('/authorize', authenticateClientApp, authorizeTraining, authorizeTrainingHandler);

module.exports = router;
