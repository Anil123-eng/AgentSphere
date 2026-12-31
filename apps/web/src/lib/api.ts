import type {
  Agent,
  AgentListQuery,
  AgentRun,
  AgentRunDetail,
  AgentRunListQuery,
  ApiErrorBody,
  ApiSuccess,
  CreateAgentInput,
  CreateKnowledgeDocumentInput,
  CreatePromptVersionInput,
  CreateToolInput,
  CreateWorkflowInput,
  KnowledgeDocument,
  KnowledgeDocumentDetail,
  Member,
  Organization,
  PageMeta,
  PlatformOrganization,
  PromptVersion,
  SessionPayload,
  StartAgentRunInput,
  StartWorkflowRunInput,
  Tool,
  UpdateAgentInput,
  UpdateToolInput,
  UpdateWorkflowInput,
  UsageSummary,
  Workflow,
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowRunListQuery,
} from '@agentsphere/contracts';

// Always call the API through the web app's own origin. next.config.ts proxies
// these paths to the Express API, keeping session cookies first-party.
export const API_URL = '';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string;

  constructor(status: number, body: ApiErrorBody) {
    super(body.error.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.error.code;
    this.details = body.error.details;
    this.requestId = body.error.requestId;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_URL}/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { accept: 'application/json' },
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

interface RequestOptions {
  retryAuth?: boolean;
  signal?: AbortSignal | undefined;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<T> {
  const { retryAuth = true, signal } = options;
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    ...(signal ? { signal } : {}),
    headers: {
      accept: 'application/json',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });

  if (response.status === 401 && retryAuth) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return request<T>(path, init, { ...options, retryAuth: false });
    }
  }

  if (!response.ok) {
    let body: ApiErrorBody;
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = {
        error: {
          code: 'NETWORK_ERROR',
          message: 'The API returned an unreadable response.',
          requestId: response.headers.get('x-request-id') ?? 'unknown',
        },
      };
    }
    throw new ApiError(response.status, body);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export async function getSession(signal?: AbortSignal): Promise<SessionPayload> {
  const body = await request<ApiSuccess<SessionPayload>>('/v1/auth/me', {}, { signal });
  return body.data;
}

export async function login(input: {
  email: string;
  password: string;
  organizationSlug?: string;
}): Promise<SessionPayload> {
  const body = await request<ApiSuccess<SessionPayload>>(
    '/v1/auth/login',
    { method: 'POST', body: jsonBody(input) },
    { retryAuth: false },
  );
  return body.data;
}

export async function register(input: {
  email: string;
  password: string;
  displayName: string;
  organizationName: string;
  organizationSlug: string;
}): Promise<SessionPayload> {
  const body = await request<ApiSuccess<SessionPayload>>(
    '/v1/auth/register',
    { method: 'POST', body: jsonBody(input) },
    { retryAuth: false },
  );
  return body.data;
}

export async function logout(): Promise<void> {
  await request<void>('/v1/auth/logout', { method: 'POST' }, { retryAuth: false });
}

export async function switchOrganization(organizationId: string): Promise<SessionPayload> {
  const body = await request<ApiSuccess<SessionPayload>>('/v1/auth/switch-organization', {
    method: 'POST',
    body: jsonBody({ organizationId }),
  });
  return body.data;
}

export async function getOrganization(signal?: AbortSignal): Promise<Organization> {
  const body = await request<ApiSuccess<Organization>>('/v1/organizations/current', {}, { signal });
  return body.data;
}

export async function updateOrganization(name: string): Promise<Organization> {
  const body = await request<ApiSuccess<Organization>>('/v1/organizations/current', {
    method: 'PATCH',
    body: jsonBody({ name }),
  });
  return body.data;
}

export async function getMembers(signal?: AbortSignal): Promise<Member[]> {
  const body = await request<ApiSuccess<Member[]>>(
    '/v1/organizations/current/members',
    {},
    { signal },
  );
  return body.data;
}

export async function listAgents(
  params: Partial<AgentListQuery> = {},
  signal?: AbortSignal,
): Promise<{ agents: Agent[]; pagination: PageMeta }> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  if (params.status) search.set('status', params.status);
  if (params.q) search.set('q', params.q);

  const body = await request<ApiSuccess<Agent[]>>(
    `/v1/agents?${search.toString()}`,
    {},
    { signal },
  );
  return {
    agents: body.data,
    pagination: body.meta?.pagination ?? {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      total: body.data.length,
      totalPages: 1,
    },
  };
}

export async function getAgent(id: string, signal?: AbortSignal): Promise<Agent> {
  const body = await request<ApiSuccess<Agent>>(`/v1/agents/${id}`, {}, { signal });
  return body.data;
}

