import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Brand } from '@/components/brand';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[0.95fr_1.05fr]">
      <section className="relative hidden overflow-hidden border-r border-line bg-[#070c15] p-10 lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 grid-backdrop opacity-80" />
        <div className="relative">
          <Brand />
        </div>
        <div className="relative max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-mint">
            The control plane
          </p>
          <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-ink">
            Agents are easy.
            <br />
            <span className="text-gradient">Trust is the product.</span>
          </h2>
          <p className="mt-5 text-sm leading-7 text-muted">
            Configure models, version prompts, attach knowledge and route sensitive actions to a
            human — all inside a tenant boundary you can verify.
          </p>
          <div className="mt-8 space-y-3">
            {[
              'Immutable prompt history with optimistic concurrency',
              'Short-lived access tokens and rotating refresh sessions',
              'Audit-ready records for every critical mutation',
            ].map((item) => (
              <div className="flex items-start gap-2.5 text-sm text-[#a9b8d0]" key={item}>
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                {item}
              </div>
            ))}
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-xs text-[#647797]">
          <ShieldCheck className="h-4 w-4 text-mint/80" />
          Server-enforced RBAC · tenant-scoped queries · hashed refresh tokens
        </div>
      </section>

      <section className="flex min-h-screen flex-col">
        <div className="flex items-center justify-between p-5 lg:hidden">
          <Brand />
          <Link className="text-xs text-muted hover:text-ink" href="/">
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </span>
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
        <div className="hidden justify-center p-6 text-[11px] text-[#526582] lg:flex">
          AgentSphere · Multi-tenant AI operations
        </div>
      </section>
    </main>
  );
}
