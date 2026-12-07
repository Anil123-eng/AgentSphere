"""Tests for the model gateway (Assessment 06)."""

import importlib.util
import os
import sys

_service_dir = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
)
_app_dir = os.path.join(_service_dir, "services", "gateway", "app")
_app_main_path = os.path.join(_app_dir, "main.py")

# Build a clean `app` package from this service's directory only, bypassing
# sys.path entirely so competing `app` packages (PeopleCore editable installs,
# other services) cannot shadow it.
_app_pkg = importlib.util.module_from_spec(
    importlib.util.spec_from_loader("app", loader=None)
)
_app_pkg.__path__ = [_app_dir]
_app_pkg.__file__ = os.path.join(_app_dir, "__init__.py")
sys.modules["app"] = _app_pkg

# Drop any cached app.* modules from previously imported services so every
# submodule loads fresh from this service's directory.
for _mod in list(sys.modules):
    if _mod.startswith("app."):
        del sys.modules[_mod]

_spec = importlib.util.spec_from_file_location("app.main", _app_main_path)
_app_main = importlib.util.module_from_spec(_spec)
sys.modules["app.main"] = _app_main
_spec.loader.exec_module(_app_main)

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
