'use strict';

const Joi = require('joi');

const CONFIRMATION_PHRASE = 'DELETE MY DATA';

const createDeletionRequestSchema = Joi.object({
  confirm: Joi.boolean().valid(true).required().messages({
    'any.only': 'Explicit confirmation (confirm: true) is required.',
    'any.required': 'Explicit confirmation (confirm: true) is required.',
  }),
  confirmationPhrase: Joi.string()
    .trim()
    .valid(CONFIRMATION_PHRASE)
    .required()
    .messages({
      'any.only': `confirmationPhrase must equal "${CONFIRMATION_PHRASE}".`,
      'any.required': `confirmationPhrase ("${CONFIRMATION_PHRASE}") is required.`,
    }),
  reason: Joi.string().trim().max(500).allow('', null).optional(),
});

const deletionRequestParamsSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

module.exports = {
  CONFIRMATION_PHRASE,
  createDeletionRequestSchema,
  deletionRequestParamsSchema,
};
