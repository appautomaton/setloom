# SPDX-License-Identifier: AGPL-3.0-only
"""Check that timing, shared waveforms and musical omissions remain distinct."""

import numpy as np
import pytest
from scipy import signal
import soundfile as sf
from setloom.anatomy.comparison import (
    bar_step_dynamics,
    groove_grid,
    harmonic_comb_profile,
    micro_slice_audit,
    mid_side_balance,
    spectral_gaps,
    stem_overlaps,
    unmapped_estimates,
)


def test_overlapping_stems_keep_a_unique_ending_and_report_polarity(tmp_path):
    sr = 8000
    t = np.arange(3 * sr + 1050) / sr
    a = 0.2 * np.sin(2 * np.pi * 220 * t)
    b = -0.5 * a
    b[t >= 3] = 0.1 * np.sin(2 * np.pi * 390 * t[t >= 3])
    paths = {}
    for key, x in [
        ("a", a),
        ("b", b),
        ("silent", a * 0),
        ("third", np.sin(2 * np.pi * 530 * t) * 0.2),
    ]:
        paths[key] = tmp_path / (key + ".flac")
        sf.write(paths[key], np.column_stack([x, -x]), sr, subtype="PCM_24")
    result = stem_overlaps(paths)
    assert result["silent"] == result["third"] == []
    (match,) = result["a"]
    assert match["other"] == "b" and match["matched"] == 6 and match["active"] == 7
    assert match["unmatched_s"] == 3 and match["similarity"] == pytest.approx(-1)
    assert match["relative_db"] == pytest.approx(6.02, abs=0.02)
    sf.write(paths["b"], b[:-1], sr)
    with pytest.raises(ValueError, match="aligned"):
        stem_overlaps(paths)


def test_performance_route_must_exist_and_can_explain_multiple_estimates():
    report = {"kept_stems": ["piano", "keys", "synth", "snare"]}
    mapping = {"piano": ["acoustic"], "keys": ["acoustic", "pad"], "snare": ["absent"]}
    assert unmapped_estimates(report, mapping, ["acoustic"]) == ["synth", "snare"]


def test_gap_comparison_tolerates_phase_and_detune_but_finds_missing_upper_note():
    sr = 16000
    t = np.arange(6 * sr) / sr
    lower = 0.4 * np.sin(2 * np.pi * 440 * t)
    missing = 0.13 * np.sin(2 * np.pi * 735 * t) * (t > 4.78)
    reference = np.column_stack([lower + missing, lower - missing])
    replay = 0.4 * np.cos(2 * np.pi * 444 * t)
    rows = spectral_gaps(reference, replay, sr, start_s=35)
    assert rows and all(abs(r["hz"] - 735) < 5 and r["time_s"] > 39.7 for r in rows)
    assert not spectral_gaps(reference, reference, sr)
    with pytest.raises(ValueError, match="Align"):
        spectral_gaps(reference, replay[:-50], sr)


@pytest.mark.parametrize("frame,shift", [(63, 1), (64, -1)])
def test_gap_reports_adjacent_onset_across_block_boundary(frame, shift):
    sr = 8000
    hop = sr // 16
    x = np.zeros(sr * 6)
    start = frame * hop - 100
    x[start : start + 200] = np.sin(2 * np.pi * 440 * np.arange(200) / sr)
    shifted = np.roll(x, shift * hop)
    rows = spectral_gaps(x, shifted, sr, start_s=10)
    peak = min(rows, key=lambda r: abs(r["hz"] - 440))
    assert peak["time_s"] == 10 + frame / 16
    assert peak["nearby_s"] == 10 + (frame + shift) / 16
    assert all(row["nearby_s"] is None for row in spectral_gaps(x, x * 0, sr))


def test_stem_overlaps_matches_between_arrays_and_files(tmp_path):
    sr = 8000
    t = np.arange(2 * sr) / sr
    a = np.column_stack([0.2 * np.sin(2 * np.pi * 220 * t)] * 2).astype(np.float32)
    b = (-0.5 * a).astype(np.float32)
    pa, pb = tmp_path / "a.wav", tmp_path / "b.wav"
    sf.write(pa, a, sr, subtype="FLOAT")
    sf.write(pb, b, sr, subtype="FLOAT")
    from_disk = stem_overlaps({"a": pa, "b": pb})
    from_mem = stem_overlaps({"a": a, "b": b}, sample_rate=sr)
    assert from_mem == from_disk
    with pytest.raises(ValueError, match="sample_rate"):
        stem_overlaps({"a": a, "b": b})


