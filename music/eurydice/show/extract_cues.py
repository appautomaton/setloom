#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Extract 46-stem envelopes, conduct.py filter curves, spectral waveforms, and MP3 seek indices for EURYDICE."""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

SHOW_DIR = Path(__file__).resolve().parent
TRACK_DIR = SHOW_DIR.parent
CODE_DIR = (TRACK_DIR / "source" / "code") if (TRACK_DIR / "source" / "code").is_dir() else (TRACK_DIR / "code")
sys.path.insert(0, str(CODE_DIR))

import conduct  # noqa: E402
import page as eurydice_page  # noqa: E402
import parts  # noqa: E402

ANALYSIS_SR = 16000
FPS = 20
DURATION = parts.N / parts.SR  # 330.24 s (172 bars @ 125 BPM)
N_FRAMES = int(round(DURATION * FPS))  # 6605 frames
HOP = ANALYSIS_SR // FPS  # 800 samples per 50 ms frame
MIX_WAVE_BINS = 480
STEM_WAVE_BINS = 64


def decode_mono(path: Path) -> np.ndarray:
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(path),
        "-ac",
        "1",
        "-ar",
        str(ANALYSIS_SR),
        "-f",
        "f32le",
        "pipe:1",
    ]
    raw = subprocess.check_output(cmd)
    samples = np.frombuffer(raw, dtype=np.float32)
    target = int(round(DURATION * ANALYSIS_SR))
    if samples.size < target:
        padded = np.zeros(target, dtype=np.float32)
        padded[: samples.size] = samples
        return padded
    return samples[:target]


def probe_mp3_index(path: Path) -> list[int | float]:
    meta = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "a:0",
                "-read_intervals",
                "%+#1",
                "-show_entries",
                "packet=pos:stream=start_time",
                "-of",
                "json",
                str(path),
            ]
        )
    )
    pos = int(meta["packets"][0]["pos"])
    start_time = float(meta["streams"][0].get("start_time", 0.0))
    return [pos, round(start_time, 6)]


def compute_envelope(samples: np.ndarray) -> tuple[bytes, float]:
    total = N_FRAMES * HOP
    if samples.size < total:
        buf = np.zeros(total, dtype=np.float32)
        buf[: samples.size] = samples
    else:
        buf = samples[:total]
    frames = buf.reshape(N_FRAMES, HOP)
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    peak = np.max(np.abs(frames), axis=1)
    blend = 0.65 * rms + 0.35 * peak
    # Per-stem active normalization so quiet star voices (#22, #25, #29, #31, #46) remain luminous.
    active = blend[blend > 1e-4]
    ref = float(np.percentile(active, 99.5)) if active.size > 16 else float(np.max(blend))
    ref = max(ref, 1e-5)
    norm = np.clip(blend / ref, 0.0, 1.0)
    # Gentle compression keeps whispered swells readable without flattening peaks.
    shaped = np.power(norm, 0.68)
    # Suppress floor noise below -48 dB relative to active reference.
    shaped[norm < 0.004] = 0.0
    quant = np.clip(np.rint(shaped * 255.0), 0, 255).astype(np.uint8)
    return quant.tobytes(), round(float(np.max(rms)), 5)


def compute_stem_waveform(samples: np.ndarray, n_bins: int = STEM_WAVE_BINS) -> list[float]:
    n = samples.size
    edges = np.linspace(0, n, n_bins + 1, dtype=int)
    peaks = np.zeros(n_bins, dtype=np.float32)
    for idx in range(n_bins):
        seg = samples[edges[idx] : edges[idx + 1]]
        if seg.size:
            peaks[idx] = float(np.sqrt(np.mean(seg * seg)) * 0.6 + np.max(np.abs(seg)) * 0.4)
    top = float(np.max(peaks)) or 1.0
    norm = np.clip(peaks / top, 0.0, 1.0)
    return [round(float(v), 2) for v in norm]


