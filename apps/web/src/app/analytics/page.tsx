'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, AlertCircle, LogIn } from 'lucide-react';
import { PageHeader } from '@/components/ui/feedback';
import { Navbar } from '@/components/navbar';
import { cn } from '@/lib/utils';

function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  color = 'blue',
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  color?: string;
}) {
  const colorClasses: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600 border-blue-100',
    green: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    purple: 'bg-violet-50 text-violet-600 border-violet-100',
    amber: 'bg-amber-50 text-amber-600 border-amber-100',
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg', colorClasses[color])}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-[11px] text-slate-400">{detail}</p>
    </div>
  );
}

interface UsageSummary {
  total_agents?: number | null;
  active_agents?: number | null;
  total_runs?: number | null;
  total_tokens?: number | null;
}

export default function AnalyticsPage() {
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/v1/usage/summary`, {
          credentials: 'include',
          headers: { accept: 'application/json' },
        });

        if (!response.ok) {
          if (response.status === 401) {
            setError('Please sign in to view your analytics.');
            return;
          }
          const body = await response.json().catch(() => null);
          setError(body?.error?.message || 'Failed to load analytics.');
          return;
        }

        const data = await response.json();
        if (!cancelled) {
          setUsage(data.data ?? null);
        }
      } catch {
        if (!cancelled) {
          setError('Could not reach the API. Make sure the backend is running on port 4000.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-20">
          <div className="flex h-6 w-6 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
          <p className="mt-4 text-sm text-slate-600">Loading analytics…</p>
        </main>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-20">
          <div className="max-w-md text-center">
            <div className="flex items-center justify-center mb-6">
              <div className="rounded-full bg-red-50 p-3 text-red-500">
                <AlertCircle className="h-6 w-6" />
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
            <p className="mt-3 text-slate-600">{error}</p>
            {error.includes('sign in') && (
              <Link
                href="/login"
                className="mt-6 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 shadow-sm"
              >
                <LogIn className="h-4 w-4" /> Sign in
              </Link>
            )}
          </div>
        </main>
      </div>
    );
  }

  const stats = [
    {
      label: 'Total Agents',
      value: usage?.total_agents ?? 0,
      detail: 'Agents across all statuses',
      icon: BarChart3,
      color: 'blue',
    },
    {
      label: 'Active Agents',
      value: usage?.active_agents ?? 0,
      detail: 'Agents ready to execute workflows',
      icon: BarChart3,
      color: 'green',
    },
    {
      label: 'Total Runs',
      value: usage?.total_runs ?? 0,
      detail: 'Workflow and agent executions',
      icon: BarChart3,
      color: 'purple',
    },
    {
      label: 'Tokens Used',
      value: usage?.total_tokens ?? 0,
      detail: 'Model tokens consumed this period',
      icon: BarChart3,
      color: 'amber',
    },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Navbar />
      <main className="flex-1 px-6 py-8">
        <div className="mx-auto max-w-5xl">
          <PageHeader
            eyebrow="Analytics"
            title="Usage overview"
            description="Track agent activity, workflow executions and token usage across your organization."
          />

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => (
              <StatCard key={stat.label} {...stat} />
            ))}
          </div>

          <div className="mt-8 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Recent activity</h2>
              <p className="mt-1 text-xs text-slate-500">
                Sign in to view detailed execution traces and usage trends.
              </p>
            </div>
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                <BarChart3 className="h-5 w-5" />
              </div>
              <p className="mt-4 text-sm font-medium text-slate-900">No activity data yet</p>
              <p className="mt-1 max-w-md text-xs leading-5 text-slate-600">
                Sign in to see your organization&apos;s execution traces and token usage trends.
              </p>
              <Link
                href="/login"
                className="mt-6 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 shadow-sm"
              >
                <LogIn className="h-4 w-4" /> Sign in
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
