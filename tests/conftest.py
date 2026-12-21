# SPDX-License-Identifier: AGPL-3.0-only
"""Shared test configuration."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest


def pytest_configure() -> None:
    """Fail before collection if Python resolves ``setloom`` from another checkout."""
    expected = (Path(__file__).resolve().parents[1] / "src" / "setloom").resolve()
    spec = importlib.util.find_spec("setloom")
    actual = Path(spec.origin).resolve().parent if spec and spec.origin else None
    if actual != expected:
        raise pytest.UsageError(
            f"Resolved setloom from {actual}, expected {expected}. "
            f"Run the main .venv Python with PYTHONPATH={expected.parent} "
            "(or unset PYTHONPATH in the main checkout)."
        )


@pytest.fixture(autouse=True)
def _private_gpu_lock(tmp_path, monkeypatch):
    """Keep tests off the machine-wide model lock that live model runs hold."""
    monkeypatch.setenv("SETLOOM_GPU_LOCK", str(tmp_path / "model.lock"))


@pytest.fixture(autouse=True)
def _private_cache(tmp_path, monkeypatch):
    """Give each test an empty result cache so cached measurements cannot leak between tests."""
    from setloom import audio

    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.setattr(audio, "_LOUDNESS_MEMO", {})
