import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  ForgotPasswordInput,
  LoginInput,
  MembershipRole,
  RegisterInput,
  ResetPasswordInput,
  SessionOrganization,
  SessionPayload,
  SessionUser,
} from '@agentsphere/contracts';
import { config } from '../../config.js';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { generateOpaqueToken, sha256 } from '../../lib/crypto.js';
import { AppError, conflict, notFound, unauthorized } from '../../lib/errors.js';
import { signAccessToken } from '../../lib/jwt.js';
import type { IssuedTokens } from '../../lib/cookies.js';
import { hashPassword, verifyPassword, validatePasswordStrength } from '../../lib/password.js';

interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  platformAdmin: boolean;
}

interface MembershipSessionRow {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: MembershipRole;
}

export interface AuthResult {
  session: SessionPayload;
  tokens: IssuedTokens;
}

export interface RefreshResult {
  status: 'ok' | 'invalid' | 'expired' | 'reused';
  result?: AuthResult;
}

function publicUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    platformAdmin: row.platformAdmin,
  };
}

function publicOrganization(row: MembershipSessionRow): SessionOrganization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    plan: row.plan,
    role: row.role,
  };
}

async function loadUser(db: Db, userId: string): Promise<UserRow> {
  const result = await db.query<UserRow>(
    `SELECT id, email, display_name AS "displayName", platform_admin AS "platformAdmin"
     FROM users WHERE id = $1`,
    [userId],
  );
  const user = result.rows[0];
  if (!user) throw unauthorized('The account no longer exists.');
  return user;
}

async function loadMemberships(db: Db, userId: string): Promise<MembershipSessionRow[]> {
  const result = await db.query<MembershipSessionRow>(
    `SELECT o.id, o.name, o.slug, o.plan, m.role
     FROM memberships m
     JOIN organizations o ON o.id = m.organization_id
     WHERE m.user_id = $1
     ORDER BY m.created_at ASC`,
    [userId],
  );
  return result.rows;
}

async function buildSession(
  db: Db,
  userId: string,
  organizationId: string,
): Promise<SessionPayload> {
  const [user, memberships] = await Promise.all([
    loadUser(db, userId),
    loadMemberships(db, userId),
  ]);
  const selected = memberships.find((membership) => membership.id === organizationId);
  if (!selected) {
    throw unauthorized('You are not a member of this organization.');
  }
  return {
    user: publicUser(user),
    organization: publicOrganization(selected),
    memberships: memberships.map(publicOrganization),
  };
}

async function issueSession(
  client: PoolClient,
  input: {
    userId: string;
    organizationId: string;
    role: MembershipRole;
    platformAdmin: boolean;
    familyId?: string;
    meta: RequestMeta;
  },
): Promise<AuthResult> {
  const session = await buildSession(client, input.userId, input.organizationId);
  const access = signAccessToken({
    userId: input.userId,
    organizationId: input.organizationId,
    role: input.role,
    platformAdmin: input.platformAdmin,
  });

  const refreshToken = generateOpaqueToken();
  const refreshTokenId = randomUUID();
  const familyId = input.familyId ?? randomUUID();
  const refreshExpiresAt = new Date(Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000);

  await client.query(
    `INSERT INTO refresh_tokens
       (id, user_id, organization_id, token_hash, family_id, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      refreshTokenId,
      input.userId,
      input.organizationId,
      sha256(refreshToken),
      familyId,
      input.meta.userAgent?.slice(0, 512) ?? null,
      input.meta.ip ?? null,
      refreshExpiresAt,
    ],
  );

  return {
    session,
    tokens: {
      accessToken: access.token,
      refreshToken,
      accessExpiresAt: access.expiresAt,
      refreshExpiresAt,
    },
  };
}

export async function registerUser(input: RegisterInput, meta: RequestMeta): Promise<AuthResult> {
  const passwordValidation = validatePasswordStrength(input.password);
  if (!passwordValidation.valid) {
    throw new AppError(400, 'WEAK_PASSWORD', passwordValidation.errors.join(' '), {
      details: passwordValidation.checks,
    });
  }

  const passwordHash = await hashPassword(input.password);

  try {
    return await withTransaction(async (client) => {
      const [emailTaken, slugTaken] = await Promise.all([
        client.query('SELECT 1 FROM users WHERE lower(email) = lower($1) LIMIT 1', [input.email]),
        client.query('SELECT 1 FROM organizations WHERE slug = $1 LIMIT 1', [
          input.organizationSlug,
        ]),
      ]);

      if (emailTaken.rowCount) {
        throw conflict('An account with this email already exists.');
      }
      if (slugTaken.rowCount) {
        throw conflict('This organization slug is already in use.');
      }

      const organization = await client.query<{ id: string }>(
        `INSERT INTO organizations (name, slug)
         VALUES ($1, $2) RETURNING id`,
        [input.organizationName, input.organizationSlug],
      );
      const organizationId = organization.rows[0]!.id;

      const user = await client.query<{ id: string; platformAdmin: boolean }>(
        `INSERT INTO users (email, password_hash, display_name)
         VALUES ($1, $2, $3)
         RETURNING id, platform_admin AS "platformAdmin"`,
        [input.email, passwordHash, input.displayName],
      );
      const createdUser = user.rows[0]!;

      await client.query(
        `INSERT INTO memberships (organization_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [organizationId, createdUser.id],
      );

      await recordAudit(client, {
        organizationId,
        actorUserId: createdUser.id,
        action: 'organization.created',
        resourceType: 'organization',
        resourceId: organizationId,
        metadata: { slug: input.organizationSlug },
      });

      return issueSession(client, {
        userId: createdUser.id,
        organizationId,
        role: 'owner',
        platformAdmin: createdUser.platformAdmin,
        meta,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error, 'organizations_slug_key')) {
      throw conflict('This organization slug is already in use.');
    }
    if (isUniqueViolation(error, 'users_email_lower_uidx')) {
      throw conflict('An account with this email already exists.');
    }
    throw error;
  }
}

