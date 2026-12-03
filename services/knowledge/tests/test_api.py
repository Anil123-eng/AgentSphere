import os
import sys

_repo_root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
_knowledge_dir = os.path.join(_repo_root, "services", "knowledge")
_gateway_dir = os.path.join(_repo_root, "services", "gateway")
_service_dir = _knowledge_dir

# Remove both service directories so only this service's `app` package is importable.
sys.path = [p for p in sys.path if p not in (_knowledge_dir, _gateway_dir)]
sys.path.insert(0, _service_dir)
for _mod in list(sys.modules):
    if _mod == "app" or _mod.startswith("app."):
        del sys.modules[_mod]

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)
TOKEN = get_settings().knowledge_service_token


def test_health_is_public() -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_chunk_requires_service_token() -> None:
    response = client.post("/v1/chunk", json={"text": "tenant private text"})
    assert response.status_code == 401


def test_chunk_accepts_service_token() -> None:
    response = client.post(
        "/v1/chunk",
        headers={"x-service-token": TOKEN, "x-request-id": "test-request"},
        json={"text": "one two three four", "chunk_size": 200},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["chunks"][0]["content"] == "one two three four"
    assert body["idempotent"] is True
    assert response.headers["x-request-id"] == "test-request"


def test_overlap_must_be_less_than_chunk_size() -> None:
    response = client.post(
        "/v1/chunk",
        headers={"x-service-token": TOKEN},
        json={"text": "hello", "chunk_size": 200, "overlap": 200},
    )
    assert response.status_code == 422
