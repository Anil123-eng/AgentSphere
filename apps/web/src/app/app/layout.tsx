import type { Metadata } from 'next';
import { AuthGuard } from '@/components/auth-guard';
import { AppShell } from '@/components/app-shell';

export const metadata: Metadata = {
  title: 'Workspace',
};

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <AppShell>{children}</AppShell>
    </AuthGuard>
  );
}
