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

from app.extraction import extract_text
from app.validate import ValidationError


def test_extract_plain_text() -> None:
    text = extract_text(b"hello world", "text/plain")
    assert text == "hello world"


def test_extract_markdown() -> None:
    text = extract_text(b"# Title\n\nbody", "text/markdown")
    assert text == "# Title\n\nbody"


def test_extract_csv() -> None:
    text = extract_text(b"a,b\n1,2", "text/csv")
    assert text == "a,b\n1,2"


def test_extract_json() -> None:
    text = extract_text(b'{"key": "value"}', "application/json")
    assert text == '{"key": "value"}'


def test_extract_invalid_utf8_rejected() -> None:
    try:
        extract_text(b"\xff\xfe\x00invalid", "text/plain")
    except ValidationError:
        pass
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_extract_unsupported_mime_rejected() -> None:
    try:
        extract_text(b"data", "application/octet-stream")
    except ValidationError as exc:
        assert "No text extractor" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_extract_pdf_without_dependency() -> None:
    try:
        extract_text(b"%PDF-1.4 fake", "application/pdf")
    except ValidationError:
        pass
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")


def test_extract_docx_without_dependency() -> None:
    try:
        extract_text(b"fake docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    except ValidationError as exc:
        assert "python-docx" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ValidationError")
