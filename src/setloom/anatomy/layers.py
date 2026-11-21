# SPDX-License-Identifier: AGPL-3.0-only
"""Native MLX 53-stem reference separation and audio export.

``write_separated_estimates`` is the direct CLI/Python entry point: it exports
every model estimate as float32 WAV without musical filtering. ``extract_layers``
and ``layer_pass`` serve the legacy diagnostic pipeline; their energy cutoff
does not establish which instruments are present. Note extraction is separate.

Model weights download on demand to a gitignored cache; the upstream checkpoint
license is unstated, so the weights are for local analysis only, never redistributed,
never committed. Layer stems are overlapping extractions, not a partition: the same
content can appear in several stems, so do not use them for energy accounting.
"""

from __future__ import annotations

import urllib.request
from pathlib import Path

import numpy as np

from setloom import paths as _paths
from setloom.anatomy.pipeline import _write_yaml_if_changed
from setloom.anatomy.roformer import separate as separation
from setloom.audio import write_audio
from setloom.gpu import uses_gpu

MODEL_NAME = "mvsep_mega_bs_roformer_53_stems_v1"
MODEL_STEM = "bs-roformer-53stem-mlx-bf16"  # flat file stem under models/roformer
MODEL_STEM_6 = "bs-roformer-6stem-mlx-bf16"
MODEL_PRESETS = {
    "53stem": MODEL_STEM,
    "6stem": MODEL_STEM_6,
}
_RELEASE = (
    "https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/download/v1.0.21"
)
CONFIG_URL = f"{_RELEASE}/mvsep_mega_model_bs_roformer_53_stems.yaml"
CKPT_URL = f"{_RELEASE}/mvsep_mega_model_bs_roformer_53_stems_v1.ckpt"

DEFAULT_MODELS = _paths.models_dir("roformer")
DEFAULT_LAYER_STEMS = Path("tmp/anatomy/reference-stems")

KEEP_RMS_DBFS = -40.0  # Legacy diagnostic cutoff, not proof of an instrument's presence or absence.
ACTIVE_RMS = 1e-3  # 1 s windows above -60 dBFS count as active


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


def _stem_stats(x: np.ndarray, sr: int) -> tuple[float, float]:
    """(rms_dbfs, active_fraction) for a mono or stereo stem array."""
    mono = x.mean(axis=0) if x.ndim > 1 else x
    rms = float(np.sqrt(np.mean(mono**2)))
    rms_db = float(20 * np.log10(max(rms, 1e-12)))
    win = sr
    n = len(mono) // win
    active = (
        float(
            np.mean(
                [np.sqrt(np.mean(mono[i * win : (i + 1) * win] ** 2)) > ACTIVE_RMS for i in range(n)]
            )
        )
        if n
        else 0.0
    )
    return round(rms_db, 1), round(active, 2)


def _keep(rms_db: float) -> bool:
    return rms_db > KEEP_RMS_DBFS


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
    report_path: Path | None = None,
    subtype: str = "FLOAT",
) -> list[Path]:
    """Write separated model estimates, optionally selecting target heads or triaging bleed."""
    import json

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

    selected_names = list(stems.keys())
    if triage or report_path is not None:
        from setloom.anatomy.triage import triage_stems, triage_summary_dict

        entries = triage_stems(stems, sample_rate=44100)
        if triage:
            selected_names = [name for name in selected_names if entries[name].keep]
        target_report = Path(report_path) if report_path is not None else (output_dir / "triage.json")
        if triage or report_path is not None:
            target_report.parent.mkdir(parents=True, exist_ok=True)
            summary = {"model": MODEL_PRESETS.get(model_preset, model_preset), **triage_summary_dict(entries)}
            target_report.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    paths = [output_dir / f"{name}.wav" for name in selected_names]
    if audio_path.resolve() in {path.resolve() for path in paths}:
        raise ValueError("output would overwrite the source audio")
    output_dir.mkdir(parents=True, exist_ok=True)
    for name, path in zip(selected_names, paths):
        write_audio(path, stems[name].T, sample_rate=44100, subtype=subtype)
    return paths


def extract_layers(audio_path: Path, layer_dir: Path, models_dir: Path = DEFAULT_MODELS) -> dict:
    """Separate, write kept stems + manifest. Cached when manifest exists."""
    manifest_path = layer_dir / "manifest.yml"
    if manifest_path.is_file():
        import yaml

        return yaml.safe_load(manifest_path.read_text(encoding="utf-8"))

    stems = _extract_stems(audio_path, models_dir)
    layer_dir.mkdir(parents=True, exist_ok=True)
    sr_model = 44100
    entries = []
    for name, x in stems.items():
        rms_db, active = _stem_stats(x, sr_model)
        kept = _keep(rms_db)
        entries.append({"layer": name, "rms_dbfs": rms_db, "active": active, "kept": kept})
        if kept:
            write_audio(layer_dir / f"{name}.wav", x.T, sample_rate=sr_model, subtype="PCM_16")
    manifest = {
        "model": MODEL_NAME,
        "keep_rms_dbfs": KEEP_RMS_DBFS,
        "stems": sorted(entries, key=lambda e: -e["rms_dbfs"]),
    }
    _write_yaml_if_changed(manifest_path, manifest)
    return manifest


def layer_pass(
    audio_path: Path,
    track: str,
    out_dir: Path,
    layer_stems_dir: Path = DEFAULT_LAYER_STEMS,
    models_dir: Path = DEFAULT_MODELS,
) -> list[str]:
    """Separate a track, write kept stems + manifest + a kept-layers dossier.

    Returns status tokens for the CLI report. Note extraction is a separate pass
    (``setloom.anatomy.transcribe``), reached via ``--transcribe``.
    """
    layer_dir = layer_stems_dir / track
    layers_yml = out_dir / f"{track}.layers.yml"
    if (layer_dir / "manifest.yml").is_file() and layers_yml.is_file():
        return ["layers:cached"]

    manifest = extract_layers(audio_path, layer_dir, models_dir)
    kept = [e["layer"] for e in manifest["stems"] if e["kept"]]
    dossier = {
        "track": track,
        "model": MODEL_NAME,
        "note": "layers are overlapping extractions, not a partition; "
        "do not use layer stems for energy accounting",
        "kept_layers": kept,
    }
    _write_yaml_if_changed(layers_yml, dossier)
    return ["layers:analyzed"]
