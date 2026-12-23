# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for 44.1 kHz TD-PSOLA vocal tuning, humanization, and incremental phrase caching."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
from scipy import signal

from setloom.formants import audit_vocal_performance, warp_open_vowels
from setloom.vocal_tuning import (
    IncrementalVocalRenderer,
    PhraseRenderSpec,
    add_formant_coupled_aspiration,
    analyze_vocal_take,
    apply_floor_prosody_rider,
    extract_syllabic_micro_inflection,
    render_psola_phrase,
)


def _synthetic_sung_take(sr: int = 44_100, f0_base: float = 220.0) -> np.ndarray:
    """Build a 1.1s take: 110ms /s/ + 140ms dead stop gap + 850ms rich formant vowel."""
    rng = np.random.default_rng(17)
    n_sib = round(0.11 * sr)
    n_gap = round(0.14 * sr)
    n_vow = round(0.85 * sr)

    sos_sib = signal.butter(3, [4800.0, 9200.0], btype="bandpass", fs=sr, output="sos")
    sib = signal.sosfilt(sos_sib, rng.standard_normal(n_sib)) * 0.16
    sib *= np.hanning(max(4, n_sib))
    gap = np.zeros(n_gap, dtype=np.float64)

    t = np.arange(n_vow, dtype=np.float64) / sr
    # Slight natural 6 Hz laryngeal shimmer around f0_base
    f_inst = f0_base + 3.5 * np.sin(2.0 * np.pi * 6.0 * t)
    phase = 2.0 * np.pi * np.cumsum(f_inst) / sr
    glottal = np.zeros_like(t)
    for k in range(1, 16):
        glottal += (1.0 / (k**1.15)) * np.sin(k * phase)
    sos_f1 = signal.butter(2, [520.0, 880.0], btype="bandpass", fs=sr, output="sos")
    sos_f2 = signal.butter(2, [1150.0, 1750.0], btype="bandpass", fs=sr, output="sos")
    vowel = (0.55 * signal.sosfilt(sos_f1, glottal) + 0.35 * signal.sosfilt(sos_f2, glottal) + 0.22 * glottal) * 0.25
    env = np.ones_like(t)
    fade = round(0.025 * sr)
    env[:fade] = np.linspace(0.0, 1.0, fade)
    env[-fade:] = np.linspace(1.0, 0.0, fade)
    return np.concatenate([sib, gap, vowel * env]).astype(np.float32)


def test_analyze_vocal_take_repairs_octave_glitches_and_renders_clean_psola() -> None:
    sr = 44_100
    raw = _synthetic_sung_take(sr)

    # Inject synthetic +12 st and -12 st multi-frame F0 tracker spikes plus NaN/0 unvoiced frames on a 10ms grid.
    t_10ms = np.arange(0.0, len(raw) / sr, 0.010)
    corrupted_f0 = np.where(t_10ms >= 0.25, 220.0, np.nan)
    corrupted_f0[t_10ms < 0.12] = 0.0
    corrupted_f0[(t_10ms >= 0.45) & (t_10ms < 0.49)] = 440.0  # +12 st spike
    corrupted_f0[(t_10ms >= 0.68) & (t_10ms < 0.72)] = 110.0  # -12 st drop

    take = analyze_vocal_take(raw, sr, f0_hz=corrupted_f0, f0_times_s=t_10ms)
    voiced_mid = (take.times_s >= 0.32) & (take.times_s <= 0.95)
    assert float(np.max(np.abs(take.f0_hz[voiced_mid] - 220.0))) < 12.0
    # Unvoiced gap stays unvoiced without linear 0..220 Hz F0 edge ramps leaking across NaN/0 borders.
    assert float(np.max(take.voicing_mask[(take.times_s >= 0.14) & (take.times_s <= 0.22)])) < 0.05

    # Warp onto a 0.95s target (shrinking the 140ms dead stop gap first) and shift down -4 st to ~174.6 Hz.
    out_dur = 0.95
    tt = np.arange(round(out_dur * sr), dtype=np.float64) / sr
    src_map = warp_open_vowels(
        tt,
        [(0.0, 0.0), (0.10, 0.11), (out_dur, len(raw) / sr)],
        take.stretchability,
        strict_stretch_cap=True,
        max_stretch_concentration=2.6,
    )
    target_midi = np.full_like(tt, 53.0)  # F3 ~ 174.61 Hz (-4 st from A3 220 Hz)
    micro = extract_syllabic_micro_inflection(take, src_map, max_cents=28.0)
    assert float(np.max(np.abs(micro))) <= 0.281
    assert abs(float(np.mean(micro[int(0.3 * sr) : int(0.8 * sr)]))) < 0.08

    target_hz = 440.0 * (2.0 ** ((target_midi + micro - 69.0) / 12.0))
    rendered, _ = render_psola_phrase(take, src_map, target_hz, lower_formants=True)
    assert rendered.shape == (len(tt),) and rendered.dtype == np.float32
    assert np.isfinite(rendered).all()

    # Sibilant onset stays crisp, and tuned vowel passes 8-rule audit with 0 flags.
    assert float(np.sqrt(np.mean(rendered[: round(0.09 * sr)] ** 2))) > 0.005
    flags = audit_vocal_performance(
        rendered,
        sr,
        source_map_s=src_map,
        stretchability=take.stretchability,
        target_midi=target_midi,
    )
    assert flags == []


