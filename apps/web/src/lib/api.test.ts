import { describe, expect, it, vi } from 'vitest'
import type { CreateAgentInput } from '@agentsphere/contracts'
import { createAgent, createKnowledgeDocument, getAgent, getUsageSummary, listAgents, startAgentRun } from './api'

const agent = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Support Agent',
  slug: 'support-agent',
  description: 'Helps customers',
  status: 'active' as const,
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

function jsonBody(body: unknown, status = 200, ok = true) {
  return new Response(JSON.stringify(body), {
    status,
    statusText: ok ? 'OK' : 'Error',
    headers: { 'content-type': 'application/json', 'x-request-id': 'req-test' },
  })
}

function errorBody(status: number, code: string, message: string) {
  return jsonBody({ error: { code, message, requestId: 'req-test' } }, status, false)
}

describe('API client assessment 01 features', () => {
  it('lists agents', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(jsonBody({ data: [agent], meta: { pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }))
    const result = await listAgents({ page: 1, pageSize: 10 })
    expect(result.agents).toHaveLength(1)
    expect(result.agents[0]!.name).toBe('Support Agent')
    expect(result.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('creates an agent', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(jsonBody({ data: agent }, 201, true))
    const input: CreateAgentInput = {
      name: 'Support Agent',
      description: '',
      systemPrompt: 'You are helpful for {{company}}.',
      status: 'draft',
      model: 'gpt-4.1-mini',
      temperature: 0.2,
      maxOutputTokens: 1024,
    }
    const created = await createAgent(input)
    expect(created.name).toBe('Support Agent')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('gets an agent by id', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(jsonBody({ data: agent }))
    const result = await getAgent(agent.id)
    expect(result.name).toBe('Support Agent')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('returns 404 for missing agent', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(errorBody(404, 'NOT_FOUND', 'Agent not found.'))
    await expect(getAgent('00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('returns 403 for unauthorized', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(errorBody(403, 'FORBIDDEN', 'Insufficient role.'))
    await expect(createKnowledgeDocument({ title: 'x', content: 'short', mimeType: 'text/plain' })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('fails with ApiError on 500', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(errorBody(500, 'INTERNAL_ERROR', 'Something broke.'))
    await expect(getUsageSummary()).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR', message: 'Something broke.' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('starts an agent run', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(jsonBody({ data: { run: { id: 'r1', agentId: agent.id, status: 'succeeded', output: { text: 'hi', simulated: true } }, traces: [], providerCalls: [] } }, 201, true))
    const result = await startAgentRun(agent.id, { message: 'Hello', variables: {} })
    expect(result.run.status).toBe('succeeded')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })

  it('fetches usage summary', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(jsonBody({ data: { periodStart: '2026-01-01', periodEnd: '2026-02-01', totals: { inputTokens: 100, outputTokens: 50, agentRuns: 3, costMicros: 250 }, limits: [], daily: [] } }))
    const summary = await getUsageSummary()
    expect(summary.totals.agentRuns).toBe(3)
    expect(summary.totals.costMicros).toBe(250)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockRestore()
  })
})
