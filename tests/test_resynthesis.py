# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for phase-free band excitation and modal resonator resynthesis."""

from __future__ import annotations

import numpy as np
from scipy import signal

from setloom.resynthesis import (
    analyze_band_excitation,
    analyze_modal_resonators,
    author_instrumental_pitch_curve,
    extract_unvoiced_articulation,
    sos_group_delay_samples,
    synthesize_band_excitation,
    synthesize_modal_resonators,
    synthesize_unvoiced_articulation,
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


def test_unvoiced_articulation_extracts_sibilants_and_instrumental_pitch_merges_syllables() -> None:
    sr = 44_100
    duration_s = 1.0
    t = np.arange(int(sr * duration_s)) / sr
    rng = np.random.default_rng(42)

    # 0.12–0.22s: unvoiced sibilant burst (5–8 kHz); 0.22–0.75s: pure 220 Hz vowel.
    sos_sib = signal.butter(3, [5000.0, 8000.0], btype="bandpass", fs=sr, output="sos")
    sib = signal.sosfilt(sos_sib, rng.standard_normal(len(t))) * 0.30 * ((t >= 0.12) & (t < 0.22))
    vowel = 0.45 * np.sin(2.0 * np.pi * 220.0 * t) * ((t >= 0.22) & (t < 0.75))
    vocal = (sib + vowel).astype(np.float32)

    phrases = [{"start": 0.20, "end": 0.75}]
    art = extract_unvoiced_articulation(vocal, phrases, sample_rate=sr)
    assert "pcm" not in art and "phase" not in art
    synth_art = synthesize_unvoiced_articulation(art, duration_s=duration_s, seed=9)
    sib_rms = float(np.sqrt(np.mean(synth_art[int(0.12 * sr) : int(0.22 * sr)] ** 2)))
    vowel_rms = float(np.sqrt(np.mean(synth_art[int(0.35 * sr) : int(0.65 * sr)] ** 2)))
    assert sib_rms > 3.0 * vowel_rms

    # Two same-pitch syllables split by 40 ms merge into one stable tone + delayed vibrato.
    notes = [
        {"start": 0.10, "end": 0.30, "pitch": 62},
        {"start": 0.34, "end": 0.85, "pitch": 62},
    ]
    clock = np.linspace(0.0, 1.0, 501)
    curve = author_instrumental_pitch_curve(notes, [{"start": 0.10, "end": 0.85}], clock)
    # At t = 0.32s (inside the 40 ms syllabic split), pitch stays centered at 62 without speech dip.
    assert abs(float(np.interp(0.32, clock, curve)) - 62.0) < 0.05
    # At phrase onset t = 0.10s, upward scoop starts below 62.
    assert float(np.interp(0.10, clock, curve)) < 61.5


def test_save_and_load_controls_roundtrip_shrinks_archive_and_rejects_complex_stft(
    tmp_path,
) -> None:
    import pytest

    from setloom.resynthesis import load_controls, save_controls

    sr = 44_100
    duration_s = 1.5
    rng = np.random.default_rng(11)
    stereo = np.zeros((int(sr * duration_s), 2), dtype=np.float32)
    stereo[int(0.2 * sr) : int(0.5 * sr)] = (
        0.2 * rng.standard_normal((int(0.3 * sr), 2))
    ).astype(np.float32)
    events = [{"start_s": 0.2, "end_s": 0.5, "velocity": 100.0}]
    fitted = analyze_band_excitation(stereo, events, sample_rate=sr)

    raw_npz = tmp_path / "raw.npz"
    np.savez(raw_npz, **fitted)
    compact_npz = save_controls(tmp_path / "compact.npz", fitted)
    assert compact_npz.stat().st_size < raw_npz.stat().st_size * 0.35

    reloaded = load_controls(compact_npz)
    assert reloaded["sample_rate"] == sr
    np.testing.assert_allclose(reloaded["time_s"], fitted["time_s"], atol=1e-6)
    np.testing.assert_allclose(reloaded["edges_hz"], fitted["edges_hz"], atol=1e-9)
    rendered = synthesize_band_excitation(events, reloaded, duration_s=duration_s, seed=3)
    assert rendered.shape == stereo.shape and np.isfinite(rendered).all()

    with pytest.raises(ValueError, match="complex"):
        save_controls(tmp_path / "bad.npz", {"stft": np.ones((8, 8), dtype=np.complex64)})

    # Custom *_hz / *_s arrays, large values, booleans, and >64-char keys keep exact types & precision.
    long_key = "custom_formant_trajectory_parameter_" + ("x" * 40) + "_hz"
    bespoke = save_controls(
        tmp_path / "bespoke.npz",
        {
            "f1_hz": np.array([720.125, 2500.375, 4480.875], dtype=np.float32),
            "onset_s": np.array([12.3456, 350.1234], dtype=np.float64),
            "unscaled_energy": np.array([25.5, 120.25], dtype=np.float32),
            "voiced_flag": True,
            long_key: np.array([1234.567], dtype=np.float32),
        },
    )
    loaded_bespoke = load_controls(bespoke)
    assert loaded_bespoke["voiced_flag"] is True and isinstance(loaded_bespoke["voiced_flag"], bool)
    assert loaded_bespoke["f1_hz"].dtype == np.float32
    np.testing.assert_array_equal(
        loaded_bespoke["f1_hz"], np.array([720.125, 2500.375, 4480.875], dtype=np.float32)
    )
    assert loaded_bespoke["onset_s"].dtype == np.float64
    np.testing.assert_allclose(loaded_bespoke["onset_s"], [12.3456, 350.1234], atol=1e-12)
    np.testing.assert_array_equal(
        loaded_bespoke["unscaled_energy"], np.array([25.5, 120.25], dtype=np.float32)
    )
    np.testing.assert_array_equal(
        loaded_bespoke[long_key], np.array([1234.567], dtype=np.float32)
    )

