"""Text extraction from supported document formats."""

from io import BytesIO
from typing import Protocol

from .validate import ValidationError


class Extractor(Protocol):
    """Protocol for text extractors."""

    def extract(self, data: bytes, mime_type: str) -> str:  # pragma: no cover - interface
        ...


class PlainTextExtractor:
    """Extract text from plain text / markdown / CSV / JSON files."""

    def extract(self, data: bytes, mime_type: str) -> str:
        try:
            return data.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValidationError("File is not valid UTF-8 text.") from exc


class PdfExtractor:
    """Extract text from PDF files using pypdf when available."""

    def extract(self, data: bytes, mime_type: str) -> str:
        try:
            from pypdf import PdfReader
            from pypdf.errors import PdfStreamError
        except ImportError as exc:
            raise ValidationError(
                "PDF extraction requires the 'pypdf' optional dependency."
            ) from exc

        try:
            reader = PdfReader(BytesIO(data))
        except PdfStreamError as exc:
            raise ValidationError("Invalid or unreadable PDF file.") from exc
        except Exception as exc:  # pragma: no cover - defensive
            raise ValidationError("PDF extraction failed.") from exc

        parts: list[str] = []
        for page in reader.pages:
            try:
                parts.append(page.extract_text() or "")
            except Exception:  # pragma: no cover - defensive per page
                parts.append("")
        text = "\n".join(parts).strip()
        if not text:
            raise ValidationError("No extractable text found in PDF.")
        return text
class DocxExtractor:
    """Extract text from DOCX files using python-docx when available."""

    def extract(self, data: bytes, mime_type: str) -> str:
        try:
            from docx import Document
        except ImportError as exc:
            raise ValidationError(
                "DOCX extraction requires the 'python-docx' optional dependency."
            ) from exc

        document = Document(BytesIO(data))
        parts = [p.text for p in document.paragraphs if p.text]
        text = "\n".join(parts).strip()
        if not text:
            raise ValidationError("No extractable text found in DOCX.")
        return text


# Registry keyed by MIME type.
EXTRACTORS: dict[str, Extractor] = {
    "text/plain": PlainTextExtractor(),
    "text/markdown": PlainTextExtractor(),
    "text/csv": PlainTextExtractor(),
    "application/json": PlainTextExtractor(),
    "application/pdf": PdfExtractor(),
    "application/msword": DocxExtractor(),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": DocxExtractor(),
}


def extract_text(data: bytes, mime_type: str) -> str:
    """Extract text from ``data`` using the extractor registered for ``mime_type``.

    Raises :class:`ValidationError` when the format is unsupported or text
    cannot be extracted.
    """
    extractor = EXTRACTORS.get(mime_type)
    if extractor is None:
        raise ValidationError(f"No text extractor registered for MIME type '{mime_type}'.")
    return extractor.extract(data, mime_type)
