from app.embedding import LocalEmbeddingProvider, default_provider


def test_local_embedding_is_deterministic() -> None:
    provider = LocalEmbeddingProvider()
    v1 = provider.embed("hello world")
    v2 = provider.embed("hello world")
    assert v1.vector == v2.vector
    assert len(v1.vector) > 0


def test_default_provider_is_local() -> None:
    provider = default_provider()
    assert isinstance(provider, LocalEmbeddingProvider)


def test_embedding_different_inputs_different_vectors() -> None:
    provider = LocalEmbeddingProvider()
    v1 = provider.embed("apple")
    v2 = provider.embed("orange")
    assert v1.vector != v2.vector


def test_embedding_empty_string() -> None:
    provider = LocalEmbeddingProvider()
    v = provider.embed("")
    assert len(v.vector) > 0


def test_embedding_vector_dimension_consistent() -> None:
    provider = LocalEmbeddingProvider()
    v1 = provider.embed("one")
    v2 = provider.embed("two three")
    assert len(v1.vector) == len(v2.vector)
