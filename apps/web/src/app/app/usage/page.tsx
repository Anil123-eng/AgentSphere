'use client';

import { useQuery } from '@tanstack/react-query';
import { Activity, Coins, Gauge, TrendingUp, Zap } from 'lucide-react';
import { getUsageSummary } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { formatDate } from '@/lib/utils';

const metricLabels: Record<string, string> = {
  input_tokens: 'Input tokens',
  output_tokens: 'Output tokens',
  agent_runs: 'Agent runs',
  cost_micros: 'Cost (µUSD)',
};

function barHeight(value: number, max: number): string {
  if (max <= 0) return '2px';
  return `${Math.max(2, Math.round((value / max) * 100))}%`;
}

export default function UsagePage() {
  const query = useQuery({
    queryKey: ['usage'],
    queryFn: ({ signal }) => getUsageSummary(signal),
  });
  const summary = query.data;

  if (query.isError) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <ErrorAlert message={query.error.message} />
      </div>
    );
  }

  if (query.isPending || !summary) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const maxTokens = Math.max(1, ...summary.daily.map((day) => day.inputTokens + day.outputTokens));
  const totals = [
    {
      label: 'Agent runs',
      value: summary.totals.agentRuns.toLocaleString(),
      icon: Activity,
    },
    {
      label: 'Input tokens',
      value: summary.totals.inputTokens.toLocaleString(),
      icon: Zap,
    },
    {
      label: 'Output tokens',
      value: summary.totals.outputTokens.toLocaleString(),
      icon: TrendingUp,
    },
    {
      label: 'Cost (µUSD)',
      value: summary.totals.costMicros.toLocaleString(),
      icon: Coins,
    },
  ];

  return (
    <div className="animate-fade-up">
      <PageHeader
        description="Usage is metered from every backend run. Limits are enforced before execution, not only displayed."
        eyebrow="Usage and limits"
        title="Usage dashboard"
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {totals.map((total) => {
          const Icon = total.icon;
          return (
            <div className="panel rounded-lg px-4 py-4" key={total.label}>
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">
                <Icon className="h-3.5 w-3.5 text-mint" /> {total.label}
              </div>
              <p className="mt-2 text-xl font-semibold text-ink">{total.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_0.7fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-mint" /> Daily activity
            </CardTitle>
            <p className="mt-1 text-xs text-muted">
              Token volume for the last 14 days. Current billing period started{' '}
              {formatDate(summary.periodStart)}.
            </p>
          </CardHeader>
          <CardContent>
            <div className="flex h-56 items-end gap-1.5">
              {summary.daily.map((day) => {
                const total = day.inputTokens + day.outputTokens;
                return (
                  <div className="group flex h-full flex-1 flex-col justify-end" key={day.date}>
                    <div
                      className="relative w-full rounded-t bg-mint/60 transition-colors group-hover:bg-mint"
                      style={{ height: barHeight(total, maxTokens) }}
                      title={`${day.date}: ${total.toLocaleString()} tokens, ${day.agentRuns} runs`}
                    >
                      <span className="absolute inset-x-0 -top-5 hidden text-center text-[9px] text-mint group-hover:block">
                        {total}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex justify-between text-[9px] text-[#5f7394]">
              <span>{summary.daily[0]?.date}</span>
              <span>{summary.daily[summary.daily.length - 1]?.date}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-mint" /> Enforced limits
            </CardTitle>
            <p className="mt-1 text-xs text-muted">
              Daily and monthly limits checked by the execution service.
            </p>
          </CardHeader>
          <CardContent className="space-y-5">
            {summary.limits.length === 0 ? (
              <div className="rounded-lg border border-line bg-[#070d16] px-4 py-6 text-center">
                <p className="text-xs text-muted">No usage limits configured.</p>
                <p className="mt-1 text-[10px] leading-4 text-[#5f7394]">
                  Runs are not capped for this organization. Limits can be inserted per metric and
                  period.
                </p>
              </div>
            ) : (
              summary.limits.map((limit) => (
                <div key={`${limit.metric}-${limit.period}`}>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs text-ink">
                      {metricLabels[limit.metric] ?? limit.metric}
                    </span>
                    <Badge tone={limit.percent >= 100 ? 'danger' : 'neutral'}>
                      {limit.period}
                    </Badge>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/5">
                    <div
                      className={`h-full rounded-full ${
                        limit.percent >= 100
                          ? 'bg-red-400'
                          : limit.percent >= 80
                            ? 'bg-amber-400'
                            : 'bg-mint'
                      }`}
                      style={{ width: `${limit.percent}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-[#5f7394]">
                    {limit.used.toLocaleString()} / {limit.limitValue.toLocaleString()} ·{' '}
                    {limit.percent}%
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
