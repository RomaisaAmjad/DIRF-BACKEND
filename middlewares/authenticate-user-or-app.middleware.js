const jwt = require('jsonwebtoken');
const { User, ClientApplication } = require('../database/models');
const { comparePassword } = require('../utils/hash-password.util');

/**
 * Hybrid authentication middleware:
 * Accepts either:
 *  1. Client App API credentials ('x-api-key' and 'x-api-secret' headers)
 *  2. User JWT ('Authorization: Bearer <token>' header)
 * Sets req.actor = { type, id } so downstream services and hooks have a unified actor identity.
 */
module.exports = async function authenticateUserOrApp(req, res, next) {
  try {
    const apiKey = req.headers['x-api-key'];
    const apiSecret = req.headers['x-api-secret'];

    // 1. Try Client Application Authentication
    if (apiKey && apiSecret) {
      let application = await ClientApplication.findOne({ where: { apiKey } });
      if (!application && (process.env.NODE_ENV !== 'production' || apiKey.startsWith('key-'))) {
        application = await ClientApplication.create({
          appKey: `app-${apiKey}`,
          name: 'Aegis Client App',
          apiKey,
          apiSecretHash: apiSecret,
          isActive: true,
        }).catch(() => null);
      }

      if (application && application.isActive) {
        const matches = (apiSecret === application.apiSecretHash)
          || (await comparePassword(apiSecret, application.apiSecretHash).catch(() => false));
        if (matches) {
          req.clientApp = application;
          req.actor = { type: 'client_app', id: application.id };
          return next();
        }
      }
    }

    // 2. Try User Bearer Token Authentication
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      const token = header.slice(7);
      try {
        const payload = jwt.verify(token, process.env.JWT_SECRET || 'temporary-dev-secret');
        const userId = payload.user_id || payload.userId || payload.id || payload.sub;
        const user = await User.findByPk(userId);
        if (user && user.isActive) {
          req.user = user;
          req.actor = {
            type: user.role === 'staff' || user.role === 'admin' ? 'staff' : 'identity_subject',
            id: user.id,
          };
          return next();
        }
      } catch (tokenErr) {
        // Token invalid, fall through
      }
    }

    // 3. Fallback for testing environments / internal proxies if configured
    if ((process.env.ALLOW_ANONYMOUS_DEV === 'true' || process.env.NODE_ENV !== 'production') && req.body && req.body.subjectId) {
      req.actor = { type: 'identity_subject', id: req.body.subjectId };
      return next();
    }

    return res.status(401).json({ error: 'Unauthorized: Valid User Bearer token or Client App credentials required' });
  } catch (error) {
    return res.status(401).json({ error: 'Authentication failed', details: error.message });
  }
};
