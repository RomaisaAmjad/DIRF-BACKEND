const Joi = require('joi');

/**
 * Schema for creating a new audit log entry via POST /api/audit-log.
 * action is required; everything else is optional.
 */
const createAuditLogSchema = Joi.object({
  action: Joi.string().required(),
  entityType: Joi.string().optional(),
  entityId: Joi.string().uuid().optional(),
  actorType: Joi.string().optional(),
  actorId: Joi.string().optional(),
  details: Joi.object().optional(),
});

module.exports = { createAuditLogSchema };