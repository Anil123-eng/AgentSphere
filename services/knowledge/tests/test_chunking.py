from app.chunking import chunk_text, estimate_tokens
from app.schemas import ChunkRequest


def test_chunking_is_deterministic_and_bounded() -> None:
    text = ("AgentSphere keeps tenant knowledge isolated. " * 80).strip()
    request = ChunkRequest(text=text, chunk_size=300, overlap=40)

    first = chunk_text(request)
    second = chunk_text(request)

    assert first.checksum == second.checksum
    assert first.chunks == second.chunks
    assert len(first.chunks) > 1
    assert all(len(chunk.content) <= 300 for chunk in first.chunks)
    assert [chunk.index for chunk in first.chunks] == list(range(len(first.chunks)))


def test_paragraph_boundaries_are_preferred() -> None:
    text = "A" * 220 + "\n\n" + "B" * 220 + "\n\n" + "C" * 220
    result = chunk_text(ChunkRequest(text=text, chunk_size=300, overlap=20))

    assert len(result.chunks) >= 2
    assert result.chunks[0].content.endswith("A")
    assert result.chunks[1].content.startswith("B")


def test_token_estimate_has_lower_bound() -> None:
    assert estimate_tokens("") == 0
    assert estimate_tokens("a") == 1
    assert estimate_tokens("x" * 400) == 100


def test_short_document_produces_one_chunk() -> None:
    result = chunk_text(ChunkRequest(text="Hello knowledge base", chunk_size=900, overlap=100))
    assert len(result.chunks) == 1
    assert result.chunks[0].start_char == 0
    assert result.chunks[0].end_char == 20
