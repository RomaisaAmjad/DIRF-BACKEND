const express = require('express');
const router = express.Router();
const { sequelize } = require('../database/models');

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
const clientApplicationRoutes = require('./client-application.route');
// Text Verification
const textVerificationRoutes = require('./text-verification.route');
// Module 13: Exfiltration Detection & Active Defense
const exfiltrationRoutes = require('./exfiltration.route');
const exfiltrationMonitor = require('../middlewares/exfiltration-monitor.middleware');

router.use(exfiltrationMonitor);
// Module 6: User Memory & Data Rights
const userMemoryRoutes = require('./user-memory.route');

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
// Module 8: Royalty Engine
router.use('/royalties', royaltyRoutes);
router.use('/client-applications', clientApplicationRoutes);
// Text Verification
router.use('/text-verify', textVerificationRoutes);
// Module 13: Exfiltration Detection & Active Defense
router.use('/exfiltration', exfiltrationRoutes);
// Module 6: User Memory & Data Rights
router.use('/user-memory', userMemoryRoutes);

// Liveness is process-only; readiness includes the database dependency.
router.get('/health/live', (req, res) => {
  res.json({ status: 'ok', service: 'Aegis DIRF Gateway', timestamp: new Date().toISOString() });
});

router.get('/health', async (req, res) => {
  try {
    await sequelize.authenticate();
    return res.json({
      status: 'ok',
      service: 'Aegis DIRF Gateway',
      dependencies: { database: 'ok' },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Backend readiness check failed:', error.name);
    return res.status(503).json({
      status: 'degraded',
      service: 'Aegis DIRF Gateway',
      dependencies: { database: 'unavailable' },
      timestamp: new Date().toISOString(),
    });
  }
});

// API Root / Discovery Directory
router.get('/', (req, res) => {
  res.json({
    name: 'Aegis (DIRF Gateway) Unified API',
    version: '1.0.0',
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
      userMemory: '/api/user-memory/me',
      royalties: '/api/royalties',
      clientApplications: '/api/client-applications',
      exfiltration: '/api/exfiltration',
      health: '/api/health',
      liveness: '/api/health/live',
    },
  });
});

module.exports = router;