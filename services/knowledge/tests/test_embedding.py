from app.embedding import LocalEmbeddingProvider, default_provider


def test_local_embedding_is_deterministic() -> None:
    provider = LocalEmbeddingProvider()
    first = provider.embed("hello world")
    second = provider.embed("hello world")
    assert first.vector == second.vector
    assert first.model == second.model
    assert first.provider == second.provider


def test_local_embedding_has_fixed_dimensions() -> None:
    provider = LocalEmbeddingProvider()
    result = provider.embed("some text")
    assert len(result.vector) == 128


def test_local_embedding_empty_text() -> None:
    provider = LocalEmbeddingProvider()
    result = provider.embed("")
    assert result.vector == [0.0] * 128


def test_local_embedding_different_text_different_vector() -> None:
    provider = LocalEmbeddingProvider()
    a = provider.embed("text one")
    b = provider.embed("text two")
    assert a.vector != b.vector


def test_default_provider_returns_local() -> None:
    provider = default_provider()
    assert isinstance(provider, LocalEmbeddingProvider)
