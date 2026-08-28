const express = require('express');
const router = express.Router();
const validateRequest = require('../middlewares/validate-request.middleware');
const { signupSchema, loginSchema } = require('../schemas/auth.schema');
const { signup, login } = require('../controllers/auth.controller');

router.post('/signup', validateRequest(signupSchema), signup);
router.post('/login', validateRequest(loginSchema), login);

module.exports = router;
