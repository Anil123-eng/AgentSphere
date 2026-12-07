import importlib.util
import os
import sys

_service_dir = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..")
)
_app_dir = os.path.join(_service_dir, "services", "knowledge", "app")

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

from app.validate import (
    ValidationError,
    FileValidationResult,
    IngestionStatus,
    ALL_STATUSES,
    validate_file,
    is_terminal,
)


def test_validate_file_accepted() -> None:
    result = validate_file(
        filename="report.pdf",
        content_bytes=b"%PDF-1.4\ncontent",
        declared_mime_type="application/pdf",
    )
    assert isinstance(result, FileValidationResult)
    assert result.mime_type == "application/pdf"


def test_validate_file_unsupported_extension_rejected() -> None:
    try:
        validate_file(
            filename="data.bin",
            content_bytes=b"binary data",
            declared_mime_type="application/octet-stream",
        )
    except ValidationError as exc:
        assert "Unsupported file extension" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_file_missing_extension_rejected() -> None:
    try:
        validate_file(
            filename="noextension",
            content_bytes=b"some content",
            declared_mime_type="text/plain",
        )
    except ValidationError as exc:
        assert "recognized extension" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_ingestion_status_values() -> None:
    assert IngestionStatus.PROCESSING == "processing"
    assert IngestionStatus.READY == "ready"
    assert IngestionStatus.FAILED == "failed"


def test_all_statuses() -> None:
    assert IngestionStatus.PROCESSING in ALL_STATUSES
    assert IngestionStatus.READY in ALL_STATUSES
    assert IngestionStatus.FAILED in ALL_STATUSES


def test_is_terminal() -> None:
    assert is_terminal(IngestionStatus.READY) is True
    assert is_terminal(IngestionStatus.FAILED) is True
    assert is_terminal(IngestionStatus.PROCESSING) is False
