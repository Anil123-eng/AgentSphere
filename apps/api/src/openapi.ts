import { config } from './config.js';

const bearerSecurity = [{ bearerAuth: [] }, { cookieAuth: [] }];

const errorResponse = {
  description: 'Error response',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
    },
  },
};

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'AgentSphere API',
    version: '0.1.0',
    description:
      'Multi-tenant API for agent configuration, prompt versioning, organization administration and platform governance.',
  },
  servers: [{ url: config.isProduction ? config.webUrl : `http://localhost:${config.port}` }],
  tags: [
    { name: 'Health' },
    { name: 'Authentication' },
    { name: 'Organizations' },
    { name: 'Agents' },
    { name: 'Approvals' },
    { name: 'API Keys' },
    { name: 'Subscriptions' },
    { name: 'Platform' },
  ],
  paths: {
    '/healthz': {
      get: {
        tags: ['Health'],
        summary: 'Liveness probe',
        responses: { '200': { description: 'Process is alive' } },
      },
    },
    '/readyz': {
      get: {
        tags: ['Health'],
        summary: 'Readiness probe',
        responses: {
          '200': { description: 'Dependencies are ready' },
          '503': { description: 'A dependency is unavailable' },
        },
      },
    },
    '/v1/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Register a user and their first organization',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: [
                  'email',
                  'password',
                  'displayName',
                  'organizationName',
                  'organizationSlug',
                ],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 12 },
                  displayName: { type: 'string' },
                  organizationName: { type: 'string' },
                  organizationSlug: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Session created; sets httpOnly access and refresh cookies',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Session' } } },
          },
          '400': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Authenticate and select an organization',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                  organizationSlug: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Session created',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Session' } } },
          },
          '401': errorResponse,
        },
      },
    },
    '/v1/auth/refresh': {
      post: {
        tags: ['Authentication'],
        summary: 'Rotate the refresh token and issue a new access token',
        responses: {
          '200': { description: 'Session refreshed' },
          '401': errorResponse,
        },
      },
    },
    '/v1/auth/logout': {
      post: {
        tags: ['Authentication'],
        summary: 'Revoke the refresh-token family and clear cookies',
        responses: { '204': { description: 'Logged out' } },
      },
    },
    '/v1/auth/me': {
      get: {
        tags: ['Authentication'],
        summary: 'Return the current user, organization and memberships',
        security: bearerSecurity,
        responses: {
          '200': {
            description: 'Current session',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Session' } } },
          },
          '401': errorResponse,
        },
      },
    },
    '/v1/auth/switch-organization': {
      post: {
        tags: ['Authentication'],
        summary: 'Switch the active organization and rotate the session',
        security: bearerSecurity,
        responses: {
          '200': { description: 'Session switched' },
          '401': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/v1/organizations/current': {
      get: {
        tags: ['Organizations'],
        summary: 'Get the active organization',
        security: bearerSecurity,
        responses: { '200': { description: 'Organization' }, '401': errorResponse },
      },
      patch: {
        tags: ['Organizations'],
        summary: 'Update the active organization (owner only)',
        security: bearerSecurity,
        responses: {
          '200': { description: 'Updated organization' },
          '403': errorResponse,
        },
      },
    },
    '/v1/organizations/current/members': {
      get: {
        tags: ['Organizations'],
        summary: 'List organization members',
        security: bearerSecurity,
        responses: { '200': { description: 'Members' }, '401': errorResponse },
      },
    },
    '/v1/agents': {
      get: {
        tags: ['Agents'],
        summary: 'List agents with pagination, status and name filtering',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', maximum: 100, default: 20 } },
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['draft', 'active', 'archived'] },
          },
          { name: 'q', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          '200': {
            description: 'Agent page',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AgentList' } } },
          },
        },
      },
      post: {
        tags: ['Agents'],
        summary: 'Create an agent and prompt version 1',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateAgent' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Created agent',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AgentEnvelope' } },
            },
          },
          '403': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/agents/{id}': {
      get: {
        tags: ['Agents'],
        summary: 'Get an agent',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'Agent',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/AgentEnvelope' } },
            },
          },
          '404': errorResponse,
        },
      },
      patch: {
        tags: ['Agents'],
        summary: 'Update an agent with optimistic concurrency',
        description: 'Supply the current version. A stale version returns 409 VERSION_CONFLICT.',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateAgent' } } },
        },
        responses: {
          '200': { description: 'Updated agent' },
          '404': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/agents/{id}/prompts': {
      get: {
        tags: ['Agents'],
        summary: 'List prompt versions newest first',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '200': { description: 'Prompt versions' }, '404': errorResponse },
      },
      post: {
        tags: ['Agents'],
        summary: 'Create the next immutable prompt version',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '201': { description: 'Created prompt version' },
          '404': errorResponse,
        },
      },
    },
    '/v1/platform/organizations': {
      get: {
        tags: ['Platform'],
        summary: 'List tenants across the platform (platform administrator only)',
        security: bearerSecurity,
        responses: {
          '200': { description: 'Organizations' },
          '403': errorResponse,
        },
      },
    },
    '/v1/subscription': {
      get: {
        tags: ['Subscriptions'],
        summary: 'Get the current plan, usage limits and available plans',
        security: bearerSecurity,
        responses: { '200': { description: 'Subscription' }, '401': errorResponse },
      },
    },
    '/v1/subscription/plan': {
      post: {
        tags: ['Subscriptions'],
        summary: 'Change the organization plan (owner only)',
        description:
          'Updates the plan and synchronises the monthly usage limits enforced by the execution service.',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['plan'],
                properties: { plan: { type: 'string', enum: ['free', 'pro', 'enterprise'] } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Updated subscription' },
          '400': errorResponse,
          '403': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/subscription/invoices': {
      get: {
        tags: ['Subscriptions'],
        summary: 'List simulated invoices',
        security: bearerSecurity,
        responses: { '200': { description: 'Invoices' }, '401': errorResponse },
      },
      post: {
        tags: ['Subscriptions'],
        summary: 'Generate an open invoice for the current period (owner only)',
        security: bearerSecurity,
        responses: {
          '201': { description: 'Generated invoice' },
          '403': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/subscription/invoices/{id}/pay': {
      post: {
        tags: ['Subscriptions'],
        summary: 'Mark an open invoice as paid (owner only)',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Paid invoice' },
          '403': errorResponse,
          '404': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/approvals': {
      get: {
        tags: ['Approvals'],
        summary: 'List approvals (optional status filter)',
        security: bearerSecurity,
        responses: { '200': { description: 'Approvals' }, '401': errorResponse },
      },
    },
    '/v1/approvals/{id}/decision': {
      post: {
        tags: ['Approvals'],
        summary: 'Approve or reject a pending approval (owner, builder)',
        description:
          'Locks the approval row, transitions the workflow run and appends an immutable event.',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['decision'],
                properties: {
                  decision: { type: 'string', enum: ['approved', 'rejected'] },
                  note: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Updated approval' },
          '400': errorResponse,
          '403': errorResponse,
          '404': errorResponse,
          '409': errorResponse,
        },
      },
    },
    '/v1/agents/{id}/tools': {
      get: {
        tags: ['Agents'],
        summary: 'Get the agent tool allowlist',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '200': { description: 'Tools' }, '404': errorResponse },
      },
      put: {
        tags: ['Agents'],
        summary: 'Replace the agent tool allowlist (owner, builder)',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '200': { description: 'Tools' }, '400': errorResponse, '403': errorResponse },
      },
    },
    '/v1/tools/{id}/secret': {
      put: {
        tags: ['Tools'],
        summary: 'Store an encrypted secret reference (owner, builder)',
        description: 'The plaintext is encrypted with AES-256-GCM and never returned.',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '204': { description: 'Stored' }, '403': errorResponse, '404': errorResponse },
      },
      delete: {
        tags: ['Tools'],
        summary: 'Remove the encrypted secret reference (owner, builder)',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '204': { description: 'Removed' }, '403': errorResponse },
      },
    },
    '/v1/api-keys': {
      get: {
        tags: ['API Keys'],
        summary: 'List scoped API keys (never returns plaintext)',
        security: bearerSecurity,
        responses: { '200': { description: 'API keys' }, '401': errorResponse },
      },
      post: {
        tags: ['API Keys'],
        summary: 'Create a scoped API key (owner only); plaintext shown once',
        security: bearerSecurity,
        responses: {
          '201': { description: 'Created key' },
          '400': errorResponse,
          '403': errorResponse,
        },
      },
    },
    '/v1/api-keys/{id}/revoke': {
      post: {
        tags: ['API Keys'],
        summary: 'Revoke an API key (owner only)',
        security: bearerSecurity,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '200': { description: 'Revoked' }, '403': errorResponse, '404': errorResponse },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'as_access' },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message', 'requestId'],
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              requestId: { type: 'string' },
              details: {},
            },
          },
        },
      },
      PromptVersion: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          version: { type: 'integer' },
          content: { type: 'string' },
          variables: { type: 'object', additionalProperties: { type: 'string' } },
          changeNote: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Agent: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          slug: { type: 'string' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'active', 'archived'] },
          model: { type: 'string' },
          providerId: { type: 'string', nullable: true },
          temperature: { type: 'number' },
          maxOutputTokens: { type: 'integer' },
          version: { type: 'integer' },
          currentPrompt: { $ref: '#/components/schemas/PromptVersion' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      AgentEnvelope: {
        type: 'object',
        properties: {
          data: { $ref: '#/components/schemas/Agent' },
          meta: { type: 'object' },
        },
      },
      AgentList: {
        type: 'object',
        properties: {
          data: { type: 'array', items: { $ref: '#/components/schemas/Agent' } },
          meta: {
            type: 'object',
            properties: {
              pagination: {
                type: 'object',
                properties: {
                  page: { type: 'integer' },
                  pageSize: { type: 'integer' },
                  total: { type: 'integer' },
                  totalPages: { type: 'integer' },
                },
              },
            },
          },
        },
      },
      CreateAgent: {
        type: 'object',
        required: ['name', 'systemPrompt'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 120 },
          slug: { type: 'string' },
          description: { type: 'string' },
          model: { type: 'string' },
          systemPrompt: { type: 'string' },
          temperature: { type: 'number', minimum: 0, maximum: 2 },
          maxOutputTokens: { type: 'integer' },
          status: { type: 'string', enum: ['draft', 'active', 'archived'] },
        },
      },
      UpdateAgent: {
        type: 'object',
        required: ['version'],
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          model: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'active', 'archived'] },
          version: { type: 'integer' },
        },
      },
      Session: {
        type: 'object',
        properties: {
          data: {
            type: 'object',
            properties: {
              user: { type: 'object' },
              organization: { type: 'object' },
              memberships: { type: 'array', items: { type: 'object' } },
            },
          },
        },
      },
    },
  },
} as const;
