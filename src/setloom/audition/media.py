# SPDX-License-Identifier: AGPL-3.0-only
"""Audition preview encoding, loudness matching, and separation scratch compaction."""

from __future__ import annotations

import functools
import hashlib
import math
import os
import shutil
import subprocess
import tempfile
import threading
import time
from collections.abc import Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

from setloom.audio import (
    DEFAULT_SAMPLE_RATE,
    array_digest,
    cache_dir,
    file_digest,
    measure_loudness,
    measure_loudness_array,
    normalize_pipe_audio,
)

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
    sample_rate: int = 24_000,
    bitrate: str | None = None,
) -> Path:
    """Export one short listening window, without cover art, metadata or gain changes."""
    if not math.isfinite(start) or start < 0:
        raise ValueError("start must be a nonnegative time in seconds")
    if not 0 < duration <= MAX_CLIP_SECONDS:
        raise ValueError(f"duration must be positive and at most {MAX_CLIP_SECONDS:g} seconds")
    if sample_rate <= 0:
        raise ValueError("sample_rate must be positive")
    eff_bitrate = bitrate if bitrate is not None else ("64k" if mono else "96k")
    try:
        kbps = (float(eff_bitrate[:-1]) if eff_bitrate.lower().endswith("k")
                else float(eff_bitrate) / 1000)
    except ValueError as exc:
        raise ValueError(f"Invalid bitrate {eff_bitrate!r}; expected e.g. '96k' or '128k'") from exc
    if not math.isfinite(kbps) or kbps <= 0:
        raise ValueError("bitrate must be finite and positive")
    max_bytes = math.ceil(MAX_CLIP_BYTES * max(1.0, kbps / 96.0))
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
        cut = [
            "ffmpeg", "-nostdin", "-v", "error",
            "-ss", f"{seek:.9f}", "-i", str(src),
            "-ss", f"{start - seek:.9f}", "-t", f"{duration:.9f}",
            "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1", "-vn",
            "-ar", str(sample_rate), "-ac", "1" if mono else "2",
        ]
        # FFmpeg 9.1 can leave 529 samples of encoder delay on low-rate MP3s.
        # Let LAME write its own gapless header on a seekable file. Only the
        # requested few seconds of decoded audio pass through memory.
        lame = shutil.which("lame") if suffix == ".mp3" and sample_rate < 32_000 else None
        if lame:
            pcm = subprocess.check_output([*cut, "-c:a", "pcm_s24le", "-f", "wav", "-"])
            subprocess.run(
                [lame, "--silent", "--resample", str(sample_rate), "-b", f"{kbps:g}",
                 "-", str(pending)],
                input=pcm, check=True,
            )
        else:
            codec = "libmp3lame" if suffix == ".mp3" else "aac"
            subprocess.run([*cut, "-c:a", codec, "-b:a", eff_bitrate, str(pending)], check=True)
        # A seek past EOF can exit successfully with a header-only container.
        if not 0 < pending.stat().st_size <= max_bytes:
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
        expected = round(duration * sample_rate)
        if not samples or samples + 1 < expected:
            raise ValueError("Requested window extends beyond the audio")
        if suffix == ".mp3" and samples > expected + 1:
            raise ValueError(
                f"MP3 decoded to {samples} samples, expected {expected}. "
                "Use a 44100 or 48000 Hz clip for precise timing."
            )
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


def _pending_sibling(dst: Path, default_suffix: str) -> Path:
    tid = threading.get_ident()
    suffix = dst.suffix or default_suffix
    return dst.with_name(f".{dst.stem}.{os.getpid()}.{tid}.pending{suffix}")


def _preview_cache_file(fingerprint: str, suffix: str) -> Path:
    token = fingerprint.removeprefix("setloom-preview:")
    return cache_dir() / "previews" / f"{token}{suffix}"


