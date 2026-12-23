# SPDX-License-Identifier: AGPL-3.0-only
"""Harness-facing API for the MLX BS-RoFormer: load, configure, and separate.

Typical use is two calls::

    from setloom.anatomy.roformer import separate as rf

    model, config = rf.load_model("models/roformer/bs-roformer-53stem-mlx-bf16.safetensors")
    stems = rf.separate_track(model, config, mix)  # {name: (channels, time)}

``load_model`` reads the sibling ``.yaml`` and the weights; ``separate_track`` pulls
the instrument list and chunk settings from the config. The lower-level primitives
(``load_config`` / ``build_model`` / ``instruments`` / ``chunk_size`` / ``load_weights``
/ ``separate``) stay available for finer control, and ``convert`` turns an upstream
torch checkpoint into a bf16 ``.safetensors``.

Precision follows the weights: bf16 weights run bf16-mixed (~1.4x faster; STFT/iSTFT
stay fp32), fp32 weights run exact fp32. See :mod:`setloom.anatomy.roformer.weights`.

The overlap-add chunking uses reflect-padded edges, linear fade windows, and counter
normalization so chunk seams cancel exactly.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import TYPE_CHECKING

os.environ.setdefault("MLX_ENABLE_TF32", "0")

import mlx.core as mx
import numpy as np
import yaml

from setloom.anatomy.roformer.weights import convert, load_weights  # noqa: F401  (re-exported)
from setloom.gpu import uses_gpu

if TYPE_CHECKING:
    from setloom.anatomy.roformer.model import BSRoformer


class _ConfigLoader(yaml.SafeLoader):
    """SafeLoader that accepts the ``!!python/tuple`` tag used by upstream configs."""


_ConfigLoader.add_constructor(
    "tag:yaml.org,2002:python/tuple",
    lambda loader, node: tuple(loader.construct_sequence(node)),
)


def load_config(path: Path | str) -> dict:
    with open(path, encoding="utf-8") as fh:
        return yaml.load(fh, Loader=_ConfigLoader)


def build_model(config: dict) -> BSRoformer:
    # Importing the network needs a GPU; loading configs and exporting stems does not.
    from setloom.anatomy.roformer.model import BSRoformer

    return BSRoformer(**dict(config["model"]))


def instruments(config: dict) -> list[str]:
    training = config["training"]
    target = training.get("target_instrument")
    return [target] if target else list(training["instruments"])


def chunk_size(config: dict) -> int:
    """Inference chunk length. Prefer the ``inference`` section, fall back to ``audio``."""
    inference = config.get("inference", {})
    if "chunk_size" in inference:
        return int(inference["chunk_size"])
    return int(config["audio"]["chunk_size"])


@uses_gpu("roformer load")
def load_model(
    weights_path: Path | str, config_path: Path | str | None = None
) -> tuple[BSRoformer, dict]:
    """Load a ready-to-run separator and return ``(model, config)``.

    ``config_path`` defaults to the weights' sibling ``.yaml``. The model runs in the
    weights' precision (bf16 weights -> bf16-mixed, fp32 weights -> exact fp32).
    """
    if mx.metal.is_available():
        mx.set_cache_limit(512 * 1024 * 1024)
        mx.set_memory_limit(24 * 1024 * 1024 * 1024)
    weights_path = Path(weights_path)
    if config_path is None:
        config_path = weights_path.with_suffix(".yaml")
    config = load_config(config_path)
    model = build_model(config)
    load_weights(model, weights_path)
    return model, config


def _fade_window(size: int, fade: int) -> np.ndarray:
    window = np.ones(size, dtype=np.float32)
    window[:fade] = np.linspace(0.0, 1.0, fade, dtype=np.float32)
    window[-fade:] = np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return window


@uses_gpu("roformer separation")
def separate(
    model: BSRoformer,
    mix: np.ndarray,
    names: list[str],
    *,
    chunk_size: int,
    num_overlap: int = 2,
    target_stems: list[str] | tuple[str, ...] | None = None,
) -> dict[str, np.ndarray]:
    """Split ``mix`` (channels, time) into ``{name: (channels, time)}`` stems.

    Pass ``target_stems`` to evaluate only the requested mask heads and iSTFTs,
    skipping unused heads in dense 53-stem checkpoints.
    """
    if mx.metal.is_available():
        mx.set_cache_limit(512 * 1024 * 1024)
        mx.set_memory_limit(24 * 1024 * 1024 * 1024)

    if target_stems is not None:
        name_to_idx = {n: idx for idx, n in enumerate(names)}
        unknown = [t for t in target_stems if t not in name_to_idx]
        if unknown:
            raise ValueError(f"Unknown target_stems {unknown}; available={names}")
        sel_names = list(dict.fromkeys(target_stems))
        sel_indices: tuple[int, ...] | None = tuple(name_to_idx[n] for n in sel_names)
    else:
        sel_names = list(names)
        sel_indices = None

    n_stems = len(sel_names)
    channels, length = mix.shape
    fade = chunk_size // 10
    step = chunk_size // num_overlap
    border = chunk_size - step

    x = mix.astype(np.float32)
    if length > 2 * border and border > 0:
        x = np.pad(x, ((0, 0), (border, border)), mode="reflect")
    total = x.shape[-1]

    out = np.zeros((n_stems, channels, total), dtype=np.float32)
    counter = np.zeros(total, dtype=np.float32)
    window = _fade_window(chunk_size, fade)

    i = 0
    while i < total:
        seg = x[:, i : i + chunk_size]
        seg_len = seg.shape[-1]
        chunk = np.zeros((channels, chunk_size), dtype=np.float32)
        chunk[:, :seg_len] = seg

        stems = (
            model(mx.array(chunk)[None])
            if sel_indices is None
            else model(mx.array(chunk)[None], stem_indices=sel_indices)
        )
        if model.num_stems == 1 and sel_indices is None:
            stems = stems[:, None]
        stems_np = np.array(stems[0])  # (n_sel, c, T), forces evaluation
        del stems
        mx.clear_cache()

        win = window.copy()
        if i == 0:
            win[:fade] = 1.0
        if i + step >= total:
            win[-fade:] = 1.0
        out[:, :, i : i + seg_len] += stems_np[:, :, :seg_len] * win[:seg_len]
        counter[i : i + seg_len] += win[:seg_len]
        i += step

    out /= np.maximum(counter, 1e-8)
    if length > 2 * border and border > 0:
        out = out[:, :, border:-border]
    return {name: out[k] for k, name in enumerate(sel_names)}


def separate_track(
    model: BSRoformer,
    config: dict,
    mix: np.ndarray,
    *,
    target_stems: list[str] | tuple[str, ...] | None = None,
) -> dict[str, np.ndarray]:
    """Split a full mix using the instrument list and chunk settings from ``config``."""
    return separate(
        model,
        mix,
        instruments(config),
        chunk_size=chunk_size(config),
        num_overlap=int(config.get("inference", {}).get("num_overlap", 2)),
        target_stems=target_stems,
    )
