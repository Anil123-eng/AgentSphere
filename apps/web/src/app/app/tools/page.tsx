'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Globe, Link2, Plus, Power, Wrench } from 'lucide-react';
import type { CreateToolInput, Tool } from '@agentsphere/contracts';
import { createTool, isApiError, listTools, updateTool } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton } from '@/components/ui/feedback';
import { FieldError, FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';

const toolSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    description: z.string().trim().max(1000).optional(),
    kind: z.enum(['http', 'builtin', 'mcp']),
    endpointUrl: z.string().trim().url('Enter a valid URL').optional().or(z.literal('')),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'http' && !value.endpointUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['endpointUrl'],
        message: 'An HTTP endpoint URL is required.',
      });
    }
  });

type ToolValues = z.infer<typeof toolSchema>;

function CreateToolForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<ToolValues>({
    resolver: zodResolver(toolSchema),
    defaultValues: { name: '', description: '', kind: 'builtin', endpointUrl: '' },
  });
  const kind = useWatch({ control, name: 'kind' });

  const mutation = useMutation({
    mutationFn: (values: ToolValues) => {
      const input: CreateToolInput = {
        name: values.name,
        description: values.description ?? '',
        kind: values.kind,
        endpointUrl: values.endpointUrl ? values.endpointUrl : null,
        config: {},
        enabled: true,
      };
      return createTool(input);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tools'] });
      onClose();
    },
  });

  return (
    <form
      className="space-y-5 p-6"
      noValidate
      onSubmit={handleSubmit((values) => mutation.mutate(values))}
    >
      {mutation.isError ? (
        <ErrorAlert
          message={isApiError(mutation.error) ? mutation.error.message : 'The tool could not be saved.'}
        />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-[1.2fr_0.8fr]">
        <div>
          <Label htmlFor="tool-name">Tool name</Label>
          <Input className="mt-2" id="tool-name" placeholder="CRM lookup" {...register('name')} />
          <FieldError message={errors.name?.message} />
        </div>
        <div>
          <Label htmlFor="tool-kind">Kind</Label>
          <select
            className="focus-ring mt-2 h-10 w-full rounded-lg border border-line bg-[#080e18] px-3 text-sm text-ink"
            id="tool-kind"
            {...register('kind')}
          >
            <option value="builtin">Built-in</option>
            <option value="http">HTTP</option>
            <option value="mcp">MCP</option>
          </select>
        </div>
      </div>
      <div>
        <Label htmlFor="tool-description">Description</Label>
        <Textarea
          className="mt-2 min-h-20"
          id="tool-description"
          placeholder="What does this tool do, and when should an agent use it?"
          {...register('description')}
        />
        <FieldError message={errors.description?.message} />
      </div>
      {kind === 'http' ? (
        <div>
          <Label htmlFor="tool-endpoint">Endpoint URL</Label>
          <Input
            className="mt-2"
            id="tool-endpoint"
            placeholder="https://api.example.com/action"
            {...register('endpointUrl')}
          />
          <FieldHint>
            Only http and https endpoints are accepted. External calls remain disabled until the
            provider gateway is enabled.
          </FieldHint>
          <FieldError message={errors.endpointUrl?.message} />
        </div>
      ) : null}
      <div className="flex justify-end gap-2 border-t border-line pt-5">
        <Button onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button loading={mutation.isPending} type="submit">
          <Plus className="h-4 w-4" /> Create tool
        </Button>
      </div>
    </form>
  );
}

function ToolRow({ tool }: { tool: Tool }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => updateTool(tool.id, { enabled: !tool.enabled }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tools'] }),
  });

  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
        {tool.kind === 'http' ? <Globe className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-ink">{tool.name}</p>
          <Badge tone={tool.kind === 'http' ? 'info' : tool.kind === 'mcp' ? 'violet' : 'neutral'}>
            {tool.kind}
          </Badge>
          <Badge tone={tool.enabled ? 'success' : 'warning'}>
            {tool.enabled ? 'enabled' : 'disabled'}
          </Badge>
        </div>
        <p className="mt-1 truncate text-[11px] text-[#667b9c]">
          {tool.description || 'No description'}
        </p>
        {tool.endpointUrl ? (
          <p className="mt-1 flex items-center gap-1 truncate font-mono text-[10px] text-[#5f7394]">
            <Link2 className="h-3 w-3" /> {tool.endpointUrl}
          </p>
        ) : null}
      </div>
      <Button
        loading={mutation.isPending}
        onClick={() => mutation.mutate()}
        size="sm"
        variant="secondary"
      >
        <Power className="h-3.5 w-3.5" /> {tool.enabled ? 'Disable' : 'Enable'}
      </Button>
    </div>
  );
}

export default function ToolsPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const query = useQuery({ queryKey: ['tools'], queryFn: ({ signal }) => listTools(signal) });
  const tools = query.data ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New tool
          </Button>
        }
        description="Register callable capabilities with explicit kinds and endpoint allow-listing. Tools can be attached to workflow steps."
        eyebrow="Tool registry"
        title="Tools"
      />

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-mint" /> Registered tools
          </CardTitle>
          <p className="mt-1 text-xs text-muted">
            {tools.length} tool{tools.length === 1 ? '' : 's'} available to builders and operators.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {query.isError ? (
            <div className="p-4">
              <ErrorAlert message={query.error.message} />
            </div>
          ) : query.isPending ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : tools.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
                <Wrench className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-ink">No tools registered</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                Add a built-in, HTTP, or MCP tool and reference it from a workflow step.
              </p>
              <Button className="mt-4" onClick={() => setCreateOpen(true)} size="sm">
                <Plus className="h-3.5 w-3.5" /> New tool
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {tools.map((tool) => (
                <ToolRow key={tool.id} tool={tool} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {createOpen ? (
        <Modal
          description="Tool execution is simulated until the provider gateway is enabled."
          onClose={() => setCreateOpen(false)}
          open
          title="Register tool"
        >
          <CreateToolForm onClose={() => setCreateOpen(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
