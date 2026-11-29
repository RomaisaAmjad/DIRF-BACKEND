const { Alert } = require('../database/models');
const { NotFoundError } = require('../errors/error-classes.error');
const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');

class AlertService {
  static _severityFromDecision(decision) {
    return SEVERITY_RULES[decision] || 'LOW';
  }

  static shouldTriggerAlert(decision) {
    return decision === DECISION_TYPES.DENY || decision === DECISION_TYPES.BORDERLINE;
  }

  static async createAlert(userId, decision, message = null) {
    if (!this.shouldTriggerAlert(decision)) return null;

    return Alert.create({
      user_id: userId,
      decision,
      severity: this._severityFromDecision(decision),
      message,
      is_read: false,
    });
  }

  static async getUserAlerts(userId) {
    return Alert.findAll({
      where: { user_id: userId },
      order: [['createdAt', 'DESC']],
    });
  }

  static async getUnreadAlerts(userId) {
    return Alert.findAll({
      where: { user_id: userId, is_read: false },
      order: [['createdAt', 'DESC']],
    });
  }

  static async markAsRead(alertId) {
    const alert = await Alert.findByPk(alertId);
    if (!alert) throw new NotFoundError('Alert');

    await alert.update({ is_read: true });
    return alert;
  }

  static async getAlertStats(userId) {
    const where = { user_id: userId };
    const [total, critical, high, unread] = await Promise.all([
      Alert.count({ where }),
      Alert.count({ where: { ...where, severity: 'CRITICAL' } }),
      Alert.count({ where: { ...where, severity: 'HIGH' } }),
      Alert.count({ where: { ...where, is_read: false } }),
    ]);

    return { total, critical, high, unread };
  }
}

module.exports = AlertService;
