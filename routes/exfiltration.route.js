'use strict';

const express = require('express');
const router = express.Router();

const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const {
  simulateAttackSchema,
  reactivateClientSchema,
} = require('../schemas/exfiltration.schema');
const {
  getThreats,
  getThreat,
  reactivateClient,
  runSimulation,
} = require('../controllers/exfiltration.controller');

router.get('/threats', authenticateUser, getThreats);
router.get('/threats/:id', authenticateUser, getThreat);
router.post('/clients/:id/reactivate', authenticateUser, validateRequest(reactivateClientSchema), reactivateClient);
router.post('/simulate-attack', authenticateUser, validateRequest(simulateAttackSchema), runSimulation);

module.exports = router;
