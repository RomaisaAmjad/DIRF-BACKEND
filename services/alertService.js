const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');

// ---------------------------------------------------------------------------
// In‑memory fallback implementation for alert services
// ---------------------------------------------------------------------------
// The original implementation used Sequelize models backed by a PostgreSQL DB.
// Because the DB is unavailable in this environment, we replace it with a simple
// in‑memory store. This keeps the API functional for the frontend UI.
// ---------------------------------------------------------------------------

// Simple in‑memory array to hold alerts
const alerts = [];
let nextId = 1;

class AlertService {
  // -------------------------------------------------------------------------
  // Helper: map decision to severity using the enum rules
  // -------------------------------------------------------------------------
  static _severityFromDecision(decision) {
    return SEVERITY_RULES[decision] || 'LOW';
  }

  // -------------------------------------------------------------------------
  // Check if an alert should be triggered (same logic as before)
  // -------------------------------------------------------------------------
  static shouldTriggerAlert(decision) {
    return decision === DECISION_TYPES.DENY || decision === DECISION_TYPES.BORDERLINE;
  }

  // -------------------------------------------------------------------------
  // Create a new alert (in‑memory)
  // -------------------------------------------------------------------------
  static async createAlert(userId, decision, message = null) {
    if (!this.shouldTriggerAlert(decision)) {
      return null;
    }
    const severity = this._severityFromDecision(decision);
    const alert = {
      id: String(nextId++),
      user_id: userId,
      decision,
      severity,
      message,
      is_read: false,
      createdAt: new Date().toISOString(),
    };
    alerts.push(alert);
    return alert;
  }

  // -------------------------------------------------------------------------
  // Get all alerts for a user
  // -------------------------------------------------------------------------
  static async getUserAlerts(userId) {
    return alerts.filter((a) => a.user_id === userId);
  }

  // -------------------------------------------------------------------------
  // Get unread alerts for a user
  // -------------------------------------------------------------------------
  static async getUnreadAlerts(userId) {
    return alerts.filter((a) => a.user_id === userId && a.is_read === false);
  }

  // -------------------------------------------------------------------------
  // Mark an alert as read
  // -------------------------------------------------------------------------
  static async markAsRead(alertId) {
    const alert = alerts.find((a) => a.id === String(alertId));
    if (!alert) {
      throw new Error('Alert not found');
    }
    alert.is_read = true;
    return alert;
  }

  // -------------------------------------------------------------------------
  // Get alert statistics for a user
  // -------------------------------------------------------------------------
  static async getAlertStats(userId) {
    const userAlerts = alerts.filter((a) => a.user_id === userId);
    return {
      total: userAlerts.length,
      critical: userAlerts.filter((a) => a.severity === 'CRITICAL').length,
      high: userAlerts.filter((a) => a.severity === 'HIGH').length,
      unread: userAlerts.filter((a) => !a.is_read).length,
    };
  }
}

module.exports = AlertService;
