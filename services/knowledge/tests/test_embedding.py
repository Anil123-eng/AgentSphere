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
