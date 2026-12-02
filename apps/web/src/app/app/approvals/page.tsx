import { UserCheck } from 'lucide-react';
import { ModulePlaceholder } from '@/components/module-placeholder';

export default function ApprovalsPage() {
  return (
    <ModulePlaceholder
      capabilities={[
        'Pending approval queue',
        'Expiry and decision records',
        'Role-gated approve/reject',
        'Audit of human decisions',
      ]}
      description="Human-in-the-loop approval records support workflow and step references, expiry and a complete decision trail."
      eyebrow="Governance"
      icon={UserCheck}
      title="Approvals"
    />
  );
}
