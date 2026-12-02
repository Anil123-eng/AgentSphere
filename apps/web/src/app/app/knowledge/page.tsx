'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FileText, Network, Plus, Trash2, Upload } from 'lucide-react';
import type { CreateKnowledgeDocumentInput } from '@agentsphere/contracts';
import {
  createKnowledgeDocument,
  deleteKnowledgeDocument,
  getKnowledgeDocument,
  isApiError,
  listKnowledgeDocuments,
} from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert, PageHeader, Skeleton, SuccessAlert } from '@/components/ui/feedback';
import { FieldError, FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { formatRelative } from '@/lib/utils';

const uploadSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(300),
  sourceName: z.string().trim().min(2).max(120).optional(),
  content: z
    .string()
    .trim()
    .min(20, 'Content must be at least 20 characters')
    .max(200_000, 'Content must be 200,000 characters or less'),
});

type UploadValues = z.infer<typeof uploadSchema>;

function UploadForm({
  onClose,
  onUploaded,
}: {
  onClose: () => void;
  onUploaded: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<UploadValues>({
    resolver: zodResolver(uploadSchema),
    defaultValues: {
      title: '',
      sourceName: 'Manual uploads',
      content: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: UploadValues) => {
      const input: CreateKnowledgeDocumentInput = {
        title: values.title,
        content: values.content,
        mimeType: 'text/plain',
        ...(values.sourceName ? { sourceName: values.sourceName } : {}),
      };
      return createKnowledgeDocument(input);
    },
    onSuccess: (document) => {
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] });
      onUploaded(document.id);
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
          message={
            isApiError(mutation.error) ? mutation.error.message : 'The document could not be saved.'
          }
        />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="knowledge-title">Title</Label>
          <Input
            className="mt-2"
            id="knowledge-title"
            placeholder="Refund policy"
            {...register('title')}
          />
          <FieldError message={errors.title?.message} />
        </div>
        <div>
          <Label htmlFor="knowledge-source">Source name</Label>
          <Input
            className="mt-2"
            id="knowledge-source"
            placeholder="Product docs"
            {...register('sourceName')}
          />
          <FieldError message={errors.sourceName?.message} />
        </div>
      </div>
      <div>
        <Label htmlFor="knowledge-content">Document text</Label>
        <Textarea
          className="mt-2 min-h-64 font-mono text-xs"
          id="knowledge-content"
          placeholder="Paste plain text or Markdown. Paragraphs are preserved and chunked deterministically."
          {...register('content')}
        />
        <FieldHint>
          Content is hashed to reject duplicate uploads per source. The FastAPI service performs
          chunking with a deterministic local fallback.
        </FieldHint>
        <FieldError message={errors.content?.message} />
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-5">
        <Button onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button loading={mutation.isPending} type="submit">
          <Upload className="h-4 w-4" /> Upload and chunk
        </Button>
      </div>
    </form>
  );
}

export default function KnowledgePage() {
  const queryClient = useQueryClient();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['knowledge', 'documents'],
    queryFn: ({ signal }) => listKnowledgeDocuments(signal),
  });
  const documents = listQuery.data ?? [];
  const activeId = selectedId ?? documents[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ['knowledge', 'document', activeId],
    queryFn: ({ signal }) => getKnowledgeDocument(activeId!, signal),
    enabled: Boolean(activeId),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteKnowledgeDocument(id),
    onSuccess: () => {
      setSelectedId(null);
      setNotice('Knowledge document deleted.');
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] });
    },
  });

  return (
    <div className="animate-fade-up">
      <PageHeader
        actions={
          <Button onClick={() => setUploadOpen(true)}>
            <Plus className="h-4 w-4" /> Upload document
          </Button>
        }
        description="Upload plain text or Markdown. The backend chunks content, stores token counts and keeps document lineage per tenant."
        eyebrow="Knowledge ingestion"
        title="Knowledge"
      />

      {notice ? (
        <div className="mb-5">
          <SuccessAlert message={notice} />
        </div>
      ) : null}
      {listQuery.isError ? (
        <div className="mb-5">
          <ErrorAlert message={listQuery.error.message} />
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Network className="h-4 w-4 text-mint" /> Documents
            </CardTitle>
            <p className="mt-1 text-xs text-muted">
              {documents.length} document{documents.length === 1 ? '' : 's'} in this organization
            </p>
          </CardHeader>
          <CardContent className="p-0">
            {listQuery.isPending ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : documents.length === 0 ? (
              <div className="px-5 py-14 text-center">
                <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-mint/20 bg-mint/8 text-mint">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-medium text-ink">No knowledge yet</p>
                <p className="mt-1 text-xs leading-5 text-muted">
                  Upload the first document to ground agent runs in your own content.
                </p>
                <Button className="mt-4" onClick={() => setUploadOpen(true)} size="sm">
                  <Plus className="h-3.5 w-3.5" /> Upload document
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {documents.map((document) => (
                  <button
                    className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                      activeId === document.id ? 'bg-mint/[0.04]' : 'hover:bg-white/[0.025]'
                    }`}
                    key={document.id}
                    onClick={() => setSelectedId(document.id)}
                    type="button"
                  >
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#243651] bg-[#111b2b] text-[#8ea0bf]">
                      <FileText className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-ink">{document.title}</p>
                      <p className="mt-0.5 truncate text-[10px] text-[#5f7394]">
                        {document.sourceName} · {document.chunkCount} chunks ·{' '}
                        {formatRelative(document.createdAt)}
                      </p>
                    </div>
                    <Badge tone={document.status === 'ready' ? 'success' : 'warning'}>
                      {document.status}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-mint" />
                {detailQuery.data?.title ?? 'Document detail'}
              </CardTitle>
              <p className="mt-1 text-xs text-muted">
                {detailQuery.data
                  ? `${detailQuery.data.characterCount.toLocaleString()} characters · ${detailQuery.data.chunkCount} chunks`
                  : 'Select a document to inspect its chunks.'}
              </p>
            </div>
            {activeId ? (
              <Button
                aria-label="Delete document"
                loading={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(activeId)}
                size="icon"
                variant="ghost"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {deleteMutation.isError ? (
              <div className="mb-4">
                <ErrorAlert
                  message={
                    isApiError(deleteMutation.error)
                      ? deleteMutation.error.message
                      : 'The document could not be deleted.'
                  }
                />
              </div>
            ) : null}
            {detailQuery.isPending && activeId ? (
              <div className="space-y-2">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : detailQuery.data ? (
              <div className="max-h-[34rem] space-y-3 overflow-y-auto pr-1">
                {detailQuery.data.chunks.map((chunk) => (
                  <div className="rounded-lg border border-line bg-[#070d16] p-3" key={chunk.id}>
                    <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-wide text-[#5f7394]">
                      <span>Chunk {chunk.chunkIndex + 1}</span>
                      <span>{chunk.tokenCount} tokens</span>
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-6 text-[#a9b8d0]">
                      {chunk.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid min-h-56 place-items-center text-center">
                <p className="max-w-sm text-xs leading-5 text-muted">
                  Documents are chunked by the FastAPI knowledge service and stored with tenant-safe
                  foreign keys. Upload a document to view its chunks here.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {uploadOpen ? (
        <Modal
          description="The document is chunked and stored through the authenticated API."
          onClose={() => setUploadOpen(false)}
          open
          title="Upload knowledge document"
        >
          <UploadForm onClose={() => setUploadOpen(false)} onUploaded={setSelectedId} />
        </Modal>
      ) : null}
    </div>
  );
}
