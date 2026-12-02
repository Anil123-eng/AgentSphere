import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  GitBranch,
  KeyRound,
  Layers3,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Workflow,
} from 'lucide-react';
import { Brand } from '@/components/brand';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const capabilities = [
  {
    icon: Bot,
    title: 'Agent builder',
    copy: 'Model, temperature, tools and an immutable prompt history in one reviewed control plane.',
  },
  {
    icon: Database,
    title: 'Knowledge pipeline',
    copy: 'Deterministic chunking in FastAPI, with PostgreSQL as the authoritative metadata store.',
  },
  {
    icon: Workflow,
    title: 'Workflow state',
    copy: 'Step runs, retries and human approval gates modelled as durable, inspectable records.',
  },
  {
    icon: ScanSearch,
    title: 'Execution traces',
    copy: 'Every model and tool call can be followed end-to-end with request IDs and usage events.',
  },
  {
    icon: ShieldCheck,
    title: 'Tenant isolation',
    copy: 'Organization scope is derived from the session, never trusted from the request body.',
  },
  {
    icon: KeyRound,
    title: 'Session security',
    copy: 'Short-lived access tokens, rotated refresh tokens and reuse detection with family revocation.',
  },
];

const stack = ['Next.js', 'Express', 'PostgreSQL', 'FastAPI', 'Redis', 'Docker'];