def test_groove_grid_flags_missing_sixteenth_accents_and_low_tail():
    from setloom.rhythm import FrequencyBand

    sr = 16000
    bpm = 120.0
    slot_s = 60.0 / bpm / 4  # 0.125 s per 16th note
    n = int(round(4 * 4 * 60.0 / bpm * sr))  # 4 complete 4/4 bars
    t = np.arange(n, dtype=np.float32) / sr
    slot = (np.floor(t / slot_s).astype(int)) % 16

    # Reference: crisp sub hits on beats 1-4 (slots 0,4,8,12) + mid accents on all four 16th-anticipation slots (3,7,11,15).
    sub_ref = (0.4 * np.isin(slot, [0, 4, 8, 12]) * np.sin(2 * np.pi * 65 * t)).astype(np.float32)
    mid_ref = (0.3 * np.isin(slot, [3, 7, 11, 15]) * np.sin(2 * np.pi * 1200 * t)).astype(
        np.float32
    )
    ref = np.column_stack([sub_ref + mid_ref] * 2)

    # Replay: muddy sub tail spilling into slots 1,5,9,13 + missing mid accents on slots 7 and 15.
    sub_rep = (
        0.4
        * (np.isin(slot, [0, 4, 8, 12]) + 0.5 * np.isin(slot, [1, 5, 9, 13]))
        * np.sin(2 * np.pi * 65 * t)
    ).astype(np.float32)
    mid_rep = (0.3 * np.isin(slot, [3, 11]) * np.sin(2 * np.pi * 1200 * t)).astype(np.float32)
    rep = np.column_stack([sub_rep + mid_rep] * 2)

    report = groove_grid(
        ref,
        rep,
        sr,
        bpm=bpm,
        bands=(FrequencyBand("sub", 30, 120), FrequencyBand("mid", 600, 2500)),
    )
    assert report["bars_averaged"] == 4
    mid_diff = report["bands"]["mid"]["rel_diff_db"]
    sub_diff = report["bands"]["sub"]["rel_diff_db"]
    assert mid_diff[7] < -10.0 and mid_diff[15] < -10.0
    assert abs(mid_diff[3]) < 1.0 and abs(mid_diff[11]) < 1.0
    assert sub_diff[1] > 6.0 and sub_diff[5] > 6.0


def test_mid_side_balance_catches_stripped_side_air_and_boxy_reverb():
    sr = 44_100
    n = sr  # 1.0 s (> 0.4 s BS.1770 gate window)
    t = np.arange(n, dtype=np.float64) / sr

    # Reference: dynamic vocal Mid + clean stereo air halo + restrained midrange reverb.
    pulse = 0.25 + 0.75 * np.maximum(0.0, np.sin(2.0 * np.pi * 4.0 * t)) ** 4
    mid_ref = pulse * (
        0.24 * np.sin(2.0 * np.pi * 240.0 * t)
        + 0.16 * np.sin(2.0 * np.pi * 1100.0 * t)
        + 0.08 * np.sin(2.0 * np.pi * 3400.0 * t)
    )
    side_ref = (
        0.015 * np.sin(2.0 * np.pi * 1000.0 * t + 0.4)
        + 0.09 * np.sin(2.0 * np.pi * 7800.0 * t + 0.9)
    )
    ref = np.column_stack([mid_ref + side_ref, mid_ref - side_ref])

    # Replay: over-compressed Mid, boxy 1 kHz Side buildup, and stripped 7.8 kHz Side air,
    # also attenuated by -6 dB globally to verify integrated-loudness matching.
    mid_rep = (
        0.24 * np.sin(2.0 * np.pi * 240.0 * t)
        + 0.16 * np.sin(2.0 * np.pi * 1100.0 * t)
        + 0.08 * np.sin(2.0 * np.pi * 3400.0 * t)
    )
    side_rep = (
        0.12 * np.sin(2.0 * np.pi * 1000.0 * t + 0.4)
        + 0.01 * np.sin(2.0 * np.pi * 7800.0 * t + 0.9)
    )
    rep = 0.35 * np.column_stack([mid_rep + side_rep, mid_rep - side_rep])

    report = mid_side_balance(ref, rep, sr)
    assert report["loudness_offset_lu"] > 3.5
    assert report["bands"]["box"]["side_diff_db"] > 6.0
    assert report["bands"]["air"]["side_diff_db"] < -8.0
    assert report["mid_crest_diff_db"] < -1.5

    with pytest.raises(ValueError, match="stereo"):
        mid_side_balance(ref[:, 0], rep[:, 0], sr)


