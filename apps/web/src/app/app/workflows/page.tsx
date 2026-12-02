'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Workflow as WorkflowIcon,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  CreateWorkflowInput,
  Tool,
  Workflow,
  WorkflowRunDetail,
  WorkflowStatus,
  WorkflowStepInput,
  WorkflowStepType,
} from '@agentsphere/contracts';
import {
  createWorkflow,
  isApiError,
  listAgents,
  listTools,
  listWorkflowRuns,
  listWorkflows,
  startWorkflowRun,
  updateWorkflow,
} from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { formatRelative } from '@/lib/utils';

const stepIcons: Record<WorkflowStepType, typeof Bot> = {
  agent: Bot,
  tool: Wrench,
  approval: ShieldCheck,
};

const stepLabels: Record<WorkflowStepType, string> = {
  agent: 'Agent',
  tool: 'Tool',
  approval: 'Approval',
};

interface DraftStep {
  name: string;
  type: WorkflowStepType;
  agentId: string;
  toolId: string;
  title: string;
  description: string;
}

function emptyStep(type: WorkflowStepType = 'agent'): DraftStep {
  return {
    name: type === 'agent' ? 'Run agent' : type === 'tool' ? 'Call tool' : 'Request approval',
    type,
    agentId: '',
    toolId: '',
    title: 'Review workflow output',
    description: 'Check the generated result before continuing.',
  };
}

function toDraftSteps(workflow: Workflow | null): DraftStep[] {
  if (!workflow) return [emptyStep()];
  return workflow.steps.map((step) => ({
    name: step.name,
    type: step.type,
    agentId: step.config.agentId ?? '',
    toolId: step.config.toolId ?? '',
    title: step.config.title ?? 'Review workflow output',
    description: step.config.description ?? '',
  }));
}

function toStepInputs(steps: DraftStep[]): WorkflowStepInput[] {
  return steps.map((step) => {
    const config: WorkflowStepInput['config'] = {};
    if (step.type === 'agent') config.agentId = step.agentId;
    if (step.type === 'tool') config.toolId = step.toolId;
    if (step.type === 'approval') {
      config.title = step.title;
      config.description = step.description;
    }
    return { name: step.name.trim(), type: step.type, config };
  });
}

function workflowStatusTone(status: WorkflowStatus): 'success' | 'warning' | 'neutral' {
  return status === 'active' ? 'success' : status === 'draft' ? 'warning' : 'neutral';
}

function runStatusIcon(status: string) {
  if (status === 'succeeded') return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />;
  if (status === 'waiting_approval') return <Clock className="h-3.5 w-3.5 text-amber-300" />;
  if (status === 'failed' || status === 'cancelled') {
    return <XCircle className="h-3.5 w-3.5 text-red-300" />;
  }
  return <Clock className="h-3.5 w-3.5 text-[#8ea0bf]" />;
}

