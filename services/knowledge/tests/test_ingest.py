from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)
TOKEN = get_settings().knowledge_service_token


def test_ingest_plain_text_success() -> None:
    response = client.post(
        "/v1/ingest",
        headers={"x-service-token": TOKEN},
        json={
            "title": "hello.txt",
            "mime_type": "text/plain",
            "content": "hello world",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "ready"
    assert body["chunk_count"] >= 1
    assert body["character_count"] > 0
    assert body["content_hash"]
    assert body["reindexed"] is False


def test_ingest_requires_service_token() -> None:
    response = client.post(
        "/v1/ingest",
        json={"title": "x.txt", "mime_type": "text/plain", "content": "hello"},
    )
    assert response.status_code == 401


def test_ingest_rejects_unsupported_extension() -> None:
    response = client.post(
        "/v1/ingest",
        headers={"x-service-token": TOKEN},
        json={
            "title": "script.exe",
            "mime_type": "application/octet-stream",
            "content": "print('hi')",
        },
    )
    assert response.status_code == 422


def test_ingest_rejects_empty_content() -> None:
    response = client.post(
        "/v1/ingest",
        headers={"x-service-token": TOKEN},
        json={"title": "empty.txt", "mime_type": "text/plain", "content": ""},
    )
    assert response.status_code == 422


def test_ingest_is_idempotent() -> None:
    payload = {
        "title": "idem.txt",
        "mime_type": "text/plain",
        "content": "idempotent content",
    }
    first = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=payload
    )
    second = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=payload
    )
    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["content_hash"] == second.json()["content_hash"]
    assert first.json()["reindexed"] is False
    assert second.json()["reindexed"] is False


def test_ingest_reindex_forces_reprocessing() -> None:
    payload = {
        "title": "reindex.txt",
        "mime_type": "text/plain",
        "content": "reindex me",
    }
    first = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=payload
    )
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["reindexed"] is False

    payload["reindex"] = True
    second = client.post(
        "/v1/ingest", headers={"x-service-token": TOKEN}, json=payload
    )
    assert second.status_code == 200
    assert second.json()["reindexed"] is True


def test_ingest_chunks_have_embeddings() -> None:
    response = client.post(
        "/v1/ingest",
        headers={"x-service-token": TOKEN},
        json={
            "title": "embed.txt",
            "mime_type": "text/plain",
            "content": "embedding test content",
        },
    )
    assert response.status_code == 200
    body = response.json()
    for chunk in body["chunks"]:
        assert "embedding" in chunk
        assert len(chunk["embedding"]) == 128
