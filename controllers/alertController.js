const AlertService = require('../services/alertService');
const { DECISION_TYPES } = require('../enums/decisionTypes');
const { HTTP_STATUSES } = require('../enums/http-status.enum');

class AlertController {
  static async getAlerts(req, res) {
    const userId = req.actor?.id;
    if (!userId) {
      return res.status(HTTP_STATUSES.UNAUTHORIZED).json({
        success: false,
        error: 'Unauthorized',
      });
    }

    const alerts = await AlertService.getUserAlerts(userId);
    return res.json({ success: true, count: alerts.length, data: alerts });
  }

  static async getUnreadAlerts(req, res) {
    const userId = req.actor?.id;
    if (!userId) {
      return res.status(HTTP_STATUSES.UNAUTHORIZED).json({
        success: false,
        error: 'Unauthorized',
      });
    }

    const alerts = await AlertService.getUnreadAlerts(userId);
    return res.json({ success: true, unreadCount: alerts.length, data: alerts });
  }

  static async triggerAlert(req, res) {
    const { userId, decision, message } = req.body || {};
    if (!userId || !decision) {
      return res.status(HTTP_STATUSES.BAD_REQUEST).json({
        success: false,
        error: 'userId and decision are required',
      });
    }
    if (!Object.values(DECISION_TYPES).includes(decision)) {
      return res.status(HTTP_STATUSES.BAD_REQUEST).json({
        success: false,
        error: 'Invalid decision type. Must be ALLOW, DENY, or BORDERLINE',
      });
    }
    if (!AlertService.shouldTriggerAlert(decision)) {
      return res.json({
        success: true,
        triggered: false,
        message: 'Routine ALLOW - alert suppressed to avoid spamming the user',
      });
    }

    const alert = await AlertService.createAlert(userId, decision, message);
    const stats = await AlertService.getAlertStats(userId);
    return res.status(HTTP_STATUSES.CREATED).json({
      success: true,
      triggered: true,
      data: alert,
      stats,
    });
  }

  static async markAsRead(req, res) {
    const actorUserId = req.actor?.id;
    if (!actorUserId) {
      return res.status(HTTP_STATUSES.UNAUTHORIZED).json({
        success: false,
        error: 'Unauthorized',
      });
    }

    const alertId = req.params.alertId || req.params.id;
    if (!alertId) {
      return res.status(HTTP_STATUSES.BAD_REQUEST).json({
        success: false,
        error: 'Alert ID is required',
      });
    }

    const alert = await AlertService.markAsRead(alertId, actorUserId);
    return res.json({ success: true, message: 'Alert marked as read', data: alert });
  }

  static async getAlertStats(req, res) {
    const userId = req.actor?.id;
    if (!userId) {
      return res.status(HTTP_STATUSES.UNAUTHORIZED).json({
        success: false,
        error: 'Unauthorized',
      });
    }

    const stats = await AlertService.getAlertStats(userId);
    return res.json({ success: true, data: stats });
  }
}

module.exports = AlertController;
