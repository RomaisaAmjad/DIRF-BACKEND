const { signupUser, loginUser } = require('../services/auth.service');

async function signup(req, res, next) {
  try {
    const result = await signupUser(req.body);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const result = await loginUser(req.body);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

module.exports = { signup, login };
