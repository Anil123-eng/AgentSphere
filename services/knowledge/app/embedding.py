"""Embedding interface for the document pipeline.

The interface is intentionally provider-neutral. A real implementation would
call an embedding model provider; this module defines the contract and a
deterministic local fallback used for tests and offline operation.
"""

from abc import ABC, abstractmethod
from typing import Protocol

import hashlib


class EmbeddingProvider(Protocol):
    """Protocol for embedding providers."""

    def embed(self, text: str) -> list[float]:  # pragma: no cover - interface
        ...


class EmbeddingResult:
    """Result of an embedding call."""

    def __init__(self, vector: list[float], model: str, provider: str) -> None:
        self.vector = vector
        self.model = model
        self.provider = provider


class AbstractEmbeddingProvider(ABC):
    """Abstract base for embedding providers."""

    @property
    @abstractmethod
    def model_name(self) -> str:  # pragma: no cover - interface
        ...

    @abstractmethod
    def embed(self, text: str) -> EmbeddingResult:  # pragma: no cover - interface
        ...


class LocalEmbeddingProvider(AbstractEmbeddingProvider):
    """Deterministic, dependency-free embedding provider.

    Produces a fixed-length vector by hashing the text into buckets. This is
    not suitable for semantic search but is fully deterministic, works offline
    and is useful for tests and local development.
    """

    DIMENSIONS = 128

    @property
    def model_name(self) -> str:
        return "local-hash-v1"

    def embed(self, text: str) -> EmbeddingResult:
        vector = [0.0] * self.DIMENSIONS
        if not text:
            return EmbeddingResult(vector, self.model_name, "local")

        # Fold the SHA-256 digest into dimension buckets deterministically.
        digest = hashlib.sha256(text.encode("utf-8")).digest()
        for i, byte in enumerate(digest):
            vector[i % self.DIMENSIONS] += byte / 255.0
        # Normalize to unit length.
        norm = sum(v * v for v in vector) ** 0.5 or 1.0
        vector = [v / norm for v in vector]
        return EmbeddingResult(vector, self.model_name, "local")


def default_provider() -> EmbeddingProvider:
    """Return the default embedding provider for this service."""
    return LocalEmbeddingProvider()
