import type { PoolClient } from 'pg';
import type {
  AgentDelegation,
  AgentDelegationListQuery,
  CreateAgentDelegationInput,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, notFound } from '../../lib/errors.js';

interface DelegationRow {
  id: string;
  delegatingAgentId: string;
  delegatingAgentName: string;
  targetAgentId: string;
  targetAgentName: string;
  createdAt: Date;
}

const DELEGATION_SELECT = `
  SELECT d.id, d.delegating_agent_id AS "delegatingAgentId",
         a.name AS "delegatingAgentName",
         d.target_agent_id AS "targetAgentId",
         t.name AS "targetAgentName",
         d.created_at AS "createdAt"
  FROM agent_delegations d
  JOIN agents a ON a.id = d.delegating_agent_id AND a.organization_id = d.organization_id
  JOIN agents t ON t.id = d.target_agent_id AND t.organization_id = d.organization_id
`;

function mapDelegation(row: DelegationRow): AgentDelegation {
  return {
    id: row.id,
    delegatingAgentId: row.delegatingAgentId,
    delegatingAgentName: row.delegatingAgentName,
    targetAgentId: row.targetAgentId,
    targetAgentName: row.targetAgentName,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listAgentDelegations(
  auth: AuthContext,
  input: AgentDelegationListQuery,
): Promise<AgentDelegation[]> {
  const filters: string[] = ['d.organization_id = $1'];
  const values: unknown[] = [auth.organizationId];
  let parameter = 2;

  if (input.delegatingAgentId !== undefined) {
    filters.push(`d.delegating_agent_id = $${parameter}`);
    values.push(input.delegatingAgentId);
    parameter += 1;
  }
  if (input.targetAgentId !== undefined) {
    filters.push(`d.target_agent_id = $${parameter}`);
    values.push(input.targetAgentId);
    parameter += 1;
  }

  const result = await query<DelegationRow>(
    `${DELEGATION_SELECT} WHERE ${filters.join(' AND ')}
     ORDER BY d.created_at DESC`,
    values,
  );
  return result.rows.map(mapDelegation);
}

async function findDelegationById(
  client: PoolClient,
  organizationId: string,
  delegationId: string,
): Promise<DelegationRow | null> {
  const result = await client.query<DelegationRow>(
    `${DELEGATION_SELECT} WHERE d.organization_id = $1 AND d.id = $2`,
    [organizationId, delegationId],
  );
  return result.rows[0] ?? null;
}

export async function createAgentDelegation(
  auth: AuthContext,
  input: CreateAgentDelegationInput,
  meta: { ip?: string; requestId?: string },
): Promise<AgentDelegation> {
  return withTransaction(async (client) => {
    const targetAgent = await client.query<{ id: string }>(
      'SELECT id FROM agents WHERE organization_id = $1 AND id = $2',
      [auth.organizationId, input.targetAgentId],
    );
    if (!targetAgent.rows[0]) throw notFound('Target agent not found.');

    const myAgent = await client.query<{ id: string }>(
      'SELECT id FROM agents WHERE organization_id = $1 AND created_by = $2 AND id <> $3 LIMIT 1',
      [auth.organizationId, auth.userId, input.targetAgentId],
    );
    if (!myAgent.rows[0]) {
      throw notFound('No agent owned by the current user to delegate from.');
    }

    const existing = await client.query<{ id: string }>(
      'SELECT id FROM agent_delegations WHERE organization_id = $1 AND delegating_agent_id = $2 AND target_agent_id = $3',
      [auth.organizationId, myAgent.rows[0].id, input.targetAgentId],
    );
    if (existing.rows[0]) {
      throw conflict('This delegation already exists.');
    }

    const created = await client.query<{ id: string }>(
      `INSERT INTO agent_delegations
         (organization_id, delegating_agent_id, target_agent_id)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [auth.organizationId, myAgent.rows[0].id, input.targetAgentId],
    );

    const delegation = await findDelegationById(
      client,
      auth.organizationId,
      created.rows[0]!.id,
    );
    if (!delegation) throw notFound('Delegation not found after creation.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'agent.delegation.created',
      resourceType: 'agent_delegation',
      resourceId: delegation.id,
      metadata: { targetAgentId: input.targetAgentId },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    return mapDelegation(delegation);
  });
}

export async function getAgentDelegation(
  auth: AuthContext,
  delegationId: string,
): Promise<AgentDelegation> {
  const result = await query<DelegationRow>(
    `${DELEGATION_SELECT} WHERE d.organization_id = $1 AND d.id = $2`,
    [auth.organizationId, delegationId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Delegation not found.');
  return mapDelegation(row);
}

export async function deleteAgentDelegation(
  auth: AuthContext,
  delegationId: string,
  meta: { ip?: string; requestId?: string },
): Promise<void> {
  await withTransaction(async (client) => {
    const result = await client.query<{ delegatingAgentId: string; targetAgentId: string }>(
      `DELETE FROM agent_delegations
       WHERE organization_id = $1 AND id = $2
       RETURNING delegating_agent_id AS "delegatingAgentId",
                target_agent_id AS "targetAgentId"`,
      [auth.organizationId, delegationId],
    );
    if (!result.rows[0]) throw notFound('Delegation not found.');

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'agent.delegation.deleted',
      resourceType: 'agent_delegation',
      resourceId: delegationId,
      metadata: {
        delegatingAgentId: result.rows[0].delegatingAgentId,
        targetAgentId: result.rows[0].targetAgentId,
      },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });
  });
}
