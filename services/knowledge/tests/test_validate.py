from app.validate import (
    ValidationError,
    FileValidationResult,
    IngestionStatus,
    ALL_STATUSES,
    is_terminal,
    validate_file,
)


def test_validate_plain_text_success() -> None:
    result = validate_file("notes.txt", b"hello world")
    assert result.filename == "notes.txt"
    assert result.mime_type == "text/plain"
    assert result.size_bytes == 11
    assert result.extension == ".txt"


def test_validate_markdown_success() -> None:
    result = validate_file("readme.md", b"# Hello")
    assert result.mime_type == "text/markdown"


def test_validate_rejects_empty_filename() -> None:
    try:
        validate_file("", b"hello")
    except ValidationError as exc:
        assert "Filename is required" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_rejects_path_traversal() -> None:
    try:
        validate_file("../secret.txt", b"hello")
    except ValidationError:
        pass
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_rejects_hidden_file() -> None:
    try:
        validate_file(".env", b"hello")
    except ValidationError:
        pass
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_rejects_empty_file() -> None:
    try:
        validate_file("empty.txt", b"")
    except ValidationError as exc:
        assert "empty" in str(exc).lower()
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_rejects_unsupported_extension() -> None:
    try:
        validate_file("script.exe", b"print('hi')")
    except ValidationError as exc:
        assert "Unsupported file extension" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_rejects_oversized_file() -> None:
    try:
        validate_file("big.txt", b"x" * 2_000_001)
    except ValidationError as exc:
        assert "exceeds" in str(exc).lower()
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_validate_declared_mime_mismatch_rejected() -> None:
    try:
        validate_file("notes.txt", b"hello", declared_mime_type="application/pdf")
    except ValidationError as exc:
        assert "does not match" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_ingestion_statuses() -> None:
    assert IngestionStatus.PENDING == "pending"
    assert IngestionStatus.PROCESSING == "processing"
    assert IngestionStatus.READY == "ready"
    assert IngestionStatus.FAILED == "failed"
    assert ALL_STATUSES == frozenset(
        {"pending", "processing", "ready", "failed"}
    )
    assert is_terminal("ready") is True
    assert is_terminal("failed") is True
    assert is_terminal("pending") is False
    assert is_terminal("processing") is False
