# SPDX-License-Identifier: AGPL-3.0-only
"""Phase-free stochastic excitation and modal resonator analysis/resynthesis.

Extracts band-limited Mid/Side energy, inter-channel coherence, and resolved
modal trajectories without retaining source waveform samples or STFT phases.
Synthesis drives fresh seeded noise and fresh oscillator phases from events.
"""

from __future__ import annotations

import math
import os
import threading
from collections.abc import Mapping, Sequence
from pathlib import Path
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


DEFAULT_CONSONANT_BANDS_HZ: tuple[tuple[float, float], ...] = (
    (1600.0, 2600.0),
    (2600.0, 3900.0),
    (3900.0, 5600.0),
    (5600.0, 8000.0),
    (8000.0, 11500.0),
)


def extract_unvoiced_articulation(
    vocal_audio: np.ndarray,
    phrases: Sequence[Mapping[str, Any]],
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    bands_hz: Sequence[tuple[float, float]] = DEFAULT_CONSONANT_BANDS_HZ,
    pre_phrase_s: float = 0.095,
    post_phrase_s: float = 0.120,
    hop_samples: int = 256,
    nperseg: int = 1024,
) -> dict[str, Any]:
    """Extract phase-free unvoiced consonant & aspiration band envelopes.

    Separates transient sibilants/plosives (``/s/``, ``/t/``, ``/k/``, ``/f/``,
    ``/ʃ/``) from pitched vowel harmonics using off-peak spectral-floor medians
    and the high-to-low energy ratio, gated strictly to ``[phrase.start - pre,
    phrase.end + post]`` so inter-phrase instrumental bleed is suppressed.
    No source waveform samples or STFT phases are retained.
    """
    mono = np.asarray(vocal_audio, dtype=np.float64)
    if mono.ndim == 2:
        mono = mono.mean(axis=1)
    if mono.ndim != 1:
        raise ValueError("Expected 1D mono or 2D stereo vocal audio")

    freqs, times, stft_z = signal.stft(
        mono,
        fs=sample_rate,
        nperseg=nperseg,
        noverlap=nperseg - hop_samples,
        nfft=2048,
    )
    power = np.abs(stft_z) ** 2

    voiced_band = (freqs >= 130.0) & (freqs < 1500.0)
    upper_band = (freqs >= 2600.0) & (freqs < 11000.0)
    voiced_rms = np.sqrt(np.sum(power[voiced_band], axis=0))
    upper_rms = np.sqrt(np.sum(power[upper_band], axis=0))

    # Unvoiced dominance rises sharply during sibilants/plosives where F0 drops
    # or upper fricative turbulence exceeds lower vowel body; stays near zero
    # during sustained vowels so no constant broadband hiss coats sung tones.
    hf_ratio = upper_rms / np.maximum(voiced_rms, 1e-4)
    unvoiced_weight = np.clip((hf_ratio - 0.52) / 1.10, 0.0, 1.0)
    # Also capture crisp positive HF onset transients (plosives /t/, /k/, /d/).
    hf_flux = np.maximum(np.diff(upper_rms, prepend=upper_rms[:1]), 0.0)
    flux_norm = hf_flux / max(float(np.percentile(hf_flux, 99.3)), 1e-6)
    articulation_drive = np.clip(np.maximum(unvoiced_weight, 0.90 * np.clip(flux_norm - 0.18, 0.0, 1.0)), 0.0, 1.0)

    phrase_gate = np.zeros(len(times), dtype=np.float64)
    for ph in phrases:
        a = float(ph["start"]) - pre_phrase_s
        b = float(ph["end"]) + post_phrase_s
        mask = (times >= a - 0.03) & (times <= b + 0.03)
        if not mask.any():
            continue
        t_sub = times[mask]
        fade_in = np.clip((t_sub - (a - 0.03)) / 0.03, 0.0, 1.0)
        fade_out = np.clip(((b + 0.03) - t_sub) / 0.04, 0.0, 1.0)
        phrase_gate[mask] = np.maximum(phrase_gate[mask], fade_in * fade_out)

    band_envelopes: list[np.ndarray] = []
    scale_factor = 2.0 / 1.5 * (nperseg / 2048.0)
    for lo, hi in bands_hz:
        bmask = (freqs >= lo) & (freqs < min(hi, 0.48 * sample_rate))
        if not bmask.any():
            band_envelopes.append(np.zeros(len(times), dtype=np.float32))
            continue
        # 60th-percentile across the band captures broadband fricative energy
        # while rejecting isolated narrowband harmonic spikes.
        floor_power = np.percentile(power[bmask], 60.0, axis=0) / np.log(2.0)
        amp = np.sqrt(np.maximum(floor_power * np.sum(bmask) * scale_factor, 0.0))
        shaped = ndimage.gaussian_filter1d(amp * articulation_drive * phrase_gate, 0.85)
        band_envelopes.append(shaped.astype(np.float32))

    return {
        "sample_rate": int(sample_rate),
        "times_s": times.astype(np.float32),
        "bands_hz": np.asarray(bands_hz, dtype=np.float32),
        "envelopes": np.asarray(band_envelopes, dtype=np.float32),
        "unvoiced_weight": (articulation_drive * phrase_gate).astype(np.float32),
    }


