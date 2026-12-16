# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for phonetic consonant/vowel state segmentation and coarticulated formant warping."""

from __future__ import annotations

import numpy as np
import pytest
from scipy import signal

from setloom.formants import (
    audit_vocal_performance,
    build_vowel_locked_pitch_hz,
    extract_coarticulated_formant_trajectories,
    open_vowel_stretchability,
    regularize_aligned_words,
    snap_pitch_to_articulation,
    VowelStretchability,
    warp_open_vowels,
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


def _synth_voice_segment(
    sr: int,
    dur_s: float,
    f0_hz: float,
    formants: list[tuple[float | tuple[float, float], float, float]],
    *,
    amp: float = 0.35,
    fric_amp: float = 0.0,
    seed: int = 7,
) -> np.ndarray:
    """Synthesize a clean harmonic vocal segment with static or gliding formant envelopes."""
    n = round(dur_s * sr)
    t = np.arange(n, dtype=np.float64) / sr
    y = np.zeros(n, dtype=np.float64)
    nyq = 0.45 * sr
    max_k = min(24, int(nyq / max(f0_hz, 40.0)))
    for k in range(1, max_k + 1):
        fk = k * f0_hz
        w = np.zeros(n, dtype=np.float64)
        for fc, bw, g in formants:
            if isinstance(fc, tuple):
                fc_t = np.linspace(fc[0], fc[1], n)
            else:
                fc_t = fc
            w += g * np.exp(-0.5 * ((fk - fc_t) / bw) ** 2)
        y += (w / max(1.0, k**0.65)) * np.sin(2.0 * np.pi * fk * t)
    peak = float(np.max(np.abs(y))) + 1e-9
    y = y * (amp / peak)
    if fric_amp > 0.0:
        rng = np.random.default_rng(seed)
        sos_hi = signal.butter(4, [4200.0, min(8500.0, 0.46 * sr)], btype="bandpass", fs=sr, output="sos")
        noise = signal.sosfilt(sos_hi, rng.standard_normal(n))
        noise *= fric_amp / (float(np.std(noise)) + 1e-9)
        y = y + noise
    fade = min(n // 8, round(0.012 * sr))
    if fade > 1:
        ramp = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0.0, 1.0, fade))
        y[:fade] *= ramp
        y[-fade:] *= ramp[::-1]
    return y


def test_open_vowel_stretchability_separates_vowel_sonorants_and_closed_floor() -> None:
    sr = 24_000
    nasal = _synth_voice_segment(sr, 0.18, 175.0, [(175.0, 75.0, 1.0)], amp=0.24)
    open_a = _synth_voice_segment(
        sr, 0.28, 175.0, [(720.0, 180.0, 1.0), (1320.0, 260.0, 0.85)], amp=0.38
    )
    glide = _synth_voice_segment(
        sr,
        0.22,
        175.0,
        [((500.0, 1400.0), 160.0, 1.0), ((1000.0, 2800.0), 220.0, 0.9)],
        amp=0.32,
    )
    voiced_z = _synth_voice_segment(
        sr, 0.22, 175.0, [(320.0, 140.0, 0.8)], amp=0.18, fric_amp=0.22
    )
    silence = np.zeros(round(0.16 * sr), dtype=np.float64)
    wav = np.concatenate([nasal, open_a, glide, voiced_z, silence])

    vs = open_vowel_stretchability(wav, sr)
    assert np.all(np.isfinite(vs.vowel_weight))
    assert np.all((vs.vowel_weight >= 0.0) & (vs.vowel_weight <= 1.0))

    def _mean_in(arr: np.ndarray, t0: float, t1: float) -> float:
        m = (vs.times_s >= t0) & (vs.times_s <= t1)
        return float(np.mean(arr[m]))

    # Steady open /a/ scores high, while nasal murmur, rapid glide, and voiced /z/ stay suppressed.
    assert _mean_in(vs.vowel_weight, 0.23, 0.40) > 0.60
    assert _mean_in(vs.voiced_gate, 0.04, 0.14) > 0.75
    assert _mean_in(vs.vowel_weight, 0.04, 0.14) < 0.25
    assert _mean_in(vs.vowel_weight, 0.51, 0.63) < 0.35
    assert _mean_in(vs.vowel_weight, 0.73, 0.85) < 0.20
    assert _mean_in(vs.dead_gap, 0.94, 1.02) > 0.65

    # Isolated closed vowel /u/ keeps at least closed_vowel_floor so pure /u/ words stretch evenly.
    closed_u = _synth_voice_segment(
        sr, 0.30, 175.0, [(240.0, 85.0, 1.0), (680.0, 140.0, 0.28)], amp=0.32
    )
    vs_u = open_vowel_stretchability(closed_u, sr, closed_vowel_floor=0.22)
    u_core = (vs_u.times_s >= 0.08) & (vs_u.times_s <= 0.22)
    assert float(np.mean(vs_u.vowel_weight[u_core])) >= 0.20

    # Nyquist-safe at 16 kHz.
    wav_16k = signal.resample_poly(wav, 2, 3)
    vs_16k = open_vowel_stretchability(wav_16k, 16_000)
    assert np.all(np.isfinite(vs_16k.vowel_weight))
    assert float(np.max(vs_16k.vowel_weight)) > 0.55


