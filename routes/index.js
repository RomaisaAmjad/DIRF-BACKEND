const Router = require("express");
const authRoutes = require('./auth.route');
const consentRoutes = require('./consent.route');
const auditLogRoutes = require('./audit-log.route');

const trainingRoutes = require('./training.route');

const assetRightsRoutes = require('./asset-rights.route');


const transparencyFeedRoutes = require('./transparency-feed.route');
const router = Router();
router.use("/auth", authRoutes);
router.use("/consent", consentRoutes);
router.use("/audit-log", auditLogRoutes);
router.use("/training", trainingRoutes);
router.use("/asset-rights", assetRightsRoutes);

router.use("/transparency-feed", transparencyFeedRoutes);
module.exports = router;