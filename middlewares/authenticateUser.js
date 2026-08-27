const jwt = require('jsonwebtoken');
const { User } = require('../database/models');

module.exports = async function authenticateUser(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Unauthorized' });
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'development-secret');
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
};