# SPDX-License-Identifier: AGPL-3.0-only
"""Compact build-time waveform, spectral stem lane, and MIDI projections."""

from __future__ import annotations

import subprocess
from collections import defaultdict
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import mido
import numpy as np
from scipy.signal import butter, sosfiltfilt


def _decode_mono(path: str | Path, decode_rate: int) -> np.ndarray:
    src = Path(path).resolve(strict=True)
    result = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(src),
            "-map",
            "0:a:0",
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(decode_rate),
            "-f",
            "f32le",
            "-",
        ],
        check=True,
        capture_output=True,
    )
    return np.frombuffer(result.stdout, dtype="<f4")


def waveform_summary(
    path: str | Path,
    *,
    points: int = 720,
    decode_rate: int = 8000,
) -> list[float]:
    """Decode audio via FFmpeg and return ``points`` normalized RMS values in ``[0, 1]``."""
    if points < 1:
        raise ValueError("points must be >= 1")
    samples = _decode_mono(path, decode_rate)
    if samples.size == 0:
        return [0.0] * points
    edges = np.linspace(0, samples.size, points + 1, dtype=np.int64)
    values: list[float] = []
    for a, b in zip(edges[:-1], edges[1:]):
        segment = samples[a : max(a + 1, b)]
        rms = float(np.sqrt(np.mean(segment.astype(np.float64) ** 2)))
        values.append(rms if np.isfinite(rms) else 0.0)
    peak = max(values, default=0.0)
    if peak <= 1e-12:
        return [0.0] * points
    return [round(v / peak, 4) for v in values]


def spectral_lane_summary(
    path: str | Path,
    *,
    points: int = 200,
    decode_rate: int = 16000,
) -> dict[str, Any]:
    """Compute compact 3-band spectral envelope bins ``[amp, low_pct, high_pct]`` in ``0..100``.

    Mid percentage is ``100 - low_pct - high_pct``. Frequency splits are
    Low ``20–250 Hz``, Mid ``250–2500 Hz``, and High ``2500–8000 Hz``.
    """
    if points < 1:
        raise ValueError("points must be >= 1")
    samples = _decode_mono(path, decode_rate)
    if samples.size == 0:
        return {"bins": [[0, 33, 33]] * points, "register": "mid"}

    edges = np.linspace(0, samples.size, points + 1, dtype=np.int64)
    rms_list: list[float] = []
    band_energies: list[tuple[float, float, float]] = []

    for a, b in zip(edges[:-1], edges[1:]):
        seg = samples[a : max(a + 1, b)].astype(np.float64)
        n = seg.size
        rms = float(np.sqrt(np.mean(seg * seg)))
        rms_list.append(rms if np.isfinite(rms) else 0.0)
        if n < 16 or rms <= 1e-9:
            band_energies.append((0.0, 0.0, 0.0))
            continue
        windowed = seg * np.hanning(n)
        power = np.abs(np.fft.rfft(windowed)) ** 2
        freqs = np.fft.rfftfreq(n, d=1.0 / decode_rate)
        e_low = float(power[(freqs >= 20.0) & (freqs < 250.0)].sum())
        e_mid = float(power[(freqs >= 250.0) & (freqs < 2500.0)].sum())
        e_high = float(power[freqs >= 2500.0].sum())
        band_energies.append((e_low, e_mid, e_high))

    peak = max(rms_list, default=0.0)
    if peak <= 1e-12:
        return {"bins": [[0, 33, 33]] * points, "register": "mid"}

    tot_low = sum(b[0] for b in band_energies)
    tot_mid = sum(b[1] for b in band_energies)
    tot_high = sum(b[2] for b in band_energies)
    dominant = max((tot_low, "low"), (tot_mid, "mid"), (tot_high, "high"), key=lambda x: x[0])[1]

    bins: list[list[int]] = []
    for rms, (el, em, eh) in zip(rms_list, band_energies):
        norm = (rms / peak) ** 0.72 if rms > 0 else 0.0
        amp_i = int(min(100, max(0, round(norm * 100))))
        total_e = el + em + eh
        if total_e <= 1e-18 or amp_i == 0:
            bins.append([0, 34, 33])
            continue
        # Perceptual band weighting (sqrt power = band RMS) so high transients read clearly.
        rl, rm, rh = np.sqrt(el), np.sqrt(em), np.sqrt(eh)
        rtot = rl + rm + rh
        low_i = int(min(100, max(0, round(rl / rtot * 100))))
        high_i = int(min(100 - low_i, max(0, round(rh / rtot * 100))))
        bins.append([amp_i, low_i, high_i])

    return {"bins": bins, "register": dominant}


