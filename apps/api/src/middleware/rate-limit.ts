import { rateLimit, type Options } from 'express-rate-limit';
import { env } from '../config/env.js';

const make = (windowMs: number, limit: number, extra: Partial<Options> = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.RATE_LIMIT_DISABLED === 'true',
    handler: (_req, res) =>
      res
        .status(429)
        .json({ error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down.' } }),
    ...extra,
  });

export const globalLimiter = make(5 * 60 * 1000, 600);
export const authLimiter = make(15 * 60 * 1000, 20);
export const sensitiveLimiter = make(60 * 60 * 1000, 10);
export const uploadLimiter = make(10 * 60 * 1000, 30);
