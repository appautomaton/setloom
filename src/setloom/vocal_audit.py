# SPDX-License-Identifier: AGPL-3.0-only
"""Deterministic 9-class vocal performance QA audit executed prior to human audition."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage, signal

from setloom.vocal_acoustics import (
    VowelStretchability,
    autocorr_f0_hz,
    mask_runs,
    open_vowel_stretchability,
)


@dataclass(frozen=True)
class VocalAuditFlag:
    """Single deterministic vocal-performance anomaly flagged prior to human audition."""

    kind: str
    start_s: float
    end_s: float
    value: float
    detail: str


def audit_vocal_performance(
    rendered_audio: np.ndarray,
    sr: int,
    *,
    source_map_s: np.ndarray | None = None,
    stretchability: VowelStretchability | None = None,
    target_midi: np.ndarray | None = None,
    reference_audio: np.ndarray | None = None,
    phrase_start_s: float = 0.0,
    max_vowel_stretch: float = 2.8,
    min_ref_dropout_s: float = 0.110,
    max_timing_lag_ms: float = 45.0,
) -> list[VocalAuditFlag]:
    """Deterministically flag structural vocal synthesis flaws before human audition.

    Pure NumPy/SciPy (no external F0 trackers required). Checks up to nine anomaly classes:
      - ``SONORANT_FREEZE``: stretched ``> 2.8x`` on voiced non-vowel sonorants for ``>= 100 ms``
      - ``VOWEL_OVERSTRETCH``: stretched ``> max_vowel_stretch`` (default ``2.8x``) on open vowels
        (``vowel_weight > 0.35``) for ``>= 100 ms``
      - ``VOWEL_CRUSH``: compressed ``> 2.35x`` on open vowel nuclei for ``>= 35 ms``
      - ``VOICED_PITCH_CHIRP``: ``>= 2.5 st`` pitch sweep within ``60 ms`` inside an open vowel
      - ``VOICED_STEP_STAIRCASE``: flat ``60-245 ms`` passing pitch shelf bounded on both sides
        by ``>= 1.25 st`` jumps inside uninterrupted high-SNR voicing
      - ``SYLLABLE_DROPOUT``: mid-phrase vocal energy collapse vs reference (``>= min_ref_dropout_s``,
        default ``110 ms`` to ignore brief dry stop-closures against wet references) or local phrase arch
      - ``PHRASE_TIMING_LAG``: phrase-level P-center RMS envelope offset ``> max_timing_lag_ms``
        (default ``45 ms``) vs ``reference_audio``
      - ``AFFRICATE_BLAST``: unvoiced ``2-5.8 kHz`` burst exceeding ``1.15x`` local vowel RMS
      - ``PITCH_MISMATCH``: rendered open-vowel F0 deviating ``> 1.1 st`` from target/reference
    """
    if sr < 8_000:
        raise ValueError(f"sample rate must be >= 8000 Hz, got {sr}")
    arr = np.asarray(rendered_audio, dtype=np.float64)
    if arr.size == 0 or not np.all(np.isfinite(arr)):
        raise ValueError("rendered_audio must be non-empty and finite")
    y = arr.mean(axis=1) if arr.ndim > 1 else arr
    n = len(y)
    hop_s = 0.005
    hop = max(1, round(hop_s * sr))
    n_frames = max(1, n // hop)
    t_5 = np.arange(n_frames, dtype=np.float64) * (hop / sr)
    flags: list[VocalAuditFlag] = []

    ren_vs = open_vowel_stretchability(y, sr, hop_s=hop_s, times_s=t_5)
    v_out = ren_vs.voiced_gate
    wv_out = ren_vs.vowel_weight

    # 1 & 2. Warp-map checks (SONORANT_FREEZE & VOWEL_CRUSH)
    if source_map_s is not None and stretchability is not None:
        s_map = np.asarray(source_map_s, dtype=np.float64)
        s_5 = np.interp(t_5, np.linspace(0.0, n / sr, len(s_map)), s_map)
        spd = np.gradient(s_5, hop / sr)
        wv_src = np.interp(s_5, stretchability.times_s, stretchability.vowel_weight)
        v_src = np.interp(s_5, stretchability.times_s, stretchability.voiced_gate)
        dg_src = np.interp(s_5, stretchability.times_s, stretchability.dead_gap)
        v_out = v_src
        wv_out = wv_src

        freeze = (spd < 0.36) & (v_src > 0.70) & (wv_src < 0.22)
        for a_i, b_i in mask_runs(freeze):
            if (b_i - a_i) * (hop / sr) >= 0.100:
                min_spd = float(np.min(spd[a_i:b_i]))
                flags.append(
                    VocalAuditFlag(
                        "SONORANT_FREEZE",
                        round(phrase_start_s + float(t_5[a_i]), 4),
                        round(phrase_start_s + float(t_5[b_i - 1]), 4),
                        round(min_spd, 3),
                        f"voiced non-vowel stretched to {min_spd:.2f}x speed",
                    )
                )

        if max_vowel_stretch > 0.0:
            overstretch = (spd < 1.0 / max_vowel_stretch) & (wv_src > 0.35) & (dg_src < 0.30)
            for a_i, b_i in mask_runs(overstretch):
                if (b_i - a_i) * (hop / sr) >= 0.100:
                    peak_stretch = 1.0 / max(float(np.min(spd[a_i:b_i])), 1e-3)
                    flags.append(
                        VocalAuditFlag(
                            "VOWEL_OVERSTRETCH",
                            round(phrase_start_s + float(t_5[a_i]), 4),
                            round(phrase_start_s + float(t_5[b_i - 1]), 4),
                            round(peak_stretch, 2),
                            f"open vowel stretched to {peak_stretch:.2f}x duration",
                        )
                    )

        crush = (spd > 2.35) & (wv_src > 0.35) & (dg_src < 0.30)
        for a_i, b_i in mask_runs(crush):
            if (b_i - a_i) * (hop / sr) >= 0.035:
                max_spd = float(np.max(spd[a_i:b_i]))
                flags.append(
                    VocalAuditFlag(
                        "VOWEL_CRUSH",
                        round(phrase_start_s + float(t_5[a_i]), 4),
                        round(phrase_start_s + float(t_5[b_i - 1]), 4),
                        round(max_spd, 3),
                        f"open vowel compressed to {max_spd:.2f}x speed",
                    )
                )

    f0_ren, conf_ren = autocorr_f0_hz(y, sr, hop, n_frames)
    midi_ren = np.where(f0_ren > 0.0, 69.0 + 12.0 * np.log2(np.maximum(f0_ren, 1.0) / 440.0), np.nan)

    # 3. VOICED_PITCH_CHIRP (>= 2.5 st within 60 ms inside open vowel core)
    step_60 = max(1, round(0.060 / (hop / sr)))
    if target_midi is not None:
        tm = np.asarray(target_midi, dtype=np.float64)
        p_track = np.interp(t_5, np.linspace(0.0, n / sr, len(tm)), tm)
        p_valid = np.ones_like(p_track, dtype=bool)
    else:
        p_track = midi_ren
        p_valid = (conf_ren > 0.60) & np.isfinite(midi_ren)

    if n_frames > step_60:
        dp = np.abs(p_track[step_60:] - p_track[:-step_60])
        min_wv = ndimage.minimum_filter1d(wv_out, size=step_60 + 1, origin=-(step_60 // 2))[:-step_60]
        both_ok = p_valid[step_60:] & p_valid[:-step_60]
        chirp = both_ok & (dp >= 2.5) & (min_wv > 0.45)
        for a_i, b_i in mask_runs(chirp):
            peak_dp = float(np.max(dp[a_i:b_i]))
            flags.append(
                VocalAuditFlag(
                    "VOICED_PITCH_CHIRP",
                    round(phrase_start_s + float(t_5[a_i]), 4),
                    round(phrase_start_s + float(t_5[min(n_frames - 1, b_i + step_60)]), 4),
                    round(peak_dp, 2),
                    f"{peak_dp:.2f} st pitch sweep inside open vowel",
                )
            )

    def _rms(sig: np.ndarray, sec: float) -> np.ndarray:
        k = max(1, round(sec * sr))
        return np.sqrt(np.maximum(ndimage.uniform_filter1d(sig * sig, k), 1e-14))

    # 3b. VOICED_STEP_STAIRCASE (flat <250 ms passing shelf inside continuous high-SNR voicing)
    dt_f = hop / sr
    step_20 = max(1, round(0.020 / dt_f))
    frame_samples = np.minimum(np.arange(n_frames) * hop, n - 1)
    rms_frame = _rms(y, 0.025)[frame_samples]
    rms_p90 = float(np.percentile(rms_frame, 90.0)) + 1e-9
    voiced_active = (
        (rms_frame > 0.08 * rms_p90)
        & (ren_vs.voiced_gate > 0.60)
        & (v_out > 0.60)
    )
    for va, vb in mask_runs(voiced_active):
        if (vb - va) * dt_f < 0.24 or (vb - va) <= 2 * step_20 + 4:
            continue
        m_sub = midi_ren[va:vb]
        c_sub = conf_ren[va:vb]
        good = (c_sub > 0.72) & np.isfinite(m_sub)
        if int(np.sum(good)) <= 2 * step_20 + 4:
            continue
        idx_sub = np.arange(vb - va, dtype=np.float64)
        seg = ndimage.median_filter(np.interp(idx_sub, idx_sub[good], m_sub[good]), size=3)
        d20 = np.empty_like(seg)
        d20[step_20:-step_20] = np.abs(seg[2 * step_20 :] - seg[: -2 * step_20])
        d20[:step_20] = d20[step_20]
        d20[-step_20:] = d20[-step_20 - 1]
        shelves = [
            (va + pa, va + pb, float(np.median(seg[pa:pb])))
            for pa, pb in mask_runs((d20 < 0.24) & (c_sub > 0.78) & np.isfinite(m_sub))
            if (pb - pa) * dt_f >= 0.055 and float(np.std(seg[pa:pb])) < 0.18
        ]
        for idx_s, (pa, pb, p_med) in enumerate(shelves):
            p_dur = (pb - pa) * dt_f
            if not (0.060 <= p_dur <= 0.245):
                continue
            left_jump = (
                abs(p_med - shelves[idx_s - 1][2])
                if idx_s > 0 and (pa - shelves[idx_s - 1][1]) * dt_f <= 0.115
                else 0.0
            )
            right_jump = (
                abs(shelves[idx_s + 1][2] - p_med)
                if idx_s + 1 < len(shelves) and (shelves[idx_s + 1][0] - pb) * dt_f <= 0.115
                else 0.0
            )
            if left_jump >= 1.25 and right_jump >= 1.25:
                flags.append(
                    VocalAuditFlag(
                        "VOICED_STEP_STAIRCASE",
                        round(phrase_start_s + float(t_5[pa]), 4),
                        round(phrase_start_s + float(t_5[pb - 1]), 4),
                        round(max(left_jump, right_jump), 2),
                        f"flat {round(p_dur * 1000.0)} ms voiced passing shelf stepped "
                        f"{left_jump:.1f}/{right_jump:.1f} st",
                    )
                )

    # 4. SYLLABLE_DROPOUT & 4b. PHRASE_TIMING_LAG (vs reference audio or local phrase voiced arch)
    if reference_audio is not None:
        r_arr = np.asarray(reference_audio, dtype=np.float64)
        ref = r_arr.mean(axis=1) if r_arr.ndim > 1 else r_arr
        m_len = min(len(ref), n)
        er = _rms(ref[:m_len], 0.035)
        es = _rms(y[:m_len], 0.035)
        er_n = er / (float(np.percentile(er, 90.0)) + 1e-9)
        es_n = es / (float(np.percentile(es, 90.0)) + 1e-9)
        drop = (er_n > 0.50) & (es_n < 0.16)
        min_drop_samples = max(1, round(max(0.035, min_ref_dropout_s) * sr))
        for a_i, b_i in mask_runs(drop):
            if (b_i - a_i) >= min_drop_samples:
                flags.append(
                    VocalAuditFlag(
                        "SYLLABLE_DROPOUT",
                        round(phrase_start_s + a_i / sr, 4),
                        round(phrase_start_s + b_i / sr, 4),
                        round(float(np.min(es_n[a_i:b_i])), 3),
                        "rendered vocal dropped out while reference was active",
                    )
                )

        # 4b. PHRASE_TIMING_LAG: detect global P-center envelope lag/rush vs reference_audio.
        if max_timing_lag_ms > 0.0 and m_len >= round(0.45 * sr):
            lag_hop = max(1, round(0.010 * sr))
            n_lag_f = m_len // lag_hop
            if n_lag_f >= 40:
                e_ref = np.sqrt(
                    np.mean(ref[: n_lag_f * lag_hop].reshape(n_lag_f, lag_hop) ** 2, axis=1) + 1e-12
                )
                e_ren = np.sqrt(
                    np.mean(y[: n_lag_f * lag_hop].reshape(n_lag_f, lag_hop) ** 2, axis=1) + 1e-12
                )
                e_ref = ndimage.gaussian_filter1d(e_ref, 2.0)
                e_ren = ndimage.gaussian_filter1d(e_ren, 2.0)
                cv_ref = float(np.std(e_ref) / (np.mean(e_ref) + 1e-9))
                cv_ren = float(np.std(e_ren) / (np.mean(e_ren) + 1e-9))
                if cv_ref >= 0.12 and cv_ren >= 0.12:
                    er0 = e_ref - float(np.mean(e_ref))
                    ey0 = e_ren - float(np.mean(e_ren))
                    max_shift = min(16, n_lag_f // 4)
                    best_shift = 0
                    best_corr = -1e9
                    zero_corr = float(
                        np.dot(er0, ey0) / (np.linalg.norm(er0) * np.linalg.norm(ey0) + 1e-12)
                    )
                    for shift in range(-max_shift, max_shift + 1):
                        if shift >= 0:
                            a_e, b_e = er0[: n_lag_f - shift], ey0[shift:]
                        else:
                            a_e, b_e = er0[-shift:], ey0[: n_lag_f + shift]
                        c_val = float(
                            np.dot(a_e, b_e) / (np.linalg.norm(a_e) * np.linalg.norm(b_e) + 1e-12)
                        )
                        if c_val > best_corr:
                            best_corr = c_val
                            best_shift = shift
                    lag_ms = best_shift * (lag_hop / sr) * 1000.0
                    if (
                        abs(lag_ms) > max_timing_lag_ms
                        and best_corr >= 0.45
                        and (best_corr - zero_corr) >= 0.06
                    ):
                        flags.append(
                            VocalAuditFlag(
                                "PHRASE_TIMING_LAG",
                                round(phrase_start_s, 4),
                                round(phrase_start_s + m_len / sr, 4),
                                round(lag_ms, 1),
                                f"phrase envelope offset {lag_ms:+.0f} ms vs reference (r={best_corr:.2f})",
                            )
                        )
    else:
        nyq = 0.46 * sr
        sos_body = signal.butter(2, [140.0, min(1500.0, nyq)], btype="bandpass", fs=sr, output="sos")
        body = signal.sosfiltfilt(sos_body, y)
        e_body = _rms(body, 0.035)
        e_arch = np.maximum(_rms(body, 0.360), 1e-4)
        v_samp = np.interp(np.arange(n, dtype=np.float64) / sr, t_5, v_out)
        edge_n = round(0.050 * sr)
        inner = np.zeros(n, dtype=bool)
        if n > 2 * edge_n:
            inner[edge_n : n - edge_n] = True
        drop = inner & (v_samp > 0.65) & (e_body < 0.28 * e_arch)
        for a_i, b_i in mask_runs(drop):
            if (b_i - a_i) >= round(0.068 * sr):
                ratio = float(np.min(e_body[a_i:b_i] / e_arch[a_i:b_i]))
                flags.append(
                    VocalAuditFlag(
                        "SYLLABLE_DROPOUT",
                        round(phrase_start_s + a_i / sr, 4),
                        round(phrase_start_s + b_i / sr, 4),
                        round(ratio, 3),
                        f"voiced body collapsed to {ratio:.2f}x local phrase arch",
                    )
                )

    # 5. AFFRICATE_BLAST (unvoiced 2-5.8 kHz burst > 1.15x local vowel RMS)
    nyq = 0.46 * sr
    aff_hi = min(5800.0, nyq)
    if aff_hi > 2200.0:
        sos_aff = signal.butter(2, [2000.0, aff_hi], btype="bandpass", fs=sr, output="sos")
        aff_env = _rms(signal.sosfiltfilt(sos_aff, y), 0.010)
        v_samp = np.interp(np.arange(n, dtype=np.float64) / sr, t_5, v_out)
        vow_samples = _rms(y, 0.030)[v_samp > 0.60]
        if vow_samples.size > 0:
            vow_rms = float(np.percentile(vow_samples, 85.0)) + 1e-6
            unv_idx = np.flatnonzero(v_samp < 0.35)
            if unv_idx.size > 0:
                peak_rel = unv_idx[int(np.argmax(aff_env[unv_idx]))]
                ratio = float(aff_env[peak_rel] / vow_rms)
                if ratio > 1.15:
                    flags.append(
                        VocalAuditFlag(
                            "AFFRICATE_BLAST",
                            round(phrase_start_s + max(0.0, peak_rel / sr - 0.015), 4),
                            round(phrase_start_s + min(n / sr, peak_rel / sr + 0.015), 4),
                            round(ratio, 2),
                            f"unvoiced 2-5.8 kHz burst reached {ratio:.2f}x vowel RMS",
                        )
                    )

    # 6. PITCH_MISMATCH (open-vowel F0 > 1.1 st off target_midi or reference_audio on >= 2 probes)
    cmp_midi: np.ndarray | None = None
    if target_midi is not None:
        tm = np.asarray(target_midi, dtype=np.float64)
        cmp_midi = np.interp(t_5, np.linspace(0.0, n / sr, len(tm)), tm)
    elif reference_audio is not None:
        r_arr = np.asarray(reference_audio, dtype=np.float64)
        ref = r_arr.mean(axis=1) if r_arr.ndim > 1 else r_arr
        f0_ref, conf_ref = autocorr_f0_hz(ref[:n], sr, hop, n_frames)
        cmp_midi = np.where(
            (f0_ref > 0.0) & (conf_ref > 0.55),
            69.0 + 12.0 * np.log2(np.maximum(f0_ref, 1.0) / 440.0),
            np.nan,
        )

    if cmp_midi is not None and n / sr > 0.25:
        probe_step = max(1, round(0.100 / (hop / sr)))
        edge_f = max(1, round(0.100 / (hop / sr)))
        bad_probes: list[tuple[float, float]] = []
        for k in range(edge_f, n_frames - edge_f, probe_step):
            if wv_out[k] <= 0.30 or conf_ren[k] <= 0.55:
                continue
            if not (np.isfinite(midi_ren[k]) and np.isfinite(cmp_midi[k])):
                continue
            diff_st = float(midi_ren[k] - cmp_midi[k])
            if abs(diff_st) > 1.1:
                bad_probes.append((float(t_5[k]), diff_st))
            else:
                if len(bad_probes) >= 2:
                    worst = max(bad_probes, key=lambda item: abs(item[1]))
                    flags.append(
                        VocalAuditFlag(
                            "PITCH_MISMATCH",
                            round(phrase_start_s + bad_probes[0][0], 4),
                            round(phrase_start_s + bad_probes[-1][0], 4),
                            round(worst[1], 2),
                            f"open-vowel F0 off by {worst[1]:+.2f} st",
                        )
                    )
                bad_probes = []
        if len(bad_probes) >= 2:
            worst = max(bad_probes, key=lambda item: abs(item[1]))
            flags.append(
                VocalAuditFlag(
                    "PITCH_MISMATCH",
                    round(phrase_start_s + bad_probes[0][0], 4),
                    round(phrase_start_s + bad_probes[-1][0], 4),
                    round(worst[1], 2),
                    f"open-vowel F0 off by {worst[1]:+.2f} st",
                )
            )

    return flags
