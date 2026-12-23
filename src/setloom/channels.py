# SPDX-License-Identifier: AGPL-3.0-only
"""Signal selection shared by spectral and rhythm inspection."""

from typing import Literal, get_args

import numpy as np

InspectionSignal = Literal["channel", "left", "right", "mid", "side", "mono"]
SIGNALS = get_args(InspectionSignal)


def analysis_signal(y: np.ndarray, mode: InspectionSignal, channel: int) -> tuple[np.ndarray, str]:
    """Select one signal from frame-major PCM, treating mono as dual mono."""
    left = y[:, 0]
    right = y[:, min(1, y.shape[1] - 1)]
    if mode == "channel":
        ch = min(max(channel, 0), y.shape[1] - 1)
        return y[:, ch], f"ch {ch}"
    if mode == "left":
        return left, "left"
    if mode == "right":
        return right, "right"
    if mode == "mid":
        return (left + right) * 0.5, "mid"
    if mode == "side":
        return (left - right) * 0.5, "side"
    if mode == "mono":
        return np.mean(y, axis=1), "mono"
    raise ValueError(f"unknown analysis signal: {mode!r}")