def unused_previews(*, min_age_s: float = 3600) -> list[tuple[Path, int]]:
    """List cached previews that no Booth links to, with the bytes each one occupies.

    A Booth holds a hard link to its preview, or a copy of its own on another volume, so removing
    these files never affects a page. The next build encodes them again if it needs them. Files
    younger than ``min_age_s`` are left out, because a running build may be about to link them.
    """
    newest = time.time() - min_age_s
    found = []
    try:
        entries = list(os.scandir(cache_dir() / "previews"))
    except FileNotFoundError:
        return []
    for entry in entries:
        try:
            info = entry.stat(follow_symlinks=False)
            regular = entry.is_file(follow_symlinks=False)
        except FileNotFoundError:
            continue
        if regular and info.st_nlink == 1 and info.st_mtime < newest:
            found.append((Path(entry.path), info.st_blocks * 512))
    return sorted(found)


def stale_memo_caches(*, max_age_days: float = 7.0) -> list[tuple[Path, int]]:
    """List stale Booth projection and SuperCollider NRT cache files with occupied bytes.

    Files older than ``max_age_days`` in ``cache_dir()/projections`` and
    ``cache_dir()/sc_nrt`` can be regenerated automatically on the next build.
    Hidden in-flight files and symlinks are skipped.
    """
    if not math.isfinite(max_age_days) or max_age_days < 0:
        raise ValueError(f"max_age_days must be finite and nonnegative: {max_age_days}")
    oldest = time.time() - max_age_days * 86_400
    found: list[tuple[Path, int]] = []
    for folder in (cache_dir() / "projections", cache_dir() / "sc_nrt"):
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    if entry.name.startswith("."):
                        continue
                    try:
                        if not entry.is_file(follow_symlinks=False):
                            continue
                        info = entry.stat(follow_symlinks=False)
                    except OSError:
                        continue
                    if info.st_mtime < oldest:
                        found.append((Path(entry.path), info.st_blocks * 512))
        except FileNotFoundError:
            continue
    return sorted(found)


def _materialize_from_cache(dst: Path, fingerprint: str, suffix: str) -> bool:
    """Link an identical encoded preview from the local content-addressed pool (0 block writes)."""
    cached = _preview_cache_file(fingerprint, suffix)
    if not cached.is_file() or _preview_tag(cached) != fingerprint:
        return False
    pending = _pending_sibling(dst, suffix)
    try:
        pending.unlink(missing_ok=True)
        try:
            os.link(cached, pending)
        except OSError:
            shutil.copy2(cached, pending)
        pending.replace(dst)
        return True
    except OSError:
        return False
    finally:
        pending.unlink(missing_ok=True)


def _populate_preview_cache(encoded_file: Path, fingerprint: str, suffix: str) -> None:
    """Record a newly encoded preview in the machine-local hardlink pool (same-volume 0 writes)."""
    cached = _preview_cache_file(fingerprint, suffix)
    if cached.is_file():
        return
    pending = _pending_sibling(cached, suffix)
    try:
        cached.parent.mkdir(parents=True, exist_ok=True)
        pending.unlink(missing_ok=True)
        os.link(encoded_file, pending)
        pending.replace(cached)
    except OSError:
        pass
    finally:
        pending.unlink(missing_ok=True)


