import express from 'express';
import cors from 'cors';
import config from './config.ts';
import { notFound, errorHandler } from './middleware/error.ts';
import authRoutes from './routes/auth.ts';
import usersRoutes from './routes/users.ts';
import doctorsRoutes from './routes/doctors.ts';
import appointmentsRoutes from './routes/appointments.ts';
import notificationsRoutes from './routes/notifications.ts';
import waitlistRoutes from './routes/waitlist.ts';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '100kb' }));

  // public
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/doctors', doctorsRoutes);
  app.use('/api/appointments', appointmentsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/waitlist', waitlistRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
