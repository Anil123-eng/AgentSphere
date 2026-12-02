import { Network } from 'lucide-react';
import { ModulePlaceholder } from '@/components/module-placeholder';

export default function KnowledgePage() {
  return (
    <ModulePlaceholder
      capabilities={[
        'Knowledge source registry',
        'Deterministic FastAPI chunking',
        'Document content hashing',
        'Chunk lineage and token counts',
      ]}
      description="Knowledge sources, documents and chunks are modelled with tenant-safe foreign keys. Ingestion jobs and retrieval will land here next."
      eyebrow="Knowledge ingestion"
      icon={Network}
      title="Knowledge"
    />
  );
}