def test_default_autocorr_48khz_low_male_register_and_upward_shift_no_formant_lowering() -> None:
    sr = 48_000
    # 82.4 Hz (E2) low baritone vowel tests default f0_hz=None path and 70-94 Hz stretchability handover.
    raw = _synthetic_sung_take(sr, f0_base=82.41)
    take = analyze_vocal_take(raw, sr)
    # Initial /s/ sibilant (0.02..0.09s) must remain strictly unvoiced under default f0_hz=None!
    sib_span = (take.times_s >= 0.02) & (take.times_s <= 0.09)
    assert float(np.max(take.voicing_mask[sib_span])) < 0.08
    voiced_mid = (take.times_s >= 0.35) & (take.times_s <= 0.95)
    assert np.median(take.f0_hz[voiced_mid]) == pytest.approx(82.41, rel=0.06)
    assert float(np.median(take.stretchability.vowel_weight[voiced_mid])) > 0.25

    tt = np.arange(len(raw), dtype=np.float64) / sr
    up_hz = np.full_like(tt, 82.41 * (2.0 ** (6.0 / 12.0)))  # +6 st upward shift
    y_no_lower, _ = render_psola_phrase(take, tt, up_hz, lower_formants=False)
    y_explicit_one, _ = render_psola_phrase(take, tt, up_hz, formant_scale=1.0)
    assert np.allclose(y_no_lower, y_explicit_one, atol=1e-6)


def test_micro_inflection_stays_zero_centered_across_unvoiced_pitch_leap() -> None:
    sr = 44_100
    t_s = np.arange(0.0, 1.20, 0.005)
    # Two syllables separated by an unvoiced stop (0.45..0.60s) with a +7 st leap (220 Hz -> 329.63 Hz).
    rng = np.random.default_rng(9)
    sig = np.zeros(round(1.20 * sr), dtype=np.float32)
    f0 = np.zeros_like(t_s)
    syl1 = (t_s >= 0.05) & (t_s < 0.45)
    syl2 = (t_s >= 0.60) & (t_s < 1.10)
    f0[syl1] = 220.0
    f0[syl2] = 329.63
    grid = np.arange(len(sig), dtype=np.float64) / sr
    sig[(grid >= 0.05) & (grid < 0.45)] = 0.2 * np.sin(2.0 * np.pi * 220.0 * grid[(grid >= 0.05) & (grid < 0.45)])
    sig[(grid >= 0.45) & (grid < 0.60)] = 0.01 * rng.standard_normal(int(np.sum((grid >= 0.45) & (grid < 0.60))))
    sig[(grid >= 0.60) & (grid < 1.10)] = 0.2 * np.sin(2.0 * np.pi * 329.63 * grid[(grid >= 0.60) & (grid < 1.10)])

    take = analyze_vocal_take(sig, sr, f0_hz=f0, f0_times_s=t_s)
    micro = extract_syllabic_micro_inflection(take, grid, max_cents=32.0)
    # Neither syllable onset may carry a large positive/negative DC pitch bias from the +7 st leap across the rest.
    s2_slice = micro[(grid >= 0.63) & (grid <= 1.05)]
    assert abs(float(np.mean(s2_slice))) < 0.01
    assert float(np.max(np.abs(s2_slice))) < 0.03


