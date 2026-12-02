'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  GitBranch,
  History,
  Play,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Terminal,
  TriangleAlert,
} from 'lucide-react';
import type { AgentRunDetail, AgentStatus, PromptVersion } from '@agentsphere/contracts';
import {
  createPromptVersion,
  getAgent,
  isApiError,
  listPromptVersions,
  startAgentRun,
  updateAgent,
} from '@/lib/api';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton, SuccessAlert } from '@/components/ui/feedback';
import { FieldError, FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { formatDate, formatRelative } from '@/lib/utils';

const promptFormSchema = z.object({
  content: z.string().trim().min(1, 'Prompt content is required').max(50_000),
  changeNote: z.string().trim().max(500).optional(),
});

type PromptFormValues = z.infer<typeof promptFormSchema>;

export default function AgentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<PromptVersion | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [runMessage, setRunMessage] = useState('Summarize the latest customer request.');
  const [runResult, setRunResult] = useState<AgentRunDetail | null>(null);

  const agentQuery = useQuery({
    queryKey: ['agent', id],
    queryFn: ({ signal }) => getAgent(id, signal),
    enabled: Boolean(id),
  });
  const promptsQuery = useQuery({
    queryKey: ['agent', id, 'prompts'],
    queryFn: ({ signal }) => listPromptVersions(id, signal),
    enabled: Boolean(id),
  });

  const agent = agentQuery.data;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PromptFormValues>({
    resolver: zodResolver(promptFormSchema),
    defaultValues: { content: '', changeNote: '' },
  });

  useEffect(() => {
    if (agent?.currentPrompt) {
      reset({ content: agent.currentPrompt.content, changeNote: '' });
    }
  }, [agent?.currentPrompt, reset]);

  const statusMutation = useMutation({
    mutationFn: (status: AgentStatus) => {
      if (!agent) throw new Error('Agent is not loaded');
      return updateAgent(id, { status, version: agent.version });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['agent', id], updated);
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setNotice(`Agent status changed to ${updated.status}.`);
    },
  });

  const promptMutation = useMutation({
    mutationFn: (values: PromptFormValues) =>
      createPromptVersion(id, {
        content: values.content,
        variables: {},
        ...(values.changeNote ? { changeNote: values.changeNote } : {}),
      }),
    onSuccess: (prompt) => {
      void queryClient.invalidateQueries({ queryKey: ['agent', id] });
      void queryClient.invalidateQueries({ queryKey: ['agent', id, 'prompts'] });
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setPreview(null);
      setNotice(`Prompt version ${prompt.version} was saved.`);
    },
  });

  const runMutation = useMutation({
    mutationFn: (message: string) => startAgentRun(id, { message, variables: {} }),
    onSuccess: (detail) => {
      setRunResult(detail);
      setNotice(null);
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
      void queryClient.invalidateQueries({ queryKey: ['usage'] });
    },
  });

  if (agentQuery.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (agentQuery.isError || !agent) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <ErrorAlert
          message={
            isApiError(agentQuery.error)
              ? agentQuery.error.message
              : 'The agent could not be loaded.'
          }
        />
        <Button className="mt-4" onClick={() => router.push('/app/agents')} variant="secondary">
          Go back
        </Button>
      </div>
    );
  }

  const promptHistory = promptsQuery.data ?? [];

  return (
    <div className="animate-fade-up">
      <Link
        className="mb-5 inline-flex items-center gap-1.5 text-xs text-[#7185a5] transition-colors hover:text-mint"
        href="/app/agents"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to agents
      </Link>

      <PageHeader
        eyebrow={agent.slug}
        title={agent.name}
        description={agent.description || 'No description has been added yet.'}
        actions={
          <>
            {agent.status !== 'active' ? (
              <Button
                loading={statusMutation.isPending}
                onClick={() => statusMutation.mutate('active')}
                size="sm"
              >
                <Play className="h-3.5 w-3.5" /> Activate
              </Button>
            ) : (
              <Button
                loading={statusMutation.isPending}
                onClick={() => statusMutation.mutate('draft')}
                size="sm"
                variant="secondary"
              >
                <Settings2 className="h-3.5 w-3.5" /> Move to draft
              </Button>
            )}
          </>
        }
      />

      {notice ? (
        <div className="mb-5">
          <SuccessAlert message={notice} />
        </div>
      ) : null}

      {statusMutation.isError ? (
        <div className="mb-5">
          <ErrorAlert
            message={
              isApiError(statusMutation.error)
                ? `${statusMutation.error.message}${
                    statusMutation.error.code === 'VERSION_CONFLICT'
                      ? ' The page will reload with the latest version.'
                      : ''
                  }`
                : 'Could not update the agent status.'
            }
          />
        </div>
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Status</p>
          <div className="mt-1.5">
            <StatusBadge status={agent.status} />
          </div>
        </div>
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Model</p>
          <p className="mt-1.5 font-mono text-sm text-ink">{agent.model}</p>
        </div>
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Current prompt</p>
          <p className="mt-1.5 text-sm text-ink">v{agent.currentPrompt?.version ?? 1}</p>
        </div>
        <div className="panel rounded-lg px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">Config version</p>
          <p className="mt-1.5 font-mono text-sm text-ink">#{agent.version}</p>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-mint" /> System prompt
                </CardTitle>
                <p className="mt-1 text-xs text-muted">
                  Saving creates a new immutable version; the previous version stays available.
                </p>
              </div>
              <Badge tone="info">Next: v{(agent.currentPrompt?.version ?? 0) + 1}</Badge>
            </CardHeader>
            <CardContent>
              {promptMutation.isError ? (
                <div className="mb-4">
                  <ErrorAlert
                    message={
                      isApiError(promptMutation.error)
                        ? promptMutation.error.message
                        : 'Could not save the prompt.'
                    }
                  />
                </div>
              ) : null}

              <form
                onSubmit={handleSubmit((values) => {
                  setNotice(null);
                  promptMutation.mutate(values);
                })}
                noValidate
              >
                {preview ? (
                  <div className="mb-4 flex items-center justify-between rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2.5">
                    <p className="text-xs text-amber-200">
                      Previewing version {preview.version}. The editor still contains your draft.
                    </p>
                    <button
                      className="text-xs font-medium text-amber-200 hover:text-amber-100"
                      onClick={() => setPreview(null)}
                      type="button"
                    >
                      Dismiss
                    </button>
                  </div>
                ) : null}

                <Label htmlFor="prompt-content">Prompt content</Label>
                <Textarea
                  className="mt-2 min-h-72"
                  id="prompt-content"
                  placeholder="You are a helpful assistant for {{company}}..."
                  {...register('content')}
                />
                <FieldHint>
                  Variables use {'{{name}}'} syntax. Prompt content is stored verbatim per version.
                </FieldHint>
                <FieldError message={errors.content?.message} />

                <div className="mt-5">
                  <Label htmlFor="change-note">Change note</Label>
                  <Input
                    className="mt-2"
                    id="change-note"
                    placeholder="Why is this version changing?"
                    {...register('changeNote')}
                  />
                  <FieldError message={errors.changeNote?.message} />
                </div>

                <div className="mt-5 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-line pt-5 sm:flex-row sm:items-center">
                  <p className="text-[11px] text-[#667b9c]">
                    Last updated {formatRelative(agent.updatedAt)}
                  </p>
                  <Button loading={promptMutation.isPending} type="submit">
                    <Save className="h-4 w-4" /> Save as new version
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-mint" /> Test console
              </CardTitle>
              <p className="mt-1 text-xs text-muted">
                Executes a real backend run with trace events and usage accounting. Provider output
                is clearly marked as simulated in this release.
              </p>
            </CardHeader>
            <CardContent>
              {runMutation.isError ? (
                <div className="mb-4">
                  <ErrorAlert
                    message={
                      isApiError(runMutation.error)
                        ? runMutation.error.message
                        : 'The run could not be started.'
                    }
                  />
                </div>
              ) : null}
              <form
                className="flex flex-col gap-3 sm:flex-row sm:items-end"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (runMessage.trim().length > 0) runMutation.mutate(runMessage.trim());
                }}
              >
                <div className="flex-1">
                  <Label htmlFor="run-message">Message</Label>
                  <Input
                    className="mt-2"
                    id="run-message"
                    onChange={(event) => setRunMessage(event.target.value)}
                    placeholder="Ask the agent something..."
                    value={runMessage}
                  />
                </div>
                <Button
                  disabled={runMessage.trim().length === 0}
                  loading={runMutation.isPending}
                  type="submit"
                >
                  <Send className="h-4 w-4" /> Run agent
                </Button>
              </form>

              {runResult ? (
                <div className="mt-5 rounded-lg border border-line bg-[#070d16] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="success">succeeded</Badge>
                      <span className="font-mono text-[10px] text-[#5f7394]">
                        {runResult.run.usageInputTokens + runResult.run.usageOutputTokens} tokens
                      </span>
                    </div>
                    <Link
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-mint hover:text-[#8ff5e6]"
                      href={`/app/traces?run=${runResult.run.id}`}
                    >
                      Open trace <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-[#c2cddd]">
                    {runResult.run.output?.text}
                  </p>
                  {runResult.run.output?.citations?.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {runResult.run.output.citations.map((citation) => (
                        <Badge key={citation}>{citation}</Badge>
                      ))}
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-3 border-t border-line pt-3 text-[10px] uppercase tracking-wide text-[#5f7394]">
                    {runResult.traces.map((trace) => (
                      <span key={trace.id}>{trace.eventType}</span>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {preview ? (
            <Card>
              <CardHeader className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <History className="h-4 w-4 text-mint" /> Version {preview.version} preview
                </CardTitle>
                <button
                  className="text-xs font-medium text-mint hover:text-[#8ff5e6]"
                  onClick={() => reset({ content: preview.content, changeNote: '' })}
                  type="button"
                >
                  Load into editor
                </button>
              </CardHeader>
              <CardContent>
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6 text-[#a9b8d0]">
                  {preview.content}
                </pre>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-mint" /> Prompt history
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {promptsQuery.isPending ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : promptHistory.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted">No prompt versions yet.</p>
              ) : (
                <div className="max-h-[28rem] divide-y divide-line overflow-y-auto">
                  {promptHistory.map((prompt) => {
                    const isCurrent = prompt.id === agent.currentPrompt?.id;
                    return (
                      <button
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.025]"
                        key={prompt.id}
                        onClick={() => setPreview(prompt)}
                        type="button"
                      >
                        <div
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-md border text-[10px] ${
                            isCurrent
                              ? 'border-mint/30 bg-mint/10 text-mint'
                              : 'border-[#243651] bg-[#111b2b] text-[#667b9c]'
                          }`}
                        >
                          v{prompt.version}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-ink">
                            {prompt.changeNote || 'Prompt version'}
                          </p>
                          <p className="mt-0.5 text-[10px] text-[#5f7394]">
                            {formatDate(prompt.createdAt)}
                          </p>
                        </div>
                        {isCurrent ? <Check className="h-3.5 w-3.5 text-mint" /> : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-mint" /> Runtime policy
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Temperature</span>
                <span className="font-mono text-ink">{agent.temperature.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Max output tokens</span>
                <span className="font-mono text-ink">{agent.maxOutputTokens.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Provider</span>
                <span className="text-ink">
                  {agent.providerId ? 'Configured' : 'Platform default'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Created</span>
                <span className="text-ink">{formatDate(agent.createdAt)}</span>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-start gap-3 rounded-lg border border-line bg-[#0a111d] px-4 py-3">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <p className="text-[11px] leading-5 text-[#7185a5]">
              Tool permissions and provider credentials are intentionally not configurable in this
              foundation slice. They will be added with audit controls in a later assessment.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
