import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { AppError } from '../lib/errors.js';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { isUniqueViolation } from '../db/client.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    return void res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }
  if (err instanceof MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return void res.status(tooLarge ? 413 : 400).json({
      error: { code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR', message: err.message },
    });
  }
  if (err?.type === 'entity.too.large') {
    return void res
      .status(413)
      .json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return void res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON body' } });
  }
  if (isUniqueViolation(err)) {
    return void res
      .status(409)
      .json({ error: { code: 'CONFLICT', message: 'That value is already in use' } });
  }
  (req.log ?? logger).error({ err }, 'Unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: 'Something went wrong',
      ...(env.isProd ? {} : { details: String(err?.stack ?? err) }),
    },
  });
};
