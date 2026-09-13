const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');
const db = require('../database/models');

class AlertService {
    // Check if an alert should be triggered
    static shouldTriggerAlert(decision) {
        return decision === DECISION_TYPES.DENY || 
               decision === DECISION_TYPES.BORDERLINE;
    }

    // Create a new alert
    static async createAlert(userId, decision, message = null) {
        // If it's ALLOW, do not create an alert
        if (!this.shouldTriggerAlert(decision)) {
            return null;
        }

        const severity = SEVERITY_RULES[decision];
        
        try {
            const alert = await db.Alert.create({
                user_id: userId,
                decision,
                severity,
                message,
                is_read: false
            });
            return alert;
        } catch (error) {
            console.error('Error creating alert:', error);
            throw error;
        }
    }

    // Get all alerts for a user
    static async getUserAlerts(userId) {
        try {
            const alerts = await db.Alert.findAll({
                where: { user_id: userId },
                order: [['createdAt', 'DESC']]
            });
            return alerts;
        } catch (error) {
            console.error('Error fetching alerts:', error);
            throw error;
        }
    }

    // Get unread alerts for a user
    static async getUnreadAlerts(userId) {
        try {
            const alerts = await db.Alert.findAll({
                where: { 
                    user_id: userId,
                    is_read: false
                },
                order: [['createdAt', 'DESC']]
            });
            return alerts;
        } catch (error) {
            console.error('Error fetching unread alerts:', error);
            throw error;
        }
    }

    // Mark an alert as read
    static async markAsRead(alertId) {
        try {
            const alert = await db.Alert.findByPk(alertId);
            if (!alert) {
                throw new Error('Alert not found');
            }
            alert.is_read = true;
            await alert.save();
            return alert;
        } catch (error) {
            console.error('Error marking alert as read:', error);
            throw error;
        }
    }

    // Get alert statistics for a user
    static async getAlertStats(userId) {
        try {
            const alerts = await db.Alert.findAll({
                where: { user_id: userId }
            });
            
            return {
                total: alerts.length,
                critical: alerts.filter(a => a.severity === 'CRITICAL').length,
                high: alerts.filter(a => a.severity === 'HIGH').length,
                unread: alerts.filter(a => !a.is_read).length
            };
        } catch (error) {
            console.error('Error getting alert stats:', error);
            throw error;
        }
    }
}

module.exports = AlertService;