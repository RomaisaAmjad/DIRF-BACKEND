const express = require('express');
const router = express.Router();

// Import routes
const authRoutes = require('./auth.route');
const consentRoutes = require('./consent.route');
const auditLogRoutes = require('./audit-log.route');
const transparencyFeedRoutes = require('./transparency-feed.route');
const alertRoutes = require('./alertRoutes');  // Module 4 - Alert Engine

// Use routes
router.use('/auth', authRoutes);
router.use('/consent', consentRoutes);
router.use('/audit-log', auditLogRoutes);
router.use('/transparency-feed', transparencyFeedRoutes);
router.use('/alerts', alertRoutes);  // Module 4 routes

module.exports = router;