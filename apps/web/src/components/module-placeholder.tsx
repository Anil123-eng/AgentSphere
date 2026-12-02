import Link from 'next/link';
import { ArrowRight, Database, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/feedback';

export function ModulePlaceholder({
  eyebrow,
  title,
  description,
  icon: Icon,
  capabilities,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  capabilities: string[];
}) {
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <Card className="relative overflow-hidden p-8 sm:p-10">
        <div className="pointer-events-none absolute right-0 top-0 h-64 w-64 rounded-full bg-mint/5 blur-3xl" />
        <div className="relative max-w-2xl">
          <div className="grid h-12 w-12 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
            <Icon className="h-5 w-5" />
          </div>
          <Badge className="mt-5" tone="warning">
            Foundation ready · module next
          </Badge>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight text-ink">
            The schema is in place. The workflow surface comes next.
          </h2>
          <p className="mt-3 text-sm leading-7 text-muted">
            This release focuses on a verified tenant, authentication and agent/prompt foundation.
            The PostgreSQL schema, tenant indexes and service boundaries for this module are already
            provisioned, so the next increment can focus on behaviour rather than setup.
          </p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            {capabilities.map((capability) => (
              <div
                className="flex items-center gap-2 rounded-lg border border-line bg-[#0a111d] px-3 py-2.5 text-xs text-[#9cacc6]"
                key={capability}
              >
                <Database className="h-3.5 w-3.5 shrink-0 text-mint" />
                {capability}
              </div>
            ))}
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/app/agents">
              <Button size="sm">
                Configure agents <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
            <Link href="/app/settings">
              <Button size="sm" variant="secondary">
                Review workspace settings
              </Button>
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
