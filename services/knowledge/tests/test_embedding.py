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
