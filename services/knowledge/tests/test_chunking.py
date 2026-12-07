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

from app.chunking import ChunkRequest, chunk_text, estimate_tokens


def test_chunking_is_deterministic_and_bounded() -> None:
    text = "The quick brown fox jumps over the lazy dog. " * 50
    req = ChunkRequest(text=text, chunk_size=200, overlap=20)
    chunks = chunk_text(req).chunks
    assert len(chunks) > 1
    req2 = ChunkRequest(text=text, chunk_size=200, overlap=20)
    assert chunk_text(req2).chunks == chunks
    for chunk in chunks:
        assert len(chunk.content) <= 200 + 20
    for chunk in chunks:
        assert estimate_tokens(chunk.content) <= len(chunk.content)


def test_chunking_respects_paragraphs() -> None:
    text = ("Para one. Some more text here to fill space. " * 5 + "\n\n" +
            "Para two. Additional content to make this longer. " * 5 + "\n\n" +
            "Para three. Final paragraph with extra words here. " * 5)
    req = ChunkRequest(text=text, chunk_size=200, overlap=0, preserve_paragraphs=True)
    chunks = chunk_text(req).chunks
    assert len(chunks) >= 3
    contents = "".join(c.content for c in chunks)
    assert "Para one." in contents
    assert "Para two." in contents
    assert "Para three." in contents


def test_chunking_empty_text_rejected() -> None:
    try:
        chunk_text(ChunkRequest(text="", chunk_size=200, overlap=20))
    except Exception:
        pass
    else:  # pragma: no cover
        raise AssertionError("expected validation error for empty text")


def test_chunking_oversized_text_single_chunk() -> None:
    req = ChunkRequest(text="short text", chunk_size=1000, overlap=10)
    chunks = chunk_text(req).chunks
    assert len(chunks) == 1
    assert chunks[0].content == "short text"
