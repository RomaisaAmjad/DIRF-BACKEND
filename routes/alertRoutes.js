const express = require('express');
const AlertController = require('../controllers/alertController');
const asyncHandler = require('../middlewares/async-handler.middleware');
const router = express.Router();

// GET /api/alerts - Get all alerts for a user
router.get('/', asyncHandler(AlertController.getAlerts));

// GET /api/alerts/unread - Get unread alerts only
router.get('/unread', asyncHandler(AlertController.getUnreadAlerts));

// GET /api/alerts/stats - Get alert statistics (total, critical, high, unread)
router.get('/stats', asyncHandler(AlertController.getAlertStats));

// POST /api/alerts/trigger - Trigger an alert decision (called by Module 2 or test scripts)
router.post('/trigger', asyncHandler(AlertController.triggerAlert));

// PATCH or PUT /api/alerts/:alertId/read - Mark an alert as read
router.patch('/:alertId/read', asyncHandler(AlertController.markAsRead));
router.put('/:alertId/read', asyncHandler(AlertController.markAsRead));

module.exports = router;