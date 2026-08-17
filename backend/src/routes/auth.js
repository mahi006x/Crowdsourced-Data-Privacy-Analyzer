const express = require('express');
const router = express.Router();
const { register, login, getMe } = require('../controllers/authController');
const { authenticateUser } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { registerRules, loginRules } = require('../validators/auth');

// POST /api/auth/register — Create new account (rate limited)
router.post('/register', authLimiter, registerRules, register);

// POST /api/auth/login — Login and receive JWT (rate limited)
router.post('/login', authLimiter, loginRules, login);

// GET /api/auth/me — Get own profile (authentication required)
router.get('/me', authenticateUser, getMe);

module.exports = router;