def compute_spectral_waveform(samples: np.ndarray, n_bins: int = MIX_WAVE_BINS) -> list[list[int]]:
    n = samples.size
    edges = np.linspace(0, n, n_bins + 1, dtype=int)
    amps = np.zeros(n_bins, dtype=np.float64)
    lows = np.zeros(n_bins, dtype=np.float64)
    highs = np.zeros(n_bins, dtype=np.float64)
    win_cache: dict[int, np.ndarray] = {}

    for idx in range(n_bins):
        seg = samples[edges[idx] : edges[idx + 1]]
        if seg.size < 32:
            continue
        amps[idx] = float(np.sqrt(np.mean(seg * seg)) * 0.65 + np.max(np.abs(seg)) * 0.35)
        n_fft = 1 << int(math.floor(math.log2(min(seg.size, 4096))))
        n_fft = max(n_fft, 256)
        chunk = seg[:n_fft]
        if n_fft not in win_cache:
            win_cache[n_fft] = np.hanning(n_fft)
        spec = np.abs(np.fft.rfft(chunk * win_cache[n_fft])) ** 2
        freqs = np.fft.rfftfreq(n_fft, d=1.0 / ANALYSIS_SR)
        e_low = float(np.sum(spec[freqs < 250.0]))
        e_mid = float(np.sum(spec[(freqs >= 250.0) & (freqs < 2400.0)]))
        e_high = float(np.sum(spec[freqs >= 2400.0]))
        # Perceptual balance so sub-bass doesn't drown upper sheen on chromatogram bars.
        p_low = math.sqrt(e_low) * 0.72
        p_mid = math.sqrt(e_mid) * 1.15
        p_high = math.sqrt(e_high) * 1.55
        total = p_low + p_mid + p_high + 1e-12
        lows[idx] = p_low / total
        highs[idx] = p_high / total

    ref = float(np.percentile(amps, 99.0)) or 1.0
    out: list[list[int]] = []
    for idx in range(n_bins):
        amp_pct = int(round(min(1.0, (amps[idx] / ref) ** 0.78) * 100.0))
        wl = int(round(lows[idx] * 100.0))
        wh = int(round(highs[idx] * 100.0))
        if wl + wh > 100:
            scale = 100.0 / (wl + wh)
            wl = int(round(wl * scale))
            wh = int(round(wh * scale))
        out.append([amp_pct, wl, wh])
    return out


def compute_conduct_curves() -> dict[str, dict[str, object]]:
    times = np.arange(N_FRAMES, dtype=np.float64) / FPS
    beats = times / parts.B
    result: dict[str, dict[str, object]] = {}
    for track_num, pts in sorted(conduct.MOVES.items()):
        xs = np.array([p[0] for p in pts], dtype=np.float64)
        ys = np.array([p[1] for p in pts], dtype=np.float64)
        interp_hz = np.interp(beats, xs, ys)
        lo = float(np.min(ys))
        hi = float(np.max(ys))
        log_lo = math.log(max(lo, 1.0))
        log_hi = math.log(max(hi, lo + 1.0))
        norm = np.clip((np.log(np.maximum(interp_hz, 1.0)) - log_lo) / (log_hi - log_lo), 0.0, 1.0)
        quant = np.clip(np.rint(norm * 255.0), 0, 255).astype(np.uint8)
        result[str(track_num)] = {
            "minHz": round(lo, 1),
            "maxHz": round(hi, 1),
            "b64": base64.b64encode(quant.tobytes()).decode("ascii"),
        }
    return result


