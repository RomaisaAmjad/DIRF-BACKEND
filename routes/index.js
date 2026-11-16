const express = require('express');
const router = express.Router();

// Import routes
const authRoutes = require('./auth.route');
const consentRoutes = require('./consent.route');
const auditLogRoutes = require('./audit-log.route');
const trainingRoutes = require('./training.route');
const sourceOwnershipRoutes = require('./source-ownership.route');
const assetRightsRoutes = require('./asset-rights.route');
const transparencyFeedRoutes = require('./transparency-feed.route');
const voiceCloneRoutes = require('./voice-clone.route');
// Module 5: Behavioral Memory Log
const behavioralMemoryRoutes = require('./behavioral-memory.route');
// Module 4: Real-Time Alert Engine
const alertRoutes = require('./alertRoutes');
// Text Verification
const textVerificationRoutes = require('./text-verification.route');

// Use routes
router.use('/auth', authRoutes);
router.use('/consent', consentRoutes);
router.use('/audit-log', auditLogRoutes);
router.use('/training', trainingRoutes);
router.use('/source-tags', sourceOwnershipRoutes);
router.use('/asset-rights', assetRightsRoutes);
router.use('/transparency-feed', transparencyFeedRoutes);
router.use('/clone-detection', voiceCloneRoutes);
// Module 5: Behavioral Memory Log
router.use('/behavioral-memory', behavioralMemoryRoutes);
// Module 4: Real-Time Alert Engine
router.use('/alerts', alertRoutes);
// Text Verification
router.use('/text-verify', textVerificationRoutes);

module.exports = router;