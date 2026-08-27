const express = require('express');
const router = express.Router();
const { getAuditLogs } = require('../controllers/audit-log.controller');

router.get('/', getAuditLogs);

module.exports = router;