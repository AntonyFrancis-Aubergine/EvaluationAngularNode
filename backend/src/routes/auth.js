const express = require('express');
const User = require('../models/User');
const { HttpError, asyncHandler } = require('../errors');
const { signToken, authenticate } = require('../middleware/auth');

const router = express.Router();

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'VALIDATION', 'Enter your email and password.');
    }
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user || !(await user.checkPassword(password))) {
      throw new HttpError(401, 'BAD_CREDENTIALS', 'That email and password do not match.');
    }
    res.json({ token: signToken(user), user });
  }),
);

router.get('/me', authenticate, (req, res) => {
  res.json(req.user);
});

module.exports = router;
