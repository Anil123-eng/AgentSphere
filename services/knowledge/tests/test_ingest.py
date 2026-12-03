import os
import sys

_repo_root = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
)
_service_dir = os.path.join(_repo_root, "services", "knowledge")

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