def encode_aac_preview(
    source: str | Path,
    target: str | Path,
    *,
    gain_db: float = 0.0,
    bitrate: str | None = None,
    vbr_quality: int | float | None = None,
    faststart: bool = False,
    reuse: bool = True,
) -> Path:
    """Encode an audio file to AAC (``.m4a``) with an optional static gain in dB.

    Defaults to variable-bitrate VBR calibrated per encoder (``aac_at -q:a 4`` on
    macOS AudioToolbox, ``aac -q:a 1.2`` on FFmpeg native) so active passages stay
    transparent (~170-190 kbps) while silent stem spans collapse near zero.
    ``faststart`` defaults to ``False`` to avoid FFmpeg's 2x MOV rewrite on local
    ``file://`` auditions; pass ``faststart=True`` only when needed for HTTP streaming.

    Identical inputs across sibling audition directories are linked from a
    content-addressed local cache without re-encoding or duplicating disk blocks.
    """
    src = Path(source).resolve(strict=True)
    dst = Path(target)
    if not math.isfinite(gain_db):
        raise ValueError(f"Non-finite preview gain: {gain_db}")
    encoder = _aac_encoder()
    resolved_q = (
        float(vbr_quality)
        if vbr_quality is not None
        else (4.0 if encoder == "aac_at" else 1.2)
    )
    if bitrate is None and (not math.isfinite(resolved_q) or resolved_q < 0):
        raise ValueError(f"Invalid VBR quality: {vbr_quality}")
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.resolve() == src:
        raise ValueError("Preview target must not overwrite its source file")

    rate_spec = f"cbr:{bitrate}" if bitrate is not None else f"vbr:q{resolved_q:g}"
    fs_tag = "|fs1" if faststart else ""
    fingerprint = "setloom-preview:" + hashlib.blake2b(
        f"{file_digest(src)}|{gain_db:.6f}|{rate_spec}|{encoder}{fs_tag}".encode(),
        digest_size=16,
    ).hexdigest()
    suffix = dst.suffix.lower() or ".m4a"
    if reuse:
        if dst.is_file() and _preview_tag(dst) == fingerprint:
            _populate_preview_cache(dst, fingerprint, suffix)
            return dst
        if _materialize_from_cache(dst, fingerprint, suffix):
            return dst

    pending = _pending_sibling(dst, ".m4a")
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
    cmd.extend(["-c:a", encoder])
    if bitrate is not None:
        cmd.extend(["-b:a", bitrate])
    else:
        cmd.extend(["-q:a", f"{resolved_q:g}"])
    if faststart:
        cmd.extend(["-movflags", "+faststart"])
    cmd.extend(["-metadata", f"comment={fingerprint}", str(pending)])
    try:
        subprocess.run(cmd, check=True)
        if reuse:
            _populate_preview_cache(pending, fingerprint, suffix)
        pending.replace(dst)
    finally:
        pending.unlink(missing_ok=True)
    return dst


def encode_mp3_preview(
    source: str | Path,
    target: str | Path,
    *,
    gain_db: float = 0.0,
    bitrate: str | None = None,
    vbr_quality: int | float = 2,
    reuse: bool = True,
) -> Path:
    """Encode an audio file to MP3 (``.mp3``) using LAME VBR (``-q:a 2``) by default.

    Dynamic VBR allocates transparent bitrate to active passages while collapsing
    silent stem regions to minimal frames, and deduplicates identical previews across
    sibling rooms via hardlinks in the local preview cache. Pass ``bitrate`` for CBR.
    """
    src = Path(source).resolve(strict=True)
    dst = Path(target)
    if not math.isfinite(gain_db):
        raise ValueError(f"Non-finite preview gain: {gain_db}")
    if bitrate is None and (not math.isfinite(float(vbr_quality)) or not 0 <= float(vbr_quality) <= 9):
        raise ValueError(f"MP3 VBR quality must be in [0, 9]: {vbr_quality}")
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and dst.resolve() == src:
        raise ValueError("Preview target must not overwrite its source file")

    rate_spec = f"cbr:{bitrate}" if bitrate is not None else f"vbr:q{vbr_quality:g}"
    fingerprint = "setloom-preview:" + hashlib.blake2b(
        f"{file_digest(src)}|{gain_db:.6f}|{rate_spec}|libmp3lame".encode(), digest_size=16
    ).hexdigest()
    suffix = dst.suffix.lower() or ".mp3"
    if reuse:
        if dst.is_file() and _preview_tag(dst) == fingerprint:
            _populate_preview_cache(dst, fingerprint, suffix)
            return dst
        if _materialize_from_cache(dst, fingerprint, suffix):
            return dst

    pending = _pending_sibling(dst, ".mp3")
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
    cmd.extend(["-c:a", "libmp3lame"])
    if bitrate is not None:
        cmd.extend(["-b:a", bitrate])
    else:
        cmd.extend(["-q:a", f"{vbr_quality:g}"])
    cmd.extend(["-metadata", f"comment={fingerprint}", str(pending)])
    try:
        subprocess.run(cmd, check=True)
        if reuse:
            _populate_preview_cache(pending, fingerprint, suffix)
        pending.replace(dst)
    finally:
        pending.unlink(missing_ok=True)
    return dst


