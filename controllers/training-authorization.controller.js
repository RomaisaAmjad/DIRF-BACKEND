const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');

/**
 * POST /training/authorize
 * Confirms training authorization (middleware performs the actual gate check).
 */
exports.authorizeTrainingHandler = asyncHandler(async (req, res) => {
  return res.status(HTTP_STATUSES.OK).json({ authorized: true });
});
