const express = require('express');
const { asyncHandler } = require('../errors');
const { authenticate } = require('../middleware/auth');
const service = require('../services/appointments');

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

module.exports = router;
