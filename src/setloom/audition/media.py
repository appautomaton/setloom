# SPDX-License-Identifier: AGPL-3.0-only
"""Audition preview encoding, loudness matching, and separation scratch compaction."""

from __future__ import annotations

import functools
import hashlib
import math
import os
import subprocess
import tempfile
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

from setloom.audio import file_digest, measure_loudness

DEFAULT_CLIP_SECONDS = 3.0
MAX_CLIP_SECONDS = 5.0
MAX_CLIP_BYTES = 64 * 1024


def encode_listening_clip(
    source: str | Path,
    target: str | Path,
    *,
    start: float,
    duration: float = DEFAULT_CLIP_SECONDS,
    mono: bool = False,
) -> Path:
    """Export one short listening window, without cover art, metadata or gain changes."""
    if not math.isfinite(start) or start < 0:
        raise ValueError("start must be a nonnegative time in seconds")
    if not 0 < duration <= MAX_CLIP_SECONDS:
        raise ValueError(f"duration must be positive and at most {MAX_CLIP_SECONDS:g} seconds")
    src = Path(source).resolve(strict=True)
    dst = Path(target)
    suffix = dst.suffix.lower()
    if suffix not in {".mp3", ".m4a"}:
        raise ValueError("Choose an .mp3 or .m4a listening clip")
    if dst.exists() and src.samefile(dst):
        raise ValueError("Clip target must not overwrite the source")

    dst.parent.mkdir(parents=True, exist_ok=True)
    # Seek close to the cut, then let the decoder warm up. Seeking directly
    # to a late AAC packet can lose the first samples of an otherwise valid clip.
    seek = max(0.0, start - 1.0)
    with tempfile.TemporaryDirectory(dir=dst.parent, prefix=".clip-") as tmp:
        pending = Path(tmp) / f"excerpt{suffix}"
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-ss",
                f"{seek:.9f}",
                "-i",
                str(src),
                "-ss",
                f"{start - seek:.9f}",
                "-t",
                f"{duration:.9f}",
                "-map",
                "0:a:0",
                "-map_metadata",
                "-1",
                "-map_chapters",
                "-1",
                "-vn",
                "-ar",
                "24000",
                "-ac",
                "1" if mono else "2",
                "-c:a",
                "libmp3lame" if suffix == ".mp3" else "aac",
                "-b:a",
                "64k" if mono else "96k",
                str(pending),
            ],
            check=True,
        )
        # A seek past EOF can exit successfully with a header-only container.
        if not 0 < pending.stat().st_size <= MAX_CLIP_BYTES:
            raise ValueError("Empty or oversized listening clip")
        probe = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "a:0",
                "-show_entries",
                "frame=nb_samples",
                "-of",
                "csv=p=0",
                str(pending),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        # Count decoded samples so MP3 encoder delay cannot hide a short read.
        # The last AAC frame can contain up to 1023 samples of padding.
        samples = sum(int(line) for line in probe.stdout.splitlines() if line.strip())
        if not samples or samples + 1 < duration * 24_000:
            raise ValueError("Requested window extends beyond the audio")
        pending.replace(dst)
    return dst


@functools.cache
def _aac_encoder() -> str:
    """Prefer Apple's AudioToolbox AAC (about 2x faster than FFmpeg's) when available."""
    listing = subprocess.run(
        ["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True, check=False
    ).stdout
    return "aac_at" if " aac_at " in listing else "aac"


def _preview_tag(path: Path) -> str | None:
    """Return the fingerprint comment stored in an encoded preview, if any."""
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format_tags=comment",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if probe.returncode != 0:
        return None
    return probe.stdout.strip() or None


def encode_aac_preview(
    source: str | Path,
    target: str | Path,
    *,
    gain_db: float = 0.0,
    bitrate: str = "256k",
    reuse: bool = True,
) -> Path:
    """Encode an audio file to AAC (``.m4a``) with an optional static gain in dB.

    Writes via a temporary sibling file so an interrupted encode never leaves a
    truncated preview in place. Each preview records a fingerprint of its source
    bytes, gain, bitrate and encoder; with ``reuse`` an existing preview carrying the
    same fingerprint is kept instead of re-encoded.
    """
    src = Path(source).resolve(strict=True)
    dst = Path(target)
    if not math.isfinite(gain_db):
        raise ValueError(f"Non-finite preview gain: {gain_db}")
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.resolve() == src:
        raise ValueError("Preview target must not overwrite its source file")

    encoder = _aac_encoder()
    fingerprint = "setloom-preview:" + hashlib.blake2b(
        f"{file_digest(src)}|{gain_db:.6f}|{bitrate}|{encoder}".encode(), digest_size=16
    ).hexdigest()
    if reuse and dst.is_file() and _preview_tag(dst) == fingerprint:
        return dst

    pending = dst.with_name(f".{dst.stem}.{os.getpid()}.pending{dst.suffix or '.m4a'}")
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(src),
        "-map",
        "0:a:0",
        "-vn",
    ]
    if abs(gain_db) > 1e-9:
        cmd.extend(["-af", f"volume={gain_db:.6f}dB"])
    cmd.extend(["-c:a", encoder, "-b:a", bitrate, "-metadata", f"comment={fingerprint}", str(pending)])
    try:
        subprocess.run(cmd, check=True)
        pending.replace(dst)
    finally:
        pending.unlink(missing_ok=True)
    return dst