def test_warp_open_vowels_stretches_nuclei_and_protects_compression_floor() -> None:
    t_grid = np.linspace(0.0, 1.0, 201)
    v_gate = np.where((t_grid >= 0.55) & (t_grid <= 0.75), 0.0, 1.0)
    w_vow = np.where(
        (t_grid >= 0.20) & (t_grid <= 0.55),
        0.95,
        np.where(t_grid >= 0.75, 0.90, 0.04),
    )
    d_gap = np.where((t_grid >= 0.55) & (t_grid <= 0.75), 1.0, 0.0)
    vs = VowelStretchability(times_s=t_grid, voiced_gate=v_gate, vowel_weight=w_vow, dead_gap=d_gap)

    # Stretch 1.0 s -> 1.8 s: open vowels absorb stretch, nasal stays ~1:1, dead gap shrinks.
    t_stretch = np.linspace(0.0, 1.8, 361)
    s_stretch = warp_open_vowels(t_stretch, [(0.0, 0.0), (1.8, 1.0)], vs)
    assert np.all(np.diff(s_stretch) >= -1e-9)
    assert s_stretch[0] == pytest.approx(0.0) and s_stretch[-1] == pytest.approx(1.0)

    def _out_span(t_out: np.ndarray, s_map: np.ndarray, s0: float, s1: float) -> float:
        return float(np.interp(s1, s_map, t_out) - np.interp(s0, s_map, t_out))

    nasal_dur = _out_span(t_stretch, s_stretch, 0.02, 0.18)
    vowel_dur = _out_span(t_stretch, s_stretch, 0.22, 0.53)
    gap_dur = _out_span(t_stretch, s_stretch, 0.57, 0.73)
    assert nasal_dur / 0.16 < 1.45
    assert vowel_dur / 0.31 > 1.90
    assert gap_dur / 0.16 < 0.85

    # Compress 1.0 s -> 0.72 s: dead gap absorbs compression first, open vowel stays >= 0.48x scale.
    t_comp = np.linspace(0.0, 0.72, 289)
    s_comp = warp_open_vowels(t_comp, [(0.0, 0.0), (0.72, 1.0)], vs, min_vowel_duration_scale=0.48)
    comp_gap = _out_span(t_comp, s_comp, 0.57, 0.73)
    comp_vowel = _out_span(t_comp, s_comp, 0.22, 0.53)
    assert comp_gap / 0.16 < 0.35
    assert comp_vowel / 0.31 >= 0.70


