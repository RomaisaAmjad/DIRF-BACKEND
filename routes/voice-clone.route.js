const express = require('express');
const multer = require('multer');
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const { verifyVoiceClone } = require('../controllers/voice-clone.controller');
const { createVoiceEmbedding } = require('../services/voice-embedding-client.service');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

router.post('/verify', authenticateClientApp, upload.single('file'), verifyVoiceClone);

// Unified Gateway Voice Embedding Proxy Endpoint
router.post('/embed', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Audio file is required' });
    }
    const result = await createVoiceEmbedding(req.file.buffer, req.file.originalname);
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;