# SPDX-License-Identifier: AGPL-3.0-only
"""Native MLX 53-stem reference separation and audio export.

``write_separated_estimates`` is the direct CLI/Python entry point: it can
filter estimates in memory and export MP3 or float WAV. Note extraction is separate.

Model weights download on demand to a gitignored cache; the upstream checkpoint
license is unstated, so the weights are for local analysis only, never redistributed,
never committed. Layer stems are overlapping extractions, not a partition: the same
content can appear in several stems, so do not use them for energy accounting.
"""

from __future__ import annotations

import json
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

from setloom import paths as _paths
from setloom.anatomy.comparison import stem_overlaps
from setloom.anatomy.roformer import separate as separation
from setloom.anatomy.triage import DEFAULT_LOCAL_DBFS, triage_stems, triage_summary_dict
from setloom.audio import write_audio
from setloom.gpu import uses_gpu

MODEL_STEM = "bs-roformer-53stem-mlx-bf16"  # flat file stem under models/roformer
MODEL_STEM_6 = "bs-roformer-6stem-mlx-bf16"
MODEL_PRESETS = {
    "53stem": MODEL_STEM,
    "6stem": MODEL_STEM_6,
}
_RELEASE = "https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/download/v1.0.21"
CONFIG_URL = f"{_RELEASE}/mvsep_mega_model_bs_roformer_53_stems.yaml"
CKPT_URL = f"{_RELEASE}/mvsep_mega_model_bs_roformer_53_stems_v1.ckpt"

DEFAULT_MODELS = _paths.models_dir("roformer")


def _download(url: str, path: Path) -> None:
    tmp = path.with_suffix(path.suffix + ".part")
    urllib.request.urlretrieve(url, tmp)  # noqa: S310 (pinned https release URL)
    tmp.rename(path)


def fetch_model(models_dir: Path = DEFAULT_MODELS) -> tuple[Path, Path]:
    """Return (config, MLX weights) paths, converting from upstream once if absent.

    The at-rest format is a single MLX ``.safetensors`` plus its ``.yaml`` config,
    flat under ``models/roformer`` and named by model. On a fresh machine the
    upstream torch checkpoint is downloaded once, converted, and then discarded so
    only MLX weights remain.
    """
    models_dir.mkdir(parents=True, exist_ok=True)
    config_path = models_dir / f"{MODEL_STEM}.yaml"
    weights_path = models_dir / f"{MODEL_STEM}.safetensors"
    if not config_path.is_file():
        _download(CONFIG_URL, config_path)
    if not weights_path.is_file():
        ckpt_tmp = models_dir / f"{MODEL_STEM}.upstream.ckpt"
        _download(CKPT_URL, ckpt_tmp)
        separation.convert(ckpt_tmp, weights_path)
        ckpt_tmp.unlink()
    return config_path, weights_path


_BUNDLES: dict[tuple[Path, str], tuple] = {}


def _model_bundle(models_dir: Path, model_preset: str = "53stem") -> tuple:
    """(model, config) — loaded once per (models_dir, preset) in a process.

    MLX runs on the Metal device implicitly, so there is no device to thread
    through; weights load from the converted bf16 ``.safetensors`` and never touch
    torch (the model then runs bf16-mixed automatically).
    """
    stem = MODEL_PRESETS.get(model_preset, model_preset)
    key = (models_dir.resolve(), stem)
    if key not in _BUNDLES:
        if stem == MODEL_STEM:
            config_path, weights_path = fetch_model(models_dir)
        else:
            config_path = models_dir / f"{stem}.yaml"
            weights_path = models_dir / f"{stem}.safetensors"
            if not weights_path.is_file() or not config_path.is_file():
                raise FileNotFoundError(f"RoFormer model not found: {weights_path}")
        _BUNDLES[key] = separation.load_model(weights_path, config_path)
    return _BUNDLES[key]


def _load_stereo_44k(path: Path) -> tuple[np.ndarray, int]:
    import librosa

    sr_model = 44100
    y, _ = librosa.load(str(path), sr=sr_model, mono=False)
    if y.ndim == 1:
        y = np.stack([y, y])
    return y.astype(np.float32), sr_model


@uses_gpu("roformer separation")
def _extract_stems(
    audio_path: Path,
    models_dir: Path,
    model_preset: str = "53stem",
    target_stems: list[str] | tuple[str, ...] | None = None,
) -> dict[str, np.ndarray]:
    """Run the selected RoFormer model over a full track. One model in flight at a time."""
    model, config = _model_bundle(models_dir, model_preset=model_preset)
    mix, _ = _load_stereo_44k(audio_path)
    return separation.separate_track(model, config, mix, target_stems=target_stems)