def test_snap_pitch_to_articulation_handles_all_three_tiers_and_fast_steps() -> None:
    tt = np.arange(0, 241, dtype=np.float64) * 0.005  # 0.0 .. 1.20 s
    note_midi = np.full_like(tt, 60.0)
    note_midi[tt >= 0.31] = 65.0  # +5 st step 50 ms after unvoiced closure
    note_midi[tt >= 0.66] = 61.0  # -4 st step 50 ms after voiced sonorant dip
    note_midi[tt >= 0.96] = 64.0  # +3 st pure intra-vowel melisma

    v_gate = np.ones_like(tt)
    v_gate[(tt >= 0.24) & (tt <= 0.28)] = 0.05  # Unvoiced closure around 0.26 s

    w_vow = np.full_like(tt, 0.85)
    w_vow[(tt >= 0.24) & (tt <= 0.28)] = 0.0
    w_vow[(tt >= 0.59) & (tt <= 0.63)] = 0.10  # Voiced sonorant/flap dip around 0.61 s

    # Inject a bend spike right at the +5 st unvoiced pivot to verify bend taming.
    bends = np.zeros_like(tt)
    bends[(tt >= 0.25) & (tt <= 0.31)] = 1.6

    snapped = snap_pitch_to_articulation(tt, note_midi, v_gate, w_vow, bend_midi=bends)

    # Tier 1: switched early inside unvoiced closure and tamed the bend overshoot.
    p_before_step1 = float(np.interp(0.30, tt, snapped))
    assert abs(p_before_step1 - 65.0) < 0.45

    # Tier 2: switched inside voiced sonorant dip around 0.61 s.
    p_before_step2 = float(np.interp(0.65, tt, snapped))
    assert abs(p_before_step2 - 61.0) < 0.50

    # Tier 3: smooth melisma centered on t = 0.96 s (halfway between 61 and 64 = 62.5).
    p_mid_mel = float(np.interp(0.96, tt, snapped))
    assert abs(p_mid_mel - 62.5) < 0.30
    assert float(np.interp(0.92, tt, snapped)) < 61.5
    assert float(np.interp(1.00, tt, snapped)) > 63.5

    # Fast adjacent steps (80 ms apart) must not clobber the middle note.
    fast_t = np.arange(0, 101, dtype=np.float64) * 0.005
    fast_m = np.where(fast_t < 0.20, 60.0, np.where(fast_t < 0.28, 64.0, 60.0))
    fast_out = snap_pitch_to_articulation(
        fast_t, fast_m, np.ones_like(fast_t), np.full_like(fast_t, 0.9), dezipper_s=0.004
    )
    assert float(np.interp(0.24, fast_t, fast_out)) > 62.5


