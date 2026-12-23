# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for 53-stem acoustic triage, hierarchy deduplication, and formant alerts."""

from __future__ import annotations

import numpy as np
from gpu_probe import needs_gpu

from setloom.anatomy.triage import spectral_residual_audit, triage_stems, triage_summary_dict

SR = 44_100


def _sine(freq_hz: float, dur_s: float = 10.0, amp: float = 0.25) -> np.ndarray:
    t = np.arange(round(dur_s * SR), dtype=np.float32) / SR
    sig = (amp * np.sin(2.0 * np.pi * freq_hz * t)).astype(np.float32)
    return np.stack([sig, sig])


def test_two_second_phrase_in_six_minutes_survives_even_in_stereo_side():
    sr = 4000
    tone = 0.04 * np.sin(2 * np.pi * 400 * np.arange(2 * sr) / sr)
    x = np.zeros(360 * sr, dtype=np.float32)
    x[181 * sr : 183 * sr] = tone
    side = np.stack((x, -x))
    entries = triage_stems({"keys": side, "low": side * 0.1}, sample_rate=sr)
    e = entries["keys"]
    assert e.p99_dbfs < -100 and e.overall_dbfs < -50
    assert e.keep and e.status == "kept_sparse"
    assert -31.1 < e.strongest_dbfs < -30.9
    assert 181 <= e.strongest_window_s[0] < e.strongest_window_s[1] <= 183
    assert not entries["low"].keep
    quiet = triage_stems({"low": side * 0.1}, sample_rate=sr, local_dbfs=-52)
    assert quiet["low"].keep


def test_distinguish_an_isolated_hit_from_a_click_and_a_synchronized_line_from_bleed():
    sr = 4000
    t = np.arange(30 * sr) / sr
    pulse = t % 0.5 < 0.1
    kick = (0.56 * pulse * np.sin(2 * np.pi * 60 * t)).astype("f")
    line = (0.05 * pulse * np.sin(2 * np.pi * 840 * t)).astype("f")
    bell = (0.4 * (t >= 29.920) * np.sin(2 * np.pi * 400 * t)).astype("f")
    click = np.zeros_like(kick)
    click[1000] = 0.4
    entries = triage_stems(
        {"kick": kick, "snare": kick * 0.09, "synth": line, "bells": bell, "click": click},
        sample_rate=sr,
    )
    assert entries["synth"].keep
    assert entries["snare"].status == "phantom_bleed"
    assert entries["snare"].bleed_source == "kick"
    assert entries["bells"].status == "kept_sparse"
    assert entries["bells"].strongest_window_s[1] == 30
    assert not entries["click"].keep
    assert entries["click"].status != "phantom_bleed"


def test_a_shared_line_does_not_erase_a_different_ending():
    sr = 4000
    t = np.arange(sr * 60) / sr
    common = (0.24 * np.sin(2 * np.pi * 200 * t) * (t < 58)).astype("f")
    reply = (0.08 * np.sin(2 * np.pi * 600 * t) * (t >= 58)).astype("f")
    entries = triage_stems({"piano": common, "keys": common + reply}, sample_rate=sr)
    assert entries["keys"].keep
    assert entries["piano"].keep