def test_floor_prosody_rider_and_aspiration_air_behave_selectively() -> None:
    sr = 44_100
    t = np.arange(sr * 2, dtype=np.float64) / sr
    tone = np.sin(2.0 * np.pi * 196.0 * t)
    rng = np.random.default_rng(5)
    audio = np.zeros_like(t)
    voicing = np.zeros_like(t)
    audio[: round(0.3 * sr)] = 0.04 * rng.standard_normal(round(0.3 * sr))
    audio[round(0.3 * sr) : round(1.0 * sr)] = 0.40 * tone[round(0.3 * sr) : round(1.0 * sr)]
    voicing[round(0.3 * sr) : round(1.0 * sr)] = 1.0
    audio[round(1.0 * sr) : round(1.5 * sr)] = 0.05 * tone[round(1.0 * sr) : round(1.5 * sr)]
    voicing[round(1.0 * sr) : round(1.5 * sr)] = 1.0

    with pytest.raises(ValueError, match="matching shape"):
        apply_floor_prosody_rider(audio.astype(np.float32), np.ones(40, dtype=np.float32), sr)
    with pytest.raises(ValueError, match="audio shape"):
        add_formant_coupled_aspiration(audio.astype(np.float32), sr, voicing=np.ones(40, dtype=np.float32))

    ridden = apply_floor_prosody_rider(
        audio.astype(np.float32), voicing.astype(np.float32), sr, floor_db=-5.5, max_boost_db=5.0
    )
    unv_ratio = np.sqrt(np.mean(ridden[round(0.05 * sr) : round(0.25 * sr)] ** 2)) / np.sqrt(
        np.mean(audio[round(0.05 * sr) : round(0.25 * sr)] ** 2)
    )
    loud_ratio = np.sqrt(np.mean(ridden[round(0.45 * sr) : round(0.85 * sr)] ** 2)) / np.sqrt(
        np.mean(audio[round(0.45 * sr) : round(0.85 * sr)] ** 2)
    )
    weak_ratio = np.sqrt(np.mean(ridden[round(1.15 * sr) : round(1.40 * sr)] ** 2)) / np.sqrt(
        np.mean(audio[round(1.15 * sr) : round(1.40 * sr)] ** 2)
    )
    assert unv_ratio == pytest.approx(1.0, abs=0.05)
    assert loud_ratio == pytest.approx(1.0, abs=0.05)
    assert weak_ratio > 1.35  # weak function word lifted selectively

    airy = add_formant_coupled_aspiration(ridden, sr, voicing=voicing, amount=0.06)
    assert float(np.max(np.abs(airy[round(1.70 * sr) : round(1.95 * sr)]))) < 1e-5


def test_incremental_vocal_renderer_handles_large_arrays_prefix_isolation_and_prunes_stale(
    tmp_path: Path,
) -> None:
    sr = 44_100
    cache_dir = tmp_path / "phrase_cache"
    renderer = IncrementalVocalRenderer(cache_dir, sample_rate=sr)
    calls: list[str] = []

    def _make_spec(pid: str, start_s: float, curve: np.ndarray) -> PhraseRenderSpec:
        def _fn():
            calls.append(pid)
            n = round(0.2 * sr)
            sig = np.full(n, float(np.mean(curve)), dtype=np.float32)
            v = np.ones(n, dtype=np.float32)
            return sig, v

        return PhraseRenderSpec(
            phrase_id=pid,
            start_s=start_s,
            fingerprint_data={"curve": curve},
            render_fn=_fn,
        )

    def _timeline(*phrases: tuple[float, float]) -> np.ndarray:
        out = np.zeros((sr, 2), dtype=np.float32)
        for start_s, value in phrases:
            out[round(start_s * sr) : round(start_s * sr) + round(0.2 * sr)] = value
        return out

    base_curve = np.full(3000, 0.25, dtype=np.float64)
    curve_b = np.full(3000, 0.40, dtype=np.float64)

    # Test distinct IDs that used to collide under naive slugging ("verse/01" vs "verse_01" and "--" delimiter).
    tl1, v1, stats1 = renderer.assemble_timeline(
        [
            _make_spec("verse/01", 0.1, base_curve),
            _make_spec("verse_01", 0.35, curve_b),
            _make_spec("verse--harmony", 0.6, curve_b),
        ],
        duration_s=1.0,
        channels=2,
    )
    assert stats1 == {"rendered": ["verse/01", "verse_01", "verse--harmony"], "cached": []}
    expected = _timeline((0.1, 0.25), (0.35, 0.40), (0.6, 0.40))
    np.testing.assert_allclose(tl1, expected, atol=1e-6)
    np.testing.assert_array_equal(v1, expected[:, 0] > 0)
    assert len(list(cache_dir.glob("*.npz"))) == 3

    # Mutate ONLY interior index 1500 of the 3000-element array (past NumPy's 1000-element str() print threshold!).
    edited_curve = base_curve.copy()
    edited_curve[1500] = 0.85
    calls.clear()
    tl2, v2, stats2 = renderer.assemble_timeline(
        [
            _make_spec("verse/01", 0.1, edited_curve),
            _make_spec("verse_01", 0.35, curve_b),
            _make_spec("verse--harmony", 0.6, curve_b),
        ],
        duration_s=1.0,
        channels=2,
    )
    assert stats2 == {"rendered": ["verse/01"], "cached": ["verse_01", "verse--harmony"]}
    assert calls == ["verse/01"]
    expected = _timeline((0.1, float(np.mean(edited_curve))), (0.35, 0.40), (0.6, 0.40))
    np.testing.assert_allclose(tl2, expected, atol=1e-6)
    np.testing.assert_array_equal(v2, v1)
    assert len(list(cache_dir.glob("*.npz"))) == 3

    # Duplicate phrase_id in a single timeline assembly raises immediately.
    with pytest.raises(ValueError, match="Duplicate phrase_id"):
        renderer.assemble_timeline(
            [_make_spec("dup", 0.0, base_curve), _make_spec("dup", 0.4, curve_b)],
            duration_s=1.0,
        )
