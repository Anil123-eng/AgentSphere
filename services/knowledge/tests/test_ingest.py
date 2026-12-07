import importlib.util
import os
import sys

_service_dir = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
)
_app_dir = os.path.join(_service_dir, "services", "knowledge", "app")
_app_main_path = os.path.join(_app_dir, "main.py")

_app_pkg = type(sys)("app")
_app_pkg.__path__ = [_app_dir]
_app_pkg.__file__ = os.path.join(_app_dir, "__init__.py")
_app_pkg.__spec__ = importlib.util.spec_from_loader("app", loader=None)
sys.modules["app"] = _app_pkg

# Clear any cached app submodules from other services so knowledge's
# submodules are loaded fresh.
for _mod in list(sys.modules):
    if _mod.startswith("app."):
        del sys.modules[_mod]

_spec = importlib.util.spec_from_file_location("app.main", _app_main_path)
_app_main = importlib.util.module_from_spec(_spec)
sys.modules["app.main"] = _app_main
_spec.loader.exec_module(_app_main)

from datetime import UTC, datetime
from uuid import uuid4

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)
TOKEN = get_settings().knowledge_service_token


def _ingest_request(**overrides):
    base = {
        "document_id": str(uuid4()),
        "source_name": "test-source",
        "title": "Test Document.txt",
        "mime_type": "text/plain",
        "content": "This is a test document for ingestion. It has enough content to be chunked into multiple pieces for testing purposes.",
        "reindex": False,
    }
    base.update(overrides)
    return base


def test_ingest_happy_path() -> None:
    response = client.post(
        "/v1/ingest",
        headers={"x-service-token": TOKEN},
        json=_ingest_request(),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "ready"
    assert body["chunk_count"] > 0
    assert body["character_count"] > 0
    assert body["content_hash"] != ""


def test_ingest_requires_service_token() -> None:
    response = client.post(
        "/v1/ingest",
        json=_ingest_request(),
    )
    assert response.status_code == 401


def test_ingest_idempotent_same_content() -> None:
    req = _ingest_request()
    r1 = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=req
    )
    r2 = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=req
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["content_hash"] == r2.json()["content_hash"]
    assert r2.json().get("reindexed") is False


def test_ingest_reindex_forces_reprocessing() -> None:
    req = _ingest_request()
    r1 = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=req
    )
    req["reindex"] = True
    r2 = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=req
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r2.json().get("reindexed") is True


def test_ingest_invalid_mime_rejected() -> None:
    response = client.post(
        "/v1/ingest",
        headers={"x-service-token": TOKEN},
        json=_ingest_request(mime_type="application/octet-stream"),
    )
    assert response.status_code == 422, response.text


def test_ingest_status_endpoint() -> None:
    req = _ingest_request()
    create = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=req
    )
    assert create.status_code == 200
    doc_id = create.json()["document_id"]

    response = client.post(
        f"/v1/ingest/{doc_id}/status",
        headers={"x-service-token": TOKEN},
    )
    assert response.status_code == 200
    assert response.json()["document_id"] == doc_id


def test_ingest_status_not_found() -> None:
    response = client.post(
        "/v1/ingest/00000000-0000-0000-0000-000000000000/status",
        headers={"x-service-token": TOKEN},
    )
    assert response.status_code == 422
