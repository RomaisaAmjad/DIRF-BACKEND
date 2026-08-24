const Router = require("express");
const authRoutes = require('./auth.route');
const consentRoutes = require('./consent.route');
const router = Router();

router.use("/auth", authRoutes);
router.use("/consent", consentRoutes);

module.exports = router;