def analyze_stem(item: tuple[int, str, Path]) -> tuple[int, str, bytes, float, list[float], list[int | float]]:
    num, opt_id, path = item
    samples = decode_mono(path)
    env_bytes, peak_rms = compute_envelope(samples)
    wave = compute_stem_waveform(samples)
    idx = probe_mp3_index(path)
    return num, opt_id, env_bytes, peak_rms, wave, idx


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract 46-stem envelopes, curves, waveforms, and MP3 seek indices.")
    parser.add_argument(
        "--media-dir",
        type=Path,
        default=TRACK_DIR,
        help="Directory containing audio/mix.mp3 and audio/stems/*.mp3",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=SHOW_DIR / "cues-data.json",
        help="Output path for cues-data.json",
    )
    args = parser.parse_args()
    media_root = args.media_dir.resolve()
    mix_path = media_root / "audio" / "mix.mp3"
    if not mix_path.is_file():
        raise FileNotFoundError(f"Missing master mix: {mix_path}")

    print("Decoding master mix and 46 stems...")
    mix_samples = decode_mono(mix_path)
    mix_env_bytes, mix_peak_rms = compute_envelope(mix_samples)
    mix_env_arr = np.frombuffer(mix_env_bytes, dtype=np.uint8).astype(np.float32) / 255.0
    mix_onset = np.maximum(0.0, np.diff(mix_env_arr, prepend=0.0))
    onset_ref = float(np.percentile(mix_onset[mix_onset > 0.01], 99.0)) if np.any(mix_onset > 0.01) else 0.2
    mix_onset_q = np.clip(np.rint(np.clip(mix_onset / max(onset_ref, 0.05), 0.0, 1.0) * 255.0), 0, 255).astype(np.uint8)
    mix_spectral = compute_spectral_waveform(mix_samples)
    mix_index = probe_mp3_index(mix_path)

    jobs: list[tuple[int, str, Path]] = []
    for i in sorted(parts.NAMES):
        rel = parts.audio(i)
        stem_path = media_root / rel
        if not stem_path.is_file():
            raise FileNotFoundError(f"Missing stem {i}: {stem_path}")
        jobs.append((i, parts.slug(i), stem_path))

    envelopes: dict[str, str] = {
        "mix": base64.b64encode(mix_env_bytes).decode("ascii"),
        "onset": base64.b64encode(mix_onset_q.tobytes()).decode("ascii"),
    }
    stem_peak_rms: dict[str, float] = {"mix": mix_peak_rms}
    waveforms: dict[str, object] = {"play:full": mix_spectral}
    indices: dict[str, list[int | float]] = {"play:full": mix_index}
    raw_envs: dict[int, np.ndarray] = {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for num, opt_id, env_bytes, peak_rms, wave, idx in pool.map(analyze_stem, jobs):
            envelopes[str(num)] = base64.b64encode(env_bytes).decode("ascii")
            stem_peak_rms[str(num)] = peak_rms
            waveforms[opt_id] = wave
            indices[opt_id] = idx
            raw_envs[num] = np.frombuffer(env_bytes, dtype=np.uint8).astype(np.float32) / 255.0

    conduct_curves = compute_conduct_curves()

    # Exact knock timings every 8 bars from bar 1 through bar 169 (360 ms pair).
    knock_pairs = [
        [round((bar - 1) * 4 * parts.B + 0.240, 4), round((bar - 1) * 4 * parts.B + 0.600, 4)]
        for bar in range(1, 170, 8)
    ]

    part_records = [
        {
            "num": i,
            "id": parts.slug(i),
            "name": parts.NAMES[i],
            "group": parts.GROUP[i],
            "role": eurydice_page.roles[i - 1],
            "color": eurydice_page.colors[parts.GROUP[i]],
            "path": parts.audio(i),
            "peakRms": stem_peak_rms[str(i)],
        }
        for i in sorted(parts.NAMES)
    ]

    passage_records = [
        {
            "id": p.id,
            "name": p.name,
            "start": round(p.start, 4),
            "end": round(p.end, 4),
            "part": p.part,
            "focus": p.focus,
            "section": p.section,
        }
        for p in eurydice_page.passages
    ]

    milestones = {
        "knocks": knock_pairs,
        "rearVowels": [30.955, 61.675, 92.395, 123.115, 153.835, 169.195, 184.555],
        "preVoiceOcclude": [165.0, 171.2665],
        "eurydiceVoice": [171.2665, 173.173, 174.638],
        "eurydiceHoldEnd": 179.2,
        "turnAround": 199.68,
        "afterimageDistantC": 203.91,
        "afterimageNotes": [207.747, 209.653],
        "missingG": [211.1185, 212.0785],
        "slipstreamReturn": 212.28,
        "daylightMirror": [248.0665, 249.973, 251.4385],
        "daylightCrest": [258.75, 260.95],
        "brassRelease": [276.231, 278.226, 280.259],
        "finalKnock": [322.8, 323.16],
        "finalPiano": 323.167,
    }

    payload = {
        "title": parts.TITLE,
        "artist": "appautomaton",
        "key": "F minor",
        "bpm": parts.BPM,
        "bars": parts.BARS,
        "duration": round(DURATION, 4),
        "fps": FPS,
        "frames": N_FRAMES,
        "parts": part_records,
        "passages": passage_records,
        "milestones": milestones,
        "indices": indices,
        "waveforms": waveforms,
        "envelopes": envelopes,
        "curves": conduct_curves,
    }

    out_path = args.out.resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024.0
    print(f"Wrote {out_path} ({size_kb:.1f} KB, {N_FRAMES} frames @ {FPS} Hz)")

    # Sanity-check exact musical landmarks against extracted envelopes.
    def peak_in(track: int, t0: float, t1: float) -> float:
        i0 = max(0, int(math.floor(t0 * FPS)))
        i1 = min(N_FRAMES, int(math.ceil(t1 * FPS)) + 1)
        return float(np.max(raw_envs[track][i0:i1]))

    checks = [
        ("Opening Knock #31 (0.20–0.70s)", peak_in(31, 0.20, 0.70)),
        ("Pre-voice Piano #25 (166.0–171.2s)", peak_in(25, 166.0, 171.2)),
        ("Sole Voice #22 (171.2–176.0s)", peak_in(22, 171.2, 176.0)),
        ("Afterimage #28 C4/Ab3 (207.7–210.5s)", peak_in(28, 207.7, 210.5)),
        ("Missing G Void #28 (211.2–212.0s)", peak_in(28, 211.2, 212.0)),
        ("Missing G Void #06 Tight hat (211.2–212.0s)", peak_in(6, 211.2, 212.0)),
        ("Slipstream Return #26 (212.2–214.0s)", peak_in(26, 212.2, 214.0)),
        ("Daylight Mirror #24 (248.0–252.5s)", peak_in(24, 248.0, 252.5)),
        ("Dark Brass Release #20 (275.5–281.5s)", peak_in(20, 275.5, 281.5)),
        ("Final Knock #31 (322.7–323.5s)", peak_in(31, 322.7, 323.5)),
        ("Final Piano #25 (323.1–327.0s)", peak_in(25, 323.1, 327.0)),
    ]
    print("\nLandmark envelope sanity check (0..1):")
    for label, val in checks:
        print(f"  {label:44s} -> {val:.3f}")


if __name__ == "__main__":
    main()
