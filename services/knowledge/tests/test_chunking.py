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