def band_peaks(path: str | Path, *, rate: int = 150, decode_rate: int = 24000) -> np.ndarray:
    """Return the peak of the low, middle and high band, ``rate`` times a second, as ``(n, 3)``.

    The bands cross over at 200 Hz and 2 kHz. The levels are linear and not normalized, so two
    recordings measured this way can be drawn at one scale.
    """
    if rate < 1 or decode_rate % rate:
        raise ValueError("decode_rate must be a multiple of rate")
    samples = _decode_mono(path, decode_rate)
    if samples.size == 0:
        return np.zeros((1, 3), dtype=np.float32)
    low = sosfiltfilt(butter(2, 200, fs=decode_rate, output="sos"), samples)
    high = sosfiltfilt(butter(2, 2000, "high", fs=decode_rate, output="sos"), samples)
    bands = np.stack([low, samples - low - high, high])
    step = decode_rate // rate
    count = -(-samples.size // step)
    padded = np.zeros((3, count * step), dtype=np.float32)
    padded[:, : samples.size] = np.abs(bands)
    return padded.reshape(3, count, step).max(axis=2).T


def level_peaks(path: str | Path, *, rate: int = 75, decode_rate: int = 12000) -> np.ndarray:
    """Return the peak level of a recording, ``rate`` times a second, linear and not normalized."""
    if rate < 1 or decode_rate % rate:
        raise ValueError("decode_rate must be a multiple of rate")
    samples = np.abs(_decode_mono(path, decode_rate))
    step = decode_rate // rate
    count = max(1, -(-samples.size // step))
    padded = np.zeros(count * step, dtype=np.float32)
    padded[: samples.size] = samples
    return padded.reshape(count, step).max(axis=1)


def midi_lane_summary(
    notes: Sequence[Sequence[float | int]],
    *,
    duration_s: float,
    points: int = 200,
    kind: str = "tonal",
) -> dict[str, Any]:
    """Project compact MIDI note tuples ``[start, end, pitch, vel]`` onto spectral lane bins."""
    if points < 1 or duration_s <= 0:
        return {"bins": [[0, 34, 33]] * max(1, points), "register": "mid"}
    step = duration_s / points
    amps = np.zeros(points, dtype=np.float64)
    low_w = np.zeros(points, dtype=np.float64)
    mid_w = np.zeros(points, dtype=np.float64)
    high_w = np.zeros(points, dtype=np.float64)

    for raw in notes:
        start, end, pitch, vel = float(raw[0]), float(raw[1]), int(raw[2]), float(raw[3])
        i0 = max(0, int(start / step))
        i1 = min(points - 1, int(max(start, end) / step))
        if i0 >= points or i1 < 0:
            continue
        strength = max(0.15, min(1.0, vel / 127.0))
        if kind == "noise":
            bl, bm, bh = 0.05, 0.25, 0.70
        elif kind == "drum":
            if pitch in {35, 36}:
                bl, bm, bh = 0.82, 0.15, 0.03
            elif pitch in {42, 44, 46, 49, 51}:
                bl, bm, bh = 0.04, 0.20, 0.76
            else:
                bl, bm, bh = 0.20, 0.55, 0.25
        else:
            pos = float(np.clip((pitch - 32.0) / 44.0, 0.0, 1.0))
            bl = max(0.0, 1.0 - pos * 2.0)
            bh = max(0.0, (pos - 0.5) * 2.0)
            bm = max(0.1, 1.0 - abs(pos - 0.5) * 1.8)
            s = bl + bm + bh
            bl, bm, bh = bl / s, bm / s, rh_norm if (rh_norm := bh / s) >= 0 else 0.0

        for idx in range(i0, i1 + 1):
            # Decay slightly across long held notes so attacks remain legible.
            decay = 1.0 if idx == i0 else max(0.45, 0.88 ** (idx - i0))
            w = strength * decay
            amps[idx] = max(amps[idx], w)
            low_w[idx] += w * bl
            mid_w[idx] += w * bm
            high_w[idx] += w * bh

    peak = float(amps.max(initial=0.0))
    if peak <= 1e-9:
        return {"bins": [[0, 34, 33]] * points, "register": "mid"}

    tot = (float(low_w.sum()), float(mid_w.sum()), float(high_w.sum()))
    reg = ("low", "mid", "high")[int(np.argmax(tot))]
    bins: list[list[int]] = []
    for i in range(points):
        amp_i = int(min(100, max(0, round((amps[i] / peak) * 100))))
        tw = low_w[i] + mid_w[i] + high_w[i]
        if amp_i == 0 or tw <= 1e-12:
            bins.append([0, 34, 33])
        else:
            li = int(min(100, max(0, round(low_w[i] / tw * 100))))
            hi = int(min(100 - li, max(0, round(high_w[i] / tw * 100))))
            bins.append([amp_i, li, hi])
    return {"bins": bins, "register": reg}


def _tempo_segments(mid: mido.MidiFile) -> list[tuple[int, float, int]]:
    """Return sorted ``(abs_tick, abs_seconds, tempo_us_per_beat)`` segments."""
    tempo_events: list[tuple[int, int]] = []
    for track in mid.tracks:
        tick = 0
        for msg in track:
            tick += msg.time
            if msg.type == "set_tempo":
                tempo_events.append((tick, msg.tempo))
    tempo_events.sort(key=lambda item: item[0])

    tpb = mid.ticks_per_beat
    segments: list[tuple[int, float, int]] = [(0, 0.0, 500_000)]
    for tick, tempo in tempo_events:
        prev_tick, prev_sec, prev_tempo = segments[-1]
        if tick == prev_tick:
            segments[-1] = (tick, prev_sec, tempo)
        else:
            sec = prev_sec + mido.tick2second(tick - prev_tick, tpb, prev_tempo)
            segments.append((tick, sec, tempo))
    return segments


def _tick_to_seconds(tick: int, segments: list[tuple[int, float, int]], tpb: int) -> float:
    lo, hi = 0, len(segments) - 1
    while lo <= hi:
        mid_idx = (lo + hi) // 2
        if segments[mid_idx][0] <= tick:
            lo = mid_idx + 1
        else:
            hi = mid_idx - 1
    seg_tick, seg_sec, tempo = segments[max(0, hi)]
    return seg_sec + mido.tick2second(tick - seg_tick, tpb, tempo)


def midi_notes_projection(
    path: str | Path,
    *,
    grid_origin_s: float = 0.0,
    track_index: int | None = None,
) -> list[list[float | int]]:
    """Extract compact ``[start_s, end_s, pitch, velocity]`` tuples from a MIDI file."""
    src = Path(path).resolve(strict=True)
    mid = mido.MidiFile(str(src))
    segments = _tempo_segments(mid)
    tpb = mid.ticks_per_beat

    tracks = [mid.tracks[track_index]] if track_index is not None else list(mid.tracks)
    notes: list[list[float | int]] = []
    for track in tracks:
        active: dict[tuple[int, int], list[tuple[float, int]]] = defaultdict(list)
        tick = 0
        for msg in track:
            tick += msg.time
            if msg.type == "note_on" and msg.velocity > 0:
                start_s = grid_origin_s + _tick_to_seconds(tick, segments, tpb)
                active[(msg.channel, msg.note)].append((start_s, int(msg.velocity)))
            elif msg.type == "note_off" or (msg.type == "note_on" and msg.velocity == 0):
                stack = active.get((msg.channel, msg.note))
                if stack:
                    start_s, velocity = stack.pop(0)
                    end_s = max(
                        start_s + 0.001, grid_origin_s + _tick_to_seconds(tick, segments, tpb)
                    )
                    notes.append([round(start_s, 3), round(end_s, 3), int(msg.note), velocity])
        end_track_s = grid_origin_s + _tick_to_seconds(tick, segments, tpb)
        for (_, pitch), stack in active.items():
            for start_s, velocity in stack:
                notes.append(
                    [round(start_s, 3), round(max(start_s + 0.001, end_track_s), 3), pitch, velocity]
                )

    notes.sort(key=lambda row: (row[0], row[2], row[1]))
    return notes