def test_triage_collapses_hierarchical_aliases_and_keeps_sparse_accents() -> None:
    dur_s = 12.0
    n = round(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR

    # 1. Identical multi-label guitar tree: `electric-guitar`, `guitar`, `strings`
    gtr_env = (np.sin(2.0 * np.pi * 2.0 * t) > 0.0).astype(np.float32)
    gtr_mono = (0.28 * gtr_env * np.sin(2.0 * np.pi * 330.0 * t)).astype(np.float32)
    gtr = np.stack([gtr_mono, gtr_mono])

    # 2. Kick + correlated -18 dB snare phantom bleed
    kick_env = ((t % 0.5) < 0.08).astype(np.float32)
    kick_mono = (0.45 * kick_env * np.sin(2.0 * np.pi * 65.0 * t)).astype(np.float32)
    kick = np.stack([kick_mono, kick_mono])
    snare_bleed = kick * 0.08  # ~22 dB weaker exact correlated bleed

    # 3. Genuine sparse percussion accent (handclaps active only 3% of track, high P99!)
    clap_env = (
        ((t >= 4.0) & (t < 4.12)) | ((t >= 8.0) & (t < 8.12)) | ((t >= 10.0) & (t < 10.12))
    ).astype(np.float32)
    rng = np.random.default_rng(7)
    clap_mono = (0.35 * clap_env * rng.standard_normal(n)).astype(np.float32)
    percussion = np.stack([clap_mono, clap_mono])

    # 4. Orthogonal `lead-vocal` + `back-vocal` summing into `vocal`
    lv_mono = (0.30 * ((t >= 1.0) & (t < 9.0)) * np.sin(2.0 * np.pi * 440.0 * t)).astype(np.float32)
    bv_mono = (0.18 * ((t >= 5.0) & (t < 11.0)) * np.sin(2.0 * np.pi * 554.37 * t)).astype(
        np.float32
    )
    lead_voc = np.stack([lv_mono, lv_mono])
    back_voc = np.stack([bv_mono, bv_mono])
    vocal_sum = lead_voc + back_voc

    # 5. Silent stem
    banjo = np.zeros((2, n), dtype=np.float32)

    stems = {
        "strings": gtr * 0.99,
        "guitar": gtr * 1.00,
        "electric-guitar": gtr * 0.995,
        "kick": kick,
        "snare": snare_bleed,
        "percussion": percussion,
        "vocal": vocal_sum,
        "lead-vocal": lead_voc,
        "back-vocal": back_voc,
        "banjo": banjo,
    }

    entries = triage_stems(stems, sample_rate=SR)
    summary = triage_summary_dict(entries)

    # Specificity winner `electric-guitar` survives; `guitar` and `strings` collapse as duplicates
    assert entries["electric-guitar"].keep is True
    assert entries["guitar"].status == "hierarchical_duplicate"
    assert entries["guitar"].duplicate_of == "electric-guitar"
    assert entries["strings"].status == "hierarchical_duplicate"

    # Both independent vocal parts survive, while parent sum `vocal` is marked redundant
    assert entries["lead-vocal"].keep is True
    assert entries["back-vocal"].keep is True
    assert entries["vocal"].status == "hierarchical_duplicate"
    assert "lead-vocal" in (entries["vocal"].duplicate_of or "")

    # Sparse handclaps rescued via P99 despite low duty cycle; snare bleed and banjo dropped
    assert entries["percussion"].status == "kept_sparse"
    assert entries["percussion"].keep is True
    assert entries["snare"].status == "phantom_bleed"
    assert entries["snare"].keep is False
    assert entries["banjo"].status == "silent"
    assert set(summary["kept_stems"]) == {
        "kick",
        "lead-vocal",
        "electric-guitar",
        "percussion",
        "back-vocal",
    }


def test_formant_modulation_flags_talkbox_routed_to_keys() -> None:
    dur_s = 8.0
    n = round(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR

    # Syllabic 4.5 Hz vowel alternation between F1 (500 Hz) and F2 (1700 Hz) on `keys`
    mod = 0.5 + 0.5 * np.sin(2.0 * np.pi * 4.5 * t)
    f1 = (0.04 + 0.28 * mod) * np.sin(2.0 * np.pi * 520.0 * t)
    f2 = (0.04 + 0.28 * (1.0 - mod)) * np.sin(2.0 * np.pi * 1680.0 * t)
    talkbox = np.stack([f1 + f2, f1 + f2]).astype(np.float32)

    # Steady static pad on `synth` (proportional F1/F2 without syllabic formant sweep)
    pad_m = 0.20 * np.sin(2.0 * np.pi * 520.0 * t) + 0.12 * np.sin(2.0 * np.pi * 1680.0 * t)
    pad = np.stack([pad_m, pad_m]).astype(np.float32)

    entries = triage_stems({"keys": talkbox, "synth": pad}, sample_rate=SR)
    assert entries["keys"].vocoder_talkbox_candidate is True
    assert entries["synth"].vocoder_talkbox_candidate is False


def test_spectral_residual_audit_catches_dropped_midband_layer() -> None:
    dur_s = 20.0
    n = round(dur_s * SR)
    t = np.arange(n, dtype=np.float32) / SR

    low_bass = 0.30 * np.sin(2.0 * np.pi * 90.0 * t)
    # Mid-band pluck active in 10..20s that the rebuilt version forgot!
    mid_pluck = 0.25 * (t >= 10.0).astype(np.float32) * np.sin(2.0 * np.pi * 1100.0 * t)
    ref = np.stack([low_bass + mid_pluck, low_bass + mid_pluck]).astype(np.float32)
    rebuilt = np.stack([low_bass, low_bass]).astype(np.float32)

    holes = spectral_residual_audit(ref, rebuilt, sample_rate=SR, window_s=10.0)
    assert len(holes) == 1
    assert holes[0]["band"] == "mid"
    assert holes[0]["start_s"] == 10.0
    assert float(holes[0]["missing_db"]) > 15.0


def test_parallel_part_renders_stay_within_cpu_bounds() -> None:
    from setloom.sampler import MAX_CPU_WORKERS, bounded_cpu_workers, render_parts_parallel

    assert 1 <= bounded_cpu_workers(99) <= MAX_CPU_WORKERS == 6
    parts = render_parts_parallel(
        {
            "a": lambda: np.ones((64, 2), dtype=np.float32),
            "b": lambda: np.zeros((64, 2), dtype=np.float32),
        },
        max_workers=4,
    )
    assert set(parts) == {"a", "b"}


@needs_gpu
def test_selective_roformer_stems_match_the_full_separation() -> None:
    from setloom.anatomy.roformer import separate as rf

    model = rf.build_model(
        {
            "model": {
                "dim": 32,
                "depth": 1,
                "stereo": True,
                "num_stems": 3,
                "time_transformer_depth": 1,
                "freq_transformer_depth": 1,
            }
        }
    )
    model.eval()
    mix = np.random.default_rng(3).standard_normal((2, 8192)).astype(np.float32) * 0.05
    full = rf.separate(model, mix, ["kick", "bass", "synth"], chunk_size=4096, num_overlap=2)
    sub = rf.separate(
        model,
        mix,
        ["kick", "bass", "synth"],
        chunk_size=4096,
        num_overlap=2,
        target_stems=["synth"],
    )
    assert list(sub.keys()) == ["synth"]
    np.testing.assert_allclose(sub["synth"], full["synth"], atol=1e-5)


def test_audit_checks_stereo_power_and_the_last_partial_window():
    sr = 24000
    t = np.arange(6 * sr) / sr
    tone = (0.18 * np.sin(2 * np.pi * 1250 * t)).astype("f")
    stereo = np.column_stack([tone, -tone])
    # Identical energy split across two channels should read like a centered tone.
    assert not spectral_residual_audit(stereo, tone, sample_rate=sr, window_s=5.0)
    for replay in [np.zeros_like(tone), np.zeros(5 * sr)]:
        gaps = spectral_residual_audit(stereo, replay, sample_rate=sr, window_s=5.0)
        assert [(g["start_s"], g["end_s"], g["band"]) for g in gaps] == [
            (0.0, 5.0, "mid"),
            (5.0, 6.0, "mid"),
        ]
        assert abs(gaps[-1]["ref_dbfs"] - 20 * np.log10(0.18 / np.sqrt(2))) < 0.1


def test_wind_and_percussion_composite_parents_and_local_peak_summary_ranking() -> None:
    sr = 4000
    t = np.arange(360 * sr, dtype=np.float32) / sr
    # Orthogonal brass + woodwind summing into wind, plus tambourine + congas into percussion.
    brass = (0.20 * ((t >= 10) & (t < 25)) * np.sin(2 * np.pi * 310 * t)).astype(np.float32)
    woodwind = (0.16 * ((t >= 20) & (t < 35)) * np.sin(2 * np.pi * 520 * t)).astype(np.float32)
    wind = brass + woodwind
    tamb = (0.18 * ((t >= 40) & (t < 55)) * np.sin(2 * np.pi * 1200 * t)).astype(np.float32)
    congas = (0.15 * ((t >= 50) & (t < 65)) * np.sin(2 * np.pi * 240 * t)).astype(np.float32)
    percussion = tamb + congas
    # A loud 2-second solo (<1% of 6 minutes -> p99 == -120 dBFS, strongest ~ -17 dBFS).
    solo = (0.20 * ((t >= 180) & (t < 182)) * np.sin(2 * np.pi * 680 * t)).astype(np.float32)
    quiet_pad = (0.015 * np.sin(2 * np.pi * 180 * t)).astype(np.float32)

    entries = triage_stems(
        {
            "wind": np.stack([wind, wind]),
            "brass": np.stack([brass, brass]),
            "woodwind": np.stack([woodwind, woodwind]),
            "percussion": np.stack([percussion, percussion]),
            "tambourine": np.stack([tamb, tamb]),
            "congas": np.stack([congas, congas]),
            "flute": np.stack([solo, solo]),
            "synth": np.stack([quiet_pad, quiet_pad]),
        },
        sample_rate=sr,
    )
    assert entries["brass"].keep and entries["woodwind"].keep
    assert entries["wind"].status == "hierarchical_duplicate"
    assert entries["tambourine"].keep and entries["congas"].keep
    assert entries["percussion"].status == "hierarchical_duplicate"
    assert entries["flute"].keep and entries["flute"].p99_dbfs < -100

    summary = triage_summary_dict(entries)
    kept = summary["kept_stems"]
    assert kept.index("flute") < kept.index("synth")
