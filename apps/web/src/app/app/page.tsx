'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowUpRight,
  Bot,
  CircleCheck,
  GitBranch,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  Workflow,
} from 'lucide-react';
import { getMembers, listAgents } from '@/lib/api';
import { useSession } from '@/hooks/use-session';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { formatRelative } from '@/lib/utils';

function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  loading,
}: {
  label: string;
  value: number | string;
  detail: string;
  icon: typeof Bot;
  loading?: boolean;
}) {
  return (
    <Card className="panel-hover p-5">
      <div className="flex items-start justify-between">
        <div className="grid h-8 w-8 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
          <Icon className="h-4 w-4" />
        </div>
        <ArrowUpRight className="h-3.5 w-3.5 text-[#435675]" />
      </div>
      <div className="mt-4 text-2xl font-semibold tracking-tight text-ink">
        {loading ? <Skeleton className="h-8 w-12" /> : value}
      </div>
      <p className="mt-1 text-xs font-medium text-[#8ea0bf]">{label}</p>
      <p className="mt-2 text-[11px] text-[#5f7394]">{detail}</p>
    </Card>
  );
}

export default function AppOverviewPage() {
  const session = useSession();
  const recent = useQuery({
    queryKey: ['agents', { page: 1, pageSize: 5 }],
    queryFn: ({ signal }) => listAgents({ page: 1, pageSize: 5 }, signal),
  });
  const active = useQuery({
    queryKey: ['agents', { status: 'active', pageSize: 1 }],
    queryFn: ({ signal }) => listAgents({ status: 'active', pageSize: 1 }, signal),
  });
  const draft = useQuery({
    queryKey: ['agents', { status: 'draft', pageSize: 1 }],
    queryFn: ({ signal }) => listAgents({ status: 'draft', pageSize: 1 }, signal),
  });
  const members = useQuery({
    queryKey: ['members'],
    queryFn: ({ signal }) => getMembers(signal),
  });

  const organization = session.data?.organization;

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow={organization?.name}
        title="Workspace overview"
        description="A live view of your agent inventory and the controls protecting this tenant."
        actions={
          <Link href="/app/agents">
            <Button>
              <Plus className="h-4 w-4" /> New agent
            </Button>
          </Link>
        }
      />

      {recent.isError ? (
        <div className="mb-6">
          <ErrorAlert message={recent.error.message} />
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          detail="All non-deleted agents"
          icon={Bot}
          label="Total agents"
          loading={recent.isPending}
          value={recent.data?.pagination.total ?? 0}
        />
        <StatCard
          detail="Available to run workflows"
          icon={Activity}
          label="Active"
          loading={active.isPending}
          value={active.data?.pagination.total ?? 0}
        />
        <StatCard
          detail="Awaiting configuration"
          icon={GitBranch}
          label="Drafts"
          loading={draft.isPending}
          value={draft.data?.pagination.total ?? 0}
        />
        <StatCard
          detail="Organization memberships"
          icon={Users}
          label="Team members"
          loading={members.isPending}
          value={members.data?.length ?? 0}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_0.75fr]">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div>
              <CardTitle>Recent agents</CardTitle>
              <p className="mt-1 text-xs text-muted">Most recently configured in this workspace.</p>
            </div>
            <Link className="text-xs font-medium text-mint hover:text-[#8ff5e6]" href="/app/agents">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {recent.isPending ? (
              <div className="space-y-3 p-5">
                {[0, 1, 2, 3].map((row) => (
                  <Skeleton className="h-12 w-full" key={row} />
                ))}
              </div>
            ) : recent.data?.agents.length ? (
              <div className="divide-y divide-line">
                {recent.data.agents.map((agent) => (
                  <Link
                    className="group flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.025]"
                    href={`/app/agents/${agent.id}`}
                    key={agent.id}
                  >
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink group-hover:text-mint">
                        {agent.name}
                      </p>
                      <p className="truncate text-xs text-[#667b9c]">
                        {agent.model} · prompt v{agent.currentPrompt?.version ?? 1}
                      </p>
                    </div>
                    <div className="hidden sm:block">
                      <StatusBadge status={agent.status} />
                    </div>
                    <span className="hidden w-24 text-right text-[11px] text-[#5f7394] md:block">
                      {formatRelative(agent.updatedAt)}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <div className="grid h-11 w-11 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
                  <Bot className="h-5 w-5" />
                </div>
                <p className="mt-4 text-sm font-medium text-ink">No agents yet</p>
                <p className="mt-1 max-w-sm text-xs leading-5 text-muted">
                  Create your first agent to establish a prompt version and start building workflows
                  around it.
                </p>
                <Link className="mt-5" href="/app/agents">
                  <Button size="sm">
                    <Plus className="h-3.5 w-3.5" /> Create agent
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Control plane</CardTitle>
                <Badge tone="success">
                  <ShieldCheck className="h-3 w-3" /> Live
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {[
                {
                  icon: ShieldCheck,
                  title: 'Tenant isolation',
                  copy: 'Organization ID comes from the verified session.',
                },
                {
                  icon: GitBranch,
                  title: 'Immutable prompts',
                  copy: 'Every change creates a new, reviewable version.',
                },
                {
                  icon: UserRound,
                  title: 'Role enforcement',
                  copy: 'Owner, builder, operator and auditor permissions.',
                },
              ].map((item) => (
                <div className="flex items-start gap-3" key={item.title}>
                  <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[#243651] bg-[#111b2b] text-mint">
                    <item.icon className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink">{item.title}</p>
                    <p className="mt-0.5 text-[11px] leading-4 text-[#667b9c]">{item.copy}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-mint via-cyan-400 to-violet-400" />
            <CardContent className="p-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-mint" />
                <p className="text-sm font-medium text-ink">Next modules</p>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted">
                Knowledge ingestion, workflow orchestration and approval queues are scaffolded at
                the database layer and ready for the next assessment.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {['Knowledge', 'Workflows', 'Approvals', 'Traces'].map((item) => (
                  <Badge key={item}>{item}</Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Card className="panel-hover">
          <CardContent className="flex items-start gap-4 p-5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-violet-400/20 bg-violet-400/8 text-violet-300">
              <Workflow className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-medium text-ink">Design a workflow</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                Chain agents, tools and approval gates. Workflow tables are provisioned and
                idempotency keys are reserved for safe retries.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="panel-hover">
          <CardContent className="flex items-start gap-4 p-5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-cyan-400/20 bg-cyan-400/8 text-cyan-300">
              <CircleCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-medium text-ink">Document the boundary</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                Postgres owns authoritative data. FastAPI performs stateless chunking. Express
                remains the only business API.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
