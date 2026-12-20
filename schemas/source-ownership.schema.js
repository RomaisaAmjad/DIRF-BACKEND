const Joi = require('joi');

const sourceTypes = ['original_capture', 'derived', 'licensed', 'synthetic'];

const createSourceOwnershipTagSchema = Joi.object({
  subjectId: Joi.string().uuid().required(),
  ownerId: Joi.string().uuid().optional(),
  ownerDisplayName: Joi.string().trim().required(),
  ownerOrg: Joi.string().trim().allow(null, '').optional(),
  sourceType: Joi.string().valid(...sourceTypes).required(),
  contentHash: Joi.string().hex().length(64).required(),
  parentTagId: Joi.string().uuid().allow(null).optional(),
  consentRecordId: Joi.string().uuid().allow(null).optional(),
  capturedAt: Joi.date().iso().required(),
});

const redactSourceOwnershipTagSchema = Joi.object({
  fields: Joi.array().items(Joi.string().trim().required()).min(1).required(),
});

module.exports = {
  createSourceOwnershipTagSchema,
  redactSourceOwnershipTagSchema,
};