def synthesize_unvoiced_articulation(
    articulation: Mapping[str, Any],
    *,
    duration_s: float,
    gain: float = 1.0,
    stereo_width: float = 0.18,
    seed: int = 1301,
) -> np.ndarray:
    """Synthesize stereo consonant & breath articulation from phase-free band envelopes."""
    sample_rate = int(articulation.get("sample_rate", DEFAULT_SAMPLE_RATE))
    frames = round(duration_s * sample_rate)
    if frames <= 0:
        return np.zeros((0, 2), dtype=np.float32)

    times_s = np.asarray(articulation["times_s"], dtype=np.float64)
    bands_hz = np.asarray(articulation["bands_hz"], dtype=np.float64)
    envelopes = np.asarray(articulation["envelopes"], dtype=np.float64)

    rng = np.random.default_rng(seed)
    mid = np.zeros(frames, dtype=np.float64)
    side = np.zeros(frames, dtype=np.float64)
    pad = round(0.05 * sample_rate)
    chunk = sample_rate * 16

    sos_bank = []
    for lo, hi in bands_hz:
        hi_clamped = min(float(hi), 0.475 * sample_rate)
        sos_bank.append(
            signal.butter(3, [float(lo), hi_clamped], btype="bandpass", fs=sample_rate, output="sos")
        )

    for b_idx, sos in enumerate(sos_bank):
        env = envelopes[b_idx] * float(gain)
        if float(env.max()) < 1e-7:
            continue
        for a in range(0, frames, chunk):
            b = min(frames, a + chunk)
            n = b - a
            t = np.arange(a, b, dtype=np.float64) / sample_rate
            amp = np.interp(t, times_s, env, left=0.0, right=0.0)
            if float(amp.max()) < 1e-7:
                continue
            w_mid = signal.sosfilt(sos, rng.standard_normal(n + pad))[pad:]
            w_mid /= max(float(np.sqrt(np.mean(w_mid * w_mid))), 1e-9)
            mid[a:b] += w_mid * amp
            if stereo_width > 0:
                w_side = signal.sosfilt(sos, rng.standard_normal(n + pad))[pad:]
                w_side /= max(float(np.sqrt(np.mean(w_side * w_side))), 1e-9)
                side[a:b] += w_side * amp * float(stereo_width)

    out = np.column_stack([mid + side, mid - side]).astype(np.float32)
    return out


