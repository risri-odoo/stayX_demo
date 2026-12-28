import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const pinRateLimiter = rateLimit({
  windowMs: env.pinRateLimitWindowMs,
  max: env.isProd ? 15 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'PIN_RATE_LIMITED',
      message: 'Too many PIN verification attempts. Please wait or contact Reception.',
    },
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 120 : 600,
  standardHeaders: true,
  legacyHeaders: false,
});
