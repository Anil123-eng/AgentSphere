'use client';

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, KeyRound, Lock, Mail, ShieldCheck, Users } from 'lucide-react';
import type { SessionPayload } from '@agentsphere/contracts';
import { getMembers, getOrganization, isApiError, updateOrganization } from '@/lib/api';
import { sessionKey, useSession } from '@/hooks/use-session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton, SuccessAlert } from '@/components/ui/feedback';
import { FieldError, Input, Label } from '@/components/ui/input';
import { formatDate } from '@/lib/utils';

const organizationFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter an organization name').max(120),
});

type OrganizationFormValues = z.infer<typeof organizationFormSchema>;

const roleTone = {
  owner: 'violet',
  builder: 'info',
  operator: 'success',
  auditor: 'neutral',
} as const;

export default function SettingsPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const organizationQuery = useQuery({
    queryKey: ['organization'],
    queryFn: ({ signal }) => getOrganization(signal),
  });
  const membersQuery = useQuery({
    queryKey: ['members'],
    queryFn: ({ signal }) => getMembers(signal),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationFormSchema),
    defaultValues: { name: '' },
  });

  useEffect(() => {
    if (organizationQuery.data) {
      reset({ name: organizationQuery.data.name });
    }
  }, [organizationQuery.data, reset]);

  const mutation = useMutation({
    mutationFn: (values: OrganizationFormValues) => updateOrganization(values.name),
    onSuccess: (organization) => {
      queryClient.setQueryData(['organization'], organization);
      queryClient.setQueryData(sessionKey, (current: SessionPayload | undefined) =>
        current
          ? {
              ...current,
              organization: { ...current.organization, name: organization.name },
              memberships: current.memberships.map((membership) =>
                membership.id === organization.id
                  ? { ...membership, name: organization.name }
                  : membership,
              ),
            }
          : current,
      );
    },
  });

  const organization = organizationQuery.data;
  const canEdit = session.data?.organization.role === 'owner';

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Administration"
        title="Organization settings"
        description="Manage the tenant identity, membership roster and the security posture of your workspace."
      />

      {organizationQuery.isError ? (
        <div className="mb-5">
          <ErrorAlert message={organizationQuery.error.message} />
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-mint" /> Tenant identity
              </CardTitle>
            </CardHeader>
            <CardContent>
              {organizationQuery.isPending ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <form
                  className="space-y-4"
                  onSubmit={handleSubmit((values) => mutation.mutate(values))}
                  noValidate
                >
                  {mutation.isSuccess ? (
                    <SuccessAlert message="Organization name updated." />
                  ) : null}
                  {mutation.isError ? (
                    <ErrorAlert
                      message={
                        isApiError(mutation.error)
                          ? mutation.error.message
                          : 'Could not update the organization.'
                      }
                    />
                  ) : null}

                  <div>
                    <Label htmlFor="organization-name">Display name</Label>
                    <Input
                      className="mt-2"
                      disabled={!canEdit || mutation.isPending}
                      id="organization-name"
                      {...register('name')}
                    />
                    <FieldError message={errors.name?.message} />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="organization-slug">Slug</Label>
                      <Input
                        className="mt-2 font-mono"
                        disabled
                        id="organization-slug"
                        value={organization?.slug ?? ''}
                        readOnly
                      />
                    </div>
                    <div>
                      <Label htmlFor="organization-plan">Plan</Label>
                      <Input
                        className="mt-2 capitalize"
                        disabled
                        id="organization-plan"
                        value={organization?.plan ?? ''}
                        readOnly
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-line pt-4">
                    <p className="text-[11px] text-[#667b9c]">
                      {canEdit
                        ? 'Only organization owners can change tenant identity.'
                        : 'Your role is read-only for tenant identity.'}
                    </p>
                    <Button
                      disabled={!canEdit}
                      loading={mutation.isPending}
                      size="sm"
                      type="submit"
                    >
                      Save changes
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-mint" /> Members
                </CardTitle>
                <p className="mt-1 text-xs text-muted">
                  Roles are enforced by the API on every request.
                </p>
              </div>
              <Badge>{membersQuery.data?.length ?? 0} total</Badge>
            </CardHeader>
            <CardContent className="p-0">
              {membersQuery.isPending ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : membersQuery.isError ? (
                <div className="p-4">
                  <ErrorAlert message={membersQuery.error.message} />
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {membersQuery.data?.map((member) => (
                    <div className="flex items-center gap-3 px-5 py-3.5" key={member.id}>
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#2a3d5c] bg-[#152238] text-[10px] font-semibold text-mint">
                        {member.displayName
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase())
                          .join('')}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-ink">
                          {member.displayName}
                        </p>
                        <p className="truncate text-[10px] text-[#667b9c]">{member.email}</p>
                      </div>
                      <Badge tone={roleTone[member.role]}>{member.role}</Badge>
                      <span className="hidden w-24 text-right text-[10px] text-[#5f7394] sm:block">
                        {formatDate(member.joinedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="border-t border-line px-5 py-3 text-[11px] text-[#667b9c]">
                Invitation and role-management workflows will be added in the next assessment.
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-mint" /> Security posture
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {[
                {
                  icon: KeyRound,
                  title: 'Short-lived access',
                  copy: '15-minute access tokens keep the blast radius small.',
                },
                {
                  icon: Lock,
                  title: 'Rotating refresh',
                  copy: 'One-time refresh tokens with family-wide reuse revocation.',
                },
                {
                  icon: Mail,
                  title: 'Email-based identity',
                  copy: 'Case-insensitive uniqueness; passwords are bcrypt-hashed.',
                },
              ].map((item) => (
                <div className="flex items-start gap-3" key={item.title}>
                  <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[#243651] bg-[#111b2b] text-mint">
                    <item.icon className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink">{item.title}</p>
                    <p className="mt-0.5 text-[11px] leading-4 text-[#667b9c]">{item.copy}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Workspace details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Organization ID</span>
                <span className="max-w-[12rem] truncate font-mono text-[10px] text-ink">
                  {organization?.id}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Created</span>
                <span className="text-ink">
                  {organization ? formatDate(organization.createdAt) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Your role</span>
                <Badge tone={roleTone[session.data?.organization.role ?? 'auditor']}>
                  {session.data?.organization.role}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#7185a5]">Platform admin</span>
                <span className="text-ink">{session.data?.user.platformAdmin ? 'Yes' : 'No'}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
