const express = require('express');
const router = express.Router();
const authenticateClientApp = require('../middlewares/authenticateClientApp');
const { create, revoke } = require('../controllers/consentController');

router.post('/', authenticateClientApp, create);
router.patch('/:id/revoke', authenticateClientApp, revoke);

module.exports = router;