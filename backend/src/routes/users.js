const express = require('express');
const User = require('../models/User');
const { asyncHandler } = require('../errors');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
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

module.exports = router;