def write_separated_estimates(
    audio_path: Path,
    output_dir: Path,
    models_dir: Path = DEFAULT_MODELS,
    *,
    model_preset: str = "53stem",
    target_stems: list[str] | tuple[str, ...] | None = None,
    triage: bool = False,
    review: bool = False,
    report_path: Path | None = None,
    output_format: str = "mp3",
    local_dbfs: float | None = None,
    subtype: str = "FLOAT",
) -> list[Path]:
    """Return full exports. Review also saves brief checks and overlap data at triage."""
    triage = triage or review
    if output_format not in ("mp3", "flac", "wav"):
        raise ValueError("Choose mp3, flac or wav for separated estimates")
    if local_dbfs is not None:
        if not triage and report_path is None:
            raise ValueError("--local-dbfs requires --triage or --report")
        if not -120 < local_dbfs <= 0:
            raise ValueError("--local-dbfs must be above -120 and at most 0 dBFS")
    else:
        local_dbfs = DEFAULT_LOCAL_DBFS

    audio_path, output_dir = Path(audio_path), Path(output_dir)
    if not audio_path.is_file():
        raise FileNotFoundError(audio_path)
    stems = (
        _extract_stems(audio_path, Path(models_dir))
        if (model_preset == "53stem" and target_stems is None)
        else _extract_stems(
            audio_path, Path(models_dir), model_preset=model_preset, target_stems=target_stems
        )
    )
    if any(not np.all(np.isfinite(stem)) for stem in stems.values()):
        raise ValueError("separator produced non-finite audio")

    selected_names = list(stems)
    report = None
    if triage or report_path is not None:
        entries = triage_stems(stems, sample_rate=44100, local_dbfs=local_dbfs)
        if triage:
            selected_names = [name for name in stems if entries[name].keep]
        report = Path(report_path) if report_path is not None else output_dir / "triage.json"

    paths = [output_dir / f"{name}.{output_format}" for name in selected_names]
    excerpts = {
        name: output_dir / "excerpts" / f"{name}.mp3"
        for name in stems
        if review and name not in selected_names
    }
    targets = [*paths, *excerpts.values(), *([report] if report else [])]
    resolved = {path.resolve() for path in targets}
    if audio_path.resolve() in resolved or any(
        path.exists() and path.samefile(audio_path) for path in targets
    ):
        raise ValueError("Output would overwrite the source audio")
    if len(resolved) != len(targets):
        raise ValueError("Report and audio paths must differ")

    # Preserve relative levels. Float estimates can exceed full scale, while
    # encoded audio needs headroom for the decoder's reconstructed peaks.
    ceiling = 10 ** (-1 / 20)
    gain = 1.0
    excerpt_gain = 1.0
    if output_format in ("mp3", "flac"):
        scaled_names = [*selected_names, *excerpts]
        if scaled_names:
            peak = max(float(np.max(np.abs(stems[name]))) for name in scaled_names)
            if peak > ceiling:
                gain = ceiling / peak
        excerpt_gain = gain
    elif excerpts:
        peak = max(float(np.max(np.abs(stems[name]))) for name in excerpts)
        if peak > ceiling:
            excerpt_gain = ceiling / peak
    output_dir.mkdir(parents=True, exist_ok=True)
    checks = {}
    with tempfile.TemporaryDirectory(dir=output_dir, prefix=".separate-") as scratch:
        for name, path in [*zip(selected_names, paths, strict=True), *excerpts.items()]:
            pending = Path(scratch) / path.name
            audio = stems[name].T
            scale = excerpt_gain if name in excerpts else gain
            if name in excerpts:
                # The strongest second stays in the excerpt even at a song boundary.
                left, right = entries[name].strongest_window_s
                size = 6 * 44100
                first = max(0, min(len(audio) - size, round((left + right) * 22050) - size // 2))
                audio = audio[first : first + size]
                path.parent.mkdir(exist_ok=True)
                checks[name] = {
                    "path": path.relative_to(output_dir).as_posix(),
                    "offset_s": first / 44100,
                }
            if path.suffix == ".wav":
                write_audio(pending, audio, sample_rate=44100, subtype=subtype)
            elif path.suffix == ".flac":
                write_audio(pending, audio * scale, sample_rate=44100, subtype="PCM_24")
            else:
                _write_mp3_stream(pending, audio, sample_rate=44100, scale=scale)
            pending.replace(path)
    if report is not None:
        report.parent.mkdir(parents=True, exist_ok=True)
        summary = {
            "model": MODEL_PRESETS.get(model_preset, model_preset),
            "local_dbfs": local_dbfs,
            "format": output_format,
            "output_gain_db": float(20 * np.log10(gain)),
            "written_stems": selected_names,
            **triage_summary_dict(entries),
        }
        if review:
            if output_format == "wav" and excerpt_gain < 1.0:
                summary["excerpt_gain_db"] = float(20 * np.log10(excerpt_gain))
            summary["excerpts"] = checks
            summary["overlaps"] = stem_overlaps(
                {name: stems[name].T for name in selected_names},
                sample_rate=44100,
            )
        report.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return paths


def _write_mp3_stream(
    path: Path,
    audio: np.ndarray,
    *,
    sample_rate: int = 44100,
    scale: float = 1.0,
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with sf.SoundFile(
        path,
        "w",
        sample_rate,
        audio.shape[1],
        format="MP3",
        subtype="MPEG_LAYER_III",
        bitrate_mode="VARIABLE",
        compression_level=0.2,
    ) as stream:
        for start in range(0, len(audio), 65536):
            stream.write(audio[start : start + 65536] * scale)
