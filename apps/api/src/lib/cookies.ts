import type { Request, Response } from 'express';
import { config } from '../config.js';

export const ACCESS_COOKIE = 'as_access';
export const REFRESH_COOKIE = 'as_refresh';
const REFRESH_COOKIE_PATH = '/v1/auth';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
}

export function setSessionCookies(res: Response, tokens: IssuedTokens): void {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'none',
    path: '/',
    expires: tokens.accessExpiresAt,
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'none',
    path: REFRESH_COOKIE_PATH,
    expires: tokens.refreshExpiresAt,
  });
}

export function clearSessionCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'none',
    path: '/',
  });
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'none',
    path: REFRESH_COOKIE_PATH,
  });
}

export function readAccessToken(req: Request): string | undefined {
  const authorization = req.get('authorization');
  if (authorization?.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim();
  }
  const cookieToken: unknown = req.cookies?.[ACCESS_COOKIE];
  return typeof cookieToken === 'string' ? cookieToken : undefined;
}

export function readRefreshToken(req: Request): string | undefined {
  const cookieToken: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof cookieToken === 'string' ? cookieToken : undefined;
}
