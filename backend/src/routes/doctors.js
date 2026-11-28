import express from 'express';
import Doctor from '../models/Doctor.ts';
import { HttpError, asyncHandler } from '../errors.js';
import { authenticate } from '../middleware/auth.ts';
import { availability } from '../services/availability.ts';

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

export default router;
