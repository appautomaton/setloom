# SPDX-License-Identifier: AGPL-3.0-only
"""Load BS-RoFormer weights from upstream PyTorch checkpoints into the MLX model.

Upstream checkpoints (the mvsep / jarredou MSST ecosystem) ship as PyTorch ZIP
``.ckpt`` state dicts. We unpack the ZIP container directly with Python's standard
library (a restricted whitelist ``pickle.Unpickler`` plus raw tensor storage reads,
with zero ``torch`` dependency or arbitrary pickle code execution), rename keys to
match :mod:`setloom.anatomy.roformer.model`, and save MLX ``.safetensors`` files.

The rename covers the small, systematic differences between the PyTorch and MLX
layouts: norm ``gamma`` -> ``weight``, ``Sequential`` index ``.N`` -> ``.layers.N``,
dotted block paths -> underscored module names. The key scheme references
ssmall256's mlx-audio-separator (MIT); see LICENSES/NOTICE.
"""

from __future__ import annotations

from collections import OrderedDict
import io
import pickle
import re
from pathlib import Path
import zipfile

import mlx.core as mx
import numpy as np

_STORAGE_DTYPES: dict[str, str] = {
    "FloatStorage": "<f4",
    "DoubleStorage": "<f8",
    "HalfStorage": "<f2",
    "BFloat16Storage": "bf16",
    "LongStorage": "<i8",
    "IntStorage": "<i4",
    "ShortStorage": "<i2",
    "CharStorage": "<i1",
    "ByteStorage": "<u1",
    "BoolStorage": "|b1",
}


def _rebuild_tensor_v2(
    storage: np.ndarray,
    storage_offset: int,
    size: tuple[int, ...],
    stride: tuple[int, ...],
    *_ignored: object,
) -> np.ndarray:
    shape = tuple(int(s) for s in size)
    if not shape or 0 in shape:
        return np.empty(shape, dtype=storage.dtype)
    elem_bytes = storage.dtype.itemsize
    byte_strides = tuple(int(st) * elem_bytes for st in stride)
    base = storage[int(storage_offset) :]
    arr = np.lib.stride_tricks.as_strided(base, shape=shape, strides=byte_strides)
    return np.ascontiguousarray(arr)


def _rebuild_parameter(data: np.ndarray, *_ignored: object) -> np.ndarray:
    return data


class _SafeTorchZipUnpickler(pickle.Unpickler):
    """Restricted Unpickler reading tensor storages from a PyTorch ZIP archive."""

    _SAFE_GLOBALS: dict[tuple[str, str], object] = {
        ("collections", "OrderedDict"): OrderedDict,
        ("torch._utils", "_rebuild_tensor_v2"): _rebuild_tensor_v2,
        ("torch._utils", "_rebuild_tensor"): _rebuild_tensor_v2,
        ("torch._utils", "_rebuild_parameter"): _rebuild_parameter,
        ("builtins", "dict"): dict,
        ("builtins", "list"): list,
        ("builtins", "tuple"): tuple,
        ("builtins", "set"): set,
        ("builtins", "slice"): slice,
    }

    def __init__(self, file: io.BytesIO, zf: zipfile.ZipFile, prefix: str) -> None:
        super().__init__(file)
        self._zf = zf
        self._prefix = prefix
        self._cache: dict[tuple[str, str], np.ndarray] = {}

    def find_class(self, module: str, name: str) -> object:
        if module == "torch" and name in _STORAGE_DTYPES:
            return _STORAGE_DTYPES[name]
        target = self._SAFE_GLOBALS.get((module, name))
        if target is not None:
            return target
        raise pickle.UnpicklingError(f"Disallowed global in checkpoint: {module}.{name}")

    def persistent_load(self, saved_id: object) -> np.ndarray:
        if not isinstance(saved_id, tuple) or len(saved_id) < 5 or saved_id[0] != "storage":
            raise pickle.UnpicklingError(f"Unsupported persistent_id: {saved_id!r}")
        _, dtype_tag, key, _location, numel = saved_id[:5]
        cache_key = (str(dtype_tag), str(key))
        cached = self._cache.get(cache_key)
        if cached is not None:
            return cached
        raw = self._zf.read(f"{self._prefix}data/{key}")
        if dtype_tag == "bf16":
            u16 = np.frombuffer(raw, dtype="<u2", count=int(numel))
            arr = (u16.astype(np.uint32) << 16).view(np.float32)
        else:
            arr = np.frombuffer(raw, dtype=np.dtype(str(dtype_tag)), count=int(numel)).copy()
        self._cache[cache_key] = arr
        return arr


