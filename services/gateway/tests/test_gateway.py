"""Tests for the model gateway (Assessment 06)."""

import os
import sys

_repo_root = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
)
_service_dir = os.path.join(_repo_root, "services", "gateway")

# Isolate this service's `app` package: remove every sys.path entry that
# contains a competing `app` package (other AgentSphere services, PeopleCore,
# etc.), then insert this service's directory first. Clear any cached `app`
# modules from a previously imported service.
sys.path = [
    p
    for p in sys.path
    if not os.path.isdir(os.path.join(p, "app"))
    or os.path.normpath(p) == os.path.normpath(_service_dir)
]
if _service_dir not in sys.path:
    sys.path.insert(0, _service_dir)
for _mod in list(sys.modules):
    if _mod == "app" or _mod.startswith("app."):
        del sys.modules[_mod]

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app, raise_server_exceptions=False)


def test_health_is_public() -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_mock_provider_success() -> None:
    response = client.post(
        "/v1/chat/completions",
        json={
            "model": "mock-model",
            "messages": [{"role": "user", "content": "hello"}],
            "provider": "mock",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["provider"] == "mock"
    assert body["simulated"] is True
    assert len(body["choices"]) == 1
    assert body["choices"][0]["message"]["content"]
    assert body["usage"]["input_tokens"] > 0
    assert body["usage"]["output_tokens"] > 0


def test_streaming_endpoint() -> None:
    response = client.post(
        "/v1/chat/completions/stream",
        json={
            "model": "mock-model",
            "messages": [{"role": "user", "content": "stream this"}],
            "provider": "mock",
        },
    )
    assert response.status_code == 200, response.text
    assert "text/event-stream" in response.headers.get("content-type", "")
    text = response.text
    assert "[DONE]" in text


def test_list_providers() -> None:
    response = client.get("/v1/providers")
    assert response.status_code == 200
    body = response.json()
    assert "mock" in body["providers"]


def test_providers_health() -> None:
    response = client.get("/v1/providers/health")
    assert response.status_code == 200
    body = response.json()
    assert len(body) >= 1
    mock_health = next((p for p in body if p["provider"] == "mock"), None)
    assert mock_health is not None
    assert mock_health["status"] == "healthy"


def test_metrics_endpoint() -> None:
    client.post(
        "/v1/chat/completions",
        json={
            "model": "mock-model",
            "messages": [{"role": "user", "content": "metrics test"}],
            "provider": "mock",
        },
    )
    response = client.get("/v1/metrics")
    assert response.status_code == 200
    body = response.json()
    assert body["total_requests"] >= 1
    assert body["successful_requests"] >= 1
    assert body["total_input_tokens"] > 0


def test_invalid_request_rejected() -> None:
    response = client.post(
        "/v1/chat/completions",
        json={"model": "", "messages": []},
    )
    assert response.status_code in (400, 422), response.text
