from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class ChunkRequest(BaseModel):
    document_id: UUID | None = None
    text: str = Field(min_length=1, max_length=2_000_000)
    chunk_size: int = Field(default=900, ge=200, le=8_000)
    overlap: int = Field(default=120, ge=0, le=2_000)
    preserve_paragraphs: bool = True

    @model_validator(mode="after")
    def validate_overlap(self) -> "ChunkRequest":
        if self.overlap >= self.chunk_size:
            raise ValueError("overlap must be smaller than chunk_size")
        if len(self.text) > 2_000_000:
            raise ValueError("text exceeds the maximum document size")
        return self


class Chunk(BaseModel):
    index: int
    content: str
    token_count: int
    start_char: int
    end_char: int


class ChunkResponse(BaseModel):
    document_id: UUID | None
    checksum: str
    chunks: list[Chunk]
    total_characters: int
    total_tokens: int
    processing_ms: float
    idempotent: bool = True


# ---------------------------------------------------------------------------
# Ingestion schemas (Assessment 05)
# ---------------------------------------------------------------------------

class IngestRequest(BaseModel):
    document_id: UUID | None = None
    source_name: str = Field(default="Manual uploads", min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=300)
    mime_type: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1, max_length=2_000_000)
    reindex: bool = False


class IngestedChunk(BaseModel):
    chunk_index: int
    content: str
    token_count: int
    start_char: int
    end_char: int
    embedding: list[float] | None = None


class IngestResponse(BaseModel):
    document_id: UUID
    source_name: str
    title: str
    mime_type: str
    status: str
    content_hash: str
    character_count: int
    chunk_count: int
    chunks: list[IngestedChunk]
    processing_ms: float
    reindexed: bool = False


class ReindexRequest(BaseModel):
    document_id: UUID


class ReindexResponse(BaseModel):
    document_id: UUID
    status: str
    chunk_count: int
    processing_ms: float


class HealthResponse(BaseModel):
    status: str
    service: str
    timestamp: str
