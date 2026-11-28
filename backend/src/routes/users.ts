import express from 'express';
import User from '../models/User.ts';
import { asyncHandler } from '../errors.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';

const router = express.Router();

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    Object.assign(req.user, req.body);
    await req.user.save();
    // FIXME(rule 7): sends the whole user document, passwordHash included
    res.json(req.user);
  }),
);

// Staff use this to pick a patient when booking on someone's behalf
router.get(
  '/patients',
  authenticate,
  requireRole('receptionist', 'admin'),
  asyncHandler(async (req, res) => {
    const patients = await User.find({ role: 'patient' }).select('name email').sort({ name: 1 });
    res.json(patients);
  }),
);

export default router;
