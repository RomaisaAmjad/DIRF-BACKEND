const Joi = require('joi');

/**
 * Schema for granting consent.
 * subjectId is required. The three permission flags are optional booleans
 * (default false if omitted). expiresAt is an optional future ISO date.
 */
const grantConsentSchema = Joi.object({
  subjectId: Joi.string().uuid().required(),
  allowVoiceVerification: Joi.boolean().default(false),
  allowAiTraining: Joi.boolean().default(false),
  allowCommercialUse: Joi.boolean().default(false),
  expiresAt: Joi.date().iso().greater('now').optional(),
  metadata: Joi.object().optional(),
});

/**
 * Schema for updating permission flags on an existing consent record.
 * At least one flag must be provided.
 */
const updateConsentSchema = Joi.object({
  allowVoiceVerification: Joi.boolean(),
  allowAiTraining: Joi.boolean(),
  allowCommercialUse: Joi.boolean(),
}).min(1);

module.exports = { grantConsentSchema, updateConsentSchema };
