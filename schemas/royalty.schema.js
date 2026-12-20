'use strict';

const Joi = require('joi');

const listRoyaltiesSchema = Joi.object({
  subjectId: Joi.string().uuid(),
  status: Joi.string().valid('pending', 'paid', 'rejected'),
  page: Joi.number().integer().min(1),
  limit: Joi.number().integer().min(1).max(100),
});

const royaltyIdParamSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

const settleRoyaltySchema = Joi.object({
  status: Joi.string().valid('paid', 'rejected').required(),
});

module.exports = { listRoyaltiesSchema, royaltyIdParamSchema, settleRoyaltySchema };