def _read_torch_state_dict(ckpt_path: Path) -> dict:
    """Open a PyTorch ZIP checkpoint without importing torch and return its flat tensor dict."""
    with zipfile.ZipFile(ckpt_path, "r") as zf:
        pkl_names = [n for n in zf.namelist() if n.endswith("/data.pkl") or n == "data.pkl"]
        if not pkl_names:
            raise ValueError(f"No data.pkl found in PyTorch ZIP checkpoint: {ckpt_path}")
        pkl_name = pkl_names[0]
        prefix = pkl_name[: -len("data.pkl")]
        state = _SafeTorchZipUnpickler(io.BytesIO(zf.read(pkl_name)), zf, prefix).load()
    if isinstance(state, dict):
        for key in ("state_dict", "state", "model"):
            if key in state and isinstance(state[key], dict):
                return state[key]
    return state


def _rename(key: str, has_linear: bool) -> str:
    """Map one upstream torch parameter name to its MLX-model equivalent."""
    k = key.replace(".gamma", ".weight")

    # Band split: band_split.to_features.{i}.{0,1}.* -> to_features_{i}.{norm,linear}.*
    m = re.match(r"^band_split\.to_features\.(\d+)\.([01])\.(.+)$", k)
    if m:
        part = "norm" if m.group(2) == "0" else "linear"
        k = f"band_split.to_features_{m.group(1)}.{part}.{m.group(3)}"

    # Block transformer branch: layers.{i}.{0,1,2}.* -> layers_{i}.{name}_transformer.*
    m = re.match(r"^layers\.(\d+)\.([012])\.(.+)$", k)
    if m:
        names = ("linear", "time", "freq") if has_linear else ("time", "freq")
        k = f"layers_{m.group(1)}.{names[int(m.group(2))]}_transformer.{m.group(3)}"

    # Transformer sub-layer: .layers.{j}.{0,1}. -> .layers_{j}.{attn,ff}.
    m = re.search(r"\.layers\.(\d+)\.([01])\.", k)
    if m:
        part = "attn" if m.group(2) == "0" else "ff"
        k = k[: m.start()] + f".layers_{m.group(1)}.{part}." + k[m.end():]

    # Mask estimators: mask_estimators.{i} -> mask_estimators_{i}; to_freqs.{j}.0. -> to_freqs_{j}.
    k = re.sub(r"mask_estimators\.(\d+)", r"mask_estimators_\1", k)
    k = re.sub(r"to_freqs\.(\d+)\.0\.", r"to_freqs_\1.", k)

    # Sequential indices -> .layers.N
    k = re.sub(r"\.net\.(\d+)\.", r".net.layers.\1.", k)
    k = re.sub(r"\.to_out\.(\d+)\.", r".to_out.layers.\1.", k)
    k = re.sub(r"(to_freqs_\d+)\.(\d+)\.", r"\1.layers.\2.", k)
    return k


def convert_checkpoint(ckpt_path: Path | str) -> dict[str, mx.array]:
    """Read a torch ``.ckpt`` and return MLX weights keyed for the MLX model."""
    state = _read_torch_state_dict(Path(ckpt_path))
    has_linear = any(re.match(r"^layers\.\d+\.2\.", key) for key in state)
    weights: dict[str, mx.array] = {}
    for key, value in state.items():
        if "rotary_embed.freqs" in key:  # rotary is computed on the fly, not stored
            continue
        arr = value.detach().cpu().numpy() if hasattr(value, "detach") else np.asarray(value)
        weights[_rename(key, has_linear)] = mx.array(arr)
    return weights


def load_weights(model, weights_path: Path | str) -> None:
    """Load weights into ``model`` and switch it to eval mode.

    ``weights_path`` is either an MLX ``.safetensors`` file (the at-rest format,
    loaded directly with no torch) or an upstream PyTorch ``.ckpt`` (converted in
    memory via :func:`convert_checkpoint`). Eval mode is mandatory: separation is
    inference-only and MLX modules default to training mode, where the
    architecture's dropout layers would randomly perturb the output.
    """
    weights_path = Path(weights_path)
    if weights_path.suffix == ".safetensors":
        model.load_weights(str(weights_path), strict=True)
    else:
        model.load_weights(list(convert_checkpoint(weights_path).items()), strict=True)
    model.eval()


def convert(ckpt_path: Path | str, out_path: Path | str) -> None:
    """Convert an upstream torch ``.ckpt`` to a bf16 MLX ``.safetensors`` on disk.

    Run once to populate a model folder; inference then loads the safetensors
    directly and never imports torch. Weights are stored bf16: it halves the file
    and the model runs bf16-mixed (~1.4x faster) with output indistinguishable from
    fp32 (the STFT/iSTFT stay fp32 regardless; see ``BSRoformer.neural_dtype``).
    """
    weights = convert_checkpoint(Path(ckpt_path))
    weights = {key: value.astype(mx.bfloat16) for key, value in weights.items()}
    mx.save_safetensors(str(out_path), weights)
