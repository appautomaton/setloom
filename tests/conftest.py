# SPDX-License-Identifier: AGPL-3.0-only
"""Shared test configuration."""

from __future__ import annotations

import pytest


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