export async function loginUser(input: LoginInput, meta: RequestMeta): Promise<AuthResult> {
  const userResult = await query<UserRow & { passwordHash: string }>(
    `SELECT id, email, password_hash AS "passwordHash",
            display_name AS "displayName", platform_admin AS "platformAdmin"
     FROM users WHERE lower(email) = lower($1)`,
    [input.email],
  );
  const user = userResult.rows[0];
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw unauthorized('Email or password is incorrect.');
  }

  return withTransaction(async (client) => {
    const memberships = await loadMemberships(client, user.id);
    if (memberships.length === 0) {
      throw unauthorized('This account has no organization membership.');
    }

    const selected = input.organizationSlug
      ? memberships.find((membership) => membership.slug === input.organizationSlug)
      : memberships[0];

    if (!selected) {
      throw unauthorized('Email or password is incorrect.');
    }

    await client.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    await recordAudit(client, {
      organizationId: selected.id,
      actorUserId: user.id,
      action: 'auth.login',
      resourceType: 'session',
      metadata: { ip: meta.ip },
    });

    return issueSession(client, {
      userId: user.id,
      organizationId: selected.id,
      role: selected.role,
      platformAdmin: user.platformAdmin,
      meta,
    });
  });
}

interface RefreshTokenRow {
  id: string;
  userId: string;
  organizationId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  email: string;
  displayName: string;
  platformAdmin: boolean;
  role: MembershipRole | null;
}

export async function refreshSession(
  rawRefreshToken: string,
  meta: RequestMeta,
): Promise<RefreshResult> {
  const tokenHash = sha256(rawRefreshToken);

  const outcome = await withTransaction(async (client) => {
    const tokenResult = await client.query<RefreshTokenRow>(
      `SELECT rt.id, rt.user_id AS "userId", rt.organization_id AS "organizationId",
              rt.family_id AS "familyId", rt.expires_at AS "expiresAt",
              rt.revoked_at AS "revokedAt", u.email,
              u.display_name AS "displayName", u.platform_admin AS "platformAdmin",
              m.role
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       LEFT JOIN memberships m
         ON m.user_id = rt.user_id AND m.organization_id = rt.organization_id
       WHERE rt.token_hash = $1
       FOR UPDATE OF rt`,
      [tokenHash],
    );
    const token = tokenResult.rows[0];

    if (!token) {
      return { status: 'invalid' as const };
    }

    if (token.revokedAt) {
      // Reuse of a rotated token strongly suggests theft. Revoke the family.
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
        [token.familyId],
      );
      return { status: 'reused' as const };
    }

    if (new Date(token.expiresAt).getTime() <= Date.now()) {
      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [token.id]);
      return { status: 'expired' as const };
    }

    if (!token.role) {
      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [token.id]);
      return { status: 'invalid' as const };
    }

    const next = await issueSession(client, {
      userId: token.userId,
      organizationId: token.organizationId,
      role: token.role,
      platformAdmin: token.platformAdmin,
      familyId: token.familyId,
      meta,
    });

    const nextIdResult = await client.query<{ id: string }>(
      `SELECT id FROM refresh_tokens
       WHERE token_hash = $1 ORDER BY created_at DESC LIMIT 1`,
      [sha256(next.tokens.refreshToken)],
    );

    await client.query(
      'UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $1 WHERE id = $2',
      [nextIdResult.rows[0]?.id ?? null, token.id],
    );

    return { status: 'ok' as const, result: next };
  });

  if (outcome.status === 'ok' && 'result' in outcome && outcome.result) {
    return { status: 'ok', result: outcome.result };
  }
  return { status: outcome.status };
}