def encode_aac_previews_parallel(
    jobs: list[tuple[str | Path, str | Path, float]],
    *,
    bitrate: str = "256k",
    max_workers: int = 4,
) -> list[Path]:
    """Encode multiple ``(source, target, gain_db)`` AAC previews on up to 6 CPU cores."""
    if not jobs:
        return []
    workers = max(1, min(int(max_workers), 6, len(jobs)))
    if workers == 1:
        return [encode_aac_preview(src, dst, gain_db=g, bitrate=bitrate) for src, dst, g in jobs]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = [
            pool.submit(encode_aac_preview, src, dst, gain_db=g, bitrate=bitrate)
            for src, dst, g in jobs
        ]
        return [f.result() for f in futs]


def matched_preview_gains(
    sources: Mapping[str, str | Path],
    *,
    ceiling_lufs: float = -15.0,
    peak_headroom_db: float = 1.5,
) -> tuple[float, dict[str, float]]:
    """Compute a shared target LUFS and per-mix static gains without peak clipping.

    Each entry in ``sources`` is a full-mix file to compare at matched loudness.
    Apply the returned gain for a mix to both that mix and its stems so solo
    previews preserve their mix contribution levels.
    """
    if not sources:
        raise ValueError("At least one mix source is required")
    if not (math.isfinite(ceiling_lufs) and math.isfinite(peak_headroom_db)):
        raise ValueError("Ceiling LUFS and peak headroom must be finite")

    meters: dict[str, dict[str, float]] = {}
    with ThreadPoolExecutor(max_workers=min(4, len(sources))) as pool:
        measured = dict(zip(sources, pool.map(measure_loudness, sources.values())))
    for key, m in measured.items():
        lufs = m["integrated_lufs"]
        dbtp = m["true_peak_dbtp"]
        if lufs is None or dbtp is None:
            raise ValueError(f"Cannot loudness-match silent or below-gate audio: {key}")
        meters[key] = {"integrated_lufs": lufs, "true_peak_dbtp": dbtp}

    target_lufs = min(
        ceiling_lufs,
        *(m["integrated_lufs"] - m["true_peak_dbtp"] - peak_headroom_db for m in meters.values()),
    )
    gains_db = {key: target_lufs - m["integrated_lufs"] for key, m in meters.items()}
    return target_lufs, gains_db


def compact_wav_to_flac(
    source: str | Path,
    target: str | Path | None = None,
    *,
    remove_source: bool = False,
    max_quantization_error: float = 1.3e-7,
) -> tuple[Path, float]:
    """Pack a sub-0-dBFS WAV into PCM24 FLAC after block-level numerical verification.

    Raises ``ValueError`` if any sample reaches ``>= 1.0`` (where integer FLAC would
    clip float headroom) or if decoded samples diverge beyond ``max_quantization_error``.
    """
    src = Path(source).resolve(strict=True)
    dst = Path(target) if target is not None else src.with_suffix(".flac")
    if dst.exists() and dst.resolve() == src:
        raise ValueError("Target FLAC path must differ from source WAV path")
    dst.parent.mkdir(parents=True, exist_ok=True)
    pending = dst.with_name(f".{dst.stem}.pending.flac")
    max_error = 0.0
    try:
        with sf.SoundFile(src) as reader:
            with sf.SoundFile(
                pending,
                "w",
                samplerate=reader.samplerate,
                channels=reader.channels,
                format="FLAC",
                subtype="PCM_24",
            ) as writer:
                for block in reader.blocks(blocksize=65536, dtype="float32"):
                    if block.size and float(np.abs(block).max()) >= 1.0:
                        raise ValueError(f"Float headroom >= 1.0 cannot use PCM24 FLAC: {src.name}")
                    writer.write(block)
            with sf.SoundFile(pending) as verifier:
                reader.seek(0)
                for block in reader.blocks(blocksize=65536, dtype="float32"):
                    decoded = verifier.read(len(block), dtype="float32")
                    if block.size:
                        max_error = max(max_error, float(np.abs(block - decoded).max()))
                    if max_error > max_quantization_error:
                        raise ValueError(
                            f"Unexpected FLAC quantization error on {src.name}: {max_error}"
                        )
        pending.replace(dst)
    finally:
        pending.unlink(missing_ok=True)

    if remove_source:
        src.unlink()
    return dst, max_error


def prune_estimate_audio(directory: str | Path) -> list[Path]:
    """Remove separated estimate audio files while keeping manifests and notes."""
    root = Path(directory).resolve(strict=True)
    if not root.is_dir():
        raise NotADirectoryError(root)
    removed: list[Path] = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            continue
        if path.is_file() and path.suffix.lower() in {".wav", ".wv", ".flac"}:
            path.unlink()
            removed.append(path)
    return removed
