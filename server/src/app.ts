import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config';
import { errorHandler, notFound } from './middleware/error';
import authRoutes from './routes/auth';
import cardRoutes from './routes/cards';
import reviewRoutes from './routes/review';
import settingsRoutes from './routes/settings';
import statsRoutes from './routes/stats';
import subjectRoutes from './routes/subjects';
import taskRoutes from './routes/tasks';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Render's proxy: needed for correct client IPs in rate limiting
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/subjects', subjectRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/cards', cardRoutes);
  app.use('/api/review', reviewRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/settings', settingsRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