export async function logoutSession(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = sha256(rawRefreshToken);

  await withTransaction(async (client) => {
    const result = await client.query<{ familyId: string }>(
      'SELECT family_id AS "familyId" FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
      [tokenHash],
    );
    const token = result.rows[0];
    if (token) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
        [token.familyId],
      );
    }
  });
}

export async function getSession(auth: AuthContext): Promise<SessionPayload> {
  return buildSession({ query } as Db, auth.userId, auth.organizationId);
}

export async function switchOrganization(
  auth: AuthContext,
  organizationId: string,
  currentRefreshToken: string | undefined,
  meta: RequestMeta,
): Promise<AuthResult> {
  return withTransaction(async (client) => {
    const membership = await client.query<{ role: MembershipRole }>(
      'SELECT role FROM memberships WHERE user_id = $1 AND organization_id = $2',
      [auth.userId, organizationId],
    );
    const role = membership.rows[0]?.role;
    if (!role) throw unauthorized('You are not a member of this organization.');

    if (currentRefreshToken) {
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = now()
         WHERE token_hash = $1 AND revoked_at IS NULL`,
        [sha256(currentRefreshToken)],
      );
    }

    const user = await loadUser(client, auth.userId);
    const session = await issueSession(client, {
      userId: auth.userId,
      organizationId,
      role,
      platformAdmin: user.platformAdmin,
      meta,
    });

    await recordAudit(client, {
      organizationId,
      actorUserId: auth.userId,
      action: 'auth.organization_switched',
      resourceType: 'organization',
      resourceId: organizationId,
    });

    return session;
  });
}

export async function forgotPassword(
  input: ForgotPasswordInput,
  _meta: RequestMeta,
): Promise<void> {
  // Always succeed to prevent email enumeration. In production, send an email
  // with a reset link containing the token.
  const userResult = await query<{ id: string }>(
    'SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1',
    [input.email],
  );
  const user = userResult.rows[0];
  if (!user) return;

  const token = generateOpaqueToken();
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await query(
    `UPDATE users
     SET password_reset_token = $2, password_reset_expires_at = $3
     WHERE id = $1`,
    [user.id, tokenHash, expiresAt],
  );

  // In production, email the reset token to the user.
  // For development, the token would be delivered out-of-band.
  return;
}

export async function resetPassword(
  input: ResetPasswordInput,
  meta: RequestMeta,
): Promise<void> {
  const tokenHash = sha256(input.token);

  const userResult = await query<{ id: string }>(
    `SELECT id FROM users
     WHERE password_reset_token = $1
       AND password_reset_expires_at > now()
     LIMIT 1`,
    [tokenHash],
  );
  const user = userResult.rows[0];
  if (!user) throw notFound('Invalid or expired reset token.');

  const passwordValidation = validatePasswordStrength(input.password);
  if (!passwordValidation.valid) {
    throw new AppError(400, 'WEAK_PASSWORD', passwordValidation.errors.join(' '), {
      details: passwordValidation.checks,
    });
  }

  const passwordHash = await hashPassword(input.password);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE users
       SET password_hash = $2,
           password_reset_token = NULL,
           password_reset_expires_at = NULL
       WHERE id = $1`,
      [user.id, passwordHash],
    );

    await recordAudit(client, {
      organizationId: '',
      actorUserId: user.id,
      action: 'auth.password_reset_completed',
      resourceType: 'session',
      resourceId: user.id,
      metadata: { ip: meta.ip },
    });
  });
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    error instanceof Error &&
    (error as { code?: string }).code === '23505' &&
    (error as { constraint?: string }).constraint === constraint
  );
}
