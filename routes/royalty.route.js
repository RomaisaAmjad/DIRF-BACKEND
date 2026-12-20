'use strict';

const express = require('express');
const router = express.Router();
const authenticateUser = require('../middlewares/authenticate-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const {
  listRoyaltiesSchema,
  royaltyIdParamSchema,
  settleRoyaltySchema,
} = require('../schemas/royalty.schema');
const {
  getRoyalties,
  getStats,
  getRoyalty,
  settle,
} = require('../controllers/royalty.controller');

router.get('/stats', authenticateUser, validateRequest(listRoyaltiesSchema, 'query'), getStats);
router.get('/', authenticateUser, validateRequest(listRoyaltiesSchema, 'query'), getRoyalties);
router.get('/:id', authenticateUser, validateRequest(royaltyIdParamSchema, 'params'), getRoyalty);
router.patch(
  '/:id/settle',
  authenticateUser,
  validateRequest(royaltyIdParamSchema, 'params'),
  validateRequest(settleRoyaltySchema),
  settle
);

module.exports = router;
