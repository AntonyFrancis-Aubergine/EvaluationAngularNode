import express from 'express';
import { asyncHandler } from '../errors.js';
import { authenticate } from '../middleware/auth.js';
import * as service from '../services/appointments.ts';

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await service.listAppointments(req.user, req.query));
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    res.status(201).json(await service.createAppointment(req.user, req.body || {}));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await service.getAppointment(req.user, req.params.id));
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await service.updateReason(req.user, req.params.id, req.body || {}));
  }),
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    res.json(await service.cancelAppointment(req.user, req.params.id, req.body || {}));
  }),
);

export default router;
