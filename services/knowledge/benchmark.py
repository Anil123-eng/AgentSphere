"""Performance benchmarks for the document pipeline (Assessment 05)."""

import time

from app.chunking import chunk_text
from app.schemas import ChunkRequest
from app.embedding import LocalEmbeddingProvider


TEXT = ("AgentSphere keeps tenant knowledge isolated. " * 200).strip()


def bench_chunking() -> float:
    request = ChunkRequest(text=TEXT, chunk_size=500, overlap=50)
    start = time.perf_counter()
    for _ in range(10):
        chunk_text(request)
    elapsed = time.perf_counter() - start
    print(f"chunking: {elapsed / 10:.4f}s per call ({len(chunk_text(request).chunks)} chunks)")
    return elapsed / 10


def bench_embedding() -> float:
    provider = LocalEmbeddingProvider()
    start = time.perf_counter()
    for _ in range(100):
        provider.embed(TEXT[:200])
    elapsed = time.perf_counter() - start
    print(f"embedding: {elapsed / 100*1000:.3f}ms per call")
    return elapsed / 100


if __name__ == "__main__":
    bench_chunking()
    bench_embedding()
