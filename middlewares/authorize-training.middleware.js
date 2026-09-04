const asyncHandler = require('./async-handler.middleware');
const { authorizeTraining } = require('../services/training-authorization.service');

/**
 * Route guard that verifies training authorization for the given subject.
 * Expects req.body.subjectId and req.actor (set by authenticate-client-app).
 */
module.exports = asyncHandler(async (req, res, next) => {
  const { subjectId } = req.body;
  const clientAppId = req.actor.id;
  await authorizeTraining(subjectId, clientAppId);
  next();
});
