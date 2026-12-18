# SPDX-License-Identifier: AGPL-3.0-only
"""Phonetic consonant/vowel state segmentation and coarticulated formant trajectories.

Separates dry studio speech modulators into hysteresis-stabilized voiced syllable
nuclei and unvoiced consonant intervals, extracts ripple-free cepstral True-Envelope
vocal-tract shapes coarticulated smoothly across consonant gaps, and warps trajectories
onto musical timelines with 1:1 consonant onset/coda anchoring.

Shared acoustics, warping, and QA audit primitives live in sibling modules
``vocal_acoustics``, ``vocal_warping``, and ``vocal_audit`` and are re-exported
here for backwards compatibility.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np
from scipy import interpolate, ndimage, signal

from setloom.vocal_acoustics import (
    VowelStretchability,
    hysteresis_voiced_mask,
    mask_to_spans,
    normalized_autocorr_periodicity,
    open_vowel_stretchability,
    speech_active_bounds,
)
from setloom.vocal_audit import VocalAuditFlag, audit_vocal_performance
from setloom.vocal_warping import snap_pitch_to_articulation, warp_open_vowels

DEFAULT_VOCODER_SR = 44_100
DEFAULT_FUNCTION_WORDS = frozenset(
    {"the", "a", "an", "to", "in", "of", "and", "at", "it", "on", "for"}
)

__all__ = [
    "DEFAULT_FUNCTION_WORDS",
    "DEFAULT_VOCODER_SR",
    "PhoneticTrajectories",
    "VocalAuditFlag",
    "VowelStretchability",
    "audit_vocal_performance",
    "build_vowel_locked_pitch_hz",
    "extract_coarticulated_formant_trajectories",
    "open_vowel_stretchability",
    "regularize_aligned_words",
    "snap_pitch_to_articulation",
    "speech_active_bounds",
    "warp_open_vowels",
    "warp_phonetic_trajectories",
]


@dataclass(frozen=True)
class PhoneticTrajectories:
    """Coarticulated vocal-tract and excitation envelopes extracted from dry speech."""

    src_offset_s: float
    times_s: np.ndarray
    band_centres_hz: np.ndarray
    voiced_bands_db: np.ndarray
    voiced_gate: np.ndarray
    unvoiced_env: np.ndarray
    unvoiced_bands_lin: np.ndarray
    voiced_nuclei_s: tuple[tuple[float, float], ...]


def _coarticulate_across_unvoiced(band_db: np.ndarray, voiced_mask: np.ndarray) -> np.ndarray:
    """Interpolate vocal-tract filter shapes smoothly across unvoiced gaps before smoothing.

    Prevents silent closures and high-frequency fricatives (/s/, /t/, /k/) from dragging
    low/mid formant bands down to -48 dB and causing violent filter jumps at vowel onset.
    """
    n_bands, n_frames = band_db.shape
    v_idx = np.flatnonzero(voiced_mask)
    if v_idx.size == 0:
        return band_db.copy()
    all_idx = np.arange(n_frames, dtype=np.float64)
    v_x = v_idx.astype(np.float64)
    out = np.empty_like(band_db)
    for b in range(n_bands):
        out[b] = np.interp(all_idx, v_x, band_db[b, v_idx])
    return out


def extract_coarticulated_formant_trajectories(
    wav_tts: np.ndarray,
    tts_sr: int,
    band_centres_hz: Sequence[float] | np.ndarray,
    *,
    target_sr: int = DEFAULT_VOCODER_SR,
    formant_lowpass_hz: float = 24.0,
) -> PhoneticTrajectories:
    """Extract burr-free, coarticulated formant trajectories and mutually-clean gates."""
    centres = np.asarray(band_centres_hz, dtype=np.float64)
    mono = wav_tts.mean(axis=1) if wav_tts.ndim > 1 else wav_tts
    b0, b1 = speech_active_bounds(mono, tts_sr)
    src_offset_s = b0 / tts_sr

    g = int(np.gcd(tts_sr, target_sr))
    x = signal.resample_poly(mono[b0:b1].astype(np.float64), target_sr // g, tts_sr // g)
    if len(x) < 1024:
        x = np.pad(x, (0, 1024 - len(x)))

    n_win = round(0.016 * target_sr)  # 16.0 ms Blackman window
    hop = round(0.0025 * target_sr)   # 2.5 ms step (400 Hz)
    hop_s = hop / target_sr
    n_fft = 2048
    win = np.blackman(n_win)

    # Raw STFT for voiced/unvoiced energy & consonant spectral centroid
    freqs, t_src, z_raw = signal.stft(
        x, fs=target_sr, window=win, nperseg=n_win, noverlap=n_win - hop, nfft=n_fft
    )
    p_raw = np.abs(z_raw) ** 2
    n_frames = len(t_src)

    voiced_rms = np.sqrt(np.mean(p_raw[(freqs >= 130.0) & (freqs <= 2800.0)], axis=0) + 1e-14)
    v_ref = max(float(np.percentile(voiced_rms, 95.0)), 1e-7)
    voiced_db = 20.0 * np.log10(voiced_rms / v_ref + 1e-7)

    r_max = normalized_autocorr_periodicity(x, target_sr, hop, n_frames)
    voiced_mask = hysteresis_voiced_mask(r_max, voiced_db, hop_s)
    nuclei_s = mask_to_spans(voiced_mask, t_src)

    # Pre-emphasized STFT + 7-iteration IRCAM Cepstral True-Envelope
    x_pre = np.append(x[0], x[1:] - 0.91 * x[:-1])
    _, _, z_pre = signal.stft(
        x_pre, fs=target_sr, window=win, nperseg=n_win, noverlap=n_win - hop, nfft=n_fft
    )
    mag_db = 20.0 * np.log10(np.abs(z_pre) + 1e-7)

    q_cut = max(24, round(0.00255 * target_sr))
    lifter = np.zeros(n_fft // 2 + 1, dtype=np.float64)
    lifter[:q_cut] = 0.5 * (1.0 + np.cos(np.pi * np.arange(q_cut) / q_cut))
    env_db = mag_db.copy()
    for _ in range(7):
        cep = np.fft.irfft(env_db, n=n_fft, axis=0)
        cep_low = np.zeros_like(cep)
        cep_low[:q_cut] = cep[:q_cut] * lifter[:q_cut, None]
        cep_low[-q_cut + 1 :] = cep[-q_cut + 1 :] * lifter[1:q_cut, None][::-1]
        smooth_db = np.fft.rfft(cep_low, n=n_fft, axis=0).real
        env_db = np.maximum(mag_db, smooth_db)
    cep = np.fft.irfft(env_db, n=n_fft, axis=0)
    cep_low = np.zeros_like(cep)
    cep_low[:q_cut] = cep[:q_cut] * lifter[:q_cut, None]
    cep_low[-q_cut + 1 :] = cep[-q_cut + 1 :] * lifter[1:q_cut, None][::-1]
    true_env_db = np.fft.rfft(cep_low, n=n_fft, axis=0).real

    raw_band_db = interpolate.interp1d(
        freqs, true_env_db, axis=0, kind="linear", bounds_error=False, fill_value="extrapolate"
    )(centres)

    # Coarticulate across unvoiced consonants BEFORE 14 Hz zero-phase smoothing!
    coart_db = _coarticulate_across_unvoiced(raw_band_db, voiced_mask)
    frame_fs = 1.0 / hop_s
    if n_frames > 18:
        sos_f = signal.butter(
            3, min(formant_lowpass_hz, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos"
        )
        smooth_band_db = signal.sosfiltfilt(sos_f, coart_db, axis=1)
    else:
        smooth_band_db = coart_db

    # Smooth 8 Hz vocal leveler & dual-zone F1 vs F2/F3 equalization (zero rapid kinks!)
    frame_p82 = ndimage.gaussian_filter1d(np.percentile(smooth_band_db, 82.0, axis=0), sigma=16.0)
    utt_ref = float(np.percentile(frame_p82, 90.0))
    makeup_db = 0.52 * np.clip(utt_ref - frame_p82, -6.0, 12.0)
    leveled_db = smooth_band_db + makeup_db[None, :]

    z1_mask = centres < 880.0
    z2_mask = (centres >= 880.0) & (centres <= 4400.0)
    if np.any(z1_mask) and np.any(z2_mask):
        z1_pk = ndimage.gaussian_filter1d(np.max(leveled_db[z1_mask], axis=0), sigma=10.0)[None, :]
        z2_pk = ndimage.gaussian_filter1d(np.max(leveled_db[z2_mask], axis=0), sigma=10.0)[None, :]
        f2_lift_db = np.clip((z1_pk + 1.2) - z2_pk, -2.0, 8.8)
        zone_weight = np.exp(
            -0.5 * ((np.log2(np.maximum(centres, 100.0) / 2150.0)) / 0.95) ** 2
        )[:, None]
        balanced_db = leveled_db + f2_lift_db * zone_weight
    else:
        balanced_db = leveled_db

    frame_med = ndimage.gaussian_filter1d(np.percentile(balanced_db, 68.0, axis=0), sigma=8.0)[
        None, :
    ]
    sculpted_db = frame_med + np.clip((balanced_db - frame_med) * 1.44, -38.0, 8.2)

    # Light 28 Hz final polish removes clip corners while keeping crisp vowel openings
    if n_frames > 18:
        sos_pol = signal.butter(
            2, min(28.0, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos"
        )
        sculpted_db = signal.sosfiltfilt(sos_pol, sculpted_db, axis=1)

    v_vals = sculpted_db[:, voiced_mask] if np.any(voiced_mask) else sculpted_db
    peak_db = float(np.percentile(v_vals, 99.0))
    voiced_bands_db = np.clip(sculpted_db - peak_db, -48.0, 1.5)

    # Chatter-free raised-cosine voiced_gate:
    # Unvoiced stops/fricatives drop cleanly to 0.0 via smooth_gate; voiced glides (/j, l, r, n/) stay liquid!
    ramp_frames = max(3, round(0.012 / hop_s))
    kern = np.hanning(2 * ramp_frames + 1)
    kern /= np.sum(kern)
    smooth_gate = np.convolve(voiced_mask.astype(np.float64), kern, mode="same")
    if n_frames > 14:
        sos_syl = signal.butter(
            2, min(20.0, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos"
        )
        v_db_smooth = signal.sosfiltfilt(sos_syl, np.clip(voiced_db, -34.0, 2.0))
    else:
        v_db_smooth = np.clip(voiced_db, -34.0, 2.0)
    syll_arch = np.clip((v_db_smooth + 30.0) / 22.0, 0.28, 1.0)
    voiced_gate = np.clip(smooth_gate * syll_arch, 0.0, 1.0)

    # Mutually-clean unvoiced consonant stream + smooth 28 Hz upper-band spectral colour (/k/ vs /t/ vs /s/)!
    hf_mask = (freqs >= 2000.0) & (freqs <= 10500.0)
    hf_power = p_raw[hf_mask]
    hf_rms = np.sqrt(np.mean(hf_power, axis=0) + 1e-14)
    hf_ref = max(float(np.percentile(hf_rms, 97.0)), 1e-7)
    hf_db = 20.0 * np.log10(hf_rms / hf_ref + 1e-7)

    interior_voiced = ndimage.binary_erosion(voiced_mask, structure=np.ones(3, dtype=bool))
    uv_allow = 1.0 - np.convolve(interior_voiced.astype(np.float64), kern, mode="same")
    uv_raw = np.clip((hf_db + 25.0) / 22.0, 0.0, 1.0) * np.clip(uv_allow, 0.0, 1.0)
    uv_smooth = ndimage.gaussian_filter1d(uv_raw, sigma=2.6)
    uv_smooth[uv_smooth < 0.03] = 0.0

    # Smooth upper-band (fc >= 1700 Hz) unvoiced spectral weights so /k/, /t/, /s/, /f/ articulate distinctly
    uv_band_db = raw_band_db.copy()
    if n_frames > 14:
        sos_uv = signal.butter(
            2, min(28.0, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos"
        )
        uv_band_db = signal.sosfiltfilt(sos_uv, uv_band_db, axis=1)
    uv_pk = (
        np.max(uv_band_db[centres >= 1700.0], axis=0, keepdims=True)
        if np.any(centres >= 1700.0)
        else np.max(uv_band_db, axis=0, keepdims=True)
    )
    uv_rel_lin = 10.0 ** (np.clip(uv_band_db - uv_pk, -30.0, 0.0) / 20.0)
    uv_hi_mask = np.clip((centres - 1650.0) / 1400.0, 0.0, 1.0)[:, None]
    # Gentle de-ess tilt above 5.5 kHz so sibilants stay silky
    uv_deess = (1.0 / np.sqrt(1.0 + (centres / 6200.0) ** 3))[:, None]
    unvoiced_bands_lin = uv_rel_lin * uv_hi_mask * uv_deess * uv_smooth[None, :]

    return PhoneticTrajectories(
        src_offset_s=src_offset_s,
        times_s=t_src,
        band_centres_hz=centres,
        voiced_bands_db=voiced_bands_db,
        voiced_gate=voiced_gate,
        unvoiced_env=uv_smooth,
        unvoiced_bands_lin=unvoiced_bands_lin,
        voiced_nuclei_s=nuclei_s,
    )


def regularize_aligned_words(
    words: Sequence[Mapping[str, object]],
    span_start: float,
    span_end: float,
    *,
    min_word_s: float = 0.085,
    active_notes: Sequence[Mapping[str, object]] | None = None,
    function_words: frozenset[str] = DEFAULT_FUNCTION_WORDS,
) -> list[tuple[float, float]]:
    """Repair collapsed (<40 ms) forced-aligner words and rebalance skewed function-word pairs."""
    n = len(words)
    if n == 0:
        return []
    total_dur = max(0.05, span_end - span_start)
    raw: list[list[float]] = []
    for w in words:
        s = float(np.clip(float(w["start_s"]) - span_start, 0.0, total_dur))
        e = float(np.clip(float(w["end_s"]) - span_start, s, total_dur))
        w_txt = str(w.get("word", "a")).strip(".,!?\"'")
        raw.append([s, e, float(max(1, len(w_txt)))])

    if active_notes is not None:
        for i in range(n):
            next_s = raw[i + 1][0] if (i + 1 < n) else total_dur
            gap = next_s - raw[i][1]
            if gap > 0.10:
                collapsed_ahead = 0
                j = i + 1
                while j < n and (raw[j][1] - raw[j][0]) < min_word_s:
                    collapsed_ahead += 1
                    j += 1
                reserve = collapsed_ahead * (min_word_s * 1.25) + 0.02
                abs_e = span_start + raw[i][1]
                abs_lim = span_start + max(raw[i][1], next_s - reserve)
                bridging = [
                    float(nt["end"]) - span_start
                    for nt in active_notes
                    if float(nt["start"]) <= abs_lim and float(nt["end"]) > abs_e + 0.05
                ]
                if bridging:
                    raw[i][1] = float(
                        np.clip(min(max(bridging), next_s - reserve), raw[i][1], total_dur)
                    )

    eff_min = min(min_word_s, 0.72 * total_dur / n)
    spans = [[r[0], r[1]] for r in raw]
    for i in range(n):
        if i > 0 and spans[i][0] < spans[i - 1][1]:
            mid = 0.5 * (spans[i][0] + spans[i - 1][1])
            spans[i - 1][1] = mid
            spans[i][0] = mid
        need = eff_min - (spans[i][1] - spans[i][0])
        if need > 1e-4:
            right_lim = spans[i + 1][0] if (i + 1 < n) else total_dur
            take_r = min(need, max(0.0, right_lim - spans[i][1]))
            spans[i][1] += take_r
            rem = need - take_r
            if rem > 1e-4:
                left_lim = (spans[i - 1][0] + eff_min) if (i > 0) else 0.0
                take_l = min(rem, max(0.0, spans[i][0] - left_lim))
                spans[i][0] -= take_l
                if i > 0 and spans[i - 1][1] > spans[i][0]:
                    spans[i - 1][1] = spans[i][0]

    for i in range(n - 1, -1, -1):
        if spans[i][1] - spans[i][0] < eff_min * 0.85:
            k0 = max(0, i - 2)
            k1 = min(n - 1, i + 1)
            w_start = spans[k0][0]
            w_end = spans[k1][1]
            if w_end - w_start < (k1 - k0 + 1) * eff_min:
                w_start = max(
                    0.0 if k0 == 0 else spans[k0 - 1][0] + eff_min,
                    w_end - (k1 - k0 + 1) * eff_min,
                )
                if k0 > 0:
                    spans[k0 - 1][1] = min(spans[k0 - 1][1], w_start)
            weights = np.array([raw[k][2] + 1.5 for k in range(k0, k1 + 1)], dtype=np.float64)
            weights /= np.sum(weights)
            cur = w_start
            for idx_k, k in enumerate(range(k0, k1 + 1)):
                nxt = w_end if idx_k == (k1 - k0) else cur + (w_end - w_start) * weights[idx_k]
                spans[k] = [cur, nxt]
                cur = nxt

    if active_notes is not None and n >= 2:
        for i in range(n - 1):
            w1 = str(words[i].get("word", "")).strip(".,!?\"'").lower()
            w2 = str(words[i + 1].get("word", "")).strip(".,!?\"'").lower()
            d1 = spans[i][1] - spans[i][0]
            d2 = spans[i + 1][1] - spans[i + 1][0]
            if (
                w1 in function_words
                and w2 in function_words
                and abs(spans[i + 1][0] - spans[i][1]) < 0.04
            ):
                if max(d1, d2) > 2.1 * max(min(d1, d2), 1e-3) and (d1 + d2) > 0.22:
                    tot = spans[i + 1][1] - spans[i][0]
                    r1 = (len(w1) + 1.5) / (len(w1) + len(w2) + 3.0)
                    mid = spans[i][0] + tot * r1
                    spans[i][1] = mid
                    spans[i + 1][0] = mid

    return [(float(s), float(max(s + 0.025, e))) for s, e in spans]


def _word_voiced_bounds(
    ts0: float,
    te0: float,
    nuclei_s: Sequence[tuple[float, float]],
) -> tuple[float, float]:
    """Find the exact acoustic voiced core [v0, v1] inside a spoken word [ts0, te0]."""
    overlapping = [
        (max(ts0, nv0), min(te0, nv1))
        for nv0, nv1 in nuclei_s
        if nv1 > ts0 + 0.008 and nv0 < te0 - 0.008
    ]
    if not overlapping:
        s_len = te0 - ts0
        c_on = min(0.055, 0.25 * s_len)
        c_off = min(0.065, 0.25 * s_len)
        return ts0 + c_on, max(ts0 + c_on + 0.020, te0 - c_off)
    v0 = overlapping[0][0]
    v1 = overlapping[-1][1]
    if v1 - v0 < 0.020:
        mid = 0.5 * (v0 + v1)
        v0 = max(ts0, mid - 0.012)
        v1 = min(te0, mid + 0.012)
    return v0, v1


def warp_phonetic_trajectories(
    traj: PhoneticTrajectories,
    tts_words: Sequence[Mapping[str, object]],
    ref_words: Sequence[Mapping[str, object]],
    active_notes: Sequence[Mapping[str, object]],
    p_start: float,
    p_end: float,
    target_times_rel: np.ndarray,
) -> dict[str, np.ndarray]:
    """Warp coarticulated trajectories using exact measured consonant/vowel-nucleus bounds."""
    t_src = traj.times_s
    src_dur = float(t_src[-1])
    src_off = traj.src_offset_s
    target_dur = float(target_times_rel[-1])

    tw_shifted = [
        {
            "word": w.get("word", ""),
            "start_s": float(w["start_s"]) - src_off,
            "end_s": float(w["end_s"]) - src_off,
        }
        for w in tts_words
    ]
    t_spans = regularize_aligned_words(tw_shifted, 0.0, src_dur, min_word_s=0.065, active_notes=None)
    r_spans = regularize_aligned_words(
        ref_words, p_start, p_end, min_word_s=0.090, active_notes=active_notes
    )

    src_knots = [0.0]
    tgt_knots = [0.0]
    if len(t_spans) == len(r_spans) and len(t_spans) >= 1:
        for (ts0, te0), (rs0, re0) in zip(t_spans, r_spans):
            s_len = te0 - ts0
            r_len = re0 - rs0
            src_knots.append(ts0)
            tgt_knots.append(rs0)

            # Use actual measured HNR vowel nucleus [tv0, tv1] inside [ts0, te0]!
            tv0, tv1 = _word_voiced_bounds(ts0, te0, traj.voiced_nuclei_s)
            c_on = max(0.0, tv0 - ts0)
            c_off = max(0.0, te0 - tv1)

            if r_len > s_len * 1.15 and (tv1 - tv0) >= 0.025:
                # Lock true measured unvoiced onset & coda at 1:1 natural duration (clamped safely to r_len)
                eff_on = min(c_on, 0.130, 0.35 * r_len)
                eff_off = min(c_off, 0.110, 0.32 * r_len)
                if eff_on > 0.012:
                    src_knots.append(ts0 + eff_on)
                    tgt_knots.append(rs0 + eff_on)
                if eff_off > 0.012 and (te0 - eff_off) > (ts0 + eff_on + 0.022):
                    src_knots.append(te0 - eff_off)
                    tgt_knots.append(re0 - eff_off)

            src_knots.append(te0)
            tgt_knots.append(re0)

    src_knots.append(src_dur)
    tgt_knots.append(target_dur)

    sk = np.maximum.accumulate(np.clip(src_knots, 0.0, src_dur))
    tk = np.maximum.accumulate(np.clip(tgt_knots, 0.0, target_dur))
    uniq_t = [float(tk[0])]
    uniq_s = [float(sk[0])]
    for tv, sv in zip(tk[1:], sk[1:]):
        if tv - uniq_t[-1] >= 0.012 and sv >= uniq_s[-1] + 0.002:
            uniq_t.append(float(tv))
            uniq_s.append(float(sv))
    if uniq_t[-1] < target_dur:
        uniq_t.append(target_dur)
        uniq_s.append(src_dur)

    u_time = np.clip(interpolate.PchipInterpolator(uniq_t, uniq_s)(target_times_rel), 0.0, src_dur)

    n_bands = len(traj.band_centres_hz)
    warped_lin = np.empty((n_bands, len(target_times_rel)), dtype=np.float64)
    warped_uv_bands = np.empty((n_bands, len(target_times_rel)), dtype=np.float64)
    for b in range(n_bands):
        db_b = np.interp(u_time, t_src, traj.voiced_bands_db[b])
        warped_lin[b] = 10.0 ** (db_b / 20.0)
        warped_uv_bands[b] = np.interp(u_time, t_src, traj.unvoiced_bands_lin[b])

    warped_gate = np.interp(u_time, t_src, traj.voiced_gate)
    warped_uv = np.interp(u_time, t_src, traj.unvoiced_env)

    # De-ess prolonged (>75 ms) word-final fricative tails cleanly
    dt_step = target_times_rel[1] - target_times_rel[0] if len(target_times_rel) > 1 else 0.0025
    run_s = 0.0
    uv_taper = np.ones_like(warped_uv)
    for k in range(len(warped_uv)):
        if warped_uv[k] > 0.16:
            run_s += dt_step
            if run_s > 0.075:
                uv_taper[k] = float(np.exp(-(run_s - 0.075) / 0.042))
        else:
            run_s = 0.0
    warped_uv *= uv_taper
    warped_uv_bands *= uv_taper[None, :]

    # Smooth musical phrase entry & release taper
    rel_from_end = target_dur - target_times_rel
    end_taper = np.clip(rel_from_end / 0.170, 0.0, 1.0) ** 0.78
    start_taper = np.clip(target_times_rel / 0.016, 0.0, 1.0)
    env_arch = start_taper * end_taper
    warped_gate *= env_arch
    warped_uv *= env_arch
    warped_uv_bands *= env_arch[None, :]

    hi_weight = np.linspace(0.0, 1.0, n_bands)[:, None]
    release_darken = (
        1.0 - 0.50 * hi_weight * (1.0 - np.clip(rel_from_end / 0.180, 0.0, 1.0))[None, :]
    )
    warped_lin *= warped_gate[None, :] * release_darken

    return {
        "voiced_bands_lin": warped_lin,
        "voiced_gate": warped_gate,
        "unvoiced_env": warped_uv,
        "unvoiced_bands_lin": warped_uv_bands,
    }


def build_vowel_locked_pitch_hz(
    t_ctrl: np.ndarray,
    voiced_gate: np.ndarray,
    purified_notes: Sequence[Mapping[str, object]],
    p_start: float,
    p_end: float,
    *,
    legato_glide_s: float = 0.046,
    vibrato_depth_st: float = 0.09,
    vibrato_rate_hz: float = 5.3,
) -> np.ndarray:
    """Build C1-smooth pitch curve that pre-positions pitch during unvoiced consonant gaps.

    When a note transition occurs inside an unvoiced consonant or breath gap (voiced_gate < 0.15),
    pitch switches cleanly inside the silent gap so the oscillator is 100% stable before phonation
    begins. True legato slurs inside a continuous voiced vowel use smooth cosine portamento.
    """
    p_notes = [n for n in purified_notes if float(n["end"]) > p_start and float(n["start"]) < p_end]
    if not p_notes:
        return np.full_like(t_ctrl, 220.0, dtype=np.float64)

    first_pitch = float(p_notes[0]["pitch"])
    midi = np.full_like(t_ctrl, first_pitch, dtype=np.float64)
    vib_env = np.zeros_like(t_ctrl, dtype=np.float64)

    for idx, n in enumerate(p_notes):
        ns, ne, pitch = float(n["start"]), float(n["end"]), float(n["pitch"])
        if idx == 0:
            midi[t_ctrl < ne] = pitch
        else:
            prev_p = float(p_notes[idx - 1]["pitch"])
            if abs(pitch - prev_p) > 1e-3:
                # Check if voice is unvoiced/silent near note onset ns; if so, switch inside the silent minimum!
                win_m = (t_ctrl >= ns - 0.075) & (t_ctrl <= ns + 0.045)
                if np.any(win_m):
                    w_indices = np.flatnonzero(win_m)
                    min_idx = w_indices[int(np.argmin(voiced_gate[w_indices]))]
                    if voiced_gate[min_idx] < 0.12:
                        # Switch over a tight 14ms cosine inside the silent/unvoiced consonant gap!
                        sw_t = float(t_ctrl[min_idx])
                        half = 0.007
                        midi[t_ctrl >= sw_t + half] = pitch
                        m_gl = (t_ctrl >= sw_t - half) & (t_ctrl < sw_t + half)
                        if np.any(m_gl):
                            prog = (t_ctrl[m_gl] - (sw_t - half)) / (2.0 * half)
                            midi[m_gl] = prev_p + (pitch - prev_p) * (
                                0.5 - 0.5 * np.cos(np.pi * np.clip(prog, 0.0, 1.0))
                            )
                    else:
                        # Genuine voiced legato melisma: smooth cosine portamento
                        g_half = 0.5 * legato_glide_s
                        midi[t_ctrl >= ns + g_half] = pitch
                        m_gl = (t_ctrl >= ns - g_half) & (t_ctrl < ns + g_half)
                        if np.any(m_gl):
                            prog = (t_ctrl[m_gl] - (ns - g_half)) / max(legato_glide_s, 1e-4)
                            midi[m_gl] = prev_p + (pitch - prev_p) * (
                                0.5 - 0.5 * np.cos(np.pi * np.clip(prog, 0.0, 1.0))
                            )
                else:
                    midi[t_ctrl >= ns] = pitch

        if (ne - ns) > 0.28:
            m_v = (t_ctrl >= ns + 0.22) & (t_ctrl <= ne)
            if np.any(m_v):
                rise = np.clip((t_ctrl[m_v] - (ns + 0.22)) / 0.18, 0.0, 1.0)
                fall = np.clip((ne - t_ctrl[m_v]) / 0.09, 0.0, 1.0)
                vib_env[m_v] = np.maximum(
                    vib_env[m_v], rise * fall * np.clip(voiced_gate[m_v], 0.0, 1.0)
                )

    midi += vibrato_depth_st * vib_env * np.sin(2.0 * np.pi * vibrato_rate_hz * (t_ctrl - p_start))
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))
