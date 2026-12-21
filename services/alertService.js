const { Alert, IdentitySubject } = require('../database/models');
const { NotFoundError, ForbiddenError } = require('../errors/error-classes.error');
const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');

async function resolveUserId(userIdOrSubjectId) {
  const subject = await IdentitySubject.findByPk(userIdOrSubjectId, {
    attributes: ['userId'],
  });
  return subject?.userId || userIdOrSubjectId;
}

class AlertService {
  static _severityFromDecision(decision) {
    return SEVERITY_RULES[decision] || 'LOW';
  }

  static shouldTriggerAlert(decision) {
    return decision === DECISION_TYPES.DENY || decision === DECISION_TYPES.BORDERLINE;
  }

  static async createAlert(userId, decision, message = null) {
    if (!this.shouldTriggerAlert(decision)) return null;
    const ownerUserId = await resolveUserId(userId);

    return Alert.create({
      user_id: ownerUserId,
      decision,
      severity: this._severityFromDecision(decision),
      message,
      is_read: false,
    });
  }

  static async getUserAlerts(userId) {
    const ownerUserId = await resolveUserId(userId);
    return Alert.findAll({
      where: { user_id: ownerUserId },
      order: [['createdAt', 'DESC']],
    });
  }

  static async getUnreadAlerts(userId) {
    const ownerUserId = await resolveUserId(userId);
    return Alert.findAll({
      where: { user_id: ownerUserId, is_read: false },
      order: [['createdAt', 'DESC']],
    });
  }

  static async markAsRead(alertId, actorUserId) {
    if (!actorUserId) {
      throw new ForbiddenError('You can only manage your own alerts');
    }

    const alert = await Alert.findByPk(alertId);
    if (!alert) throw new NotFoundError('Alert');

    if (alert.user_id !== actorUserId) {
      throw new ForbiddenError('You can only manage your own alerts');
    }

    await alert.update({ is_read: true });
    return alert;
  }

  static async getAlertStats(userId) {
    const ownerUserId = await resolveUserId(userId);
    const where = { user_id: ownerUserId };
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
