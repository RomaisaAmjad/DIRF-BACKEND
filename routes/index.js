const Router = require("express");
const authRoutes = require('./auth.route');
const consentRoutes = require('./consent.route');
const auditLogRoutes = require('./audit-log.route');
const trainingRoutes = require('./training.route');

const router = Router();
router.use("/auth", authRoutes);
router.use("/consent", consentRoutes);
router.use("/audit-log", auditLogRoutes);
router.use("/training", trainingRoutes);

module.exports = router;