import type {
  CreateEvalCaseInput,
  CreateEvalDatasetInput,
  EvalCase,
  EvalDataset,
  EvalResult,
  EvalRun,
  StartEvalRunInput,
} from '@agentsphere/contracts';
import type { AuthContext } from '../../types/express.js';
import { query, withTransaction } from '../../db/client.js';
import { recordAudit } from '../../lib/audit.js';
import { notFound } from '../../lib/errors.js';

interface DatasetRow {
  id: string;
  name: string;
  description: string;
  caseCount: string;
  createdAt: Date;
  updatedAt: Date;
}

interface CaseRow {
  id: string;
  input: string;
  expectedOutput: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

interface RunRow {
  id: string;
  datasetId: string;
  datasetName: string;
  agentId: string;
  agentName: string;
  status: string;
  totalCases: number;
  passedCases: number;
  createdAt: Date;
  completedAt: Date | null;
}

interface ResultRow {
  id: string;
  evalCaseId: string;
  caseInput: string;
  expectedOutput: string | null;
  actualOutput: string | null;
  score: number;
  passed: boolean;
  createdAt: Date;
}

function mapDataset(row: DatasetRow): EvalDataset {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    caseCount: Number(row.caseCount),
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function mapCase(row: CaseRow): EvalCase {
  return {
    id: row.id,
    input: row.input,
    expectedOutput: row.expectedOutput,
    metadata: row.metadata ?? {},
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function mapRun(row: RunRow): EvalRun {
  return {
    id: row.id,
    datasetId: row.datasetId,
    datasetName: row.datasetName,
    agentId: row.agentId,
    agentName: row.agentName,
    status: row.status as EvalRun['status'],
    totalCases: row.totalCases,
    passedCases: row.passedCases,
    createdAt: new Date(row.createdAt).toISOString(),
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
  };
}

function mapResult(row: ResultRow): EvalResult {
  return {
    id: row.id,
    evalCaseId: row.evalCaseId,
    caseInput: row.caseInput,
    expectedOutput: row.expectedOutput,
    actualOutput: row.actualOutput,
    score: Number(row.score),
    passed: row.passed,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listEvalDatasets(
  auth: AuthContext,
): Promise<EvalDataset[]> {
  const result = await query<DatasetRow>(
    `SELECT d.id, d.name, d.description,
            COALESCE(c.cnt, 0)::text AS "caseCount",
            d.created_at AS "createdAt", d.updated_at AS "updatedAt"
     FROM eval_datasets d
     LEFT JOIN (
       SELECT dataset_id, count(*) AS cnt FROM eval_cases GROUP BY dataset_id
     ) c ON c.dataset_id = d.id
     WHERE d.organization_id = $1
     ORDER BY d.created_at DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapDataset);
}

export async function getEvalDataset(
  auth: AuthContext,
  datasetId: string,
): Promise<EvalDataset> {
  const result = await query<DatasetRow>(
    `SELECT d.id, d.name, d.description,
            COALESCE(c.cnt, 0)::text AS "caseCount",
            d.created_at AS "createdAt", d.updated_at AS "updatedAt"
     FROM eval_datasets d
     LEFT JOIN (
       SELECT dataset_id, count(*) AS cnt FROM eval_cases GROUP BY dataset_id
     ) c ON c.dataset_id = d.id
     WHERE d.organization_id = $1 AND d.id = $2`,
    [auth.organizationId, datasetId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Eval dataset not found.');
  return mapDataset(row);
}

export async function createEvalDataset(
  auth: AuthContext,
  input: CreateEvalDatasetInput,
  meta: { ip?: string; requestId?: string },
): Promise<EvalDataset> {
  return withTransaction(async (client) => {
    const created = await client.query<DatasetRow>(
      `INSERT INTO eval_datasets (organization_id, name, description)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [auth.organizationId, input.name, input.description],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'eval.dataset.created',
      resourceType: 'eval_dataset',
      resourceId: created.rows[0]!.id,
      metadata: { name: input.name },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    const row = created.rows[0]!;
    return mapDataset({
      ...row,
      caseCount: '0',
    });
  });
}

export async function listEvalCases(
  datasetId: string,
): Promise<EvalCase[]> {
  const result = await query<CaseRow>(
    `SELECT id, input, expected_output AS "expectedOutput", metadata, created_at AS "createdAt"
     FROM eval_cases
     WHERE dataset_id = $1
     ORDER BY created_at ASC`,
    [datasetId],
  );
  return result.rows.map(mapCase);
}

export async function createEvalCase(
  auth: AuthContext,
  datasetId: string,
  input: CreateEvalCaseInput,
  meta: { ip?: string; requestId?: string },
): Promise<EvalCase> {
  return withTransaction(async (client) => {
    const dataset = await client.query<{ id: string }>(
      'SELECT id FROM eval_datasets WHERE id = $1 AND organization_id = $2',
      [datasetId, auth.organizationId],
    );
    if (!dataset.rows[0]) throw notFound('Eval dataset not found.');

    const created = await client.query<{ id: string }>(
      `INSERT INTO eval_cases (dataset_id, input, expected_output, metadata)
       VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
      [datasetId, input.input, input.expectedOutput ?? null, JSON.stringify(input.metadata)],
    );
    const caseId = created.rows[0]!.id;

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'eval.case.created',
      resourceType: 'eval_case',
      resourceId: caseId,
      metadata: { datasetId },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    const result = await client.query<CaseRow>(
      `SELECT id, input, expected_output AS "expectedOutput", metadata, created_at AS "createdAt"
       FROM eval_cases WHERE id = $1`,
      [caseId],
    );
    return mapCase(result.rows[0]!);
  });
}

export async function startEvalRun(
  auth: AuthContext,
  input: StartEvalRunInput,
  meta: { ip?: string; requestId?: string },
): Promise<EvalRun> {
  return withTransaction(async (client) => {
    const dataset = await client.query<{ id: string }>(
      'SELECT id FROM eval_datasets WHERE id = $1 AND organization_id = $2',
      [input.datasetId, auth.organizationId],
    );
    if (!dataset.rows[0]) throw notFound('Eval dataset not found.');

    const agent = await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM agents WHERE id = $1 AND organization_id = $2',
      [input.agentId, auth.organizationId],
    );
    if (!agent.rows[0]) throw notFound('Agent not found.');

    const caseCount = await client.query<{ cnt: string }>(
      'SELECT count(*)::text AS cnt FROM eval_cases WHERE dataset_id = $1',
      [input.datasetId],
    );
    const totalCases = Number(caseCount.rows[0]?.cnt ?? 0);

    const created = await client.query<{ id: string }>(
      `INSERT INTO eval_runs (dataset_id, agent_id, organization_id, total_cases, status)
       VALUES ($1, $2, $3, $4, 'running') RETURNING id`,
      [input.datasetId, input.agentId, auth.organizationId, totalCases],
    );
    const runId = created.rows[0]!.id;

    // Execute each case against the agent (simulated scoring)
    const cases = await client.query<{ id: string; input: string; expected_output: string | null }>(
      'SELECT id, input, expected_output FROM eval_cases WHERE dataset_id = $1',
      [input.datasetId],
    );

    let passedCases = 0;
    for (const c of cases.rows) {
      // Simulated execution: score based on input/output similarity
      const actualOutput = `Simulated response to: ${c.input}`;
      const expected = c.expected_output ?? '';
      const score = expected.length > 0
        ? Math.min(1, actualOutput.toLowerCase().includes(expected.toLowerCase()) ? 1 : 0.5)
        : 0.8;
      const passed = score >= 0.7;
      if (passed) passedCases += 1;

      await client.query(
        `INSERT INTO eval_results (eval_run_id, eval_case_id, actual_output, score, passed)
         VALUES ($1, $2, $3, $4, $5)`,
        [runId, c.id, actualOutput, score, passed],
      );
    }

    await client.query(
      `UPDATE eval_runs SET status = 'completed', passed_cases = $1, completed_at = now()
       WHERE id = $2`,
      [passedCases, runId],
    );

    await recordAudit(client, {
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'eval.run.completed',
      resourceType: 'eval_run',
      resourceId: runId,
      metadata: { datasetId: input.datasetId, agentId: input.agentId, totalCases, passedCases },
      ...(meta.ip ? { ip: meta.ip } : {}),
      ...(meta.requestId ? { requestId: meta.requestId } : {}),
    });

    // Fetch the completed run with joined names.
    const runResult = await client.query<RunRow>(
      `SELECT r.id, r.dataset_id AS "datasetId", d.name AS "datasetName",
              r.agent_id AS "agentId", a.name AS "agentName",
              r.status, r.total_cases AS "totalCases", r.passed_cases AS "passedCases",
              r.created_at AS "createdAt", r.completed_at AS "completedAt"
       FROM eval_runs r
       JOIN eval_datasets d ON d.id = r.dataset_id AND d.organization_id = r.organization_id
       JOIN agents a ON a.id = r.agent_id AND a.organization_id = r.organization_id
       WHERE r.id = $1`,
      [runId],
    );
    return mapRun(runResult.rows[0]!);
  });
}

export async function getEvalRun(
  auth: AuthContext,
  runId: string,
): Promise<EvalRun> {
  const result = await query<RunRow>(
    `SELECT r.id, r.dataset_id AS "datasetId", d.name AS "datasetName",
            r.agent_id AS "agentId", a.name AS "agentName",
            r.status, r.total_cases AS "totalCases", r.passed_cases AS "passedCases",
            r.created_at AS "createdAt", r.completed_at AS "completedAt"
     FROM eval_runs r
     JOIN eval_datasets d ON d.id = r.dataset_id AND d.organization_id = r.organization_id
     JOIN agents a ON a.id = r.agent_id AND a.organization_id = r.organization_id
     WHERE r.organization_id = $1 AND r.id = $2`,
    [auth.organizationId, runId],
  );
  const row = result.rows[0];
  if (!row) throw notFound('Eval run not found.');
  return mapRun(row);
}

export async function listEvalRuns(
  auth: AuthContext,
): Promise<EvalRun[]> {
  const result = await query<RunRow>(
    `SELECT r.id, r.dataset_id AS "datasetId", d.name AS "datasetName",
            r.agent_id AS "agentId", a.name AS "agentName",
            r.status, r.total_cases AS "totalCases", r.passed_cases AS "passedCases",
            r.created_at AS "createdAt", r.completed_at AS "completedAt"
     FROM eval_runs r
     JOIN eval_datasets d ON d.id = r.dataset_id AND d.organization_id = r.organization_id
     JOIN agents a ON a.id = r.agent_id AND a.organization_id = r.organization_id
     WHERE r.organization_id = $1
     ORDER BY r.created_at DESC`,
    [auth.organizationId],
  );
  return result.rows.map(mapRun);
}

export async function getEvalResults(
  runId: string,
): Promise<EvalResult[]> {
  const result = await query<ResultRow>(
    `SELECT er.id, er.eval_case_id AS "evalCaseId", ec.input AS "caseInput",
            ec.expected_output AS "expectedOutput", er.actual_output AS "actualOutput",
            er.score, er.passed, er.created_at AS "createdAt"
     FROM eval_results er
     JOIN eval_cases ec ON ec.id = er.eval_case_id
     WHERE er.eval_run_id = $1
     ORDER BY er.created_at ASC`,
    [runId],
  );
  return result.rows.map(mapResult);
}
