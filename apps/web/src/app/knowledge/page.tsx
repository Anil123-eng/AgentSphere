'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Database, AlertCircle, LogIn, ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/ui/feedback';
import { FieldError, Input, Label } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Navbar } from '@/components/navbar';

interface KnowledgeDocument {
  id: string;
  title: string;
  source?: string | null;
  source_type?: string | null;
  chunk_count?: number | null;
}

export default function KnowledgePage() {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/v1/knowledge/documents?page=1&pageSize=20`, {
          credentials: 'include',
          headers: { accept: 'application/json' },
        });

        if (!response.ok) {
          if (response.status === 401) {
            setError('Please sign in to view your knowledge documents.');
            return;
          }
          const body = await response.json().catch(() => null);
          setError(body?.error?.message || 'Failed to load knowledge documents.');
          return;
        }

        const data = await response.json();
        if (!cancelled) {
          setDocuments(data.data ?? []);
        }
      } catch {
        if (!cancelled) {
          setError('Could not reach the API. Make sure the backend is running on port 4000.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-20">
          <div className="flex h-6 w-6 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
          <p className="mt-4 text-sm text-slate-600">Loading knowledge…</p>
        </main>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-20">
          <div className="max-w-md text-center">
            <div className="flex items-center justify-center mb-6">
              <div className="rounded-full bg-red-50 p-3 text-red-500">
                <AlertCircle className="h-6 w-6" />
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Knowledge</h1>
            <p className="mt-3 text-slate-600">{error}</p>
            {error.includes('sign in') && (
              <Link
                href="/login"
                className="mt-6 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 shadow-sm"
              >
                <LogIn className="h-4 w-4" /> Sign in
              </Link>
            )}
          </div>
        </main>
      </div>
    );
  }

  const filtered = documents.filter((d) =>
    d.title?.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Navbar />
      <main className="flex-1 px-6 py-8">
        <div className="mx-auto max-w-5xl">
          <PageHeader
            eyebrow="Knowledge pipeline"
            title="Knowledge"
            description="Upload, chunk and index documents. Deterministic processing in FastAPI with PostgreSQL as the metadata store."
          />

          <div className="mt-6 grid gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:w-80">
              <Label htmlFor="knowledge-search">Search documents</Label>
              <div className="relative mt-2">
                <Input
                  className="pl-10"
                  id="knowledge-search"
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by document title…"
                  value={search}
                />
                <Database className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              </div>
              <FieldError message={undefined} />
            </div>
            <Link href="/login" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium transition-colors hover:bg-blue-700 shadow-sm">
              Sign in to manage knowledge
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
                <div className="grid h-12 w-12 place-items-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                  <Database className="h-5 w-5" />
                </div>
                <p className="mt-4 text-sm font-medium text-slate-900">
                  {search ? 'No documents match your search.' : 'No documents yet'}
                </p>
                <p className="mt-1 max-w-md text-xs leading-5 text-slate-600">
                  {search ? 'Try adjusting your search.' : 'Sign in to upload and index your knowledge documents.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] uppercase tracking-[0.14em] text-slate-500">
                      <th className="px-5 py-3 font-medium">Document</th>
                      <th className="px-5 py-3 font-medium">Source</th>
                      <th className="px-5 py-3 font-medium">Chunks</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((doc) => (
                      <tr key={doc.id} className="group transition-colors hover:bg-slate-50/50">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-blue-50 text-blue-600">
                              <Database className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-900 group-hover:text-blue-600">
                                {doc.title}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {doc.source || 'No source'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                          {doc.source_type || 'document'}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="font-mono text-xs text-slate-500">{doc.chunk_count ?? 0}</span>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone="success">Indexed</Badge>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href="/login"
                            className="focus-ring inline-flex items-center rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="mt-6 text-xs text-center text-slate-400">
            Showing {filtered.length} document{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>
      </main>
    </div>
  );
}
