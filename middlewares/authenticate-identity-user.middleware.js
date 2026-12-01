'use strict';

const authenticateUserOrApp = require('./authenticate-user-or-app.middleware');

module.exports = function authenticateIdentityUser(req, res, next) {
  return authenticateUserOrApp(req, res, () => {
    if (req.actor?.type !== 'identity_subject') {
      return res.status(403).json({ error: 'A signed-in user account is required' });
    }

    return next();
  });
};
