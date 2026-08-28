const express = require('express');
const router = express.Router();
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const { create, revoke } = require('../controllers/user-consent.controller');
router.post('/', authenticateClientApp, create);
router.patch('/:id/revoke', authenticateClientApp, revoke);
module.exports = router;