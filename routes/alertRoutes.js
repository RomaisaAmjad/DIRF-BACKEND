const express = require('express');
const AlertController = require('../controllers/alertController');
const asyncHandler = require('../middlewares/async-handler.middleware');
const authenticateUser = require('../middlewares/authenticate-user.middleware');
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const router = express.Router();

// GET /api/alerts - Get all alerts for the authenticated user
router.get('/', authenticateUser, asyncHandler(AlertController.getAlerts));

// GET /api/alerts/unread - Get unread alerts only for the authenticated user
router.get('/unread', authenticateUser, asyncHandler(AlertController.getUnreadAlerts));

// GET /api/alerts/stats - Get alert statistics for the authenticated user
router.get('/stats', authenticateUser, asyncHandler(AlertController.getAlertStats));

// POST /api/alerts/trigger - Trigger an alert decision (service-to-service)
router.post('/trigger', authenticateClientApp, asyncHandler(AlertController.triggerAlert));

// PATCH or PUT /api/alerts/:alertId/read - Mark an alert as read
router.patch('/:alertId/read', authenticateUser, asyncHandler(AlertController.markAsRead));
router.put('/:alertId/read', authenticateUser, asyncHandler(AlertController.markAsRead));

module.exports = router;
