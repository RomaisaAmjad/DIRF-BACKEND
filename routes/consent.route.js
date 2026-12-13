const express = require('express');
const multer = require('multer');
const router = express.Router();

const authenticateUserOrApp = require('../middlewares/authenticate-user-or-app.middleware');
const authenticateIdentityUser = require('../middlewares/authenticate-identity-user.middleware');
const validateRequest = require('../middlewares/validate-request.middleware');
const { grantConsentSchema, updateConsentSchema } = require('../schemas/consent.schema');
const { grant, getMyConsent, enrollVoice, updateVoice, update, revoke } = require('../controllers/user-consent.controller');

const MAX_AUDIO_SIZE = 25 * 1024 * 1024;
const allowedAudioTypes = new Set(['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3', 'audio/flac', 'audio/ogg']);
const allowedAudioExtensions = new Set(['.wav', '.mp3', '.flac', '.ogg']);
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_SIZE, files: 1 },
  fileFilter(req, file, callback) {
    const extension = require('path').extname(file.originalname).toLowerCase();
    if (!allowedAudioTypes.has(file.mimetype) || !allowedAudioExtensions.has(extension)) {
      return callback(new Error('Only WAV, MP3, FLAC, or OGG audio files are accepted'));
    }
    return callback(null, true);
  },
});

function parseAudioUpload(req, res, next) {
  audioUpload.single('file')(req, res, (error) => {
    if (!error) return next();

    const status = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: error.message });
  });
}

/**
 * POST /api/consent
 * Grant consent — creates a new ConsentRecord with chosen permission flags.
 * Accepts: authenticated user (Bearer JWT) OR client application (x-api-key / x-api-secret).
 */
router.post('/', authenticateUserOrApp, validateRequest(grantConsentSchema), grant);

/**
 * GET /api/consent/me
 * Fetch the current user's latest active consent record.
 */
router.get('/me', authenticateIdentityUser, getMyConsent);

/**
 * POST /api/consent/enroll
 * Enroll the authenticated user's voice and grant consent for that subject.
 */
router.post('/enroll', authenticateIdentityUser, parseAudioUpload, enrollVoice);

/**
 * POST /api/consent/voice
 * Update the authenticated user's voiceprint.
 */
router.post('/voice', authenticateIdentityUser, parseAudioUpload, updateVoice);

/**
 * PATCH /api/consent/:id
 * Update permission flags on an existing consent record.
 */
router.patch('/:id', authenticateUserOrApp, validateRequest(updateConsentSchema), update);

/**
 * PATCH /api/consent/:id/revoke
 * Revoke an existing consent record.
 */
router.patch('/:id/revoke', authenticateUserOrApp, revoke);

module.exports = router;
