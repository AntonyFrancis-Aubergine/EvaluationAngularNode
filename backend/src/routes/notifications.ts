import express from 'express';
import { asyncHandler } from '../errors.ts';
import { authenticate } from '../middleware/auth.ts';
import * as service from '../services/notifications.ts';

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await service.listNotifications(req.user));
  }),
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    res.json(await service.unreadCount(req.user));
  }),
);

// Declared before '/:id/read' so that nothing here is ever read as an id
router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    res.json(await service.markAllRead(req.user));
  }),
);

router.post(
  '/:id/read',
  asyncHandler<{ id: string }>(async (req, res) => {
    res.json(await service.markRead(req.user, req.params.id));
  }),
);

export default router;
