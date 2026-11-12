# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for 53-stem acoustic triage, hierarchy deduplication, and formant alerts."""

from __future__ import annotations

import numpy as np

from setloom.anatomy.triage import spectral_residual_audit, triage_stems, triage_summary_dict

SR = 44_100


def _sine(freq_hz: float, dur_s: float = 10.0, amp: float = 0.25) -> np.ndarray:
    t = np.arange(round(dur_s * SR), dtype=np.float32) / SR
    sig = (amp * np.sin(2.0 * np.pi * freq_hz * t)).astype(np.float32)
    return np.stack([sig, sig])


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
    clap_env = (((t >= 4.0) & (t < 4.12)) | ((t >= 8.0) & (t < 8.12)) | ((t >= 10.0) & (t < 10.12))).astype(np.float32)
    rng = np.random.default_rng(7)
    clap_mono = (0.35 * clap_env * rng.standard_normal(n)).astype(np.float32)
    percussion = np.stack([clap_mono, clap_mono])

    # 4. Orthogonal `lead-vocal` + `back-vocal` summing into `vocal`
    lv_mono = (0.30 * ((t >= 1.0) & (t < 9.0)) * np.sin(2.0 * np.pi * 440.0 * t)).astype(np.float32)
    bv_mono = (0.18 * ((t >= 5.0) & (t < 11.0)) * np.sin(2.0 * np.pi * 554.37 * t)).astype(np.float32)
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
    assert set(summary["kept_stems"]) == {"kick", "lead-vocal", "electric-guitar", "percussion", "back-vocal"}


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


def test_selective_roformer_stems_and_parallel_cpu_bounds() -> None:
    from setloom.anatomy.roformer import separate as rf
    from setloom.sampler import MAX_CPU_WORKERS, bounded_cpu_workers, render_parts_parallel

    assert 1 <= bounded_cpu_workers(99) <= MAX_CPU_WORKERS == 6
    parts = render_parts_parallel(
        {"a": lambda: np.ones((64, 2), dtype=np.float32), "b": lambda: np.zeros((64, 2), dtype=np.float32)},
        max_workers=4,
    )
    assert set(parts) == {"a", "b"}

    model = rf.build_model(
        {"model": {"dim": 32, "depth": 1, "stereo": True, "num_stems": 3, "time_transformer_depth": 1, "freq_transformer_depth": 1}}
    )
    model.eval()
    mix = np.random.default_rng(3).standard_normal((2, 8192)).astype(np.float32) * 0.05
    full = rf.separate(model, mix, ["kick", "bass", "synth"], chunk_size=4096, num_overlap=2)
    sub = rf.separate(model, mix, ["kick", "bass", "synth"], chunk_size=4096, num_overlap=2, target_stems=["synth"])
    assert list(sub.keys()) == ["synth"]
    np.testing.assert_allclose(sub["synth"], full["synth"], atol=1e-5)

