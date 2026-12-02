import { Activity } from 'lucide-react';
import { ModulePlaceholder } from '@/components/module-placeholder';

export default function TracesPage() {
  return (
    <ModulePlaceholder
      capabilities={[
        'Ordered trace events',
        'Provider latency and token usage',
        'Cost attribution',
        'Run-level inspection',
      ]}
      description="Agent runs, ordered trace events, provider calls and usage events are provisioned to give every execution a complete forensic record."
      eyebrow="Observability"
      icon={Activity}
      title="Execution traces"
    />
  );
}