export async function createAgent(input: CreateAgentInput): Promise<Agent> {
  const body = await request<ApiSuccess<Agent>>('/v1/agents', {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function updateAgent(id: string, input: UpdateAgentInput): Promise<Agent> {
  const body = await request<ApiSuccess<Agent>>(`/v1/agents/${id}`, {
    method: 'PATCH',
    body: jsonBody(input),
  });
  return body.data;
}

export async function listPromptVersions(
  agentId: string,
  signal?: AbortSignal,
): Promise<PromptVersion[]> {
  const body = await request<ApiSuccess<PromptVersion[]>>(
    `/v1/agents/${agentId}/prompts`,
    {},
    { signal },
  );
  return body.data;
}

export async function createPromptVersion(
  agentId: string,
  input: CreatePromptVersionInput,
): Promise<PromptVersion> {
  const body = await request<ApiSuccess<PromptVersion>>(`/v1/agents/${agentId}/prompts`, {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function listPlatformOrganizations(
  signal?: AbortSignal,
): Promise<PlatformOrganization[]> {
  const body = await request<ApiSuccess<PlatformOrganization[]>>(
    '/v1/platform/organizations',
    {},
    { signal },
  );
  return body.data;
}

// ---------------------------------------------------------------------------
// Assessment 01: tools, knowledge, workflows, runs and usage
// ---------------------------------------------------------------------------

function pageQuery(params: { page?: number; pageSize?: number }): string {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  return search.toString();
}

export async function listTools(signal?: AbortSignal): Promise<Tool[]> {
  const body = await request<ApiSuccess<Tool[]>>('/v1/tools', {}, { signal });
  return body.data;
}

export async function createTool(input: CreateToolInput): Promise<Tool> {
  const body = await request<ApiSuccess<Tool>>('/v1/tools', {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function updateTool(id: string, input: UpdateToolInput): Promise<Tool> {
  const body = await request<ApiSuccess<Tool>>(`/v1/tools/${id}`, {
    method: 'PATCH',
    body: jsonBody(input),
  });
  return body.data;
}

export async function listKnowledgeDocuments(signal?: AbortSignal): Promise<KnowledgeDocument[]> {
  const body = await request<ApiSuccess<KnowledgeDocument[]>>(
    '/v1/knowledge/documents',
    {},
    { signal },
  );
  return body.data;
}

export async function getKnowledgeDocument(
  id: string,
  signal?: AbortSignal,
): Promise<KnowledgeDocumentDetail> {
  const body = await request<ApiSuccess<KnowledgeDocumentDetail>>(
    `/v1/knowledge/documents/${id}`,
    {},
    { signal },
  );
  return body.data;
}

export async function createKnowledgeDocument(
  input: CreateKnowledgeDocumentInput,
): Promise<KnowledgeDocumentDetail> {
  const body = await request<ApiSuccess<KnowledgeDocumentDetail>>('/v1/knowledge/documents', {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function deleteKnowledgeDocument(id: string): Promise<void> {
  await request<void>(`/v1/knowledge/documents/${id}`, { method: 'DELETE' });
}

export async function listWorkflows(signal?: AbortSignal): Promise<Workflow[]> {
  const body = await request<ApiSuccess<Workflow[]>>('/v1/workflows', {}, { signal });
  return body.data;
}

export async function getWorkflow(id: string, signal?: AbortSignal): Promise<Workflow> {
  const body = await request<ApiSuccess<Workflow>>(`/v1/workflows/${id}`, {}, { signal });
  return body.data;
}

export async function createWorkflow(input: CreateWorkflowInput): Promise<Workflow> {
  const body = await request<ApiSuccess<Workflow>>('/v1/workflows', {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function updateWorkflow(id: string, input: UpdateWorkflowInput): Promise<Workflow> {
  const body = await request<ApiSuccess<Workflow>>(`/v1/workflows/${id}`, {
    method: 'PATCH',
    body: jsonBody(input),
  });
  return body.data;
}

export async function startWorkflowRun(
  id: string,
  input: StartWorkflowRunInput,
): Promise<WorkflowRunDetail> {
  const body = await request<ApiSuccess<WorkflowRunDetail>>(`/v1/workflows/${id}/runs`, {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function listWorkflowRuns(
  params: Partial<WorkflowRunListQuery> = {},
  signal?: AbortSignal,
): Promise<{ runs: WorkflowRun[]; pagination: PageMeta }> {
  const search = new URLSearchParams(pageQuery(params));
  if (params.workflowId) search.set('workflowId', params.workflowId);
  const body = await request<ApiSuccess<WorkflowRun[]>>(
    `/v1/workflow-runs?${search.toString()}`,
    {},
    { signal },
  );
  return {
    runs: body.data,
    pagination: body.meta?.pagination ?? {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      total: body.data.length,
      totalPages: 1,
    },
  };
}

export async function getWorkflowRun(id: string, signal?: AbortSignal): Promise<WorkflowRunDetail> {
  const body = await request<ApiSuccess<WorkflowRunDetail>>(
    `/v1/workflow-runs/${id}`,
    {},
    { signal },
  );
  return body.data;
}

export async function startAgentRun(
  agentId: string,
  input: StartAgentRunInput,
): Promise<AgentRunDetail> {
  const body = await request<ApiSuccess<AgentRunDetail>>(`/v1/agents/${agentId}/runs`, {
    method: 'POST',
    body: jsonBody(input),
  });
  return body.data;
}

export async function listAgentRuns(
  params: Partial<AgentRunListQuery> = {},
  signal?: AbortSignal,
): Promise<{ runs: AgentRun[]; pagination: PageMeta }> {
  const search = new URLSearchParams(pageQuery(params));
  if (params.agentId) search.set('agentId', params.agentId);
  const body = await request<ApiSuccess<AgentRun[]>>(`/v1/runs?${search.toString()}`, {}, { signal });
  return {
    runs: body.data,
    pagination: body.meta?.pagination ?? {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      total: body.data.length,
      totalPages: 1,
    },
  };
}

export async function getAgentRun(id: string, signal?: AbortSignal): Promise<AgentRunDetail> {
  const body = await request<ApiSuccess<AgentRunDetail>>(`/v1/runs/${id}`, {}, { signal });
  return body.data;
}

export async function getUsageSummary(signal?: AbortSignal): Promise<UsageSummary> {
  const body = await request<ApiSuccess<UsageSummary>>('/v1/usage/summary', {}, { signal });
  return body.data;
}

export async function forgotPassword(email: string): Promise<void> {
  await request<void>(
    '/v1/auth/forgot-password',
    { method: 'POST', body: jsonBody({ email }) },
    { retryAuth: false },
  );
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await request<void>(
    '/v1/auth/reset-password',
    { method: 'POST', body: jsonBody({ token, password }) },
    { retryAuth: false },
  );
}
