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
// Module 8: Royalty Engine
const royaltyRoutes = require('./royalty.route');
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
router.use('/voice', voiceCloneRoutes);
router.use('/embed', voiceCloneRoutes);
// Module 5: Behavioral Memory Log
router.use('/behavioral-memory', behavioralMemoryRoutes);
// Module 4: Real-Time Alert Engine
router.use('/alerts', alertRoutes);
<<<<<<< HEAD
// Module 8: Royalty Engine
router.use('/royalties', royaltyRoutes);
=======
// Text Verification
router.use('/text-verify', textVerificationRoutes);
>>>>>>> 9fade89a8ae44d100eed32034ef21052db22b5dd

// Health check endpoint
router.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Aegis DIRF Gateway', timestamp: new Date().toISOString() });
});

// API Root / Discovery Directory
router.get('/', (req, res) => {
  res.json({
    name: 'Aegis (DIRF Gateway) Unified API',
    version: '1.0.0',
    status: 'operational',
    endpoints: {
      auth: '/api/auth',
      consent: '/api/consent',
      cloneDetection: '/api/clone-detection/verify',
      voiceEmbed: '/api/voice/embed',
      alerts: '/api/alerts',
      transparencyFeed: '/api/transparency-feed',
      sourceTags: '/api/source-tags',
      training: '/api/training',
      assetRights: '/api/asset-rights',
      behavioralMemory: '/api/behavioral-memory',
      royalties: '/api/royalties',
      health: '/api/health',
    },
  });
});

module.exports = router;