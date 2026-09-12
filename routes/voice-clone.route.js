const express = require('express');
const multer = require('multer');
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const { verifyVoiceClone } = require('../controllers/voice-clone.controller');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

router.post('/verify', authenticateClientApp, upload.single('file'), verifyVoiceClone);

module.exports = router;