def test_audit_vocal_performance_flags_six_anomalies_and_passes_clean_voice() -> None:
    sr = 24_000
    clean = _synth_voice_segment(
        sr, 0.80, 220.0, [(720.0, 180.0, 1.0), (1320.0, 260.0, 0.85)], amp=0.35
    )
    t_clean = np.linspace(0.0, 0.80, 161)
    vs_clean = open_vowel_stretchability(clean, sr)
    midi_clean = np.full(161, 57.0)  # A3 = 220 Hz
    assert (
        audit_vocal_performance(
            clean,
            sr,
            source_map_s=t_clean,
            stretchability=vs_clean,
            target_midi=midi_clean,
            reference_audio=clean,
        )
        == []
    )

    # 1. SONORANT_FREEZE: slow warp (0.20x) over a voiced non-vowel region.
    vs_son = VowelStretchability(
        times_s=t_clean,
        voiced_gate=np.ones_like(t_clean),
        vowel_weight=np.full_like(t_clean, 0.08),
        dead_gap=np.zeros_like(t_clean),
    )
    s_freeze = np.linspace(0.0, 0.16, 161)  # 0.20x speed across 0.80 s
    kinds = {
        f.kind
        for f in audit_vocal_performance(clean, sr, source_map_s=s_freeze, stretchability=vs_son)
    }
    assert "SONORANT_FREEZE" in kinds

    # 2. VOWEL_CRUSH: fast warp (3.0x) over an open vowel region.
    s_crush = np.linspace(0.0, 2.40, 161)
    vs_long = VowelStretchability(
        times_s=np.linspace(0.0, 2.40, 481),
        voiced_gate=np.ones(481),
        vowel_weight=np.full(481, 0.85),
        dead_gap=np.zeros(481),
    )
    kinds = {
        f.kind
        for f in audit_vocal_performance(clean, sr, source_map_s=s_crush, stretchability=vs_long)
    }
    assert "VOWEL_CRUSH" in kinds

    # 3. VOICED_PITCH_CHIRP: +5 st sweep in 40 ms inside open vowel.
    midi_chirp = np.where(t_clean < 0.35, 57.0, np.where(t_clean > 0.39, 62.0, 57.0 + 5.0 * (t_clean - 0.35) / 0.04))
    kinds = {f.kind for f in audit_vocal_performance(clean, sr, target_midi=midi_chirp)}
    assert "VOICED_PITCH_CHIRP" in kinds

    # 4. SYLLABLE_DROPOUT: mid-phrase energy collapse (150 ms) flags, while a brief 75 ms stop closure does not.
    dropped = clean.copy()
    dropped[round(0.30 * sr) : round(0.45 * sr)] *= 0.04
    kinds_ref = {f.kind for f in audit_vocal_performance(dropped, sr, reference_audio=clean)}
    assert "SYLLABLE_DROPOUT" in kinds_ref

    brief_stop = clean.copy()
    brief_stop[round(0.35 * sr) : round(0.425 * sr)] *= 0.04  # 75 ms dry stop-closure gap
    assert "SYLLABLE_DROPOUT" not in {
        f.kind for f in audit_vocal_performance(brief_stop, sr, reference_audio=clean)
    }

    # 4b. PHRASE_TIMING_LAG: 90 ms delayed phrase flags +90 ms lag; aligned phrase passes cleanly.
    syl = _synth_voice_segment(
        sr, 0.22, 220.0, [(720.0, 180.0, 1.0), (1320.0, 260.0, 0.85)], amp=0.35
    )
    ref_phr = np.zeros(round(1.20 * sr), dtype=np.float64)
    for pos_s in (0.18, 0.54, 0.86):
        i0 = round(pos_s * sr)
        ref_phr[i0 : i0 + len(syl)] += syl
    lag_samples = round(0.090 * sr)
    late_phr = np.concatenate([np.zeros(lag_samples), ref_phr[:-lag_samples]])
    assert "PHRASE_TIMING_LAG" not in {
        f.kind for f in audit_vocal_performance(ref_phr, sr, reference_audio=ref_phr)
    }
    lag_flags = [
        f
        for f in audit_vocal_performance(late_phr, sr, reference_audio=ref_phr)
        if f.kind == "PHRASE_TIMING_LAG"
    ]
    assert lag_flags and 75.0 <= lag_flags[0].value <= 105.0

    # 5. AFFRICATE_BLAST: loud unvoiced 2-5.8 kHz burst exceeding 1.15x vowel RMS.
    rng = np.random.default_rng(11)
    sos_aff = signal.butter(4, [2400.0, 5200.0], btype="bandpass", fs=sr, output="sos")
    burst = signal.sosfilt(sos_aff, rng.standard_normal(round(0.08 * sr)))
    burst *= 0.45 / (float(np.std(burst)) + 1e-9)
    blasted = np.concatenate([burst, clean])
    kinds_aff = {f.kind for f in audit_vocal_performance(blasted, sr)}
    assert "AFFRICATE_BLAST" in kinds_aff

    # 6. PITCH_MISMATCH: +12 st octave error (440 Hz rendered vs 220 Hz target MIDI 57).
    octave_err = _synth_voice_segment(
        sr, 0.80, 440.0, [(720.0, 180.0, 1.0), (1320.0, 260.0, 0.85)], amp=0.35
    )
    flags_oct = audit_vocal_performance(octave_err, sr, target_midi=midi_clean)
    pitch_flags = [f for f in flags_oct if f.kind == "PITCH_MISMATCH"]
    assert pitch_flags and abs(pitch_flags[0].value - 12.0) < 0.8

    # 7. VOWEL_OVERSTRETCH: slow warp (0.22x speed -> 4.55x stretch) across an open vowel.
    vs_vow = VowelStretchability(
        times_s=t_clean,
        voiced_gate=np.ones_like(t_clean),
        vowel_weight=np.full_like(t_clean, 0.88),
        dead_gap=np.zeros_like(t_clean),
    )
    s_over = np.linspace(0.0, 0.176, 161)  # 0.22x speed across 0.80 s
    over_flags = [
        f
        for f in audit_vocal_performance(clean, sr, source_map_s=s_over, stretchability=vs_vow)
        if f.kind == "VOWEL_OVERSTRETCH"
    ]
    assert over_flags and over_flags[0].value > 4.2