function WorkflowBuilder({
  workflow,
  onClose,
}: {
  workflow: Workflow | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const agentsQuery = useQuery({
    queryKey: ['agents', 'builder'],
    queryFn: ({ signal }) => listAgents({ pageSize: 100 }, signal),
  });
  const toolsQuery = useQuery({ queryKey: ['tools'], queryFn: ({ signal }) => listTools(signal) });
  const agents = agentsQuery.data?.agents ?? [];
  const tools = toolsQuery.data ?? [];

  const [name, setName] = useState(workflow?.name ?? '');
  const [description, setDescription] = useState(workflow?.description ?? '');
  const [status, setStatus] = useState<WorkflowStatus>(workflow?.status ?? 'draft');
  const [steps, setSteps] = useState<DraftStep[]>(() => toDraftSteps(workflow));
  const [localError, setLocalError] = useState<string | null>(null);

  function updateStep(index: number, patch: Partial<DraftStep>): void {
    setSteps((current) =>
      current.map((step, position) => (position === index ? { ...step, ...patch } : step)),
    );
  }

  function moveStep(index: number, direction: -1 | 1): void {
    setSteps((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      const [moved] = next.splice(index, 1);
      if (!moved) return current;
      next.splice(target, 0, moved);
      return next;
    });
  }

  const mutation = useMutation({
    mutationFn: () => {
      if (name.trim().length < 2) throw new Error('Enter a workflow name.');
      if (steps.length === 0) throw new Error('Add at least one step.');
      for (const step of steps) {
        if (step.name.trim().length < 2) throw new Error('Every step needs a name.');
        if (step.type === 'agent' && !step.agentId) {
          throw new Error(`Select an agent for "${step.name}".`);
        }
        if (step.type === 'tool' && !step.toolId) {
          throw new Error(`Select a tool for "${step.name}".`);
        }
      }
      const input: CreateWorkflowInput = {
        name: name.trim(),
        description: description.trim(),
        status,
        steps: toStepInputs(steps),
      };
      return workflow
        ? updateWorkflow(workflow.id, { ...input, version: workflow.version })
        : createWorkflow(input);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workflows'] });
      onClose();
    },
    onError: (error) => {
      setLocalError(
        isApiError(error) ? error.message : error instanceof Error ? error.message : 'Save failed.',
      );
    },
  });

  const errorMessage =
    localError ??
    (mutation.isError
      ? isApiError(mutation.error)
        ? mutation.error.message
        : 'The workflow could not be saved.'
      : null);

  return (
    <div className="space-y-5 p-6">
      {errorMessage ? <ErrorAlert message={errorMessage} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
        <div>
          <Label htmlFor="workflow-name">Workflow name</Label>
          <Input
            className="mt-2"
            id="workflow-name"
            onChange={(event) => setName(event.target.value)}
            placeholder="Support escalation"
            value={name}
          />
        </div>
        <div>
          <Label htmlFor="workflow-status">Status</Label>
          <select
            className="focus-ring mt-2 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
            id="workflow-status"
            onChange={(event) => setStatus(event.target.value as WorkflowStatus)}
            value={status}
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
          <FieldHint>Only active workflows can be executed.</FieldHint>
        </div>
      </div>
      <div>
        <Label htmlFor="workflow-description">Description</Label>
        <Input
          className="mt-2"
          id="workflow-description"
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What this workflow automates"
          value={description}
        />
      </div>

      <div>
        <div className="flex items-center justify-between">
          <Label>Steps</Label>
          <span className="text-[10px] uppercase tracking-wide text-[#5f7394]">
            {steps.length} step{steps.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="mt-2 space-y-3">
          {steps.map((step, index) => {
            const Icon = stepIcons[step.type];
            return (
              <div className="rounded-xl border border-line bg-[#080f1a] p-3" key={index}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="grid flex-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor={`step-name-${index}`}>Step name</Label>
                      <Input
                        className="mt-1.5"
                        id={`step-name-${index}`}
                        onChange={(event) => updateStep(index, { name: event.target.value })}
                        value={step.name}
                      />
                    </div>
                    <div>
                      <Label htmlFor={`step-type-${index}`}>Type</Label>
                      <select
                        className="focus-ring mt-1.5 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
                        id={`step-type-${index}`}
                        onChange={(event) => {
                          const type = event.target.value as WorkflowStepType;
                          updateStep(index, { type });
                        }}
                        value={step.type}
                      >
                        <option value="agent">Agent</option>
                        <option value="tool">Tool</option>
                        <option value="approval">Approval</option>
                      </select>
                    </div>

                    {step.type === 'agent' ? (
                      <div className="sm:col-span-2">
                        <Label htmlFor={`step-agent-${index}`}>Agent</Label>
                        <select
                          className="focus-ring mt-1.5 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
                          id={`step-agent-${index}`}
                          onChange={(event) => updateStep(index, { agentId: event.target.value })}
                          value={step.agentId}
                        >
                          <option value="">Select an agent</option>
                          {agents.map((agent) => (
                            <option key={agent.id} value={agent.id}>
                              {agent.name} ({agent.status})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    {step.type === 'tool' ? (
                      <div className="sm:col-span-2">
                        <Label htmlFor={`step-tool-${index}`}>Tool</Label>
                        <select
                          className="focus-ring mt-1.5 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
                          id={`step-tool-${index}`}
                          onChange={(event) => updateStep(index, { toolId: event.target.value })}
                          value={step.toolId}
                        >
                          <option value="">Select a tool</option>
                          {tools.map((tool: Tool) => (
                            <option key={tool.id} value={tool.id}>
                              {tool.name} ({tool.kind})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    {step.type === 'approval' ? (
                      <>
                        <div>
                          <Label htmlFor={`step-title-${index}`}>Approval title</Label>
                          <Input
                            className="mt-1.5"
                            id={`step-title-${index}`}
                            onChange={(event) => updateStep(index, { title: event.target.value })}
                            value={step.title}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`step-description-${index}`}>Instructions</Label>
                          <Input
                            className="mt-1.5"
                            id={`step-description-${index}`}
                            onChange={(event) =>
                              updateStep(index, { description: event.target.value })
                            }
                            value={step.description}
                          />
                        </div>
                      </>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 sm:flex-col">
                    <button
                      aria-label={`Move ${step.name} up`}
                      className="focus-ring rounded p-1.5 text-[#667b9c] hover:bg-white/5 hover:text-ink"
                      disabled={index === 0}
                      onClick={() => moveStep(index, -1)}
                      type="button"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      aria-label={`Move ${step.name} down`}
                      className="focus-ring rounded p-1.5 text-[#667b9c] hover:bg-white/5 hover:text-ink"
                      disabled={index === steps.length - 1}
                      onClick={() => moveStep(index, 1)}
                      type="button"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      aria-label={`Remove ${step.name}`}
                      className="focus-ring rounded p-1.5 text-[#667b9c] hover:bg-red-400/10 hover:text-red-300"
                      disabled={steps.length === 1}
                      onClick={() => setSteps((current) => current.filter((_, i) => i !== index))}
                      type="button"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => setSteps((current) => [...current, emptyStep('agent')])} size="sm" variant="secondary">
            <Bot className="h-3.5 w-3.5" /> Add agent step
          </Button>
          <Button onClick={() => setSteps((current) => [...current, emptyStep('tool')])} size="sm" variant="secondary">
            <Wrench className="h-3.5 w-3.5" /> Add tool step
          </Button>
          <Button
            onClick={() => setSteps((current) => [...current, emptyStep('approval')])}
            size="sm"
            variant="secondary"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Add approval
          </Button>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-5">
        <Button onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button loading={mutation.isPending} onClick={() => mutation.mutate()} type="button">
          {workflow ? 'Save changes' : 'Create workflow'}
        </Button>
      </div>
    </div>
  );
}

function RunWorkflowModal({
  workflow,
  onClose,
}: {
  workflow: Workflow;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('Customer requests a refund for order 1042.');
  const [result, setResult] = useState<WorkflowRunDetail | null>(null);
  const mutation = useMutation({
    mutationFn: () => startWorkflowRun(workflow.id, { message: message.trim() }),
    onSuccess: (detail) => {
      setResult(detail);
      void queryClient.invalidateQueries({ queryKey: ['workflow-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
      void queryClient.invalidateQueries({ queryKey: ['usage'] });
    },
  });

  return (
    <div className="space-y-5 p-6">
      {mutation.isError ? (
        <ErrorAlert
          message={
            isApiError(mutation.error) ? mutation.error.message : 'The workflow could not be started.'
          }
        />
      ) : null}
      <div>
        <Label htmlFor="workflow-run-message">Trigger message</Label>
        <Textarea
          className="mt-2 min-h-24"
          id="workflow-run-message"
          onChange={(event) => setMessage(event.target.value)}
          value={message}
        />
        <FieldHint>Runs execute real agent and approval records on the backend.</FieldHint>
      </div>
      {result ? (
        <div className="rounded-lg border border-line bg-[#070d16] p-4">
          <div className="flex items-center justify-between">
            <Badge
              tone={
                result.run.status === 'succeeded'
                  ? 'success'
                  : result.run.status === 'waiting_approval'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {result.run.status.replaceAll('_', ' ')}
            </Badge>
            <span className="text-[10px] text-[#5f7394]">{formatRelative(result.run.createdAt)}</span>
          </div>
          <div className="mt-3 space-y-2">
            {result.steps.map((step) => (
              <div className="flex items-center justify-between gap-3 text-xs" key={step.id}>
                <span className="flex items-center gap-2 text-[#a9b8d0]">
                  {runStatusIcon(step.status)} {step.name}
                </span>
                <span className="capitalize text-[#5f7394]">{step.status.replaceAll('_', ' ')}</span>
              </div>
            ))}
          </div>
          {result.agentRunIds[0] ? (
            <a
              className="mt-4 inline-block text-[11px] font-medium text-mint hover:text-[#8ff5e6]"
              href={`/app/traces?run=${result.agentRunIds[0]}`}
            >
              Inspect agent trace →
            </a>
          ) : null}
        </div>
      ) : null}
      <div className="flex justify-end gap-2 border-t border-line pt-5">
        <Button onClick={onClose} type="button" variant="ghost">
          Close
        </Button>
        <Button
          disabled={message.trim().length === 0 || workflow.status !== 'active'}
          loading={mutation.isPending}
          onClick={() => mutation.mutate()}
          type="button"
        >
          <Play className="h-4 w-4" /> Start run
        </Button>
      </div>
    </div>
  );
}

export default function WorkflowsPage() {
  const [builder, setBuilder] = useState<{ workflow: Workflow | null } | null>(null);
  const [runner, setRunner] = useState<Workflow | null>(null);
  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: ({ signal }) => listWorkflows(signal),
  });
  const runsQuery = useQuery({
    queryKey: ['workflow-runs', { pageSize: 8 }],
    queryFn: ({ signal }) => listWorkflowRuns({ pageSize: 8 }, signal),
  });
  const workflows = workflowsQuery.data ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        actions={
          <Button onClick={() => setBuilder({ workflow: null })}>
            <Plus className="h-4 w-4" /> New workflow
          </Button>
        }
        description="Compose ordered agent, tool and approval steps. Runs enforce tenant scope, usage limits and approval gates on the backend."
        eyebrow="Automation"
        title="Workflows"
      />

      {workflowsQuery.isError ? (
        <div className="mb-5">
          <ErrorAlert message={workflowsQuery.error.message} />
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="space-y-4">
          {workflowsQuery.isPending ? (
            <>
              <Skeleton className="h-48 w-full" />
              <Skeleton className="h-48 w-full" />
            </>
          ) : workflows.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-16 text-center">
                <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
                  <WorkflowIcon className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">No workflows yet</p>
                <p className="mt-1 text-xs leading-5 text-muted">
                  Build a structured workflow from agent, tool and approval steps.
                </p>
                <Button className="mt-4" onClick={() => setBuilder({ workflow: null })} size="sm">
                  <Plus className="h-3.5 w-3.5" /> New workflow
                </Button>
              </CardContent>
            </Card>
          ) : (
            workflows.map((workflow) => (
              <Card key={workflow.id}>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <WorkflowIcon className="h-4 w-4 text-mint" /> {workflow.name}
                    </CardTitle>
                    <p className="mt-1 text-xs leading-5 text-muted">
                      {workflow.description || 'No description'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={workflowStatusTone(workflow.status)}>{workflow.status}</Badge>
                    <Badge>v{workflow.version}</Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap items-center gap-2">
                    {workflow.steps.map((step, index) => {
                      const Icon = stepIcons[step.type];
                      return (
                        <div className="flex items-center gap-2" key={step.id}>
                          {index > 0 ? <span className="text-[#2d3e59]">→</span> : null}
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[#080f1a] px-2.5 py-1.5 text-[11px] text-[#a9b8d0]">
                            <Icon className="h-3 w-3 text-mint" /> {step.name}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                    <p className="text-[10px] uppercase tracking-wide text-[#5f7394]">
                      {stepLabels[workflow.steps[0]?.type ?? 'agent']} start · Updated{' '}
                      {formatRelative(workflow.updatedAt)}
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        onClick={() => setBuilder({ workflow })}
                        size="sm"
                        variant="secondary"
                      >
                        Edit
                      </Button>
                      <Button
                        disabled={workflow.status !== 'active'}
                        onClick={() => setRunner(workflow)}
                        size="sm"
                      >
                        <Play className="h-3.5 w-3.5" /> Run
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-mint" /> Recent runs
            </CardTitle>
            <p className="mt-1 text-xs text-muted">Newest workflow executions across this tenant.</p>
          </CardHeader>
          <CardContent className="p-0">
            {runsQuery.isPending ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (runsQuery.data?.runs.length ?? 0) === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-muted">No workflow runs yet.</p>
            ) : (
              <div className="divide-y divide-line">
                {runsQuery.data?.runs.map((run) => (
                  <div className="px-4 py-3" key={run.id}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-medium text-ink">{run.workflowName}</p>
                      <Badge
                        tone={
                          run.status === 'succeeded'
                            ? 'success'
                            : run.status === 'waiting_approval'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {run.status.replaceAll('_', ' ')}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[10px] text-[#5f7394]">
                      {formatRelative(run.createdAt)} · {run.input.message?.slice(0, 60) ?? '—'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {builder ? (
        <Modal
          className="max-w-4xl"
          description="Structured builder: order, targets and approval gates are validated by the API."
          onClose={() => setBuilder(null)}
          open
          title={builder.workflow ? `Edit ${builder.workflow.name}` : 'Create workflow'}
        >
          <WorkflowBuilder onClose={() => setBuilder(null)} workflow={builder.workflow} />
        </Modal>
      ) : null}

      {runner ? (
        <Modal
          description={runner.name}
          onClose={() => setRunner(null)}
          open
          title="Start workflow run"
        >
          <RunWorkflowModal onClose={() => setRunner(null)} workflow={runner} />
        </Modal>
      ) : null}
    </div>
  );
}
