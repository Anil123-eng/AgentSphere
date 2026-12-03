"""Request/response schemas for the model gateway (Assessment 06)."""

from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class ProviderKind(str, Enum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    AZURE_OPENAI = "azure_openai"
    OLLAMA = "ollama"
    MOCK = "mock"


class ChatMessage(BaseModel):
    role: str = Field(min_length=1, max_length=50)
    content: str = Field(min_length=1)


class ChatCompletionRequest(BaseModel):
    model: str = Field(min_length=1)
    messages: list[ChatMessage] = Field(min_length=1)
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=1024, ge=1, le=32000)
    stream: bool = False
    provider: ProviderKind | None = None
    fallback_provider: ProviderKind | None = None


class ChatCompletionChoice(BaseModel):
    index: int
    message: ChatMessage
    finish_reason: str | None = None


class ChatCompletionResponse(BaseModel):
    id: str
    model: str
    provider: str
    created: int
    choices: list[ChatCompletionChoice]
    usage: dict[str, int]
    simulated: bool = False


class ProviderConfig(BaseModel):
    kind: ProviderKind
    base_url: str | None = None
    api_key_ref: str | None = None  # reference, never the plaintext key
    timeout_seconds: float = Field(default=30.0, ge=1.0, le=300.0)
    max_retries: int = Field(default=2, ge=0, le=5)
    enabled: bool = True


class ProviderHealth(BaseModel):
    provider: str
    kind: ProviderKind
    status: str  # "healthy" | "degraded" | "unhealthy"
    latency_ms: int | None = None
    error: str | None = None


class GatewayMetrics(BaseModel):
    total_requests: int = 0
    successful_requests: int = 0
    failed_requests: int = 0
    fallback_used: int = 0
    total_input_tokens: int = 0
    total_output_tokens: int = 0
    total_cost_micros: int = 0
    by_provider: dict[str, dict[str, int]] = {}
