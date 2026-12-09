import { Router, type Request, type Response, type RequestHandler } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
} from '@taskflow/shared';
import { route } from '../../lib/route.js';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { authLimiter, sensitiveLimiter } from '../../middleware/rate-limit.js';
import * as svc from './auth.service.js';

export const authRouter = Router();
const tag = 'Auth';
export const REFRESH_COOKIE = 'tf_rt';

const meta = (req: Request) => ({ userAgent: req.get('user-agent'), ip: req.ip });

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

/** Cookie-authenticated endpoints require a custom header, which forces a CORS preflight (CSRF defence). */
const requireClientHeader: RequestHandler = (req, _res, next) => {
  if (req.get('x-taskflow-client') !== 'web') {
    return next(new AppError(403, 'FORBIDDEN', 'Missing X-TaskFlow-Client header'));
  }
  next();
};

const session = (
  res: Response,
  r: { user: unknown; accessToken: string; refreshToken: string },
) => {
  setRefreshCookie(res, r.refreshToken);
  return { user: r.user, accessToken: r.accessToken };
};

route(authRouter, 'post', '/auth/register', {
  summary: 'Create an account (sends verification email) and start a session',
  tag,
  auth: false,
  body: registerSchema,
  middleware: [authLimiter],
  handler: async ({ req, res, body }) => session(res, await svc.register(body, meta(req))),
});

route(authRouter, 'post', '/auth/login', {
  summary: 'Sign in with email and password',
  tag,
  auth: false,
  status: 200,
  body: loginSchema,
  middleware: [authLimiter],
  handler: async ({ req, res, body }) => session(res, await svc.login(body, meta(req))),
});

route(authRouter, 'post', '/auth/refresh', {
  summary: 'Rotate the refresh-token cookie and get a new access token',
  tag,
  auth: false,
  status: 200,
  middleware: [requireClientHeader],
  handler: async ({ req, res }) => {
    try {
      return session(res, await svc.refresh(req.cookies?.[REFRESH_COOKIE], meta(req)));
    } catch (err) {
      if (!(err instanceof AppError && err.message === 'REFRESH_RACE')) {
        res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
      }
      throw err;
    }
  },
});

route(authRouter, 'post', '/auth/logout', {
  summary: 'Revoke the current session',
  tag,
  auth: false,
  status: 204,
  middleware: [requireClientHeader],
  handler: async ({ req, res }) => {
    await svc.logout(req.cookies?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  },
});

route(authRouter, 'post', '/auth/verify-email', {
  summary: 'Confirm email address with the token from the email',
  tag,
  auth: false,
  status: 204,
  body: tokenSchema,
  middleware: [authLimiter],
  handler: ({ body }) => svc.verifyEmail(body.token),
});

route(authRouter, 'post', '/auth/resend-verification', {
  summary: 'Send a new verification email',
  tag,
  status: 204,
  middleware: [sensitiveLimiter],
  handler: ({ userId }) => svc.resendVerification(userId),
});

route(authRouter, 'post', '/auth/forgot-password', {
  summary: 'Email a password-reset link (always returns 204)',
  tag,
  auth: false,
  status: 204,
  body: forgotPasswordSchema,
  middleware: [sensitiveLimiter],
  handler: ({ body }) => svc.forgotPassword(body.email),
});

route(authRouter, 'post', '/auth/reset-password', {
  summary: 'Set a new password with a reset token (revokes all sessions)',
  tag,
  auth: false,
  status: 204,
  body: resetPasswordSchema,
  middleware: [authLimiter],
  handler: ({ body }) => svc.resetPassword(body.token, body.password),
});
