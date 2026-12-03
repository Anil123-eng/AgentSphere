"""Provider abstraction for the model gateway (Assessment 06).

Defines a provider interface, a mock provider for offline/testing use, an
HTTP provider with timeout/retry policy, and a gateway that routes requests
with optional fallback.
"""

from abc import ABC, abstractmethod
import time
from typing import Any

import httpx

from .schemas import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
    ChatCompletionChoice,
    ProviderConfig,
    ProviderKind,
)


class ProviderError(Exception):
    """Raised when a provider call fails after retries."""

    def __init__(self, provider: str, message: str, status_code: int | None = None):
        super().__init__(message)
        self.provider = provider
        self.message = message
        self.status_code = status_code


class AbstractProvider(ABC):
    """Interface for model providers."""

    @property
    @abstractmethod
    def kind(self) -> ProviderKind:
        ...

    @property
    @abstractmethod
    def name(self) -> str:
        ...

    @abstractmethod
    async def complete(self, request: ChatCompletionRequest) -> ChatCompletionResponse:
        ...

    @abstractmethod
    async def health(self) -> dict[str, Any]:
        ...


class MockProvider(AbstractProvider):
    """Deterministic mock provider for offline development and tests."""

    def __init__(self, config: ProviderConfig):
        self._config = config

    @property
    def kind(self) -> ProviderKind:
        return ProviderKind.MOCK

    @property
    def name(self) -> str:
        return "mock"

    async def complete(self, request: ChatCompletionRequest) -> ChatCompletionResponse:
        # Simulate a small deterministic latency.
        await _sleep(0.01)
        last_user = next(
            (m.content for m in reversed(request.messages) if m.role == "user"), ""
        )
        output_text = f"Mock response to: {last_user[:80]}"
        input_tokens = max(1, len(" ".join(m.content for m in request.messages)) // 4)
        output_tokens = max(1, len(output_text) // 4)
        return ChatCompletionResponse(
            id="mock-1",
            model=request.model,
            provider="mock",
            created=int(time.time()),
            choices=[
                ChatCompletionChoice(
                    index=0,
                    message=ChatMessage(role="assistant", content=output_text),
                    finish_reason="stop",
                )
            ],
            usage={
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "total_tokens": input_tokens + output_tokens,
            },
            simulated=True,
        )

    async def health(self) -> dict[str, Any]:
        return {"status": "healthy", "latency_ms": 1}


class HttpProvider(AbstractProvider):
    """HTTP provider with configurable timeout and retry policy."""

    def __init__(self, config: ProviderConfig):
        self._config = config
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(config.timeout_seconds),
            base_url=config.base_url,
        )

    @property
    def kind(self) -> ProviderKind:
        return self._config.kind

    @property
    def name(self) -> str:
        return self._config.kind.value

    async def complete(self, request: ChatCompletionRequest) -> ChatCompletionResponse:
        last_error: Exception | None = None
        for attempt in range(self._config.max_retries + 1):
            try:
                return await self._attempt(request)
            except ProviderError as exc:
                last_error = exc
                if attempt < self._config.max_retries:
                    await _sleep(0.1 * (attempt + 1))
                    continue
                raise
        assert last_error is not None
        raise last_error

    async def _attempt(self, request: ChatCompletionRequest) -> ChatCompletionResponse:
        start = time.perf_counter()
        try:
            response = await self._client.post(
                "/v1/chat/completions",
                json={
                    "model": request.model,
                    "messages": [m.model_dump() for m in request.messages],
                    "temperature": request.temperature,
                    "max_tokens": request.max_tokens,
                    "stream": False,
                },
            )
        except httpx.TimeoutException as exc:
            raise ProviderError(self.name, "request timed out", status_code=504) from exc
        except httpx.RequestError as exc:
            raise ProviderError(self.name, f"request failed: {exc}") from exc

        latency_ms = int((time.perf_counter() - start) * 1000)

        if response.status_code >= 400:
            raise ProviderError(
                self.name,
                f"provider returned HTTP {response.status_code}",
                status_code=response.status_code,
            )

        data = response.json()
        choices = data.get("choices", [])
        if not choices:
            raise ProviderError(self.name, "provider returned no choices")

        choice = choices[0]
        message = choice.get("message", {})
        usage = data.get("usage", {})

        return ChatCompletionResponse(
            id=data.get("id", "unknown"),
            model=request.model,
            provider=self.name,
            created=int(time.time()),
            choices=[
                ChatCompletionChoice(
                    index=0,
                    message=ChatMessage(
                        role=message.get("role", "assistant"),
                        content=message.get("content", ""),
                    ),
                    finish_reason=choice.get("finish_reason"),
                )
            ],
            usage={
                "input_tokens": usage.get("prompt_tokens", 0),
                "output_tokens": usage.get("completion_tokens", 0),
                "total_tokens": usage.get("total_tokens", 0),
            },
            simulated=False,
        )

    async def health(self) -> dict[str, Any]:
        start = time.perf_counter()
        try:
            await self._client.get("/healthz", timeout=httpx.Timeout(5.0))
            latency_ms = int((time.perf_counter() - start) * 1000)
            return {"status": "healthy", "latency_ms": latency_ms}
        except Exception as exc:  # pragma: no cover - network failure
            return {"status": "unhealthy", "latency_ms": None, "error": str(exc)}

    async def aclose(self) -> None:
        await self._client.aclose()


async def _sleep(seconds: float) -> None:
    import anyio

    await anyio.sleep(seconds)


class Gateway:
    """Routes chat completion requests to providers with optional fallback."""

    def __init__(self) -> None:
        self._providers: dict[str, AbstractProvider] = {}
        self._metrics = _Metrics()

    def register(self, name: str, provider: AbstractProvider) -> None:
        self._providers[name] = provider

    def get(self, name: str) -> AbstractProvider:
        if name not in self._providers:
            raise ProviderError(name, f"provider '{name}' is not registered")
        return self._providers[name]

    def list_providers(self) -> list[str]:
        return sorted(self._providers.keys())

    async def complete(
        self,
        request: ChatCompletionRequest,
    ) -> ChatCompletionResponse:
        primary_name = request.provider or "mock"
        fallback_name = request.fallback_provider

        # Try primary provider.
        try:
            provider = self.get(primary_name)
            response = await provider.complete(request)
            self._metrics.record_success(primary_name, response.usage)
            return response
        except ProviderError as exc:
            self._metrics.record_failure(primary_name)
            # If no fallback configured, re-raise.
            if not fallback_name or fallback_name == primary_name:
                raise
            # Try fallback provider.
            try:
                fallback = self.get(fallback_name)
                response = await fallback.complete(request)
                self._metrics.record_success(fallback_name, response.usage, fallback_used=True)
                return response
            except ProviderError as exc2:
                self._metrics.record_failure(fallback_name)
                raise ProviderError(
                    primary_name,
                    f"primary failed: {exc.message}; fallback '{fallback_name}' failed: {exc2.message}",
                ) from exc2

    async def health_all(self) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for name, provider in self._providers.items():
            result = await provider.health()
            results.append(
                {
                    "provider": name,
                    "kind": provider.kind.value,
                    "status": result.get("status", "unknown"),
                    "latency_ms": result.get("latency_ms"),
                    "error": result.get("error"),
                }
            )
        return results

    def metrics(self) -> dict[str, Any]:
        return self._metrics.snapshot()

    async def aclose(self) -> None:
        for provider in self._providers.values():
            if hasattr(provider, "aclose"):
                await provider.aclose()  # type: ignore[attr-defined]


class _Metrics:
    def __init__(self) -> None:
        self.total_requests = 0
        self.successful_requests = 0
        self.failed_requests = 0
        self.fallback_used = 0
        self.total_input_tokens = 0
        self.total_output_tokens = 0
        self.total_cost_micros = 0
        self.by_provider: dict[str, dict[str, int]] = {}

    def record_success(
        self,
        provider: str,
        usage: dict[str, int],
        fallback_used: bool = False,
    ) -> None:
        self.total_requests += 1
        self.successful_requests += 1
        if fallback_used:
            self.fallback_used += 1
        self.total_input_tokens += usage.get("input_tokens", 0)
        self.total_output_tokens += usage.get("output_tokens", 0)
        self.total_cost_micros += usage.get("input_tokens", 0) + usage.get("output_tokens", 0) * 3
        bucket = self.by_provider.setdefault(
            provider, {"requests": 0, "input_tokens": 0, "output_tokens": 0, "cost_micros": 0}
        )
        bucket["requests"] += 1
        bucket["input_tokens"] += usage.get("input_tokens", 0)
        bucket["output_tokens"] += usage.get("output_tokens", 0)
        bucket["cost_micros"] += usage.get("input_tokens", 0) + usage.get("output_tokens", 0) * 3

    def record_failure(self, provider: str) -> None:
        self.total_requests += 1
        self.failed_requests += 1

    def snapshot(self) -> dict[str, Any]:
        return {
            "total_requests": self.total_requests,
            "successful_requests": self.successful_requests,
            "failed_requests": self.failed_requests,
            "fallback_used": self.fallback_used,
            "total_input_tokens": self.total_input_tokens,
            "total_output_tokens": self.total_output_tokens,
            "total_cost_micros": self.total_cost_micros,
            "by_provider": dict(self.by_provider),
        }
