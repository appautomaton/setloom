# SPDX-License-Identifier: AGPL-3.0-only
"""Compact, phase-free persistence for continuous synthesis control trajectories."""

from __future__ import annotations

import math
import os
import threading
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import numpy as np

_FULL_PRECISION_KEYS = frozenset({"frequencies", "edges_hz", "bands_hz", "pitch_hz", "pitch_midi"})
_FULL_PRECISION_SUFFIXES = (
    "_hz",
    "_s",
    "_ms",
    "_midi",
    "_cents",
    "_st",
    "_rad",
    "_phase",
    "_idx",
    "_samples",
)
_GRID_TIME_KEYS = frozenset({"time_s", "times_s"})
_FLOAT16_MAX_ENVELOPE_ABS = 16.0


def _keep_full_precision(key: str) -> bool:
    low = key.lower()
    return (
        key in _FULL_PRECISION_KEYS
        or key in _GRID_TIME_KEYS
        or low.endswith(_FULL_PRECISION_SUFFIXES)
    )


def save_controls(
    path: str | Path,
    controls: Mapping[str, Any],
    *,
    float16_envelopes: bool = True,
    noise_floor: float = 1e-7,
    allow_complex: bool = False,
) -> Path:
    """Persist phase-free control curves compactly via compressed NPZ.

    - Refuses raw complex STFT matrices by default (``allow_complex=False``).
    - Encodes uniform ``time_s`` / ``times_s`` grids as 4-float descriptors
      ``(start_s, step_s, count, dtype_bits)`` rather than large float64 vectors.
    - Zeroes sub-floor mantissa dust (``< noise_floor``) and casts bounded
      amplitude/gate/coherence envelopes (``<= 16.0``) to ``float16`` while
      keeping frequency, time, pitch, phase, and index arrays in full precision.
    """
    dst = Path(path)
    dst.parent.mkdir(parents=True, exist_ok=True)
    packed: dict[str, np.ndarray] = {}
    scalar_bools: list[str] = []
    scalar_ints: list[str] = []
    scalar_floats: list[str] = []
    f16_keys: list[str] = []

    for key, val in controls.items():
        if key.startswith("__setloom_"):
            raise ValueError(f"Reserved control key prefix: {key}")
        if isinstance(val, (bool, np.bool_)) and not isinstance(val, np.ndarray):
            packed[key] = np.array(bool(val), dtype=np.bool_)
            scalar_bools.append(key)
            continue
        if isinstance(val, (int, np.integer)) and not isinstance(val, np.ndarray):
            packed[key] = np.array(int(val), dtype=np.int64)
            scalar_ints.append(key)
            continue
        if isinstance(val, (float, np.floating)) and not isinstance(val, np.ndarray):
            packed[key] = np.array(float(val), dtype=np.float64)
            scalar_floats.append(key)
            continue

        arr = np.asarray(val)
        if np.iscomplexobj(arr) and not allow_complex:
            raise ValueError(
                f"Refusing to persist raw complex array {key!r}; store phase-free envelopes "
                "or pass allow_complex=True when intentional"
            )
        if (
            key in _GRID_TIME_KEYS
            and arr.ndim == 1
            and len(arr) >= 2
            and np.issubdtype(arr.dtype, np.floating)
        ):
            arr64 = arr.astype(np.float64, copy=False)
            step = float((arr64[-1] - arr64[0]) / (len(arr64) - 1))
            reconstructed = arr64[0] + np.arange(len(arr64), dtype=np.float64) * step
            if float(np.max(np.abs(arr64 - reconstructed))) <= max(1e-7, abs(step) * 1e-5):
                dtype_code = 32.0 if arr.dtype == np.float32 else 64.0
                packed[f"__setloom_grid_{key}"] = np.array(
                    [float(arr64[0]), step, float(len(arr64)), dtype_code], dtype=np.float64
                )
                continue

        if (
            float16_envelopes
            and not _keep_full_precision(key)
            and arr.dtype in (np.float32, np.float64)
            and arr.size > 0
        ):
            cleaned = np.where(np.abs(arr) < noise_floor, 0.0, arr) if noise_floor > 0 else arr
            max_abs = float(np.max(np.abs(cleaned)))
            if math.isfinite(max_abs) and max_abs <= _FLOAT16_MAX_ENVELOPE_ABS:
                packed[key] = cleaned.astype(np.float16)
                f16_keys.append(key)
                continue

        packed[key] = arr

    if scalar_bools:
        packed["__setloom_scalar_bools"] = np.array(scalar_bools, dtype=str)
    if scalar_ints:
        packed["__setloom_scalar_ints"] = np.array(scalar_ints, dtype=str)
    if scalar_floats:
        packed["__setloom_scalar_floats"] = np.array(scalar_floats, dtype=str)
    if f16_keys:
        packed["__setloom_f16_keys"] = np.array(f16_keys, dtype=str)

    pending = dst.with_name(f".{dst.stem}.{os.getpid()}.{threading.get_ident()}.pending.npz")
    try:
        with pending.open("wb") as handle:
            np.savez_compressed(handle, **packed)
        pending.replace(dst)
    finally:
        pending.unlink(missing_ok=True)
    return dst


def load_controls(path: str | Path) -> dict[str, Any]:
    """Load controls saved by ``save_controls`` (or legacy ``np.savez`` control files)."""
    src = Path(path)
    out: dict[str, Any] = {}
    meta_keys = {
        "__setloom_scalar_bools",
        "__setloom_scalar_ints",
        "__setloom_scalar_floats",
        "__setloom_f16_keys",
    }
    with np.load(src, allow_pickle=False) as archive:
        scalar_bools = (
            set(archive["__setloom_scalar_bools"].tolist())
            if "__setloom_scalar_bools" in archive
            else set()
        )
        scalar_ints = (
            set(archive["__setloom_scalar_ints"].tolist())
            if "__setloom_scalar_ints" in archive
            else set()
        )
        scalar_floats = (
            set(archive["__setloom_scalar_floats"].tolist())
            if "__setloom_scalar_floats" in archive
            else set()
        )
        f16_keys = (
            set(archive["__setloom_f16_keys"].tolist())
            if "__setloom_f16_keys" in archive
            else set()
        )
        for key in archive.files:
            if key in meta_keys:
                continue
            if key.startswith("__setloom_grid_"):
                orig_key = key.removeprefix("__setloom_grid_")
                start, step, count_f, dtype_code = archive[key].tolist()
                grid = start + np.arange(round(count_f), dtype=np.float64) * step
                out[orig_key] = grid.astype(np.float32 if round(dtype_code) == 32 else np.float64)
                continue
            val = archive[key]
            if key in scalar_bools or (val.ndim == 0 and val.dtype == np.bool_):
                out[key] = bool(val.item())
            elif key in scalar_ints or (val.ndim == 0 and np.issubdtype(val.dtype, np.integer)):
                out[key] = int(val.item())
            elif key in scalar_floats or (val.ndim == 0 and np.issubdtype(val.dtype, np.floating)):
                out[key] = float(val.item())
            elif key in f16_keys or val.dtype == np.float16:
                out[key] = val.astype(np.float32)
            else:
                out[key] = val
    return out
