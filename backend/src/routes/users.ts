import express from 'express';
import User from '../models/User.ts';
import { asyncHandler } from '../errors.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';

const router = express.Router();

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    // FIXME(rule 1): copies the whole request body onto the user, so a patient can set their own role (and passwordHash); the email and time zone are not checked either, so a duplicate email gives a 500 and an unknown zone is saved
    Object.assign(req.user, req.body);
    await req.user.save();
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