def author_instrumental_pitch_curve(
    notes: Sequence[Mapping[str, Any]],
    phrases: Sequence[Mapping[str, Any]],
    times_s: np.ndarray,
    *,
    source_pitch_times_s: np.ndarray | None = None,
    source_pitch_midi: np.ndarray | None = None,
    scoop_semitones: float = 0.65,
    scoop_seconds: float = 0.055,
    glide_seconds: float = 0.038,
    vibrato_delay_s: float = 0.24,
    vibrato_rise_s: float = 0.22,
    vibrato_depth_semitones: float = 0.16,
    vibrato_rate_hz: float = 5.35,
) -> np.ndarray:
    """Author an idiomatic wind/brass continuous pitch curve from discrete note events.

    Replaces uncanny syllable-level speech dips/jitters with stable equal-tempered
    note centres (verified against ``source_pitch_midi`` medians when provided so
    tracker half-step mis-quantizations are corrected to the song's true scale),
    graceful phrase-opening scoops, smooth legato portamento, and delayed vibrato.
    """
    t = np.asarray(times_s, dtype=np.float64)
    ordered = sorted(notes, key=lambda n: (float(n["start"]), int(n["pitch"])))
    if not ordered:
        return np.full(len(t), 60.0, dtype=np.float32)

    def _resolved_pitch(note: Mapping[str, Any]) -> float:
        raw_p = float(note["pitch"])
        if source_pitch_times_s is None or source_pitch_midi is None:
            return raw_p
        ns, ne = float(note["start"]), float(note["end"])
        margin = min(0.025, max(0.0, (ne - ns) * 0.2))
        m = (source_pitch_times_s >= ns + margin) & (source_pitch_times_s <= ne - margin)
        if not np.any(m):
            m = (source_pitch_times_s >= ns) & (source_pitch_times_s <= ne)
        if not np.any(m):
            return raw_p
        med = float(np.median(source_pitch_midi[m]))
        # Snap to the nearest integer MIDI semitone supported by actual sung F0
        # if the note's stored integer is > 0.44 semitones off!
        if abs(med - raw_p) > 0.44:
            return float(np.rint(med))
        return raw_p

    resolved_notes = [{**dict(n), "resolved_pitch": _resolved_pitch(n)} for n in ordered]
    curve = np.zeros(len(t), dtype=np.float64)
    starts = np.asarray([float(n["start"]) for n in resolved_notes])
    pitches = np.asarray([float(n["resolved_pitch"]) for n in resolved_notes])
    nearest_idx = np.clip(np.searchsorted(starts, t, side="right") - 1, 0, len(resolved_notes) - 1)
    curve[:] = pitches[nearest_idx]

    for ph in phrases:
        p_start, p_end = float(ph["start"]), float(ph["end"])
        p_notes = [
            n
            for n in resolved_notes
            if float(n["end"]) > p_start + 1e-3 and float(n["start"]) < p_end - 1e-3
        ]
        if not p_notes:
            continue

        # Merge micro-retriggers of the exact same pitch separated by < 95 ms
        # AND absorb ultra-short (< 175 ms) 1-semitone consonant dip fragments
        # into the sustained arrival note so brass doesn't stutter on diction!
        merged: list[dict[str, float]] = []
        for idx_n, n in enumerate(p_notes):
            ns, ne, npitch = float(n["start"]), float(n["end"]), float(n["resolved_pitch"])
            if merged and abs(merged[-1]["pitch"] - npitch) < 0.01 and (ns - merged[-1]["end"]) < 0.095:
                merged[-1]["end"] = max(merged[-1]["end"], ne)
                continue
            # Check if this is a tiny < 0.16s consonant neighbor right before a longer target note
            if idx_n + 1 < len(p_notes):
                nxt = p_notes[idx_n + 1]
                nxt_p = float(nxt["resolved_pitch"])
                if (ne - ns) < 0.165 and (float(nxt["start"]) - ne) < 0.03 and (float(nxt["end"]) - float(nxt["start"])) >= 0.30 and abs(nxt_p - npitch) == 1.0:
                    # Treat as an expressive pickup scoop into nxt rather than a stepped half-step!
                    npitch = nxt_p
            merged.append({"start": ns, "end": ne, "pitch": npitch})
        # Second pass merge after absorbing 1-semitone diction pickups
        compact: list[dict[str, float]] = []
        for seg in merged:
            if compact and abs(compact[-1]["pitch"] - seg["pitch"]) < 0.01 and (seg["start"] - compact[-1]["end"]) < 0.05:
                compact[-1]["end"] = max(compact[-1]["end"], seg["end"])
            else:
                compact.append(seg)
        merged = compact

        for idx, seg in enumerate(merged):
            ns, ne, target_pitch = seg["start"], seg["end"], seg["pitch"]
            dur = ne - ns
            next_start = merged[idx + 1]["start"] if idx + 1 < len(merged) else p_end + 0.05
            mask = (t >= ns) & (t < next_start)
            if not mask.any():
                continue
            lt = t[mask] - ns
            seg_pitch = np.full(len(lt), target_pitch, dtype=np.float64)

            if idx == 0 or (ns - merged[idx - 1]["end"]) >= 0.14:
                # Phrase or post-breath entrance: subtle upward jazz/soul scoop.
                sc_dur = min(scoop_seconds, max(0.025, dur * 0.35))
                u = np.clip(lt / sc_dur, 0.0, 1.0)
                ease = 1.0 - (u * u * (3.0 - 2.0 * u))
                seg_pitch -= scoop_semitones * ease
            else:
                # Connected legato interval: smooth slide from previous pitch.
                prev_pitch = merged[idx - 1]["pitch"]
                delta = prev_pitch - target_pitch
                if abs(delta) > 0.01:
                    gl_dur = min(glide_seconds, max(0.018, dur * 0.32))
                    u = np.clip(lt / gl_dur, 0.0, 1.0)
                    ease = 1.0 - (u * u * (3.0 - 2.0 * u))
                    seg_pitch += delta * ease

            # Delayed expressive vibrato on sustained notes (> vibrato_delay_s).
            if dur > vibrato_delay_s + 0.08:
                vib_env = np.clip((lt - vibrato_delay_s) / vibrato_rise_s, 0.0, 1.0)
                # Taper vibrato slightly right before next note change.
                tail_taper = np.clip((dur - lt) / 0.045, 0.0, 1.0)
                vib = (
                    vibrato_depth_semitones
                    * vib_env
                    * tail_taper
                    * np.sin(2.0 * np.pi * vibrato_rate_hz * (lt - vibrato_delay_s))
                )
                seg_pitch += vib

            curve[mask] = seg_pitch

    return curve.astype(np.float32)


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
    return key in _FULL_PRECISION_KEYS or key in _GRID_TIME_KEYS or low.endswith(_FULL_PRECISION_SUFFIXES)


def save_controls(
    path: str | Path,
    controls: Mapping[str, Any],
    *,
    float16_envelopes: bool = True,
    noise_floor: float = 1e-7,
    allow_complex: bool = False,
) -> Path:
    """Persist phase-free resynthesis controls compactly via compressed NPZ.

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
        if key in _GRID_TIME_KEYS and arr.ndim == 1 and len(arr) >= 2 and np.issubdtype(arr.dtype, np.floating):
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
        scalar_bools = set(archive["__setloom_scalar_bools"].tolist()) if "__setloom_scalar_bools" in archive else set()
        scalar_ints = set(archive["__setloom_scalar_ints"].tolist()) if "__setloom_scalar_ints" in archive else set()
        scalar_floats = set(archive["__setloom_scalar_floats"].tolist()) if "__setloom_scalar_floats" in archive else set()
        f16_keys = set(archive["__setloom_f16_keys"].tolist()) if "__setloom_f16_keys" in archive else set()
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

