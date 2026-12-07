import hashlib
import math
import time

from .schemas import Chunk, ChunkRequest, ChunkResponse


# A provider-neutral approximation. It is deliberately not used for billing.
def estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, math.ceil(len(text) / 4))


def _find_boundary(text: str, start: int, end: int, minimum: int) -> int:
    window = text[start:end]
    if len(window) <= minimum:
        return end

    for separator in ("\n\n", "\n", ". ", "! ", "? ", "; ", " "):
        index = window.rfind(separator)
        if index >= minimum:
            return start + index + len(separator)
    return end


def chunk_text(request: ChunkRequest) -> ChunkResponse:
    started = time.perf_counter()
    text = request.text.replace("\r\n", "\n").replace("\r", "\n").strip()
    chunks: list[Chunk] = []
    start = 0
    minimum_boundary = int(request.chunk_size * 0.6)

    while start < len(text):
        end = min(start + request.chunk_size, len(text))
        if end < len(text):
            end = _find_boundary(text, start, end, minimum_boundary)

        raw = text[start:end]
        content = raw.strip()
        if content:
            leading_trim = len(raw) - len(raw.lstrip())
            trailing_trim = len(raw) - len(raw.rstrip())
            chunks.append(
                Chunk(
                    index=len(chunks),
                    content=content,
                    token_count=estimate_tokens(content),
                    start_char=start + leading_trim,
                    end_char=end - trailing_trim,
                )
            )

        if end >= len(text):
            break

        next_start = max(end - request.overlap, start + 1)
        if request.preserve_paragraphs:
            paragraph = text.rfind("\n\n", next_start, end)
            if paragraph > start:
                next_start = paragraph + 2
        start = next_start

    checksum = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return ChunkResponse(
        document_id=request.document_id,
        checksum=checksum,
        chunks=chunks,
        total_characters=len(text),
        total_tokens=sum(chunk.token_count for chunk in chunks),
        processing_ms=round((time.perf_counter() - started) * 1000, 2),
    )
