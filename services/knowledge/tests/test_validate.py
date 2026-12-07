from app.validate import (
    ALL_STATUSES,
    FileValidationResult,
    IngestionStatus,
    ValidationError,
    is_terminal,
    validate_file,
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
