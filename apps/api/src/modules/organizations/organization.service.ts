import type { Member, Organization, PlatformOrganization } from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import type { Db } from '../../db/client.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { notFound } from '../../lib/errors.js';

interface OrganizationRow {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MemberRow {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: Member['role'];
  joinedAt: Date;
}

function mapOrganization(row: OrganizationRow): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    plan: row.plan,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function mapMember(row: MemberRow): Member {
  return {
    id: row.id,
    userId: row.userId,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    joinedAt: new Date(row.joinedAt).toISOString(),
  };
}

export async function getOrganization(auth: AuthContext): Promise<Organization> {
  const result = await query<OrganizationRow>(
    `SELECT id, name, slug, plan, created_at AS "createdAt", updated_at AS "updatedAt"
     FROM organizations WHERE id = $1`,
    [auth.organizationId],
  );
  const organization = result.rows[0];
  if (!organization) throw notFound('Organization not found.');
  return mapOrganization(organization);
}

export async function updateOrganization(
  auth: AuthContext,
  input: { name: string },
  meta: { ip?: string; requestId?: string },
): Promise<Organization> {
  return withTransaction(async (client) => {
    const result = await client.query<OrganizationRow>(
      `UPDATE organizations SET name = $2
       WHERE id = $1
       RETURNING id, name, slug, plan, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [auth.organizationId, input.name],
    );
    const organization = result.rows[0];
    if (!organization) throw notFound('Organization not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'organization.updated',
      resourceType: 'organization',
      resourceId: auth.organizationId,
      metadata: { fields: ['name'] },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapOrganization(organization);
  });
}

export async function listMembers(
  auth: AuthContext,
  role: Member['role'] | undefined,
): Promise<Member[]> {
  const result = await query<MemberRow>(
    `SELECT m.id, u.id AS "userId", u.email, u.display_name AS "displayName",
            m.role, m.created_at AS "joinedAt"
     FROM memberships m
     JOIN users u ON u.id = m.user_id
     WHERE m.organization_id = $1 AND ($2::text IS NULL OR m.role = $2)
     ORDER BY m.created_at ASC`,
    [auth.organizationId, role ?? null],
  );
  return result.rows.map(mapMember);
}

interface PlatformOrganizationRow extends OrganizationRow {
  memberCount: string;
  agentCount: string;
}

export async function listPlatformOrganizations(): Promise<PlatformOrganization[]> {
  const result = await query<PlatformOrganizationRow>(
    `SELECT o.id, o.name, o.slug, o.plan,
            o.created_at AS "createdAt", o.updated_at AS "updatedAt",
            count(DISTINCT m.id)::text AS "memberCount",
            count(DISTINCT a.id)::text AS "agentCount"
     FROM organizations o
     LEFT JOIN memberships m ON m.organization_id = o.id
     LEFT JOIN agents a ON a.organization_id = o.id
     GROUP BY o.id
     ORDER BY o.created_at DESC`,
  );

  return result.rows.map((row) => ({
    ...mapOrganization(row),
    memberCount: Number(row.memberCount),
    agentCount: Number(row.agentCount),
  }));
}

export async function organizationExists(db: Db, organizationId: string): Promise<boolean> {
  const result = await db.query('SELECT 1 FROM organizations WHERE id = $1', [organizationId]);
  return (result.rowCount ?? 0) > 0;
}
