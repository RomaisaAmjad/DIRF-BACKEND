'use strict';

const Joi = require('joi');

const clientApplicationIdSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

const commercialAccessSchema = Joi.object({
  enabled: Joi.boolean().required(),
});

module.exports = { clientApplicationIdSchema, commercialAccessSchema };