def test_micro_slice_audit_flags_localized_half_second_drop_and_laser_spread():
    sr = 44_100
    dur = 2.0
    t = np.arange(int(sr * dur)) / sr
    rng = np.random.default_rng(7)

    # Diffuse wideband reference cloud in 1-6 kHz + steady low/mid body.
    noise_l = rng.standard_normal(len(t))
    noise_r = rng.standard_normal(len(t))
    sos_tx = signal.butter(3, [1200.0, 5200.0], btype="bandpass", fs=sr, output="sos")
    cloud = np.column_stack([signal.sosfilt(sos_tx, noise_l), signal.sosfilt(sos_tx, noise_r)]) * 0.12
    body = 0.20 * np.sin(2.0 * np.pi * 311.0 * t)
    ref = np.column_stack([body, body]) + cloud

    # Replay matches first second closely, drops low/mid in [1.0, 1.5s], and replaces diffuse
    # 1-6 kHz cloud with 2 discrete sine spikes (much larger p95-p10 spread!).
    spikes = 0.08 * (np.sin(2.0 * np.pi * 1600.0 * t) + np.sin(2.0 * np.pi * 3200.0 * t))
    rep = np.column_stack([body + spikes, body + spikes])
    rep[int(1.0 * sr) : int(1.5 * sr)] *= 0.25

    report = micro_slice_audit(ref, rep, sr, window_s=0.5)
    assert report["n_buckets"] == 4
    assert report["flagged_count"] >= 1
    assert any(w["start_s"] == 1.0 and w["tot_diff_db"] < -6.0 for w in report["flagged_windows"])
    assert set(report["buckets"][0]["band_diffs_db"]) == {
        "sub",
        "low",
        "mid",
        "hi_mid",
        "presence",
        "air",
    }
    tx = report["texture_diffuseness"]
    assert tx["replay_spread_db"] > tx["ref_spread_db"] + 8.0


def test_micro_slice_audit_separates_presence_excess_from_air_deficit():
    sr = 44_100
    t = np.arange(sr) / sr
    body = 0.2 * np.sin(2.0 * np.pi * 220.0 * t)
    # Reference has gentle 4 kHz presence + bright 9 kHz air; replay has hot 4 kHz presence + missing 9 kHz air.
    ref_m = body + 0.04 * np.sin(2.0 * np.pi * 4000.0 * t) + 0.08 * np.sin(2.0 * np.pi * 9000.0 * t)
    rep_m = body + 0.14 * np.sin(2.0 * np.pi * 4000.0 * t) + 0.01 * np.sin(2.0 * np.pi * 9000.0 * t)
    report = micro_slice_audit(
        np.column_stack([ref_m, ref_m]),
        np.column_stack([rep_m, rep_m]),
        sr,
        window_s=0.5,
    )
    diffs = report["buckets"][0]["band_diffs_db"]
    assert diffs["presence"] > 8.0
    assert diffs["air"] < -12.0


def test_harmonic_comb_profile_detects_narrow_pulse_notches_and_clean_hnr():
    sr = 48_000
    f0 = 100.0
    t = np.arange(int(0.5 * sr), dtype=np.float64) / sr
    # Exact 12.5% duty-cycle band-limited pulse: sin(pi * h * 0.125) == 0 at h = 8, 16, 24!
    pulse = np.zeros_like(t)
    for h in range(1, 25):
        amp = abs(np.sin(np.pi * h * 0.125)) / (h ** 0.7)
        pulse += amp * np.sin(2.0 * np.pi * h * f0 * t)
    clean_prof = harmonic_comb_profile(np.column_stack([pulse, pulse]), sr, f0_hz=f0, max_harmonics=20)
    assert clean_prof["hnr_db"] > 25.0
    assert 8 in clean_prof["notched_harmonics"] and 16 in clean_prof["notched_harmonics"]

    rng = np.random.default_rng(42)
    fuzzy = np.tanh(3.5 * pulse + 1.2 * rng.standard_normal(len(t)))
    fuzz_prof = harmonic_comb_profile(np.column_stack([fuzzy, fuzzy]), sr, f0_hz=f0, max_harmonics=20)
    assert fuzz_prof["hnr_db"] < clean_prof["hnr_db"] - 15.0


