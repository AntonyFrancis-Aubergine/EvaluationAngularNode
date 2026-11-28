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
    // FIXME(input checks): the query is turned straight into a regular expression, so q=( gives a 500, characters like . match anything, a list is accepted and a long pattern can be slow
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
