import express from 'express';
import Doctor from '../models/Doctor.ts';
import { HttpError, asyncHandler } from '../errors.ts';
import { authenticate } from '../middleware/auth.ts';
import { availability } from '../services/availability.ts';

const router = express.Router();

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const { q } = req.query;
    const filter: { active: boolean; name?: RegExp } = { active: true };
    // the query value is expected to be text; checking that is the doctor-search item in the ROADMAP backlog
    if (q) filter.name = new RegExp(q as string, 'i');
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
    res.json(await availability(doctor, req.query, req.user));
  }),
);

export default router;
