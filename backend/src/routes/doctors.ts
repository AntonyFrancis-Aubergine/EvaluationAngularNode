import express from 'express';
import Doctor from '../models/Doctor.ts';
import { HttpError, asyncHandler } from '../errors.ts';
import { authenticate } from '../middleware/auth.ts';
import { availability } from '../services/availability.ts';
import { searchDoctors } from '../services/doctors.ts';

const router = express.Router();

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json(await searchDoctors(req.query.q));
  }),
);

router.get(
  '/:id/availability',
  authenticate,
  asyncHandler(async (req, res) => {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');
    res.json(await availability(doctor, req.query, req.user));
  }),
);

export default router;
