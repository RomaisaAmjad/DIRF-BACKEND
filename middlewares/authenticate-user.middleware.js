const { User } = require('../database/models');
const { verifyLoginToken } = require('../utils/auth-jwt.util');

async function resolveActor(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'development-secret');
      const user = await User.findByPk(payload.user_id || payload.userId || payload.id);
      if (user && user.isActive) {
        return {
          type: user.role === 'staff' || user.role === 'admin' ? 'staff' : 'identity_subject',
          id: user.id,
        };
      }
    } catch {
      // invalid token
    }
  }

  // Support client application authorization (gateway / frontend API proxy)
  const apiKey = req.headers['x-api-key'];
  const apiSecret = req.headers['x-api-secret'];
  if (apiKey && apiSecret && ClientApplication) {
    try {
      const application = await ClientApplication.findOne({ where: { apiKey } });
      if (
        application &&
        application.isActive &&
        application.apiSecretHash &&
        (await comparePassword(apiSecret, application.apiSecretHash))
      ) {
        return { type: 'client_app', id: application.id };
      }
    } catch {
      // error resolving client application
    }
  }

  return null;
}

async function authenticateUser(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Unauthorized' });
    const payload = verifyLoginToken(token);
    const user = await User.findByPk(payload.user_id || payload.userId || payload.id);
    if (!user || !user.isActive) return res.status(401).json({ error: 'Unauthorized' });
    req.actor = {
      type: user.role === 'staff' || user.role === 'admin' ? 'staff' : 'identity_subject',
      id: user.id,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }
}

async function optionalAuthenticateUser(req, res, next) {
  try {
    const actor = await resolveActor(req);
    if (actor) {
      req.actor = actor;
    }
    next();
  } catch {
    next();
  }
}

module.exports = authenticateUser;
module.exports.authenticateUser = authenticateUser;
module.exports.optionalAuthenticateUser = optionalAuthenticateUser;
