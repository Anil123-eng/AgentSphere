'use client';

import { useQuery } from '@tanstack/react-query';
import { Building2, ShieldCheck } from 'lucide-react';
import { listPlatformOrganizations } from '@/lib/api';
import { useSession } from '@/hooks/use-session';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { formatDate } from '@/lib/utils';

export default function PlatformPage() {
  const session = useSession();
  const isAdmin = session.data?.user.platformAdmin === true;
  const query = useQuery({
    queryKey: ['platform', 'organizations'],
    queryFn: ({ signal }) => listPlatformOrganizations(signal),
    enabled: isAdmin,
  });

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <ShieldCheck className="mx-auto h-8 w-8 text-muted" />
        <h1 className="mt-4 text-lg font-semibold text-ink">Platform administrators only</h1>
        <p className="mt-2 text-sm text-muted">
          Your account does not have the platform administrator flag.
        </p>
      </div>
    );
  }

  const organizations = query.data ?? [];
  const totalAgents = organizations.reduce((sum, organization) => sum + organization.agentCount, 0);
  const totalMembers = organizations.reduce(
    (sum, organization) => sum + organization.memberCount,
    0,
  );

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Platform administration"
        title="Tenant directory"
        description="Cross-tenant metadata available only to platform administrators. Business data remains tenant-scoped."
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          ['Organizations', organizations.length],
          ['Agents', totalAgents],
          ['Members', totalMembers],
        ].map(([label, value]) => (
          <Card className="p-5" key={String(label)}>
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-ink">{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-mint" /> All organizations
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {query.isPending ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((row) => (
                <Skeleton className="h-12 w-full" key={row} />
              ))}
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorAlert message={query.error.message} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-[0.14em] text-[#5f7394]">
                    <th className="px-5 py-3 font-medium">Organization</th>
                    <th className="px-5 py-3 font-medium">Plan</th>
                    <th className="px-5 py-3 font-medium">Members</th>
                    <th className="px-5 py-3 font-medium">Agents</th>
                    <th className="px-5 py-3 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {organizations.map((organization) => (
                    <tr key={organization.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-ink">{organization.name}</p>
                        <p className="font-mono text-[10px] text-[#5f7394]">{organization.slug}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone={organization.plan === 'enterprise' ? 'violet' : 'info'}>
                          {organization.plan}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#8ea0bf]">
                        {organization.memberCount}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#8ea0bf]">
                        {organization.agentCount}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#667b9c]">
                        {formatDate(organization.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
