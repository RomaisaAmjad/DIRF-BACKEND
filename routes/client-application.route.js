'use strict';

const express = require('express');
const router = express.Router();
const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { clientApplicationIdSchema, commercialAccessSchema } = require('../schemas/client-application.schema');
const { updateCommercialAccess } = require('../controllers/client-application.controller');

router.patch(
  '/:id/commercial-access',
  authenticateUser,
  validateRequest(clientApplicationIdSchema, 'params'),
  validateRequest(commercialAccessSchema),
  updateCommercialAccess
);

module.exports = router;