def _channels(path: Path) -> int:
    command = ["ffprobe", "-v", "error", "-select_streams", "a:0"]
    command += ["-show_entries", "stream=channels", "-of", "csv=p=0", str(path)]
    said = subprocess.run(command, check=True, capture_output=True, text=True).stdout
    return int(said.split()[0].strip(","))


def sum_recordings(sources: Sequence[tuple[str | Path, float]], target: str | Path) -> Path:
    """Play several recordings together, each at its linear gain, and write one VBR MP3.

    They have to start together. The result is stereo at 44.1 kHz, whatever the sources are. It is
    kept in the cache and made again when a source changes.
    """
    if not sources:
        raise ValueError("sum_recordings needs at least one recording")
    files = [(Path(path).resolve(strict=True), float(gain)) for path, gain in sources]
    dst = Path(target)
    if dst.suffix.lower() != ".mp3":
        raise ValueError(f"sum_recordings writes MP3: {dst}")
    stats = [(p, p.stat(), g) for p, g in files]
    key = "|".join(f"{p}:{s.st_size}:{s.st_mtime_ns}:{g:.6f}" for p, s, g in stats)
    name = hashlib.blake2b(f"sum-v2|{key}".encode(), digest_size=16).hexdigest()
    cached = cache_dir() / "previews" / f"{name}.mp3"
    mine = f".{os.getpid()}.{threading.get_ident()}.tmp"
    if not cached.is_file():
        cached.parent.mkdir(parents=True, exist_ok=True)
        pending = cached.with_suffix(f"{mine}.mp3")
        # FFmpeg takes 3 dB off a mono recording when it turns it into stereo. Players do not.
        wide = {True: "pan=stereo|c0=c0|c1=c0,", False: ""}
        levels = "".join(
            f"[{i}:a:0]{wide[_channels(p) == 1]}aformat=sample_rates=44100:channel_layouts=stereo,"
            f"volume={g:.6f}[a{i}];"
            for i, (p, g) in enumerate(files)
        )
        inputs = "".join(f"[a{i}]" for i in range(len(files)))
        mix = f"{levels}{inputs}amix=inputs={len(files)}:normalize=0:duration=longest"
        command = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y"]
        for path, _ in files:
            command += ["-i", str(path)]
        command += ["-filter_complex", mix, "-c:a", "libmp3lame", "-q:a", "2", str(pending)]
        try:
            subprocess.run(command, check=True, capture_output=True)
            pending.replace(cached)
        finally:
            pending.unlink(missing_ok=True)
    dst.parent.mkdir(parents=True, exist_ok=True)
    fresh = dst.with_name(f".{dst.name}{mine}")
    fresh.unlink(missing_ok=True)
    try:
        try:
            os.link(cached, fresh)
        except OSError:
            shutil.copyfile(cached, fresh)
        fresh.replace(dst)
    finally:
        # Renaming one link of a file over another link of it leaves both in place.
        fresh.unlink(missing_ok=True)
    return dst


