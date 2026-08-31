const asyncHandler = require('../middlewares/async-handler.middleware');
const { signupUser, loginUser } = require('../services/auth.service');
const { HTTP_STATUSES } = require('../enums/http-status.enum');

/**
 * POST /api/auth/signup
 * Creates a new account and returns a signed login token.
 */
const signup = asyncHandler(async (req, res) => {
  const result = await signupUser(req.body);
  res.status(HTTP_STATUSES.CREATED).json(result);
});

/**
 * POST /api/auth/login
 * Checks credentials and returns a fresh signed login token.
 */
const login = asyncHandler(async (req, res) => {
  const result = await loginUser(req.body);
  res.status(HTTP_STATUSES.OK).json(result);
});

module.exports = { signup, login };
