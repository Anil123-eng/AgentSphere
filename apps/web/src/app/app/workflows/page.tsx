import { Workflow } from 'lucide-react';
import { ModulePlaceholder } from '@/components/module-placeholder';

export default function WorkflowsPage() {
  return (
    <ModulePlaceholder
      capabilities={[
        'Versioned workflow definitions',
        'Step and attempt records',
        'Idempotency keys per tenant',
        'Approval-aware run state',
      ]}
      description="Workflows, ordered steps, runs and step attempts are already represented in the system of record with idempotent retry keys."
      eyebrow="Automation"
      icon={Workflow}
      title="Workflows"
    />
  );
}