def encode_preview_array(
    audio: np.ndarray,
    sample_rate: int,
    target: str | Path,
    *,
    gain_db: float = 0.0,
    bitrate: str | None = None,
    vbr_quality: int | float | None = None,
    faststart: bool = False,
    reuse: bool = True,
) -> Path:
    """Encode an in-memory float32 audio array directly to VBR ``.m4a`` or ``.mp3`` via pipe.

    Streams ``f32le`` PCM into FFmpeg's ``pipe:0`` without writing any intermediate
    ``.wav``, ``.caf`` or ``.flac`` file to disk, and shares the same content-addressed
    hardlink cache as path-based preview encoders.
    """
    if not math.isfinite(gain_db):
        raise ValueError(f"Non-finite preview gain: {gain_db}")
    y = normalize_pipe_audio(audio, sample_rate)
    if len(y) == 0:
        raise ValueError("Cannot encode an empty audio buffer")

    dst = Path(target)
    suffix = dst.suffix.lower()
    if suffix == ".mp3":
        encoder = "libmp3lame"
        resolved_q = 2.0 if vbr_quality is None else float(vbr_quality)
        if bitrate is None and (not math.isfinite(resolved_q) or not 0 <= resolved_q <= 9):
            raise ValueError(f"MP3 VBR quality must be in [0, 9]: {vbr_quality}")
        fs_tag = ""
    elif suffix in {".m4a", ".aac", ".mp4"}:
        encoder = _aac_encoder()
        resolved_q = (
            float(vbr_quality)
            if vbr_quality is not None
            else (4.0 if encoder == "aac_at" else 1.2)
        )
        if bitrate is None and (not math.isfinite(resolved_q) or resolved_q < 0):
            raise ValueError(f"Invalid VBR quality: {vbr_quality}")
        fs_tag = "|fs1" if faststart else ""
    else:
        raise ValueError(f"Unsupported compressed preview format {suffix!r}; use .mp3 or .m4a")

    dst.parent.mkdir(parents=True, exist_ok=True)
    rate_spec = f"cbr:{bitrate}" if bitrate is not None else f"vbr:q{resolved_q:g}"
    fingerprint = "setloom-preview:" + hashlib.blake2b(
        f"arr:{array_digest(y, sample_rate)}|{gain_db:.6f}|{rate_spec}|{encoder}{fs_tag}".encode(),
        digest_size=16,
    ).hexdigest()
    if reuse:
        if dst.is_file() and _preview_tag(dst) == fingerprint:
            _populate_preview_cache(dst, fingerprint, suffix)
            return dst
        if _materialize_from_cache(dst, fingerprint, suffix):
            return dst

    pending = _pending_sibling(dst, suffix)
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "f32le",
        "-ar",
        str(sample_rate),
        "-ac",
        str(y.shape[1]),
        "-i",
        "pipe:0",
    ]
    if abs(gain_db) > 1e-9:
        cmd.extend(["-af", f"volume={gain_db:.6f}dB"])
    cmd.extend(["-c:a", encoder])
    if bitrate is not None:
        cmd.extend(["-b:a", bitrate])
    else:
        cmd.extend(["-q:a", f"{resolved_q:g}"])
    if faststart and suffix in {".m4a", ".aac", ".mp4"}:
        cmd.extend(["-movflags", "+faststart"])
    cmd.extend(["-metadata", f"comment={fingerprint}", str(pending)])
    try:
        subprocess.run(cmd, input=memoryview(y).cast("B"), check=True)
        if reuse:
            _populate_preview_cache(pending, fingerprint, suffix)
        pending.replace(dst)
    finally:
        pending.unlink(missing_ok=True)
    return dst


def encode_preview(
    source: str | Path,
    target: str | Path,
    *,
    gain_db: float = 0.0,
    bitrate: str | None = None,
    vbr_quality: int | float | None = None,
    faststart: bool = False,
    reuse: bool = True,
) -> Path:
    """Encode a storage-efficient VBR audition preview dispatched by target suffix."""
    suffix = Path(target).suffix.lower()
    if suffix == ".mp3":
        mp3_q = 2 if vbr_quality is None else vbr_quality
        return encode_mp3_preview(
            source, target, gain_db=gain_db, bitrate=bitrate, vbr_quality=mp3_q, reuse=reuse
        )
    if suffix in {".m4a", ".aac", ".mp4"}:
        return encode_aac_preview(
            source,
            target,
            gain_db=gain_db,
            bitrate=bitrate,
            vbr_quality=vbr_quality,
            faststart=faststart,
            reuse=reuse,
        )
    raise ValueError(f"Unsupported compressed preview format {suffix!r}; use .mp3 or .m4a")


