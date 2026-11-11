# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for phonetic consonant/vowel state segmentation and coarticulated formant warping."""

from __future__ import annotations

import numpy as np

from setloom.formants import (
    build_vowel_locked_pitch_hz,
    extract_coarticulated_formant_trajectories,
    regularize_aligned_words,
    warp_phonetic_trajectories,
)


def _synthetic_sibilant_plus_vowel(sr: int = 24_000) -> np.ndarray:
    """Synthesize clean 120ms unvoiced /s/ followed by 350ms pitched 220 Hz formant vowel."""
    rng = np.random.default_rng(42)
    n_sil = round(0.05 * sr)
    n_sib = round(0.12 * sr)
    n_vow = round(0.35 * sr)

    sib = rng.standard_normal(n_sib) * 0.08
    # Simple high-pass difference for /s/
    sib = np.append(sib[0], sib[1:] - 0.92 * sib[:-1])

    t = np.arange(n_vow, dtype=np.float64) / sr
    # Rich harmonic vowel at 220 Hz with smooth fade-in/out
    vow = np.zeros_like(t)
    for k in range(1, 16):
        weight = np.exp(-0.5 * ((k * 220.0 - 660.0) / 300.0) ** 2) + 0.6 * np.exp(
            -0.5 * ((k * 220.0 - 2200.0) / 450.0) ** 2
        )
        vow += (weight / k) * np.sin(2.0 * np.pi * 220.0 * k * t)
    env = np.sin(np.pi * np.clip(t / 0.025, 0.0, 0.5)) ** 2 * np.cos(
        np.pi * 0.5 * np.clip((t - 0.30) / 0.05, 0.0, 1.0)
    ) ** 2
    vow = vow * env * 0.35
    return np.concatenate([np.zeros(n_sil), sib, vow, np.zeros(n_sil)])


def test_hysteresis_segments_sibilant_and_vowel_without_chatter() -> None:
    sr = 24_000
    wav = _synthetic_sibilant_plus_vowel(sr)
    centres = np.geomspace(120.0, 9000.0, 32)
    traj = extract_coarticulated_formant_trajectories(wav, sr, centres)

    assert len(traj.voiced_nuclei_s) == 1
    v0, v1 = traj.voiced_nuclei_s[0]
    assert 0.09 < v0 < 0.22
    assert v1 - v0 > 0.24

    # Inside the steady vowel interior, unvoiced_env must be strictly zero (no chatter/noise spikes)
    interior = (traj.times_s > v0 + 0.04) & (traj.times_s < v1 - 0.04)
    assert np.any(interior)
    assert float(np.max(traj.unvoiced_env[interior])) < 1e-3
    assert float(np.min(traj.voiced_gate[interior])) > 0.5


def test_regularize_aligned_words_repairs_collapsed_function_words() -> None:
    words = [
        {"word": "Living", "start_s": 10.00, "end_s": 10.25},
        {"word": "in", "start_s": 11.00, "end_s": 11.00},
        {"word": "a", "start_s": 11.00, "end_s": 11.00},
        {"word": "river", "start_s": 11.00, "end_s": 11.40},
    ]
    notes = [{"pitch": 67, "start": 10.02, "end": 10.98}, {"pitch": 64, "start": 11.00, "end": 11.38}]
    spans = regularize_aligned_words(words, 9.95, 11.50, min_word_s=0.085, active_notes=notes)
    assert len(spans) == 4
    for s, e in spans:
        assert e - s >= 0.070
    for i in range(3):
        assert spans[i][1] <= spans[i + 1][0] + 1e-6


def test_warp_locks_consonant_onset_and_prepositions_pitch() -> None:
    sr = 24_000
    wav = _synthetic_sibilant_plus_vowel(sr)
    centres = np.geomspace(120.0, 9000.0, 32)
    traj = extract_coarticulated_formant_trajectories(wav, sr, centres)

    tts_words = [{"word": "city", "start_s": 0.05, "end_s": 0.52}]
    ref_words = [{"word": "city", "start_s": 10.05, "end_s": 11.35}]
    notes = [{"pitch": 59, "start": 9.80, "end": 10.02}, {"pitch": 67, "start": 10.08, "end": 11.35}]
    t_rel = np.linspace(0.0, 1.50, 600)

    warped = warp_phonetic_trajectories(traj, tts_words, ref_words, notes, 9.95, 11.45, t_rel)
    assert warped["voiced_bands_lin"].shape == (32, 600)

    t_abs = 9.95 + t_rel
    f0_hz = build_vowel_locked_pitch_hz(t_abs, warped["voiced_gate"], notes, 9.95, 11.45)
    # Once voiced_gate exceeds 0.5 on the second note, pitch should already be settled at MIDI 67 (~392 Hz)
    settled = (t_abs > 10.25) & (t_abs < 10.45) & (warped["voiced_gate"] > 0.5)
    assert np.any(settled)
    assert np.allclose(f0_hz[settled], 392.0, rtol=0.015)
