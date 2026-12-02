'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Bot,
  Braces,
  Clock,
  GitBranch,
  Server,
  Sparkles,
} from 'lucide-react';
import type { AgentRun } from '@agentsphere/contracts';
import {
  getAgentRun,
  isApiError,
  listAgentRuns,
  listWorkflowRuns,
} from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { formatDate, formatRelative } from '@/lib/utils';

function runTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'succeeded') return 'success';
  if (status === 'running' || status === 'waiting_approval') return 'warning';
  if (status === 'failed' || status === 'cancelled') return 'danger';
  return 'neutral';
}

export default function TracesPage() {
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('run');
  });

  const runsQuery = useQuery({
    queryKey: ['runs', { pageSize: 20 }],
    queryFn: ({ signal }) => listAgentRuns({ pageSize: 20 }, signal),
  });
  const workflowRunsQuery = useQuery({
    queryKey: ['workflow-runs', { pageSize: 10 }],
    queryFn: ({ signal }) => listWorkflowRuns({ pageSize: 10 }, signal),
  });

  const runs = runsQuery.data?.runs ?? [];
  const activeId = selectedId ?? runs[0]?.id ?? null;
  const detailQuery = useQuery({
    queryKey: ['run', activeId],
    queryFn: ({ signal }) => getAgentRun(activeId!, signal),
    enabled: Boolean(activeId),
  });
  const detail = detailQuery.data;

  return (
    <div className="animate-fade-up">
      <PageHeader
        actions={
          <Link href="/app/agents">
            <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white/[0.02] px-3 text-xs font-medium text-ink hover:bg-white/5">
              Run an agent <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        }
        description="Every execution records ordered trace events, provider calls, token usage and cost attribution so runs remain explainable."
        eyebrow="Observability"
        title="Execution traces"
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Agent runs</p>
          <p className="mt-1.5 text-xl font-semibold text-ink">
            {runsQuery.data?.pagination.total ?? 0}
          </p>
        </div>
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Workflow runs</p>
          <p className="mt-1.5 text-xl font-semibold text-ink">
            {workflowRunsQuery.data?.pagination.total ?? 0}
          </p>
        </div>
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Provider mode</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink">
            <Sparkles className="h-3.5 w-3.5 text-mint" /> Simulated
          </p>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-mint" /> Agent runs
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {runsQuery.isError ? (
                <div className="p-4">
                  <ErrorAlert message={runsQuery.error.message} />
                </div>
              ) : runsQuery.isPending ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : runs.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <p className="text-sm font-medium text-ink">No agent runs yet</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    Open an agent and use the test console to create a traced run.
                  </p>
                </div>
              ) : (
                <div className="max-h-[30rem] divide-y divide-line overflow-y-auto">
                  {runs.map((run: AgentRun) => (
                    <button
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                        activeId === run.id ? 'bg-mint/[0.04]' : 'hover:bg-white/[0.025]'
                      }`}
                      key={run.id}
                      onClick={() => setSelectedId(run.id)}
                      type="button"
                    >
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
                        <Bot className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-ink">{run.agentName}</p>
                        <p className="mt-0.5 truncate text-[10px] text-[#5f7394]">
                          {run.source === 'workflow' ? 'workflow' : 'manual'} ·{' '}
                          {formatRelative(run.createdAt)} ·{' '}
                          {run.usageInputTokens + run.usageOutputTokens} tokens
                        </p>
                      </div>
                      <Badge tone={runTone(run.status)}>{run.status}</Badge>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-mint" /> Workflow runs
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {(workflowRunsQuery.data?.runs.length ?? 0) === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted">No workflow runs yet.</p>
              ) : (
                <div className="divide-y divide-line">
                  {workflowRunsQuery.data?.runs.map((run) => (
                    <div className="flex items-center justify-between gap-2 px-4 py-3" key={run.id}>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-ink">{run.workflowName}</p>
                        <p className="mt-0.5 text-[10px] text-[#5f7394]">
                          {formatRelative(run.createdAt)}
                        </p>
                      </div>
                      <Badge tone={runTone(run.status)}>{run.status.replaceAll('_', ' ')}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Braces className="h-4 w-4 text-mint" /> Trace detail
            </CardTitle>
            <p className="mt-1 text-xs text-muted">
              {detail
                ? `${detail.run.agentName} · trace ${detail.run.traceId.slice(0, 8)}`
                : 'Select a run to inspect its events.'}
            </p>
          </CardHeader>
          <CardContent>
            {detailQuery.isError ? (
              <ErrorAlert
                message={
                  isApiError(detailQuery.error)
                    ? detailQuery.error.message
                    : 'The trace could not be loaded.'
                }
              />
            ) : detailQuery.isPending && activeId ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : !detail ? (
              <div className="grid min-h-64 place-items-center text-center">
                <div>
                  <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
                    <Activity className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-ink">No trace selected</p>
                  <p className="mt-1 max-w-xs text-xs leading-5 text-muted">
                    Run an agent or workflow to populate ordered trace events here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-lg border border-line bg-[#070d16] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={runTone(detail.run.status)}>{detail.run.status}</Badge>
                      <Badge tone="info">{detail.run.source}</Badge>
                    </div>
                    <span className="font-mono text-[10px] text-[#5f7394]">
                      {detail.run.costMicros} µUSD
                    </span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-[#c2cddd]">
                    {detail.run.output?.text ?? 'No output recorded.'}
                  </p>
                  {detail.run.output?.citations?.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {detail.run.output.citations.map((citation) => (
                        <Badge key={citation}>{citation}</Badge>
                      ))}
                    </div>
                  ) : null}
                  <div className="mt-3 grid gap-2 border-t border-line pt-3 text-[10px] text-[#5f7394] sm:grid-cols-2">
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3 w-3" /> Created {formatDate(detail.run.createdAt)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Server className="h-3 w-3" />{' '}
                      {detail.run.usageInputTokens + detail.run.usageOutputTokens} tokens
                    </span>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5f7394]">
                    Ordered events
                  </p>
                  <div className="space-y-0">
                    {detail.traces.map((trace, index) => (
                      <div className="flex gap-3" key={trace.id}>
                        <div className="flex flex-col items-center">
                          <span className="mt-1.5 h-2 w-2 rounded-full bg-mint" />
                          {index < detail.traces.length - 1 ? (
                            <span className="w-px flex-1 bg-line" />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1 pb-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-mono text-xs text-ink">{trace.eventType}</p>
                            <span className="text-[10px] text-[#5f7394]">
                              #{trace.sequence} · {formatRelative(trace.createdAt)}
                            </span>
                          </div>
                          <pre className="mt-1.5 overflow-x-auto rounded-md border border-line bg-[#070d16] p-2.5 font-mono text-[10px] leading-5 text-[#8ea0bf]">
                            {JSON.stringify(trace.payload, null, 2)}
                          </pre>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5f7394]">
                    Provider calls
                  </p>
                  {detail.providerCalls.length === 0 ? (
                    <p className="text-xs text-muted">No provider calls recorded.</p>
                  ) : (
                    <div className="space-y-2">
                      {detail.providerCalls.map((call) => (
                        <div
                          className="flex items-center justify-between rounded-lg border border-line bg-[#070d16] px-3 py-2 text-xs"
                          key={call.id}
                        >
                          <span className="font-mono text-[#a9b8d0]">
                            {call.provider}/{call.model}
                          </span>
                          <span className="flex items-center gap-3 text-[10px] text-[#5f7394]">
                            <span>{call.latencyMs ?? 0} ms</span>
                            <span>{call.inputTokens + call.outputTokens} tokens</span>
                            <Badge tone={call.status === 'succeeded' ? 'success' : 'danger'}>
                              {call.status}
                            </Badge>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