def encode_aac_previews_parallel(
    jobs: list[tuple[str | Path, str | Path, float]],
    *,
    bitrate: str | None = None,
    vbr_quality: int | float | None = None,
    faststart: bool = False,
    max_workers: int = 4,
) -> list[Path]:
    """Encode multiple ``(source, target, gain_db)`` AAC previews on up to 6 CPU cores."""
    if not jobs:
        return []
    workers = max(1, min(int(max_workers), 6, len(jobs)))
    if workers == 1:
        return [
            encode_aac_preview(
                src, dst, gain_db=g, bitrate=bitrate, vbr_quality=vbr_quality, faststart=faststart
            )
            for src, dst, g in jobs
        ]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = [
            pool.submit(
                encode_aac_preview,
                src,
                dst,
                gain_db=g,
                bitrate=bitrate,
                vbr_quality=vbr_quality,
                faststart=faststart,
            )
            for src, dst, g in jobs
        ]
        return [f.result() for f in futs]


def encode_mp3_previews_parallel(
    jobs: list[tuple[str | Path, str | Path, float]],
    *,
    bitrate: str | None = None,
    vbr_quality: int | float = 2,
    max_workers: int = 4,
) -> list[Path]:
    """Encode multiple ``(source, target, gain_db)`` VBR MP3 previews on up to 6 CPU cores."""
    if not jobs:
        return []
    workers = max(1, min(int(max_workers), 6, len(jobs)))
    if workers == 1:
        return [
            encode_mp3_preview(src, dst, gain_db=g, bitrate=bitrate, vbr_quality=vbr_quality)
            for src, dst, g in jobs
        ]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = [
            pool.submit(
                encode_mp3_preview, src, dst, gain_db=g, bitrate=bitrate, vbr_quality=vbr_quality
            )
            for src, dst, g in jobs
        ]
        return [f.result() for f in futs]


def encode_previews_parallel(
    jobs: list[tuple[str | Path, str | Path, float]],
    *,
    bitrate: str | None = None,
    vbr_quality: int | float | None = None,
    faststart: bool = False,
    max_workers: int = 4,
) -> list[Path]:
    """Encode mixed ``.mp3`` / ``.m4a`` VBR previews in parallel on up to 6 CPU cores."""
    if not jobs:
        return []
    workers = max(1, min(int(max_workers), 6, len(jobs)))
    if workers == 1:
        return [
            encode_preview(
                src, dst, gain_db=g, bitrate=bitrate, vbr_quality=vbr_quality, faststart=faststart
            )
            for src, dst, g in jobs
        ]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = [
            pool.submit(
                encode_preview,
                src,
                dst,
                gain_db=g,
                bitrate=bitrate,
                vbr_quality=vbr_quality,
                faststart=faststart,
            )
            for src, dst, g in jobs
        ]
        return [f.result() for f in futs]


