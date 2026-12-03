import { Router, type Request } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  switchOrganizationSchema,
  type ApiSuccess,
  type SessionPayload,
} from '@agentsphere/contracts';
import { authenticate } from '../../middleware/authenticate.js';
import { authRateLimiter } from '../../middleware/rate-limit.js';
import { clearSessionCookies, readRefreshToken, setSessionCookies } from '../../lib/cookies.js';
import { parse } from '../../lib/validation.js';
import { unauthorized } from '../../lib/errors.js';
import {
  getSession,
  forgotPassword,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  resetPassword,
  switchOrganization,
} from './auth.service.js';

export const authRouter = Router();

function requestMeta(req: Request): { ip?: string; userAgent?: string } {
  const meta: { ip?: string; userAgent?: string } = {};
  if (req.ip) meta.ip = req.ip;
  const userAgent = req.get('user-agent');
  if (userAgent) meta.userAgent = userAgent;
  return meta;
}

authRouter.post('/register', authRateLimiter, async (req, res) => {
  const input = parse(registerSchema, req.body);
  const { session, tokens } = await registerUser(input, requestMeta(req));
  setSessionCookies(res, tokens);
  const body: ApiSuccess<SessionPayload> = {
    data: session,
    meta: { requestId: req.requestId },
  };
  res.status(201).json(body);
});

authRouter.post('/login', authRateLimiter, async (req, res) => {
  const input = parse(loginSchema, req.body);
  const { session, tokens } = await loginUser(input, requestMeta(req));
  setSessionCookies(res, tokens);
  const body: ApiSuccess<SessionPayload> = {
    data: session,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

authRouter.post('/refresh', authRateLimiter, async (req, res) => {
  const refreshToken = readRefreshToken(req);
  if (!refreshToken) {
    throw unauthorized('A refresh token is required.');
  }

  const outcome = await refreshSession(refreshToken, requestMeta(req));
  if (outcome.status !== 'ok' || !outcome.result) {
    clearSessionCookies(res);
    if (outcome.status === 'reused') {
      throw unauthorized('Refresh token reuse detected. Sign in again.');
    }
    throw unauthorized('Your session has expired. Sign in again.');
  }

  setSessionCookies(res, outcome.result.tokens);
  const body: ApiSuccess<SessionPayload> = {
    data: outcome.result.session,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

authRouter.post('/logout', authRateLimiter, async (req, res) => {
  await logoutSession(readRefreshToken(req));
  clearSessionCookies(res);
  res.status(204).send();
});

authRouter.get('/me', authenticate, async (req, res) => {
  const session = await getSession(req.auth!);
  const body: ApiSuccess<SessionPayload> = {
    data: session,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

authRouter.post('/switch-organization', authenticate, async (req, res) => {
  const input = parse(switchOrganizationSchema, req.body);
  const result = await switchOrganization(
    req.auth!,
    input.organizationId,
    readRefreshToken(req),
    requestMeta(req),
  );
  setSessionCookies(res, result.tokens);
  const body: ApiSuccess<SessionPayload> = {
    data: result.session,
    meta: { requestId: req.requestId },
  };
  res.json(body);
});

authRouter.post(
  '/forgot-password',
  authRateLimiter,
  async (req, res) => {
    const input = parse(forgotPasswordSchema, req.body);
    await forgotPassword(input, requestMeta(req));
    res.status(204).send();
  },
);

authRouter.post(
  '/reset-password',
  authRateLimiter,
  async (req, res) => {
    const input = parse(resetPasswordSchema, req.body);
    await resetPassword(input, requestMeta(req));
    res.status(204).send();
  },
);
