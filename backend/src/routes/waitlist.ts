import express from 'express';
import { asyncHandler } from '../errors.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import { parse } from '../validation.ts';
import { waitlistBody } from 'clinicslot-shared';
import * as service from '../services/waitlist.ts';

const router = express.Router();
router.use(authenticate, requireRole('patient')); // the waitlist is for patients

router.post(
  '/',
  asyncHandler(async (req, res) => {
    res.status(201).json(await service.joinWaitlist(req.user, parse(waitlistBody, req.body ?? {})));
  }),
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await service.listWaitlist(req.user));
  }),
);

router.delete(
  '/:id',
  asyncHandler<{ id: string }>(async (req, res) => {
    await service.leaveWaitlist(req.user, req.params.id);
    res.status(204).end();
  }),
);

export default router;
