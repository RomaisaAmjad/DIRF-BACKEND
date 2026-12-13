const { ClientApplication } = require('../database/models');
const { comparePassword } = require('../utils/hash-password.util');

module.exports = async function authenticateClientApp(req, res, next) {
  try {
    const apiKey = req.headers['x-api-key'];
    const apiSecret = req.headers['x-api-secret'];
    if (!apiKey || !apiSecret) return res.status(401).json({ error: 'Unauthorized' });
    const application = await ClientApplication.findOne({ where: { apiKey } });
    if (!application || !application.isActive || !application.apiSecretHash
      || !(await comparePassword(apiSecret, application.apiSecretHash))) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    req.clientApp = application;
    req.actor = { type: 'client_app', id: application.id };
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }
};