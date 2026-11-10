# SPDX-License-Identifier: AGPL-3.0-only
"""Phase-free stochastic excitation and modal resonator analysis/resynthesis.

Extracts band-limited Mid/Side energy, inter-channel coherence, and resolved
modal trajectories without retaining source waveform samples or STFT phases.
Synthesis drives fresh seeded noise and fresh oscillator phases from events.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from scipy import ndimage, signal

from setloom.audio import DEFAULT_SAMPLE_RATE


def sos_group_delay_samples(
    sos: np.ndarray,
    centre_hz: float,
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
) -> float:
    """Estimate group delay in samples at ``centre_hz`` via finite phase difference."""
    omega = 2.0 * np.pi * centre_hz / sample_rate
    delta = max(omega * 1e-4, 1e-7)
    _, response = signal.sosfreqz(sos, worN=[omega - delta, omega + delta])
    denom = response[0]
    if abs(denom) < 1e-30:
        return 0.0
    delay = float(-np.angle(response[1] / denom) / (2.0 * delta))
    return max(0.0, delay)


def event_support_gate(
    events: Sequence[Mapping[str, Any]],
    clock_s: np.ndarray,
    *,
    release_s: float = 0.08,
    pre_attack_s: float = 0.003,
    smooth_frames: float = 0.3,
) -> np.ndarray:
    """Build a smoothed ``[0, 1]`` activity gate across event intervals."""
    active = np.zeros(len(clock_s), dtype=np.float32)
    for event in events:
        tail = float(event.get("release_s", release_s))
        mask = (clock_s >= float(event["start_s"]) - pre_attack_s) & (
            clock_s <= float(event["end_s"]) + tail
        )
        active[mask] = 1.0
    if smooth_frames > 0 and len(active) > 1:
        active = ndimage.gaussian_filter1d(active, smooth_frames)
    return active.astype(np.float32, copy=False)


def _velocity_envelope(
    events: Sequence[Mapping[str, Any]],
    clock_s: np.ndarray,
    *,
    reference_velocity: float,
) -> np.ndarray:
    if not events:
        return np.zeros(len(clock_s), dtype=np.float32)
    ordered = sorted(events, key=lambda e: float(e["start_s"]))
    starts = np.asarray([float(e["start_s"]) for e in ordered], dtype=np.float64)
    velocities = np.asarray(
        [float(e.get("velocity", reference_velocity)) for e in ordered],
        dtype=np.float32,
    )
    indices = np.clip(np.searchsorted(starts, clock_s, side="right") - 1, 0, len(ordered) - 1)
    return velocities[indices] / max(float(reference_velocity), 1.0)


def analyze_band_excitation(
    stereo: np.ndarray,
    events: Sequence[Mapping[str, Any]],
    *,
    start_s: float = 0.0,
    band_hz: tuple[float, float] = (120.0, 14_000.0),
    release_s: float = 0.08,
    bands_per_octave: int = 12,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    hop_samples: int = 220,
) -> dict[str, Any]:
    """Measure group-delay-compensated Mid/Side envelopes and coherence per sub-band."""
    audio = np.asarray(stereo, dtype=np.float64)
    if audio.ndim != 2 or audio.shape[1] != 2:
        raise ValueError("Expected stereo audio array of shape (frames, 2)")
    low, high = float(band_hz[0]), min(float(band_hz[1]), 0.475 * sample_rate)
    if not (0.0 < low < high):
        raise ValueError(f"Invalid frequency range {band_hz} at sample_rate={sample_rate}")

    num_bands = max(1, int(np.ceil(bands_per_octave * np.log2(high / low))))
    edges = np.geomspace(low, high, num_bands + 1)
    clock_local = np.arange(int(len(audio) / hop_samples) + 1) * (hop_samples / sample_rate)
    clock_abs = clock_local + start_s
    sample_clock = np.arange(len(audio)) / sample_rate
    gate = event_support_gate(events, clock_abs, release_s=release_s)

    mid = (audio[:, 0] + audio[:, 1]) * 0.5
    side = (audio[:, 0] - audio[:, 1]) * 0.5
    window = max(1, round(sample_rate * 0.006))

    amp_mid: list[np.ndarray] = []
    amp_side: list[np.ndarray] = []
    coherence: list[np.ndarray] = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        sos = signal.butter(2, [lo, hi], btype="bandpass", fs=sample_rate, output="sos")
        m_sig = signal.sosfilt(sos, mid)
        s_sig = signal.sosfilt(sos, side)
        pm = ndimage.uniform_filter1d(m_sig * m_sig, size=window)
        ps = ndimage.uniform_filter1d(s_sig * s_sig, size=window)
        cross = ndimage.uniform_filter1d(m_sig * s_sig, size=window)

        delay_s = sos_group_delay_samples(sos, float(np.sqrt(lo * hi)), sample_rate=sample_rate) / sample_rate
        measured_clock = clock_local + delay_s
        amp_mid.append(np.sqrt(np.maximum(np.interp(measured_clock, sample_clock, pm), 0.0)) * gate)
        amp_side.append(
            np.sqrt(np.maximum(np.interp(measured_clock, sample_clock, ps), 0.0)) * gate
        )
        coh = cross / np.maximum(np.sqrt(np.maximum(pm * ps, 0.0)), 1e-15)
        coherence.append(np.clip(np.interp(measured_clock, sample_clock, coh), -0.98, 0.98))

    return {
        "sample_rate": int(sample_rate),
        "time_s": clock_abs.astype(np.float64),
        "edges_hz": edges.astype(np.float64),
        "mid": np.asarray(amp_mid, dtype=np.float32),
        "side": np.asarray(amp_side, dtype=np.float32),
        "coherence": np.asarray(coherence, dtype=np.float32),
        "reference_gate": gate.astype(np.float32),
    }


def synthesize_band_excitation(
    events: Sequence[Mapping[str, Any]],
    fitted: Mapping[str, Any],
    *,
    start_s: float = 0.0,
    duration_s: float,
    release_s: float = 0.08,
    reference_velocity: float = 100.0,
    seed: int = 0,
) -> np.ndarray:
    """Synthesize stereo band-limited noise from ``analyze_band_excitation`` controls."""
    sample_rate = int(fitted.get("sample_rate", DEFAULT_SAMPLE_RATE))
    length = round(duration_s * sample_rate)
    if length <= 0 or not events:
        return np.zeros((max(0, length), 2), dtype=np.float32)

    time_abs = np.asarray(fitted["time_s"], dtype=np.float64)
    clock_rel = time_abs - start_s
    current_gate = event_support_gate(events, time_abs, release_s=release_s)
    ref_gate = np.asarray(fitted["reference_gate"], dtype=np.float32)
    expression = (current_gate / np.maximum(ref_gate, 0.05)) * _velocity_envelope(
        events, time_abs, reference_velocity=reference_velocity
    )

    samples = np.arange(length, dtype=np.float64) / sample_rate
    output = np.zeros((length, 2), dtype=np.float32)
    rng = np.random.default_rng(seed)
    edges = np.asarray(fitted["edges_hz"], dtype=np.float64)
    warmup = 4096

    for idx, (lo, hi) in enumerate(zip(edges[:-1], edges[1:])):
        am = np.asarray(fitted["mid"][idx], dtype=np.float64) * expression
        ass = np.asarray(fitted["side"][idx], dtype=np.float64) * expression
        if max(float(am.max(initial=0.0)), float(ass.max(initial=0.0))) < 1e-7:
            continue
        sos = signal.butter(2, [lo, hi], btype="bandpass", fs=sample_rate, output="sos")
        _, response = signal.sosfreqz(sos, worN=16384)
        power_scale = max(float(np.sqrt(np.mean(np.abs(response) ** 2))), 1e-12)
        m_noise = signal.sosfilt(sos, rng.standard_normal(length + warmup))[warmup:] / power_scale
        s_indep = signal.sosfilt(sos, rng.standard_normal(length + warmup))[warmup:] / power_scale
        coh = np.interp(samples, clock_rel, np.asarray(fitted["coherence"][idx], dtype=np.float64))
        s_sig = (coh * m_noise + np.sqrt(np.maximum(1.0 - coh * coh, 0.0)) * s_indep) * np.interp(
            samples, clock_rel, ass
        )
        m_sig = m_noise * np.interp(samples, clock_rel, am)
        output[:, 0] += (m_sig + s_sig).astype(np.float32)
        output[:, 1] += (m_sig - s_sig).astype(np.float32)

    if not np.isfinite(output).all():
        raise ValueError("Non-finite band excitation synthesis output")
    return output


def analyze_modal_resonators(
    stereo: np.ndarray,
    events: Sequence[Mapping[str, Any]],
    *,
    mode_bands_hz: Sequence[tuple[float, float]],
    excitation_band_hz: tuple[float, float] = (120.0, 14_000.0),
    start_s: float = 0.0,
    release_s: float = 0.08,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    hop_samples: int = 220,
    fft_size: int = 4096,
) -> dict[str, Any]:
    """Track resolved modal resonances and subtract their power from diffuse excitation."""
    audio = np.asarray(stereo, dtype=np.float64)
    if audio.ndim != 2 or audio.shape[1] != 2:
        raise ValueError("Expected stereo audio array of shape (frames, 2)")

    freqs, times, left = signal.stft(
        audio[:, 0], sample_rate, nperseg=fft_size, noverlap=fft_size - hop_samples
    )
    _, _, right = signal.stft(
        audio[:, 1], sample_rate, nperseg=fft_size, noverlap=fft_size - hop_samples
    )
    mid_stft = (left + right) * 0.5
    side_stft = (left - right) * 0.5
    pm = np.abs(mid_stft) ** 2
    ps = np.abs(side_stft) ** 2
    combined = pm + ps

    clock_abs = times + start_s
    gate = event_support_gate(events, clock_abs, release_s=release_s)
    cols = np.arange(len(clock_abs))
    bin_hz = float(freqs[1] - freqs[0])

    frequencies: list[np.ndarray] = []
    mode_mid: list[np.ndarray] = []
    mode_side: list[np.ndarray] = []
    mode_coh: list[np.ndarray] = []

    for low, high in mode_bands_hz:
        bins = np.flatnonzero((freqs >= low) & (freqs < high) & (freqs > bin_hz))
        bins = bins[bins < len(freqs) - 1]
        if len(bins) == 0:
            raise ValueError(f"Mode band {(low, high)} contains no interior STFT bins")
        rows = bins[np.argmax(combined[bins], axis=0)]
        logs = [np.log(np.maximum(combined[rows + d, cols], 1e-20)) for d in (-1, 0, 1)]
        denom = np.minimum(logs[0] - 2.0 * logs[1] + logs[2], -1e-12)
        delta = 0.5 * (logs[0] - logs[2]) / denom
        hz = ndimage.median_filter((rows + np.clip(delta, -0.5, 0.5)) * bin_hz, size=3)

        local_floor = ndimage.median_filter(combined[bins], size=(min(7, len(bins)), 1))
        resolved = combined[rows, cols] > 1.65 * local_floor[rows - bins[0], cols]

        m_energy = np.zeros(len(clock_abs), dtype=np.float64)
        s_energy = np.zeros(len(clock_abs), dtype=np.float64)
        cross = np.zeros(len(clock_abs), dtype=np.float64)
        for d in (-1, 0, 1):
            rr = rows + d
            m_energy += pm[rr, cols] * resolved
            s_energy += ps[rr, cols] * resolved
            cross += np.real(mid_stft[rr, cols] * np.conj(side_stft[rr, cols])) * resolved

        frequencies.append(hz.astype(np.float32))
        mode_mid.append(np.sqrt(m_energy * (4.0 / 1.5)) * gate)
        mode_side.append(np.sqrt(s_energy * (4.0 / 1.5)) * gate)
        mode_coh.append(
            np.clip(cross / np.maximum(np.sqrt(m_energy * s_energy), 1e-20), -0.98, 0.98)
        )

    sample_clock = np.arange(len(audio)) / sample_rate
    source_mid = (audio[:, 0] + audio[:, 1]) * 0.5
    source_side = (audio[:, 0] - audio[:, 1]) * 0.5
    short_win = max(1, round(sample_rate * 0.006))
    for i, (low, high) in enumerate(mode_bands_hz):
        sos = signal.butter(2, [low, high], btype="bandpass", fs=sample_rate, output="sos")
        delay_s = sos_group_delay_samples(
            sos, float(np.sqrt(low * high)), sample_rate=sample_rate
        ) / sample_rate
        measured = times + delay_s
        for channel, levels in ((source_mid, mode_mid), (source_side, mode_side)):
            filtered = signal.sosfilt(sos, channel)
            energy = ndimage.uniform_filter1d(filtered * filtered, size=short_win)
            cap = np.sqrt(2.0 * np.maximum(np.interp(measured, sample_clock, energy), 0.0)) * gate
            levels[i] = np.minimum(levels[i], cap)

    native = analyze_band_excitation(
        audio,
        events,
        start_s=start_s,
        band_hz=excitation_band_hz,
        release_s=release_s,
        sample_rate=sample_rate,
        hop_samples=hop_samples,
    )
    edges = native["edges_hz"]
    noise_m: list[np.ndarray] = []
    noise_s: list[np.ndarray] = []
    noise_coh: list[np.ndarray] = []
    for idx, (lo, hi) in enumerate(zip(edges[:-1], edges[1:])):
        sos = signal.butter(2, [lo, hi], btype="bandpass", fs=sample_rate, output="sos")
        nm = np.interp(clock_abs, native["time_s"], native["mid"][idx].astype(np.float64))
        ns = np.interp(clock_abs, native["time_s"], native["side"][idx].astype(np.float64))
        nc = np.interp(clock_abs, native["time_s"], native["coherence"][idx].astype(np.float64))
        mm, ss, cross = nm * nm, ns * ns, nc * nm * ns
        for mode_idx, hz in enumerate(frequencies):
            _, h = signal.sosfreqz(
                sos, worN=np.clip(hz, 1.0, sample_rate * 0.5 - 1.0), fs=sample_rate
            )
            weight = np.abs(h) ** 2
            mm -= 0.5 * (mode_mid[mode_idx] ** 2) * weight
            ss -= 0.5 * (mode_side[mode_idx] ** 2) * weight
            cross -= 0.5 * mode_coh[mode_idx] * mode_mid[mode_idx] * mode_side[mode_idx] * weight
        mm, ss = np.maximum(mm, 0.0), np.maximum(ss, 0.0)
        noise_m.append(np.sqrt(mm))
        noise_s.append(np.sqrt(ss))
        noise_coh.append(np.clip(cross / np.maximum(np.sqrt(mm * ss), 1e-20), -0.98, 0.98))

    return {
        "sample_rate": int(sample_rate),
        "time_s": clock_abs.astype(np.float64),
        "frequencies": np.asarray(frequencies, dtype=np.float32),
        "mode_mid": np.asarray(mode_mid, dtype=np.float32),
        "mode_side": np.asarray(mode_side, dtype=np.float32),
        "mode_coherence": np.asarray(mode_coh, dtype=np.float32),
        "edges_hz": edges.astype(np.float64),
        "mid": np.asarray(noise_m, dtype=np.float32),
        "side": np.asarray(noise_s, dtype=np.float32),
        "coherence": np.asarray(noise_coh, dtype=np.float32),
        "reference_gate": gate.astype(np.float32),
    }


def synthesize_modal_resonators(
    events: Sequence[Mapping[str, Any]],
    fitted: Mapping[str, Any],
    *,
    start_s: float = 0.0,
    duration_s: float,
    release_s: float = 0.08,
    reference_velocity: float = 100.0,
    seed: int = 0,
) -> np.ndarray:
    """Synthesize modal oscillators plus residual band excitation from ``fitted``."""
    sample_rate = int(fitted.get("sample_rate", DEFAULT_SAMPLE_RATE))
    length = round(duration_s * sample_rate)
    if length <= 0 or not events:
        return np.zeros((max(0, length), 2), dtype=np.float32)

    output = synthesize_band_excitation(
        events,
        fitted,
        start_s=start_s,
        duration_s=duration_s,
        release_s=release_s,
        reference_velocity=reference_velocity,
        seed=seed + 57,
    )
    time_abs = np.asarray(fitted["time_s"], dtype=np.float64)
    clock_rel = time_abs - start_s
    current_gate = event_support_gate(events, time_abs, release_s=release_s)
    ref_gate = np.asarray(fitted["reference_gate"], dtype=np.float32)
    expression = (current_gate / np.maximum(ref_gate, 0.05)) * _velocity_envelope(
        events, time_abs, reference_velocity=reference_velocity
    )

    rng = np.random.default_rng(seed)
    chunk_samples = sample_rate * 8
    for idx, hz in enumerate(fitted["frequencies"]):
        phase = float(rng.uniform(0.0, 2.0 * np.pi))
        m_env = np.asarray(fitted["mode_mid"][idx], dtype=np.float64) * expression
        s_env = np.asarray(fitted["mode_side"][idx], dtype=np.float64) * expression
        coh_env = np.asarray(fitted["mode_coherence"][idx], dtype=np.float64)
        for a in range(0, length, chunk_samples):
            b = min(length, a + chunk_samples)
            t = np.arange(a, b, dtype=np.float64) / sample_rate
            phi = phase + np.cumsum(np.interp(t, clock_rel, hz)) * (2.0 * np.pi / sample_rate)
            phase = float(phi[-1])
            m_sig = np.sin(phi) * np.interp(t, clock_rel, m_env)
            c_sig = np.interp(t, clock_rel, coh_env)
            s_sig = (
                c_sig * np.sin(phi) + np.sqrt(np.maximum(1.0 - c_sig * c_sig, 0.0)) * np.cos(phi)
            ) * np.interp(t, clock_rel, s_env)
            output[a:b, 0] += (m_sig + s_sig).astype(np.float32)
            output[a:b, 1] += (m_sig - s_sig).astype(np.float32)

    if not np.isfinite(output).all():
        raise ValueError("Non-finite modal resonator synthesis output")
    return output