def encode_preview_arrays_parallel(
    jobs: Sequence[
        tuple[np.ndarray, str | Path, float]
        | tuple[np.ndarray, int, str | Path, float]
    ],
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    bitrate: str | None = None,
    vbr_quality: int | float | None = None,
    faststart: bool = False,
    reuse: bool = True,
    max_workers: int = 4,
) -> list[Path]:
    """Encode in-memory audio arrays to VBR previews in parallel on up to 6 CPU cores."""
    if not jobs:
        return []
    normalized: list[tuple[np.ndarray, int, str | Path, float]] = []
    seen_targets: set[Path] = set()
    for job in jobs:
        if len(job) == 3:
            audio, target, gain_db = job
            sr = int(sample_rate)
        elif len(job) == 4:
            audio, sr_raw, target, gain_db = job
            sr = int(sr_raw)
        else:
            raise ValueError(
                "Each encode_preview_arrays_parallel job must be a 3-tuple "
                "(audio, target, gain_db) or 4-tuple (audio, sample_rate, target, gain_db)"
            )
        if sr <= 0:
            raise ValueError(f"sample_rate must be positive: {sr}")
        resolved = Path(target).resolve()
        if resolved in seen_targets:
            raise ValueError(f"Duplicate preview target path: {target}")
        seen_targets.add(resolved)
        normalized.append((audio, sr, target, gain_db))
    workers = max(1, min(int(max_workers), 6, len(normalized)))
    if workers == 1:
        return [
            encode_preview_array(
                audio,
                sr,
                target,
                gain_db=gain_db,
                bitrate=bitrate,
                vbr_quality=vbr_quality,
                faststart=faststart,
                reuse=reuse,
            )
            for audio, sr, target, gain_db in normalized
        ]
    pool = ThreadPoolExecutor(max_workers=workers)
    try:
        futs = [
            pool.submit(
                encode_preview_array,
                audio,
                sr,
                target,
                gain_db=gain_db,
                bitrate=bitrate,
                vbr_quality=vbr_quality,
                faststart=faststart,
                reuse=reuse,
            )
            for audio, sr, target, gain_db in normalized
        ]
        return [f.result() for f in futs]
    finally:
        # After an error or Ctrl-C the jobs that have not started are dropped.
        pool.shutdown(wait=True, cancel_futures=True)


def matched_preview_gains(
    sources: Mapping[str, str | Path | np.ndarray | tuple[np.ndarray, int]],
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    ceiling_lufs: float = -15.0,
    peak_headroom_db: float = 1.5,
) -> tuple[float, dict[str, float]]:
    """Compute a shared target LUFS and per-mix static gains without peak clipping.

    Each entry in ``sources`` may be a file path, an in-memory ``np.ndarray`` at
    ``sample_rate``, or an ``(array, sr)`` tuple. Apply the returned gain for a
    mix to both that mix and its stems so solo previews preserve mix balance.
    """
    if not sources:
        raise ValueError("At least one mix source is required")
    if not (math.isfinite(ceiling_lufs) and math.isfinite(peak_headroom_db)):
        raise ValueError("Ceiling LUFS and peak headroom must be finite")

    def _measure_one(item: str | Path | np.ndarray | tuple[np.ndarray, int]) -> dict[str, float | None]:
        if isinstance(item, tuple) and len(item) == 2 and isinstance(item[0], np.ndarray):
            return measure_loudness_array(item[0], sample_rate=int(item[1]))
        if isinstance(item, np.ndarray):
            return measure_loudness_array(item, sample_rate=sample_rate)
        return measure_loudness(item)

    meters: dict[str, dict[str, float]] = {}
    with ThreadPoolExecutor(max_workers=min(4, len(sources))) as pool:
        measured = dict(zip(sources, pool.map(_measure_one, sources.values())))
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
    """Pack a sub-0-dBFS WAV or CAF into PCM24 FLAC after block-level numerical verification.

    Raises ``ValueError`` if any sample reaches ``>= 1.0`` (where integer FLAC would
    clip float headroom) or if decoded samples diverge beyond ``max_quantization_error``.
    """
    src = Path(source).resolve(strict=True)
    dst = Path(target) if target is not None else src.with_suffix(".flac")
    if dst.exists() and dst.resolve() == src:
        raise ValueError("Target FLAC path must differ from source WAV path")
    dst.parent.mkdir(parents=True, exist_ok=True)
    pending = _pending_sibling(dst, ".flac")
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
    """Remove separated estimate and uncompressed scratch audio while keeping manifests."""
    root = Path(directory).resolve(strict=True)
    if not root.is_dir():
        raise NotADirectoryError(root)
    removed: list[Path] = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            continue
        if path.is_file() and path.suffix.lower() in {".wav", ".wv", ".flac", ".caf", ".aif", ".aiff"}:
            path.unlink()
            removed.append(path)
    return removed
