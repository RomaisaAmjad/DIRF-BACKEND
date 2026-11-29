const Joi = require('joi');

const signupSchema = Joi.object({
  fullName: Joi.string().trim().min(1).max(255).optional(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});

module.exports = { signupSchema, loginSchema };
