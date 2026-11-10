# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for phase-free band excitation and modal resonator resynthesis."""

from __future__ import annotations

import numpy as np
from scipy import signal

from setloom.resynthesis import (
    analyze_band_excitation,
    analyze_modal_resonators,
    sos_group_delay_samples,
    synthesize_band_excitation,
    synthesize_modal_resonators,
)


def test_sos_group_delay_is_positive_in_passband() -> None:
    sos = signal.butter(2, [200.0, 400.0], btype="bandpass", fs=44_100, output="sos")
    delay = sos_group_delay_samples(sos, 282.8, sample_rate=44_100)
    assert 50.0 < delay < 2000.0


def test_band_excitation_preserves_mid_vs_side_character_without_source_phase() -> None:
    sr = 44_100
    duration_s = 0.6
    n = int(sr * duration_s)
    rng = np.random.default_rng(11)
    sos = signal.butter(2, [1500.0, 3000.0], btype="bandpass", fs=sr, output="sos")
    burst = signal.sosfilt(sos, rng.standard_normal(n)).astype(np.float32) * 0.25
    env = np.zeros(n, dtype=np.float32)
    env[int(0.1 * sr) : int(0.35 * sr)] = 1.0
    burst *= env

    events = [{"start_s": 0.1, "end_s": 0.35, "velocity": 100}]
    mono_source = np.column_stack([burst, burst])
    fitted_mono = analyze_band_excitation(
        mono_source, events, band_hz=(800.0, 6000.0), sample_rate=sr
    )
    assert "pcm" not in fitted_mono and "phase" not in fitted_mono
    rebuilt_mono = synthesize_band_excitation(
        events, fitted_mono, duration_s=duration_s, seed=3
    )
    mid_e = float(np.mean(((rebuilt_mono[:, 0] + rebuilt_mono[:, 1]) * 0.5) ** 2))
    side_e = float(np.mean(((rebuilt_mono[:, 0] - rebuilt_mono[:, 1]) * 0.5) ** 2))
    assert mid_e > 20.0 * side_e

    wide_source = np.column_stack([burst, -burst])
    fitted_wide = analyze_band_excitation(
        wide_source, events, band_hz=(800.0, 6000.0), sample_rate=sr
    )
    rebuilt_wide = synthesize_band_excitation(
        events, fitted_wide, duration_s=duration_s, seed=3
    )
    wide_mid_e = float(np.mean(((rebuilt_wide[:, 0] + rebuilt_wide[:, 1]) * 0.5) ** 2))
    wide_side_e = float(np.mean(((rebuilt_wide[:, 0] - rebuilt_wide[:, 1]) * 0.5) ** 2))
    assert wide_side_e > 20.0 * wide_mid_e


def test_modal_resonators_track_mode_frequency_and_synthesize_cleanly() -> None:
    sr = 44_100
    duration_s = 0.5
    t = np.arange(int(sr * duration_s)) / sr
    decay = np.exp(-t / 0.12) * (t >= 0.05)
    mode_hz = 185.0
    hit = (0.4 * np.sin(2.0 * np.pi * mode_hz * t) * decay).astype(np.float32)
    stereo = np.column_stack([hit, hit])
    events = [{"start_s": 0.05, "end_s": 0.30, "velocity": 96}]

    fitted = analyze_modal_resonators(
        stereo,
        events,
        mode_bands_hz=[(130.0, 260.0)],
        excitation_band_hz=(120.0, 6000.0),
        sample_rate=sr,
    )
    active_frames = fitted["reference_gate"] > 0.5
    tracked_median = float(np.median(fitted["frequencies"][0][active_frames]))
    assert abs(tracked_median - mode_hz) < 8.0

    rendered = synthesize_modal_resonators(events, fitted, duration_s=duration_s, seed=7)
    assert rendered.shape == stereo.shape
    assert np.isfinite(rendered).all()
    assert float(np.sqrt(np.mean(rendered[int(0.05 * sr) : int(0.25 * sr)] ** 2))) > 0.01
