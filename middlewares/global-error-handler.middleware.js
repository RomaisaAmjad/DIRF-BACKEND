const { AppError, ValidationError, NotFoundError, InternalServerError, UnauthorizedError, ForbiddenError, TrainingNotAuthorizedError } = require('../errors/error-classes.error');
const errorHandler = (err, req, res, next) => {
  if (err instanceof TrainingNotAuthorizedError) {
    return res.status(403).json({
      error: err.message,
      code: err.code,
      status: 403,
    });
  }

  let error = { ...err };
  error.message = err.message;

  if (!(err instanceof AppError)) {
    error = new InternalServerError(err.message);
  } else {
    error = err;
  }
  const statusCode = error.statusCode || 500;
  const status = error.status || 'error';
  res.status(statusCode).json({
    success: false,
    status,
    message: error.message,
  });
};
module.exports = errorHandler;