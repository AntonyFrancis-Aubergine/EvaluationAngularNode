import express from 'express';
import User from '../models/User.ts';
import { HttpError, asyncHandler } from '../errors.ts';
import { signToken, authenticate } from '../middleware/auth.ts';

const router = express.Router();

// public
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'VALIDATION', 'Enter your email and password.');
    }
    // login is the one place that needs the hash, to check the password
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');
    if (!user || !(await user.checkPassword(password))) {
      throw new HttpError(401, 'BAD_CREDENTIALS', 'That email and password do not match.');
    }
    res.json({ token: signToken(user), user });
  }),
);

router.get('/me', authenticate, (req, res) => {
  res.json(req.user);
});

export default router;