export default function LandingPage() {
  return (
    <main className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[720px] grid-backdrop" />

      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <nav className="hidden items-center gap-7 text-sm text-muted md:flex">
          <a className="transition-colors hover:text-ink" href="#platform">
            Platform
          </a>
          <a className="transition-colors hover:text-ink" href="#architecture">
            Architecture
          </a>
          <a className="transition-colors hover:text-ink" href="#security">
            Security
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login">
            <Button size="sm" variant="ghost">
              Sign in
            </Button>
          </Link>
          <Link href="/register">
            <Button size="sm">
              Start building <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </header>

      <section className="relative z-10 mx-auto grid max-w-7xl gap-14 px-5 pb-24 pt-16 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pt-24">
        <div className="animate-fade-up">
          <Badge className="mb-5" tone="info">
            <Sparkles className="h-3 w-3" />
            Multi-tenant AI control plane
          </Badge>
          <h1 className="max-w-3xl text-4xl font-semibold leading-[1.06] tracking-[-0.04em] text-ink sm:text-6xl lg:text-[4.1rem]">
            Build agents you can
            <span className="text-gradient"> actually govern.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
            AgentSphere gives every team a shared control plane for AI agents, versioned prompts,
            trusted knowledge, tool permissions, usage limits and human approval — with tenant
            boundaries enforced on the server.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/register">
              <Button size="lg" className="w-full sm:w-auto">
                Create your workspace
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/login">
              <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                Sign in to demo
              </Button>
            </Link>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#7f91af]">
            {['Tenant-scoped by default', 'Auditable prompt history', 'Human-in-the-loop'].map(
              (item) => (
                <span className="inline-flex items-center gap-1.5" key={item}>
                  <CheckCircle2 className="h-3.5 w-3.5 text-mint" />
                  {item}
                </span>
              ),
            )}
          </div>
        </div>

        <div className="relative animate-fade-up-delay">
          <div className="absolute -inset-6 rounded-[2rem] bg-mint/8 blur-3xl" />
          <div className="panel relative overflow-hidden rounded-2xl p-3 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between rounded-lg border border-line bg-[#090f1a] px-3 py-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-400/60" />
                <span className="h-2 w-2 rounded-full bg-amber-400/60" />
                <span className="h-2 w-2 rounded-full bg-emerald-400/60" />
              </div>
              <span className="font-mono text-[10px] text-[#6d80a0]">control.agentsphere.dev</span>
              <span className="inline-flex items-center gap-1 text-[10px] text-mint">
                <span className="h-1.5 w-1.5 rounded-full bg-mint" /> live
              </span>
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-[1.15fr_0.85fr]">
              <div className="space-y-3">
                <div className="rounded-lg border border-line bg-[#0b1321] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-ink">Support Concierge</span>
                    <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[9px] text-emerald-300">
                      active
                    </span>
                  </div>
                  <p className="mt-2 text-[10px] leading-4 text-[#7185a5]">
                    Answers from approved help-centre knowledge with citations.
                  </p>
                  <div className="mt-3 flex gap-1.5">
                    {['retrieval', 'tickets', 'slack'].map((tag) => (
                      <span
                        className="rounded border border-[#22314b] bg-[#111b2b] px-1.5 py-0.5 text-[9px] text-[#8ea0bf]"
                        key={tag}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-[#0b1321] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-ink">Renewal Analyst</span>
                    <span className="rounded-full border border-violet-400/20 bg-violet-400/10 px-2 py-0.5 text-[9px] text-violet-300">
                      approval
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#172238]">
                    <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-mint to-cyan-400" />
                  </div>
                  <div className="mt-2 flex justify-between text-[9px] text-[#6f83a4]">
                    <span>Draft renewal brief</span>
                    <span>awaiting owner</span>
                  </div>
                </div>
              </div>
              <div className="space-y-3">
                <div className="rounded-lg border border-line bg-[#0b1321] p-3">
                  <p className="text-[9px] uppercase tracking-[0.14em] text-[#5f7394]">Trace</p>
                  <div className="mt-2.5 space-y-2">
                    {[
                      ['prompt.resolve', '12ms'],
                      ['knowledge.search', '84ms'],
                      ['provider.call', '1.2s'],
                      ['approval.wait', '—'],
                    ].map(([name, time], index) => (
                      <div className="flex items-center gap-2" key={name}>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${index === 3 ? 'bg-amber-300' : 'bg-mint/70'}`}
                        />
                        <span className="flex-1 font-mono text-[9px] text-[#8ea0bf]">{name}</span>
                        <span className="font-mono text-[9px] text-[#5f7394]">{time}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-[#0b1321] p-3">
                  <p className="text-[9px] uppercase tracking-[0.14em] text-[#5f7394]">Usage</p>
                  <p className="mt-1.5 font-mono text-lg text-ink">68.4k</p>
                  <p className="text-[9px] text-[#6f83a4]">tokens this month</p>
                  <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#172238]">
                    <div className="h-full w-[42%] rounded-full bg-mint" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="absolute -bottom-5 -left-4 hidden rounded-lg border border-mint/20 bg-[#0a1520]/95 px-3 py-2 shadow-xl backdrop-blur sm:flex sm:items-center sm:gap-2">
            <ShieldCheck className="h-4 w-4 text-mint" />
            <div>
              <p className="text-[10px] font-medium text-ink">Tenant boundary verified</p>
              <p className="font-mono text-[9px] text-[#6f83a4]">org · demo</p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-line/70 bg-[#070c15]/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5 py-6 sm:px-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#5f7394]">
            Built with an explicit service boundary
          </p>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
            {stack.map((item) => (
              <span className="text-xs font-medium text-[#8ea0bf]" key={item}>
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="relative mx-auto max-w-7xl px-5 py-24 sm:px-8" id="platform">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-mint">Platform</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            From idea to production, without losing the audit trail.
          </h2>
          <p className="mt-4 text-sm leading-7 text-muted sm:text-base">
            Every important change becomes a versioned record. Every execution can be inspected.
            Every organization sees only its own world.
          </p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((capability) => (
            <div className="panel panel-hover rounded-xl p-5" key={capability.title}>
              <div className="mb-4 grid h-9 w-9 place-items-center rounded-lg border border-mint/15 bg-mint/8 text-mint">
                <capability.icon className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-ink">{capability.title}</h3>
              <p className="mt-2 text-xs leading-5 text-muted">{capability.copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-24 sm:px-8" id="architecture">
        <div className="panel overflow-hidden rounded-2xl">
          <div className="grid lg:grid-cols-[0.9fr_1.1fr]">
            <div className="border-b border-line p-8 lg:border-b-0 lg:border-r">
              <Badge tone="violet">Architecture</Badge>
              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-ink">
                Clear ownership. No shared database free-for-all.
              </h2>
              <p className="mt-3 text-sm leading-6 text-muted">
                Next.js owns the experience. Express owns business rules and authorization. FastAPI
                owns deterministic knowledge processing. PostgreSQL is the system of record.
              </p>
              <div className="mt-6 space-y-3 text-sm">
                {[
                  [Layers3, 'Next.js', 'App Router UI, forms, server-rendered shell'],
                  [GitBranch, 'Express API', 'Tenant scope, RBAC, transactions, audit'],
                  [Database, 'PostgreSQL', 'Authoritative metadata, constraints, migrations'],
                  [Sparkles, 'FastAPI', 'Chunking and token estimation only'],
                ].map(([Icon, title, copy]) => {
                  const Component = Icon as typeof Layers3;
                  return (
                    <div className="flex items-start gap-3" key={String(title)}>
                      <Component className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                      <div>
                        <p className="text-xs font-medium text-ink">{String(title)}</p>
                        <p className="text-xs text-[#7185a5]">{String(copy)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="bg-[#080e18] p-8" id="security">
              <div className="rounded-lg border border-line bg-[#0b1321] p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-ink">Security invariants</p>
                  <ShieldCheck className="h-4 w-4 text-mint" />
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    'Organization identity is taken from verified JWT claims.',
                    'Access tokens expire in 15 minutes; refresh tokens rotate.',
                    'Refresh-token reuse revokes the entire token family.',
                    'Role checks live on the server, not in the UI.',
                    'Cross-tenant resource lookups return 404, not another tenant’s data.',
                  ].map((item) => (
                    <div className="flex items-start gap-2.5" key={item}>
                      <UserCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
                      <p className="text-xs leading-5 text-[#9cacc6]">{item}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-lg border border-mint/20 bg-mint/5 px-4 py-3">
                <div>
                  <p className="text-xs font-medium text-ink">Ready for the next assessment</p>
                  <p className="mt-0.5 text-[11px] text-[#7185a5]">
                    Tenancy, auth, agent and prompt foundation complete.
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-mint" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative border-t border-line/70">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-14 sm:flex-row sm:items-center sm:px-8">
          <div>
            <Brand />
            <p className="mt-3 max-w-md text-xs leading-5 text-[#6f83a4]">
              A deliberate foundation for multi-tenant AI operations: tested, documented and ready
              to extend with knowledge, workflows and approvals.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/login">
              <Button variant="secondary" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/register">
              <Button size="sm">
                Create workspace <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