def test_bar_step_dynamics_catches_backwards_sidechain_swell_and_bar4_spike():
    sr = 16_000
    bpm = 120.0
    bar_s = 2.0
    step_s = bar_s / 16.0
    n = int(4 * bar_s * sr)
    t = np.arange(n, dtype=np.float64) / sr
    carrier = np.sin(2.0 * np.pi * 800.0 * t)

    ref_env = np.full(n, 0.20, dtype=np.float64)
    rep_env = np.full(n, 0.20, dtype=np.float64)
    for b in range(4):
        b0 = b * bar_s
        s2_0, s2_1 = int((b0 + 1 * step_s) * sr), int((b0 + 2 * step_s) * sr)
        s3_0, s3_1 = int((b0 + 2 * step_s) * sr), int((b0 + 3 * step_s) * sr)
        # Reference attacks strongly on step 2 (0.35) and decays naturally on step 3 (0.24).
        ref_env[s2_0:s2_1] = 0.35
        ref_env[s3_0:s3_1] = 0.24
        # Replay is over-ducked on step 2 (0.18) and swells backwards on step 3 (0.36).
        rep_env[s2_0:s2_1] = 0.18
        rep_env[s3_0:s3_1] = 0.36

    # Bar 4 turnaround (steps 13..16) stacks +6 dB hot in Replay.
    rep_env[int((3 * bar_s + 12 * step_s) * sr) : int(4 * bar_s * sr)] *= 2.0

    ref = np.column_stack([carrier * ref_env] * 2)
    rep = np.column_stack([carrier * rep_env] * 2)
    audit = bar_step_dynamics(ref, rep, sr, bpm=bpm, band_hz=(300.0, 3000.0))
    assert audit["bars_audited"] == 4
    assert 4 in audit["flagged_bars"]
    assert len(audit["backwards_swells"]) == 4
    assert audit["backwards_swells"][0]["from_step"] == 2 and audit["backwards_swells"][0]["to_step"] == 3
    assert any(fs["bar"] == 4 and fs["step"] >= 13 and fs["diff_db"] > 5.0 for fs in audit["flagged_steps"])
    assert [b["bar_index"] for b in audit["bars"]] == [0, 1, 2, 3]


def test_comb_profile_antiphase_stereo_square_and_causal_predrop_silence():
    from setloom.anatomy.comparison import harmonic_comb_profile, micro_slice_audit

    sr = 48_000
    f0 = 110.0
    t = np.arange(int(0.5 * sr), dtype=np.float64) / sr
    sq = sum((1.0 / h) * np.sin(2.0 * np.pi * h * f0 * t) for h in range(1, 25, 2)) * 0.4
    # Pure anti-phase stereo (L = -R): Mid sum would be 0.0, but power-spectrum comb works!
    anti_stereo = np.column_stack([sq, -sq]).astype(np.float32)
    prof = harmonic_comb_profile(anti_stereo, sr, f0_hz=f0 * 1.012)  # +1.2% detuned
    assert prof["hnr_db"] > 25.0
    assert prof["odd_minus_even_db"] > 25.0

    with pytest.raises(ValueError, match="periods"):
        harmonic_comb_profile(anti_stereo[:128], sr, f0_hz=55.0)

    # Causal bar_step_dynamics keeps silent Bar 1 step 16 clean before a loud Bar 2 drop.
    bpm = 120.0
    n2 = int(4.0 * sr)
    drop = np.zeros((n2, 2), dtype=np.float32)
    t2 = np.arange(int(2.0 * sr), dtype=np.float32) / sr
    drop[int(2.0 * sr) :] = (0.8 * np.sin(2.0 * np.pi * 1000.0 * t2))[:, None]
    dyn = bar_step_dynamics(drop, drop, sr, bpm=bpm, band_hz=(300.0, 3000.0))
    assert dyn["bars"][0]["step_band_ref_dbfs"][15] < -120.0

    # Low sample rate micro_slice_audit clamps default texture_band_hz safely.
    low_sr = 8_000
    noise = np.random.default_rng(3).normal(0.0, 0.05, (low_sr * 2, 2)).astype(np.float32)
    ms_res = micro_slice_audit(noise, noise, low_sr)
    assert ms_res["texture_diffuseness"]["band_hz"][1] < low_sr / 2


def test_mid_side_balance_sees_opposite_positions_with_identical_width():
    sr = 24000
    t = np.arange(sr // 4) / sr
    low = 0.2 * np.sin(2 * np.pi * 250 * t)
    high = 0.2 * np.sin(2 * np.pi * 3500 * t)
    ref = np.column_stack([low + 0.5 * high, 0.5 * low + high])
    report = mid_side_balance(ref, ref[:, ::-1] * 0.5, sr, match_loudness=False)
    assert report["loudness_offset_lu"] == 0
    offset = report["mid_replay_dbfs"] - report["mid_ref_dbfs"]
    assert offset == pytest.approx(-6.02, abs=0.01)
    assert report["right_minus_left_diff_db"] == 0
    for name, direction in (("chest", -1), ("presence", 1)):
        band = report["bands"][name]
        assert band["side_to_mid_diff_db"] == 0
        assert band["right_minus_left_ref_db"] == pytest.approx(direction * 6.02, abs=0.15)
        assert band["right_minus_left_replay_db"] == -band["right_minus_left_ref_db"]
        assert band["right_minus_left_diff_db"] == pytest.approx(-direction * 12.04, abs=0.3)


def test_mid_side_balance_silent_and_one_sided():
    ref = np.zeros((64, 2))
    right = ref.copy()
    right[10, 1] = 0.5
    report = mid_side_balance(ref, right, 44100, match_loudness=False)
    assert report["right_minus_left_ref_db"] == 0
    assert 0 < report["right_minus_left_replay_db"] < 160
    assert np.isfinite(report["bands"]["box"]["right_minus_left_diff_db"])
