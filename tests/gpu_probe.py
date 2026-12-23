# SPDX-License-Identifier: AGPL-3.0-only
"""One answer to "can this session run MLX on the GPU?" for every test that needs it."""

from __future__ import annotations

import pytest


def _why_no_gpu() -> str | None:
    try:
        import mlx.core as mx
    except ImportError:
        return "MLX is not installed"
    if not mx.metal.is_available():
        return "MLX has no Metal backend here"
    try:
        # is_available() is also True in sandboxes without a GPU; only evaluation tells.
        mx.eval(mx.zeros(1) + 1)
    except RuntimeError as exc:
        return f"No usable Metal GPU: {str(exc).split('. ')[0]}"
    return None


NO_GPU_REASON = _why_no_gpu()
needs_gpu = pytest.mark.skipif(NO_GPU_REASON is not None, reason=str(NO_GPU_REASON))
