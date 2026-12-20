const Joi = require('joi');

/**
 * Schema for creating a new asset rights policy for a subject.
 * subjectId is required. Permission flags are optional booleans
 * (default false for resale/transfer, true for royaltyRequired if omitted).
 */
const createPolicySchema = Joi.object({
  subjectId: Joi.string().uuid().required(),
  allowResale: Joi.boolean().default(false),
  allowTransfer: Joi.boolean().default(false),
  allowCommercialUse: Joi.boolean().default(false),
  royaltyRequired: Joi.boolean().default(true),
  notes: Joi.string().max(1000).optional(),
  metadata: Joi.object().optional(),
});

/**
 * Schema for updating permission flags on an existing policy.
 * At least one field must be provided.
 */
const updatePolicySchema = Joi.object({
  allowResale: Joi.boolean(),
  allowTransfer: Joi.boolean(),
  allowCommercialUse: Joi.boolean(),
  royaltyRequired: Joi.boolean(),
  notes: Joi.string().max(1000),
}).min(1);

/**
 * Schema for the rule-check: is this action allowed for this subject
 * right now, under their active policy?
 */
const checkPolicySchema = Joi.object({
  subjectId: Joi.string().uuid().required(),
  action: Joi.string().valid('resale', 'transfer').required(),
});

/**
 * Schema for the :subjectId URL param on the resale/transfer action routes.
 * Without this, a malformed subjectId reaches the database as a raw query
 * and comes back as an ugly 500 instead of a clean 400.
 */
const subjectIdParamSchema = Joi.object({
  subjectId: Joi.string().uuid().required(),
});

module.exports = { createPolicySchema, updatePolicySchema, checkPolicySchema, subjectIdParamSchema };
