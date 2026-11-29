const {
  AppError,
  DatabaseConnectionError,
  InternalServerError,
  TrainingNotAuthorizedError,
} = require('../errors/error-classes.error');

const errorHandler = (err, req, res, next) => {
  if (err instanceof TrainingNotAuthorizedError) {
    return res.status(403).json({
      error: err.message,
      code: err.code,
      status: 403,
    });
  }

  const isDatabaseUnavailable =
    err instanceof DatabaseConnectionError ||
    (typeof err.name === 'string' &&
      (err.name.startsWith('SequelizeConnection') || err.name === 'SequelizeHostNotFoundError'));
  if (isDatabaseUnavailable) {
    console.error('Database dependency unavailable:', err.name);
    return res.status(503).json({
      success: false,
      status: 'error',
      message: 'Database service unavailable',
    });
  }

  const error = err instanceof AppError ? err : new InternalServerError(err.message);
  const statusCode = error.statusCode || 500;
  const status = error.status || 'error';
  return res.status(statusCode).json({
    success: false,
    status,
    message: error.message,
  });
};
module.exports = errorHandler;