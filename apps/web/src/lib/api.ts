import type {
  Agent,
  AgentListQuery,
  ApiErrorBody,
  ApiSuccess,
  CreateAgentInput,
  CreatePromptVersionInput,
  Member,
  Organization,
  PageMeta,
  PlatformOrganization,
  PromptVersion,
  SessionPayload,
  UpdateAgentInput,
} from '@agentsphere/contracts';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/$/,
  '',
);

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
