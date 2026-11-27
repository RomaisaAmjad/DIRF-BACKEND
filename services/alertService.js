'use strict';

const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');
const db = require('../database/models');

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

    if (db?.Alert) {
      try {
        const alert = await db.Alert.create({
          user_id: userId,
          decision,
          severity,
          message,
          is_read: false,
        });
        return alert;
      } catch (err) {
        console.error('Failed to create alert in DB:', err.message);
      }
    }

    return {
      id: require('crypto').randomUUID(),
      user_id: userId,
      decision,
      severity,
      message,
      is_read: false,
      createdAt: new Date().toISOString(),
    };
  }

  static async getUserAlerts(userId) {
    if (db?.Alert) {
      try {
        return await db.Alert.findAll({
          where: { user_id: userId },
          order: [['created_at', 'DESC']],
        });
      } catch (err) {
        console.error('Failed to fetch user alerts from DB:', err.message);
      }
    }
    return [];
  }

  static async getUnreadAlerts(userId) {
    if (db?.Alert) {
      try {
        return await db.Alert.findAll({
          where: { user_id: userId, is_read: false },
          order: [['created_at', 'DESC']],
        });
      } catch (err) {
        console.error('Failed to fetch unread alerts from DB:', err.message);
      }
    }
    return [];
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
    if (db?.Alert) {
      try {
        const userAlerts = await db.Alert.findAll({ where: { user_id: userId } });
        return {
          total: userAlerts.length,
          critical: userAlerts.filter((a) => a.severity === 'CRITICAL').length,
          high: userAlerts.filter((a) => a.severity === 'HIGH').length,
          unread: userAlerts.filter((a) => !a.is_read).length,
        };
      } catch (err) {
        console.error('Failed to fetch alert stats from DB:', err.message);
      }
    }
    return { total: 0, critical: 0, high: 0, unread: 0 };
  }
}

module.exports = AlertService;
