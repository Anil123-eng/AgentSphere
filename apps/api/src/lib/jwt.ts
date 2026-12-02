import { randomUUID } from 'node:crypto';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import type { MembershipRole } from '@agentsphere/contracts';
import { config } from '../config.js';
import { unauthorized } from './errors.js';

export interface AccessTokenClaims {
  sub: string;
  org: string;
  role: MembershipRole;
  platformAdmin: boolean;
  jti: string;
}

const ISSUER = 'agentsphere-api';
const AUDIENCE = 'agentsphere-web';

export function signAccessToken(input: {
  userId: string;
  organizationId: string;
  role: MembershipRole;
  platformAdmin: boolean;
}): { token: string; expiresAt: Date } {
  const jti = randomUUID();
  const expiresInSeconds = config.accessTokenTtlMinutes * 60;
  const token = jwt.sign(
    {
      org: input.organizationId,
      role: input.role,
      platformAdmin: input.platformAdmin,
    },
    config.jwtSecret,
    {
      subject: input.userId,
      jwtid: jti,
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: expiresInSeconds,
      algorithm: 'HS256',
    },
  );

  return {
    token,
    expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
  };
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  let decoded: string | JwtPayload;
  try {
    decoded = jwt.verify(token, config.jwtSecret, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.');
  }

  if (
    typeof decoded === 'string' ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.org !== 'string' ||
    typeof decoded.role !== 'string' ||
    !['owner', 'builder', 'operator', 'auditor'].includes(decoded.role) ||
    typeof decoded.jti !== 'string'
  ) {
    throw unauthorized('The session token is invalid.');
  }

  return {
    sub: decoded.sub,
    org: decoded.org,
    role: decoded.role as MembershipRole,
    platformAdmin: decoded.platformAdmin === true,
    jti: decoded.jti,
  };
}
