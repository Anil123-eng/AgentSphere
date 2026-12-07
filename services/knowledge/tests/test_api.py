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
