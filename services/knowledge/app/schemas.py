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


class HealthResponse(BaseModel):
    status: str
    service: str
    timestamp: str
