# Assessment 05 — Python document pipeline

This increment extends the FastAPI knowledge service into a full document
ingestion pipeline: file validation, multi-format text extraction, a
provider-neutral embedding interface, ingestion status tracking, and
repeatable re-indexing.

## What was added

- **File validation** (`services/knowledge/app/validate.py`) — validates
  filename (no path traversal, no hidden files), extension, MIME type and
  size (2 MB cap). Rejects mismatched declared MIME types. Never returns
  raw content on error paths.
- **Text extraction** (`services/knowledge/app/extraction.py`) — extractor
  registry for `text/plain`, `text/markdown`, `text/csv`,
  `application/json`, `application/pdf` (pypdf) and DOCX (python-docx).
  Plain-text formats pass through; binary formats require optional
  dependencies and fail closed with a safe error when absent.
- **Embedding interface** (`services/knowledge/app/embedding.py`) —
  provider-neutral protocol with a deterministic local hash-based
  fallback (128 dimensions, normalized, offline, no external deps).
- **Ingestion API** (`services/knowledge/app/main.py`) — `POST /v1/ingest`
  validates, extracts, chunks, embeds and returns an `IngestResponse`.
  Idempotent by content hash; `reindex: true` forces reprocessing.
  `POST /v1/ingest/{document_id}/status` and `POST /v1/reindex` for
  lifecycle management.
- **Tests** (`services/knowledge/tests/test_validate.py`,
  `test_extraction.py`, `test_embedding.py`, `test_ingest.py`) — cover
  success paths, invalid input, unauthorized access, missing optional
  dependencies, idempotency and re-indexing.
- **Benchmark** (`services/knowledge/benchmark.py`) — chunking and
  embedding throughput measurements.

## Setup

```bash
cd services/knowledge
python -m venv .venv
.venv\Scripts\pip install -e ".[dev]"   # Windows
# source .venv/bin/activate && pip install -e ".[dev]"  # macOS/Linux
```

Run tests:

```bash
.venv\Scripts\python -m pytest tests/
```

Run benchmarks:

```bash
.venv\Scripts\python benchmark.py
```

## Design decisions

- **Fail closed on missing extractors.** PDF and DOCX extraction raise a
  clear `422` when `pypdf`/`python-docx` are not installed, rather than
  silently returning empty text.
- **Provider-neutral embeddings.** The `EmbeddingProvider` protocol lets
  production swap in a real embedding model without changing the pipeline.
- **Idempotent by content hash.** Re-ingesting identical content returns
  the stored result unless `reindex` is set, preventing duplicate chunk
  writes.
- **Stateless service boundary.** The knowledge service owns processing;
  PostgreSQL metadata (documents, chunks, status) remains owned by the
  Express API.

## Safe errors

Invalid input returns `422 INVALID_PROCESSING_REQUEST` with a stable
message. Missing authentication returns `401`. No stack traces or
internal details are exposed.