def _synth_variable_pitch_voice(
    sr: int,
    midi_curve_5ms: np.ndarray,
    formants: list[tuple[float, float, float]],
    *,
    amp: float = 0.35,
) -> np.ndarray:
    """Synthesize a phase-continuous harmonic vowel following a 5 ms MIDI contour."""
    hop = round(0.005 * sr)
    n = (len(midi_curve_5ms) - 1) * hop + 1
    t_5 = np.arange(len(midi_curve_5ms), dtype=np.float64) * (hop / sr)
    t = np.arange(n, dtype=np.float64) / sr
    midi_s = np.interp(t, t_5, midi_curve_5ms)
    f0_t = 440.0 * (2.0 ** ((midi_s - 69.0) / 12.0))
    phase = 2.0 * np.pi * np.cumsum(f0_t) / sr

    y = np.zeros(n, dtype=np.float64)
    nyq = 0.45 * sr
    max_k = min(20, int(nyq / float(np.max(f0_t))))
    for k in range(1, max_k + 1):
        fk = k * f0_t
        w = np.zeros(n, dtype=np.float64)
        for fc, bw, g in formants:
            w += g * np.exp(-0.5 * ((fk - fc) / bw) ** 2)
        y += (w / max(1.0, k**0.65)) * np.sin(k * phase)
    y *= amp / (float(np.max(np.abs(y))) + 1e-9)
    fade = min(n // 8, round(0.015 * sr))
    if fade > 1:
        ramp = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0.0, 1.0, fade))
        y[:fade] *= ramp
        y[-fade:] *= ramp[::-1]
    return y


def test_warp_open_vowels_strict_stretch_cap_bounds_post_normalized_stretch() -> None:
    t_grid = np.linspace(0.0, 1.0, 201)
    v_gate = np.where((t_grid >= 0.65) & (t_grid <= 0.80), 0.0, 1.0)
    w_vow = np.where((t_grid >= 0.32) & (t_grid <= 0.50), 0.96, 0.04)
    d_gap = np.where((t_grid >= 0.65) & (t_grid <= 0.80), 1.0, 0.0)
    vs = VowelStretchability(times_s=t_grid, voiced_gate=v_gate, vowel_weight=w_vow, dead_gap=d_gap)

    t_out = np.linspace(0.0, 1.85, 371)
    dt_out = float(t_out[1] - t_out[0])
    s_legacy = warp_open_vowels(
        t_out,
        [(0.0, 0.0), (1.85, 1.0)],
        vs,
        max_stretch_concentration=2.4,
        strict_stretch_cap=False,
    )
    s_strict = warp_open_vowels(
        t_out,
        [(0.0, 0.0), (1.85, 1.0)],
        vs,
        max_stretch_concentration=2.4,
        strict_stretch_cap=True,
    )
    assert np.all(np.diff(s_strict) > 0.0)
    assert s_strict[0] == pytest.approx(0.0) and s_strict[-1] == pytest.approx(1.0)

    peak_legacy = 1.0 / float(np.min(np.gradient(s_legacy, dt_out)))
    peak_strict = 1.0 / float(np.min(np.gradient(s_strict, dt_out)))
    assert peak_legacy > 3.2
    assert peak_strict <= 2.43

    # When average stretch r_bar exceeds max_stretch_concentration, strict mode falls back to uniform r_bar.
    t_long = np.linspace(0.0, 3.0, 601)
    s_uniform = warp_open_vowels(
        t_long,
        [(0.0, 0.0), (3.0, 1.0)],
        vs,
        max_stretch_concentration=2.4,
        strict_stretch_cap=True,
    )
    peak_uniform = 1.0 / float(np.min(np.gradient(s_uniform, float(t_long[1] - t_long[0]))))
    assert peak_uniform == pytest.approx(3.0, abs=0.06)


