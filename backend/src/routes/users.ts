import express from 'express';
import User from '../models/User.ts';
import { updateProfile } from '../services/users.ts';
import { parse } from '../validation.ts';
import { profileBody } from '../../../shared/contracts.ts';
import { asyncHandler } from '../errors.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';

const router = express.Router();

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json(await updateProfile(req.user, parse(profileBody, req.body ?? {})));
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
