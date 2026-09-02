const AlertService = require('../services/alertService');
const { DECISION_TYPES } = require('../enums/decisionTypes');

class AlertController {
    // Get all alerts for the user
    static async getAlerts(req, res) {
        try {
            const userId = req.actor?.id || req.user?.id || req.query.userId || req.body.userId;
            
            if (!userId) {
                return res.status(400).json({
                    success: false,
                    error: 'User ID is required'
                });
            }

            const alerts = await AlertService.getUserAlerts(userId);
            
            res.json({
                success: true,
                count: alerts.length,
                data: alerts
            });
        } catch (error) {
            console.error('Error in getAlerts:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // Get unread alerts only
    static async getUnreadAlerts(req, res) {
        try {
            const userId = req.actor?.id || req.user?.id || req.query.userId || req.body.userId;
            
            if (!userId) {
                return res.status(400).json({
                    success: false,
                    error: 'User ID is required'
                });
            }

            const alerts = await AlertService.getUnreadAlerts(userId);
            
            res.json({
                success: true,
                unreadCount: alerts.length,
                data: alerts
            });
        } catch (error) {
            console.error('Error in getUnreadAlerts:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // Trigger a new alert (called when a clone detection decision happens)
    static async triggerAlert(req, res) {
        try {
            const { userId, decision, message } = req.body;
            
            // Validate input
            if (!userId || !decision) {
                return res.status(400).json({
                    success: false,
                    error: 'userId and decision are required'
                });
            }

            // Validate decision type
            if (!Object.values(DECISION_TYPES).includes(decision)) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid decision type. Must be ALLOW, DENY, or BORDERLINE'
                });
            }

            // Check if alert should be triggered
            if (!AlertService.shouldTriggerAlert(decision)) {
                return res.json({
                    success: true,
                    triggered: false,
                    message: 'Routine ALLOW - alert suppressed to avoid spamming the user'
                });
            }

            // Create the alert (CRITICAL or HIGH)
            const alert = await AlertService.createAlert(userId, decision, message);
            const stats = await AlertService.getAlertStats(userId);
            
            res.status(201).json({
                success: true,
                triggered: true,
                data: alert,
                stats: stats
            });
        } catch (error) {
            console.error('Error in triggerAlert:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // Mark an alert as read
    static async markAsRead(req, res) {
        try {
            const alertId = req.params.alertId || req.params.id;
            
            if (!alertId) {
                return res.status(400).json({
                    success: false,
                    error: 'Alert ID is required'
                });
            }

            const alert = await AlertService.markAsRead(alertId);
            
            res.json({
                success: true,
                message: 'Alert marked as read',
                data: alert
            });
        } catch (error) {
            console.error('Error in markAsRead:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }

    // Get alert statistics for dashboard
    static async getAlertStats(req, res) {
        try {
            const userId = req.actor?.id || req.user?.id || req.query.userId || req.body.userId;
            
            if (!userId) {
                return res.status(400).json({
                    success: false,
                    error: 'User ID is required'
                });
            }

            const stats = await AlertService.getAlertStats(userId);
            
            res.json({
                success: true,
                data: stats
            });
        } catch (error) {
            console.error('Error in getAlertStats:', error);
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    }
}

module.exports = AlertController;