"""File validation for the document ingestion pipeline."""

from dataclasses import dataclass

# Maximum uploaded document size: 2 MB.
MAX_DOCUMENT_BYTES = 2_000_000

# Allowed MIME types for ingestion.
ALLOWED_MIME_TYPES = {
    "text/plain",
    "text/markdown",
    "text/csv",
    "application/pdf",
    "application/json",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

# Allowed file extensions mapped to MIME types.
EXTENSION_TO_MIME = {
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".csv": "text/csv",
    ".pdf": "application/pdf",
    ".json": "application/json",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


class ValidationError(ValueError):
    """Raised when an uploaded file fails validation."""


@dataclass(frozen=True)
class FileValidationResult:
    filename: str
    mime_type: str
    size_bytes: int
    extension: str


def validate_file(
    filename: str,
    content_bytes: bytes,
    declared_mime_type: str | None = None,
) -> FileValidationResult:
    """Validate an uploaded file's name, size, extension and MIME type.

    Raises :class:`ValidationError` on any policy violation. Never returns
    the raw file content on error paths.
    """
    if not filename or not filename.strip():
        raise ValidationError("Filename is required.")

    name = filename.strip()
    if len(name) > 255:
        raise ValidationError("Filename exceeds 255 characters.")

    # Reject path traversal and hidden files in the original name.
    if ".." in name:
        raise ValidationError("Path traversal in filename is not allowed.")
    base = name.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    if base.startswith("."):
        raise ValidationError("Hidden files are not allowed.")

    if len(content_bytes) == 0:
        raise ValidationError("File is empty.")
    if len(content_bytes) > MAX_DOCUMENT_BYTES:
        raise ValidationError(
            f"File exceeds the {MAX_DOCUMENT_BYTES / 1_000_000:.0f} MB size limit."
        )

    # Determine extension.
    dot = base.rfind(".")
    if dot <= 0 or dot == len(base) - 1:
        raise ValidationError("File must have a recognized extension.")
    ext = base[dot:].lower()
    if ext not in EXTENSION_TO_MIME:
        raise ValidationError(
            f"Unsupported file extension '{ext}'. "
            f"Allowed: {', '.join(sorted(EXTENSION_TO_MIME))}."
        )

    expected_mime = EXTENSION_TO_MIME[ext]
    mime = declared_mime_type or expected_mime
    if declared_mime_type is not None and declared_mime_type != expected_mime:
        raise ValidationError(
            f"Declared MIME type '{declared_mime_type}' does not match "
            f"the extension '{ext}' (expected '{expected_mime}')."
        )
    if mime not in ALLOWED_MIME_TYPES:
        raise ValidationError(f"MIME type '{mime}' is not allowed for ingestion.")

    return FileValidationResult(
        filename=base,
        mime_type=mime,
        size_bytes=len(content_bytes),
        extension=ext,
    )


class IngestionStatus(str):
    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"


ALL_STATUSES = frozenset(
    {
        IngestionStatus.PENDING,
        IngestionStatus.PROCESSING,
        IngestionStatus.READY,
        IngestionStatus.FAILED,
    }
)


def is_terminal(status: str) -> bool:
    return status in {IngestionStatus.READY, IngestionStatus.FAILED}
