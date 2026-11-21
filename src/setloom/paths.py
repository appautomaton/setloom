# SPDX-License-Identifier: AGPL-3.0-only
"""Repo-anchored local paths so CLI and library defaults do not depend on cwd."""

from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def models_dir(*parts: str) -> Path:
    """Return a path under the local models root (``SETLOOM_MODELS_DIR`` or ``<repo>/models``)."""
    override = os.environ.get("SETLOOM_MODELS_DIR")
    root = Path(override) if override else REPO_ROOT / "models"
    return root.joinpath(*parts) if parts else root
