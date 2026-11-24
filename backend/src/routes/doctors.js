const express = require('express');
const Doctor = require('../models/Doctor');
const { HttpError, asyncHandler } = require('../errors');
const { authenticate } = require('../middleware/auth');
const { availability } = require('../services/availability');

const router = express.Router();

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const { q } = req.query;
    const filter = { active: true };
    if (q) filter.name = new RegExp(q, 'i');
    const doctors = await Doctor.find(filter).sort({ name: 1 });
    res.json(doctors);
  }),
);

router.get(
  '/:id/availability',
  authenticate,
  asyncHandler(async (req, res) => {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');
    res.json(await availability(doctor, req.query));
  }),
);

module.exports = router;
