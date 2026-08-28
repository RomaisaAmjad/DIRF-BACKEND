const express = require('express');
const router = express.Router();
const { getAuditLogs, postAuditLog } = require('../controllers/audit-log.controller');

router.get('/', getAuditLogs);
router.post('/', postAuditLog);

module.exports = router;