def test_snap_pitch_asymmetric_bends_settle_and_voiced_arch_clears_staircase() -> None:
    tt = np.arange(0, 181, dtype=np.float64) * 0.005  # 0.0 .. 0.90 s
    note_m = np.where(tt < 0.30, 60.0, 65.0)
    v_unv = np.ones_like(tt)
    v_unv[(tt >= 0.24) & (tt <= 0.28)] = 0.05
    w_unv = np.where((tt >= 0.24) & (tt <= 0.28), 0.0, 0.85)
    scoop_bend = np.where((tt >= 0.22) & (tt <= 0.33), -0.60, 0.0)

    sym = snap_pitch_to_articulation(tt, note_m, v_unv, w_unv, bend_midi=scoop_bend)
    asym = snap_pitch_to_articulation(
        tt,
        note_m,
        v_unv,
        w_unv,
        bend_midi=scoop_bend,
        pre_leap_bend_scale=0.15,
        post_leap_bend_scale=0.65,
    )
    # Pre-pivot bend stays suppressed, while post-pivot expressive scoop is preserved.
    assert abs(float(np.interp(0.245, tt, asym)) - float(np.interp(0.245, tt, sym))) < 0.05
    assert float(np.interp(0.300, tt, sym)) - float(np.interp(0.300, tt, asym)) > 0.22

    settled = snap_pitch_to_articulation(
        tt,
        note_m,
        v_unv,
        w_unv,
        unvoiced_settle_ratio=0.16,
        unvoiced_settle_tau_s=0.025,
        unvoiced_settle_cap_st=0.45,
        dezipper_s=0.004,
    )
    # At vowel onset (~0.285 s) pitch approaches 65.0 from below and settles within 90 ms.
    assert 64.45 <= float(np.interp(0.290, tt, settled)) <= 64.80
    assert abs(float(np.interp(0.390, tt, settled)) - 65.0) < 0.05

    # Continuously voiced short passing note (140 ms plateau at MIDI 60 between MIDI 57 shelves).
    step_m = np.where(tt < 0.32, 57.0, np.where(tt < 0.46, 60.0, 57.0))
    v_cont = np.ones_like(tt)
    w_cont = np.full_like(tt, 0.85)
    w_cont[(tt >= 0.30) & (tt <= 0.34)] = 0.15
    w_cont[(tt >= 0.44) & (tt <= 0.48)] = 0.15

    raw_step = snap_pitch_to_articulation(tt, step_m, v_cont, w_cont)
    arched = snap_pitch_to_articulation(
        tt, step_m, v_cont, w_cont, voiced_arch_max_note_s=0.25
    )
    # Arched passing note reaches near target apex without parking on a dead-flat shelf.
    assert float(np.max(arched[(tt >= 0.34) & (tt <= 0.44)])) > 59.75

    sr = 24_000
    formants = [(720.0, 180.0, 1.0), (1320.0, 260.0, 0.85)]
    wav_stair = _synth_variable_pitch_voice(sr, raw_step, formants)
    wav_arched = _synth_variable_pitch_voice(sr, arched, formants)

    stair_kinds = {f.kind for f in audit_vocal_performance(wav_stair, sr)}
    assert "VOICED_STEP_STAIRCASE" in stair_kinds
    assert audit_vocal_performance(wav_arched, sr) == []

    # Unvoiced plosive closures around a short 140 ms shelf must NOT false-trigger VOICED_STEP_STAIRCASE.
    wav_unvoiced_steps = wav_stair.copy()
    wav_unvoiced_steps[round(0.305 * sr) : round(0.340 * sr)] = 0.0
    wav_unvoiced_steps[round(0.445 * sr) : round(0.480 * sr)] = 0.0
    unv_kinds = {
        f.kind
        for f in audit_vocal_performance(wav_unvoiced_steps, sr, reference_audio=wav_unvoiced_steps)
    }
    assert "VOICED_STEP_STAIRCASE" not in unv_kinds
