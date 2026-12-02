import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Agent, CreateAgentInput } from '@agentsphere/contracts'
import { ApiError, createAgent, createKnowledgeDocument, getAgent, getUsageSummary, isApiError, listAgents, startAgentRun } from './api'

const baseUrl = 'http://localhost:4000'

const agent = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Support Agent',
  slug: 'support-agent',
  description: 'Helps customers',
  status: 'active',
  model: 'gpt-4.1-mini',
  providerId: null,
  temperature: 0.2,
  maxOutputTokens: 1024,
  version: 1,
  currentPrompt: null,
  createdBy: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

function jsonBody(body, status = 200, ok = true) {
  return new Response(JSON.stringify(body), {
    status, statusText: ok ? 'OK' : 'Error',
    headers: { 'content-type': 'application/json', 'x-request-id': 'req-test' },
  })
}

function errorBody(status, code, message) {
  return jsonBody({ error: { code, message, requestId: 'req-test' } }, status, false)
}

describe('API client assessment 01 features', () => {
  it('lists agents', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonBody({ data: [agent], meta: { pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }))
    const result = await listAgents({ page: 1, pageSize: 10 })
    expect(result.agents).toHaveLength(1)
    expect((result.agents as any)[0].name).toBe('Support Agent')
    expect(result.pagination.total).toBe(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('creates an agent', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonBody({ data: agent }, 201, true))
    const input = { name: 'Support Agent', description: '', systemPrompt: 'You are helpful for {{company}}.', status: 'draft', model: 'gpt-4.1-mini' }
    const created = await createAgent(input)
    expect(created.name).toBe('Support Agent')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('gets an agent by id', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonBody({ data: agent }))
    const result = await getAgent(agent.id)
    expect(result.name).toBe('Support Agent')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns 404 for missing agent', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(errorBody(404, 'NOT_FOUND', 'Agent not found.'))
    await expect(getAgent('00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
  })

  it('returns 403 for unauthorized', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(errorBody(403, 'FORBIDDEN', 'Insufficient role.'))
    await expect(createKnowledgeDocument({ title: 'x', content: 'short', mimeType: 'text/plain' })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
  })

  it('fails with ApiError on 500', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(errorBody(500, 'INTERNAL_ERROR', 'Something broke.'))
    await expect(getUsageSummary()).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR', message: 'Something broke.' })
  })

  it('starts an agent run', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonBody({ data: { run: { id: 'r1', agentId: agent.id, status: 'succeeded', output: { text: 'hi', simulated: true } }, traces: [], providerCalls: [] } }, 201, true))
    const result = await startAgentRun(agent.id, { message: 'Hello', variables: {} })
    expect(result.run.status).toBe('succeeded')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('fetches usage summary', async () => {
    const fetch = vi.mocked(globalThis.fetch)
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonBody({ data: { periodStart: '2026-01-01', periodEnd: '2026-02-01', totals: { inputTokens: 100, outputTokens: 50, agentRuns: 3, costMicros: 250 }, limits: [], daily: [] } }))
    const summary = await getUsageSummary()
    expect(summary.totals.agentRuns).toBe(3)
    expect(summary.totals.costMicros).toBe(250)
  })
})
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
