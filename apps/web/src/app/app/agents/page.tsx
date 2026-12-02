'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { AgentStatus, CreateAgentInput } from '@agentsphere/contracts';
import { createAgent, isApiError, listAgents } from '@/lib/api';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { FieldError, FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { formatRelative } from '@/lib/utils';

const filterStatuses: Array<{ value: '' | AgentStatus; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
];

const createFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  description: z.string().trim().max(2000).optional(),
  model: z.string().min(1),
  status: z.enum(['draft', 'active']),
  systemPrompt: z
    .string()
    .trim()
    .min(10, 'A prompt of at least 10 characters is required')
    .max(50_000),
});

type CreateFormValues = z.infer<typeof createFormSchema>;

function CreateAgentForm({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateFormValues>({
    resolver: zodResolver(createFormSchema),
    defaultValues: {
      name: '',
      description: '',
      model: 'gpt-4.1-mini',
      status: 'draft',
      systemPrompt:
        'You are a helpful assistant for {{company}}. Use only the supplied context, be concise, and state clearly when you do not know an answer.',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: CreateFormValues) => {
      const input: CreateAgentInput = {
        name: values.name,
        description: values.description ?? '',
        model: values.model,
        status: values.status,
        systemPrompt: values.systemPrompt,
        temperature: 0.2,
        maxOutputTokens: 1024,
      };
      return createAgent(input);
    },
    onSuccess: (agent) => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      onClose();
      router.push(`/app/agents/${agent.id}`);
    },
  });

  return (
    <form
      className="space-y-5 p-6"
      onSubmit={handleSubmit((values) => mutation.mutate(values))}
      noValidate
    >
      {mutation.isError ? (
        <ErrorAlert
          message={
            isApiError(mutation.error)
              ? mutation.error.message
              : 'Could not create the agent. Try again.'
          }
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
        <div>
          <Label htmlFor="agent-name">Agent name</Label>
          <Input
            className="mt-2"
            id="agent-name"
            placeholder="Support Concierge"
            {...register('name')}
          />
          <FieldError message={errors.name?.message} />
        </div>
        <div>
          <Label htmlFor="agent-status">Initial status</Label>
          <select
            className="focus-ring mt-2 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
            id="agent-status"
            {...register('status')}
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
          </select>
        </div>
      </div>

      <div>
        <Label htmlFor="agent-description">Description</Label>
        <Input
          className="mt-2"
          id="agent-description"
          placeholder="What this agent is responsible for"
          {...register('description')}
        />
        <FieldError message={errors.description?.message} />
      </div>

      <div>
        <Label htmlFor="agent-model">Model</Label>
        <select
          className="focus-ring mt-2 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
          id="agent-model"
          {...register('model')}
        >
          <option value="gpt-4.1-mini">gpt-4.1-mini</option>
          <option value="gpt-4.1">gpt-4.1</option>
          <option value="claude-sonnet-4">claude-sonnet-4</option>
          <option value="llama-3.3-70b">llama-3.3-70b</option>
        </select>
        <FieldHint>
          Provider credentials and gateway routing will be configured in a later module.
        </FieldHint>
      </div>

      <div>
        <Label htmlFor="agent-prompt">System prompt · version 1</Label>
        <Textarea
          className="mt-2 min-h-44"
          id="agent-prompt"
          placeholder="Define the agent's role, constraints and response format..."
          {...register('systemPrompt')}
        />
        <div className="mt-1.5 flex items-start justify-between gap-4">
          <FieldHint>
            Use {'{{variable}}'} placeholders for values supplied at execution time.
          </FieldHint>
        </div>
        <FieldError message={errors.systemPrompt?.message} />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line pt-5">
        <Button onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button loading={mutation.isPending} type="submit">
          <Sparkles className="h-4 w-4" />
          Create agent
        </Button>
      </div>
    </form>
  );
}

export default function AgentsPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'' | AgentStatus>('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const query = useQuery({
    queryKey: ['agents', { page, status, q: appliedSearch, pageSize: 10 }],
    queryFn: ({ signal }) =>
      listAgents(
        {
          page,
          pageSize: 10,
          ...(status ? { status } : {}),
          ...(appliedSearch ? { q: appliedSearch } : {}),
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });

  const agents = query.data?.agents ?? [];
  const pagination = query.data?.pagination;

  function applyFilters(): void {
    setPage(1);
    setAppliedSearch(search.trim());
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Agent builder"
        title="Agents"
        description="Configure models, system prompts and lifecycle state. Every prompt edit creates an immutable version."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New agent
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
          <form
            className="relative flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              applyFilters();
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f7394]" />
            <Input
              aria-label="Search agents"
              className="pl-9"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by agent name..."
              value={search}
            />
          </form>
          <div className="flex items-center gap-2">
            <div className="relative">
              <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5f7394]" />
              <select
                aria-label="Filter by status"
                className="focus-ring h-10 appearance-none rounded-lg border border-line bg-[#080e18] pl-9 pr-8 text-xs text-ink"
                onChange={(event) => {
                  setStatus(event.target.value as '' | AgentStatus);
                  setPage(1);
                }}
                value={status}
              >
                {filterStatuses.map((option) => (
                  <option key={option.value || 'all'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <Button onClick={applyFilters} type="button" variant="secondary">
              Search
            </Button>
          </div>
        </div>

        {query.isError ? (
          <div className="p-4">
            <ErrorAlert message={query.error.message} />
          </div>
        ) : null}

        {query.isPending ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton className="h-14 w-full" key={row} />
            ))}
          </div>
        ) : agents.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
              <Bot className="h-5 w-5" />
            </div>
            <p className="mt-4 text-sm font-medium text-ink">
              {appliedSearch || status
                ? 'No agents match these filters'
                : 'Create your first agent'}
            </p>
            <p className="mt-1 max-w-md text-xs leading-5 text-muted">
              {appliedSearch || status
                ? 'Adjust the search or status filter to see more results.'
                : 'Start with a system prompt and model. You can change configuration and prompts later without losing history.'}
            </p>
            {!appliedSearch && !status ? (
              <Button className="mt-5" onClick={() => setCreateOpen(true)} size="sm">
                <Plus className="h-3.5 w-3.5" /> New agent
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">
                  <th className="px-5 py-3 font-medium">Agent</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Model</th>
                  <th className="px-5 py-3 font-medium">Prompt</th>
                  <th className="px-5 py-3 font-medium">Updated</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {agents.map((agent) => (
                  <tr className="group transition-colors hover:bg-white/[0.025]" key={agent.id}>
                    <td className="px-5 py-3.5">
                      <Link className="flex items-center gap-3" href={`/app/agents/${agent.id}`}>
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
                          <Bot className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink group-hover:text-mint">
                            {agent.name}
                          </p>
                          <p className="truncate text-[11px] text-[#5f7394]">
                            {agent.description || agent.slug}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={agent.status} />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-[#8ea0bf]">{agent.model}</td>
                    <td className="px-5 py-3.5">
                      <Badge>v{agent.currentPrompt?.version ?? 1}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#667b9c]">
                      {formatRelative(agent.updatedAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        className="focus-ring inline-flex items-center rounded-md px-2 py-1 text-xs font-medium text-mint hover:bg-mint/8"
                        href={`/app/agents/${agent.id}`}
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.total > 0 ? (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-line px-5 py-3.5 sm:flex-row">
            <p className="text-[11px] text-[#667b9c]">
              Showing {(pagination.page - 1) * pagination.pageSize + 1}–
              {Math.min(pagination.page * pagination.pageSize, pagination.total)} of{' '}
              {pagination.total}
            </p>
            <div className="flex items-center gap-2">
              <Button
                aria-label="Previous page"
                disabled={pagination.page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                size="icon"
                variant="secondary"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-16 text-center text-xs text-[#8ea0bf]">
                {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                aria-label="Next page"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((value) => value + 1)}
                size="icon"
                variant="secondary"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {createOpen ? (
        <Modal
          description="Version 1 of the system prompt is created with the agent."
          onClose={() => setCreateOpen(false)}
          open
          title="Create agent"
        >
          <CreateAgentForm onClose={() => setCreateOpen(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
