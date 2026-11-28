import express from 'express';
import User from '../models/User.ts';
import { HttpError, asyncHandler } from '../errors.ts';
import { signToken, authenticate } from '../middleware/auth.ts';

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
    // FIXME(rule 7): sends the whole user document, passwordHash included
    res.json({ token: signToken(user), user });
  }),
);

router.get('/me', authenticate, (req, res) => {
  // FIXME(rule 7): sends the whole user document, passwordHash included
  res.json(req.user);
});

export default router;
