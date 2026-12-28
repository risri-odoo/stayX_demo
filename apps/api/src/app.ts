import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { env } from './config/env.js';
import { isAllowedOrigin } from './config/cors.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';
import { guestRouter } from './routes/guestRoutes.js';
import { healthRouter } from './routes/healthRoutes.js';
import { webhookRouter } from './routes/webhookRoutes.js';
import { requireGuestAuth } from './middleware/guestAuth.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (isAllowedOrigin(origin)) {
          return cb(null, true);
        }
        return cb(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    }),
  );

  app.use(cookieParser());

  // Webhook route uses express.raw() before global express.json()
  app.use('/api/v1/webhooks', webhookRouter);

  app.use(express.json({ limit: '1mb' }));
  app.use(apiRateLimiter);

  app.use('/api/v1', healthRouter);

  // Serve maintenance photo attachments only to authenticated sessions
  app.use(
    '/api/v1/uploads',
    requireGuestAuth,
    express.static(path.resolve(env.uploadDir), { dotfiles: 'deny', index: false }),
  );

  app.use('/api/v1/guest', guestRouter);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API endpoint not found' },
    });
  });

  app.use(errorHandler);
  return app;
}
