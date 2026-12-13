'use strict';

const Joi = require('joi');

const listThreatsQuerySchema = Joi.object({
  status: Joi.string().valid('detected', 'investigating', 'blocked', 'resolved').optional(),
  severity: Joi.string().valid('LOW', 'MEDIUM', 'HIGH', 'CRITICAL').optional(),
  clientAppId: Joi.string().uuid().optional(),
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
});

const simulateAttackSchema = Joi.object({
  clientAppId: Joi.string().uuid().optional(),
  targetUserId: Joi.string().uuid().optional(),
  burstCount: Joi.number().integer().min(1).max(100).default(30),
  endpoint: Joi.string().max(200).default('/api/consent'),
});

const reactivateClientSchema = Joi.object({
  notes: Joi.string().max(500).optional(),
});

module.exports = {
  listThreatsQuerySchema,
  simulateAttackSchema,
  reactivateClientSchema,
};
