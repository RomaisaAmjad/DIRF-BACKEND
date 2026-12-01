'use strict';

const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');
const db = require('../database/models');

async function resolveUserId(userIdOrSubjectId) {
  const subject = await db.IdentitySubject.findByPk(userIdOrSubjectId, {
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
    if (!this.shouldTriggerAlert(decision)) {
      return null;
    }
    const severity = this._severityFromDecision(decision);

    if (!db?.Alert) {
      throw new Error('Alert persistence is unavailable');
    }

    return db.Alert.create({
      user_id: userId,
      decision,
      severity,
      message,
      is_read: false,
    });
  }

  static async getUserAlerts(userId) {
    if (!db?.Alert) {
      throw new Error('Alert persistence is unavailable');
    }
    const ownerUserId = await resolveUserId(userId);
    return db.Alert.findAll({
      where: { user_id: ownerUserId },
      order: [['created_at', 'DESC']],
    });
  }

  static async getUnreadAlerts(userId) {
    if (!db?.Alert) {
      throw new Error('Alert persistence is unavailable');
    }
    const ownerUserId = await resolveUserId(userId);
    return db.Alert.findAll({
      where: { user_id: ownerUserId, is_read: false },
      order: [['created_at', 'DESC']],
    });
  }

  static async markAsRead(alertId) {
    if (db?.Alert) {
      try {
        const alert = await db.Alert.findByPk(alertId);
        if (alert) {
          alert.is_read = true;
          await alert.save();
          return alert;
        }
      } catch (err) {
        console.error('Failed to mark alert as read in DB:', err.message);
      }
    }
    return { id: alertId, is_read: true };
  }

  static async getAlertStats(userId) {
    if (!db?.Alert) {
      throw new Error('Alert persistence is unavailable');
    }
    const ownerUserId = await resolveUserId(userId);
    const userAlerts = await db.Alert.findAll({ where: { user_id: ownerUserId } });
    return {
      total: userAlerts.length,
      critical: userAlerts.filter((a) => a.severity === 'CRITICAL').length,
      high: userAlerts.filter((a) => a.severity === 'HIGH').length,
      unread: userAlerts.filter((a) => !a.is_read).length,
    };
  }
}

module.exports = AlertService;
