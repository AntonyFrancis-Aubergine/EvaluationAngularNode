import express from 'express';
import { asyncHandler } from '../errors.ts';
import { authenticate } from '../middleware/auth.ts';
import { parse } from '../validation.ts';
import { bookBody, reasonBody, rescheduleBody } from 'clinicslot-shared';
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
    res.status(201).json(await service.createAppointment(req.user, parse(bookBody, req.body ?? {})));
  }),
);

router.get(
  '/:id',
  asyncHandler<{ id: string }>(async (req, res) => {
    res.json(await service.getAppointment(req.user, req.params.id));
  }),
);

router.patch(
  '/:id',
  asyncHandler<{ id: string }>(async (req, res) => {
    res.json(await service.updateReason(req.user, req.params.id, parse(reasonBody, req.body ?? {})));
  }),
);

router.post(
  '/:id/cancel',
  asyncHandler<{ id: string }>(async (req, res) => {
    res.json(await service.cancelAppointment(req.user, req.params.id, parse(reasonBody, req.body ?? {})));
  }),
);

router.post(
  '/:id/reschedule',
  asyncHandler<{ id: string }>(async (req, res) => {
    res.json(await service.rescheduleAppointment(req.user, req.params.id, parse(rescheduleBody, req.body ?? {})));
  }),
);

export default router;
