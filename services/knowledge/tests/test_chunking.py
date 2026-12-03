import os
import sys

_repo_root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
_knowledge_dir = os.path.join(_repo_root, "services", "knowledge")
_gateway_dir = os.path.join(_repo_root, "services", "gateway")
_service_dir = _knowledge_dir

sys.path = [p for p in sys.path if p not in (_knowledge_dir, _gateway_dir)]
sys.path.insert(0, _service_dir)
for _mod in list(sys.modules):
    if _mod == "app" or _mod.startswith("app."):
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
