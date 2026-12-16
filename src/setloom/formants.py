# SPDX-License-Identifier: AGPL-3.0-only
"""Phonetic consonant/vowel state segmentation and coarticulated formant trajectories.

Separates dry studio speech modulators into hysteresis-stabilized voiced syllable
nuclei and unvoiced consonant intervals, extracts ripple-free cepstral True-Envelope
vocal-tract shapes coarticulated smoothly across consonant gaps, and warps trajectories
onto musical timelines with 1:1 consonant onset/coda anchoring.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np
from scipy import interpolate, ndimage, signal

DEFAULT_VOCODER_SR = 44_100
DEFAULT_FUNCTION_WORDS = frozenset(
    {"the", "a", "an", "to", "in", "of", "and", "at", "it", "on", "for"}
)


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


def speech_active_bounds(
    wav: np.ndarray,
    sr: int,
    *,
    rel_db: float = -38.0,
    abs_floor_db: float = -50.0,
    pre_pad_s: float = 0.045,
    post_pad_s: float = 0.050,
) -> tuple[int, int]:
    """Locate active speech sample bounds while preserving initial plosives and final releases."""
    mono = wav.mean(axis=1) if wav.ndim > 1 else wav
    hop = max(1, round(0.005 * sr))
    n_frames = len(mono) // hop
    if n_frames == 0:
        return 0, len(mono)
    rms = np.sqrt(np.mean(mono[: n_frames * hop].reshape(n_frames, hop) ** 2, axis=1)) + 1e-12
    peak = float(np.percentile(rms, 96.0))
    rel = 20.0 * np.log10(rms / max(peak, 1e-9))
    abs_db = 20.0 * np.log10(rms)
    active = np.flatnonzero((rel > rel_db) & (abs_db > abs_floor_db))
    if active.size == 0:
        return 0, len(mono)
    start = max(0, int(active[0] * hop) - round(pre_pad_s * sr))
    stop = min(len(mono), int((active[-1] + 1) * hop) + round(post_pad_s * sr))
    return start, stop


def _normalized_autocorr_periodicity(
    x: np.ndarray,
    sr: int,
    hop: int,
    n_frames: int,
    *,
    f0_min_hz: float = 95.0,
    f0_max_hz: float = 420.0,
) -> np.ndarray:
    """Compute amplitude-invariant pitch periodicity R_max in [0, 1] per frame (vectorized batch FFT)."""
    if n_frames <= 0:
        return np.zeros(0, dtype=np.float64)
    sos_bp = signal.butter(2, [95.0, 3200.0], btype="bandpass", fs=sr, output="sos")
    x_v = np.ascontiguousarray(signal.sosfiltfilt(sos_bp, x), dtype=np.float64)

    win_len = round(0.024 * sr)  # 24 ms (>2.2 periods at 95 Hz)
    n_fft = 1 << int(np.ceil(np.log2(2 * win_len)))
    lag_min = max(1, int(np.floor(sr / f0_max_hz)))
    lag_max = min(win_len - 8, int(np.ceil(sr / f0_min_hz)))
    lags = np.arange(lag_min, lag_max + 1)

    pad = win_len // 2
    req_len = (n_frames - 1) * hop + win_len
    right_pad = max(win_len, req_len - (len(x_v) + pad))
    x_pad = np.pad(x_v, (pad, right_pad), mode="constant")

    # Strided zero-copy view of all `(n_frames, win_len)` windows, evaluated in <=2048-frame chunks (<30 MB)
    all_windows = np.lib.stride_tricks.as_strided(
        x_pad,
        shape=(n_frames, win_len),
        strides=(x_pad.strides[0] * hop, x_pad.strides[0]),
    )
    r_max = np.zeros(n_frames, dtype=np.float64)
    batch = 2048

    for f0 in range(0, n_frames, batch):
        f1 = min(n_frames, f0 + batch)
        frames = all_windows[f0:f1] - np.mean(all_windows[f0:f1], axis=1, keepdims=True)
        sq = frames * frames
        energy = np.sum(sq, axis=1)
        valid = energy >= 1e-11
        if not np.any(valid):
            continue
        fv = frames[valid]
        sq_v = sq[valid]
        en_v = energy[valid]

        spec = np.fft.rfft(fv, n=n_fft, axis=1)
        acf = np.fft.irfft(spec * np.conj(spec), n=n_fft, axis=1)[:, lag_min : lag_max + 1]

        csum = np.concatenate([np.zeros((len(fv), 1), dtype=np.float64), np.cumsum(sq_v, axis=1)], axis=1)
        e_left = csum[:, win_len - lags]
        e_right = en_v[:, None] - csum[:, lags]
        denom = np.sqrt(np.maximum(e_left * e_right, 1e-16))
        r_max[f0:f1][valid] = np.clip(np.max(acf / denom, axis=1), 0.0, 1.0)

    return r_max


def _hysteresis_voiced_mask(
    r_max: np.ndarray,
    voiced_db: np.ndarray,
    hop_s: float,
    *,
    r_on: float = 0.55,
    r_off: float = 0.34,
    db_on: float = -28.0,
    db_off: float = -35.0,
    min_gap_s: float = 0.022,
    min_voiced_s: float = 0.030,
) -> np.ndarray:
    """Run Schmitt-trigger hysteresis + morphological hold to eliminate VOT chatter."""
    n = len(r_max)
    raw = np.zeros(n, dtype=bool)
    state = False
    for i in range(n):
        if not state:
            if r_max[i] >= r_on and voiced_db[i] >= db_on:
                state = True
        else:
            if r_max[i] < r_off or voiced_db[i] < db_off:
                state = False
        raw[i] = state

    # Bridge micro-glottal dropouts (<22 ms) inside continuous vowels
    gap_frames = max(1, round(min_gap_s / hop_s))
    closed = ndimage.binary_closing(raw, structure=np.ones(gap_frames, dtype=bool))
    # Remove spurious micro-blips (<30 ms), then restore 7.5 ms soft voice-onset/offset edges on confirmed nuclei
    min_frames = max(1, round(min_voiced_s / hop_s))
    clean = ndimage.binary_opening(closed, structure=np.ones(min_frames, dtype=bool))
    if not np.any(clean) and np.any(raw):
        return closed
    return ndimage.binary_dilation(clean, structure=np.ones(7, dtype=bool)) & (voiced_db >= db_off - 3.0)


def _mask_to_spans(mask: np.ndarray, t_src: np.ndarray) -> tuple[tuple[float, float], ...]:
    if mask.size == 0 or not np.any(mask):
        return ()
    padded = np.concatenate([[False], mask, [False]])
    starts = np.flatnonzero(padded[1:] & ~padded[:-1])
    ends = np.flatnonzero(~padded[1:] & padded[:-1]) - 1
    return tuple((float(t_src[s]), float(t_src[e])) for s, e in zip(starts, ends))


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

    r_max = _normalized_autocorr_periodicity(x, target_sr, hop, n_frames)
    voiced_mask = _hysteresis_voiced_mask(r_max, voiced_db, hop_s)
    nuclei_s = _mask_to_spans(voiced_mask, t_src)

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
        sos_f = signal.butter(3, min(formant_lowpass_hz, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos")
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
        zone_weight = np.exp(-0.5 * ((np.log2(np.maximum(centres, 100.0) / 2150.0)) / 0.95) ** 2)[:, None]
        balanced_db = leveled_db + f2_lift_db * zone_weight
    else:
        balanced_db = leveled_db

    frame_med = ndimage.gaussian_filter1d(np.percentile(balanced_db, 68.0, axis=0), sigma=8.0)[None, :]
    sculpted_db = frame_med + np.clip((balanced_db - frame_med) * 1.44, -38.0, 8.2)

    # Light 28 Hz final polish removes clip corners while keeping crisp vowel openings
    if n_frames > 18:
        sos_pol = signal.butter(2, min(28.0, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos")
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
        sos_syl = signal.butter(2, min(20.0, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos")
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
        sos_uv = signal.butter(2, min(28.0, 0.4 * frame_fs), btype="lowpass", fs=frame_fs, output="sos")
        uv_band_db = signal.sosfiltfilt(sos_uv, uv_band_db, axis=1)
    uv_pk = np.max(uv_band_db[centres >= 1700.0], axis=0, keepdims=True) if np.any(centres >= 1700.0) else np.max(uv_band_db, axis=0, keepdims=True)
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
                    raw[i][1] = float(np.clip(min(max(bridging), next_s - reserve), raw[i][1], total_dur))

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
            if w1 in function_words and w2 in function_words and abs(spans[i + 1][0] - spans[i][1]) < 0.04:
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
    r_spans = regularize_aligned_words(ref_words, p_start, p_end, min_word_s=0.090, active_notes=active_notes)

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
    release_darken = 1.0 - 0.50 * hi_weight * (1.0 - np.clip(rel_from_end / 0.180, 0.0, 1.0))[None, :]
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
                            midi[m_gl] = prev_p + (pitch - prev_p) * (0.5 - 0.5 * np.cos(np.pi * np.clip(prog, 0.0, 1.0)))
                    else:
                        # Genuine voiced legato melisma: smooth cosine portamento
                        g_half = 0.5 * legato_glide_s
                        midi[t_ctrl >= ns + g_half] = pitch
                        m_gl = (t_ctrl >= ns - g_half) & (t_ctrl < ns + g_half)
                        if np.any(m_gl):
                            prog = (t_ctrl[m_gl] - (ns - g_half)) / max(legato_glide_s, 1e-4)
                            midi[m_gl] = prev_p + (pitch - prev_p) * (0.5 - 0.5 * np.cos(np.pi * np.clip(prog, 0.0, 1.0)))
                else:
                    midi[t_ctrl >= ns] = pitch

        if (ne - ns) > 0.28:
            m_v = (t_ctrl >= ns + 0.22) & (t_ctrl <= ne)
            if np.any(m_v):
                rise = np.clip((t_ctrl[m_v] - (ns + 0.22)) / 0.18, 0.0, 1.0)
                fall = np.clip((ne - t_ctrl[m_v]) / 0.09, 0.0, 1.0)
                vib_env[m_v] = np.maximum(vib_env[m_v], rise * fall * np.clip(voiced_gate[m_v], 0.0, 1.0))

    midi += vibrato_depth_st * vib_env * np.sin(2.0 * np.pi * vibrato_rate_hz * (t_ctrl - p_start))
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


@dataclass(frozen=True)
class VowelStretchability:
    """Frame-rate open-vowel stretchability and stop-closure silence masks on the full timeline."""

    times_s: np.ndarray
    voiced_gate: np.ndarray
    vowel_weight: np.ndarray
    dead_gap: np.ndarray


@dataclass(frozen=True)
class VocalAuditFlag:
    """Single deterministic vocal-performance anomaly flagged prior to human audition."""

    kind: str
    start_s: float
    end_s: float
    value: float
    detail: str


def open_vowel_stretchability(
    wav: np.ndarray,
    sr: int,
    *,
    hop_s: float = 0.005,
    times_s: np.ndarray | None = None,
    voiced_mask: np.ndarray | None = None,
    closed_vowel_floor: float = 0.22,
) -> VowelStretchability:
    """Separate stretchable steady open-vowel nuclei from sonorants, glides and fricatives.

    Evaluates a 4-factor acoustic model on the untrimmed ``[0, len(wav) / sr]`` timeline
    using a single vectorized STFT pass (pure NumPy/SciPy, safe down to ``sr >= 8000``):
      1. Harmonicity & frication rejection (rejects ``/s, sh, f, z, v, th/``)
      2. Local oral formant core energy vs ``+-400 ms`` 85th percentile
      3. Within-syllable oral-to-murmur openness (rejects ``/m, n, ng, w, l/`` while
         retaining ``closed_vowel_floor`` so isolated ``/u/`` words stretch smoothly)
      4. Formant stability via inverse 16-band log spectral flux (rejects ``/r, j, w/`` glides)
    """
    if sr < 8_000:
        raise ValueError(f"sample rate must be >= 8000 Hz, got {sr}")
    if not np.isfinite(hop_s) or hop_s <= 0.0:
        raise ValueError(f"hop_s must be positive and finite, got {hop_s}")
    arr = np.asarray(wav, dtype=np.float64)
    if arr.size == 0 or not np.all(np.isfinite(arr)):
        raise ValueError("wav must be non-empty and finite")
    mono = arr.mean(axis=1) if arr.ndim > 1 else arr
    if mono.ndim != 1:
        raise ValueError("Expected 1D mono or 2D (frames, channels) audio")

    hop = max(1, round(hop_s * sr))
    dt = hop / sr
    n_win = max(64, round(0.016 * sr))
    n_fft = 1 << int(np.ceil(np.log2(max(n_win, round(0.046 * sr)))))

    x_stft = mono if len(mono) >= n_win else np.pad(mono, (0, n_win - len(mono)))
    freqs, t_stft, z_raw = signal.stft(
        x_stft,
        fs=sr,
        window=signal.windows.hann(n_win, sym=False),
        nperseg=n_win,
        noverlap=n_win - hop,
        nfft=n_fft,
    )
    p_raw = np.abs(z_raw) ** 2
    n_frames = len(t_stft)

    if float(np.max(np.abs(mono))) < 1e-8:
        out_t = np.asarray(times_s, dtype=np.float64) if times_s is not None else t_stft
        zeros = np.zeros_like(out_t, dtype=np.float64)
        ones = np.ones_like(out_t, dtype=np.float64)
        return VowelStretchability(out_t, zeros, zeros, ones)

    nyq = 0.475 * sr

    def _band_rms(lo_hz: float, hi_hz: float) -> np.ndarray:
        hi_c = min(hi_hz, nyq)
        lo_c = min(lo_hz, hi_c * 0.85)
        m = (freqs >= lo_c) & (freqs <= hi_c)
        if not np.any(m):
            idx = int(np.argmin(np.abs(freqs - 0.5 * (lo_c + hi_c))))
            return np.sqrt(p_raw[idx] + 1e-14)
        return np.sqrt(np.mean(p_raw[m], axis=0) + 1e-14)

    e_full = _band_rms(80.0, min(9500.0, nyq))
    e_lo = _band_rms(90.0, 310.0)
    e_oral = _band_rms(340.0, 2600.0)
    e_oral_hi = _band_rms(420.0, 2800.0)
    e_lowmid = _band_rms(250.0, 2800.0)
    fric_hi = min(9500.0, nyq)
    fric_lo = min(3400.0, 0.72 * fric_hi)
    e_fric = _band_rms(fric_lo, fric_hi)

    if voiced_mask is None:
        voiced_rms = _band_rms(130.0, min(2800.0, nyq))
        v_ref = max(float(np.percentile(voiced_rms, 95.0)), 1e-7)
        voiced_db = 20.0 * np.log10(voiced_rms / v_ref + 1e-7)
        r_max = _normalized_autocorr_periodicity(x_stft, sr, hop, n_frames)
        v_bool = _hysteresis_voiced_mask(r_max, voiced_db, dt)
        k_len = max(3, round(0.012 / dt) | 1)
        kern = signal.windows.hann(k_len + 2)[1:-1]
        kern /= np.sum(kern)
        v_gate = np.clip(np.convolve(v_bool.astype(np.float64), kern, mode="same"), 0.0, 1.0)
    else:
        vm = np.asarray(voiced_mask, dtype=np.float64)
        if times_s is not None and len(vm) == len(times_s):
            v_gate = np.clip(np.interp(t_stft, np.asarray(times_s, dtype=np.float64), vm), 0.0, 1.0)
        elif len(vm) == n_frames:
            v_gate = np.clip(vm, 0.0, 1.0)
        else:
            vm_t = np.linspace(0.0, t_stft[-1], len(vm))
            v_gate = np.clip(np.interp(t_stft, vm_t, vm), 0.0, 1.0)

    # 1. Harmonicity & frication rejection
    fric_ratio_db = 20.0 * np.log10((e_fric + 1e-7) / (e_lowmid + 1e-7))
    s_harm = np.clip((v_gate - 0.82) / 0.16, 0.0, 1.0) * np.clip((-4.0 - fric_ratio_db) / 8.0, 0.0, 1.0)

    # 2. Local syllable oral formant core energy vs +-400 ms local 85th percentile
    win_loc = max(9, round(0.80 / dt))
    e_loc85 = ndimage.percentile_filter(e_oral, percentile=85, size=win_loc)
    s_oral = np.clip(e_oral / (0.52 * e_loc85 + 1e-5), 0.0, 1.0) ** 1.15

    # 3. Within-syllable oral-to-murmur openness (rejects /m, n, ng, w, l/, keeps closed /u/ floor)
    r_oral_low = 20.0 * np.log10((e_oral_hi + 1e-7) / (e_lo + 1e-7))
    syl_peak = ndimage.maximum_filter1d(r_oral_low, size=max(7, round(0.18 / dt)))
    delta_r = r_oral_low - syl_peak
    s_open = np.clip((delta_r + 9.0) / 6.0, float(closed_vowel_floor), 1.0)

    # 4. Formant stability via inverse 16-band log spectral flux (200..flux_hi Hz)
    flux_hi = min(3400.0, nyq)
    edges = np.geomspace(200.0, flux_hi, 17)
    log_bands = np.empty((16, n_frames), dtype=np.float64)
    for bi in range(16):
        b_env = _band_rms(float(edges[bi]), float(edges[bi + 1]))
        log_bands[bi] = ndimage.gaussian_filter1d(20.0 * np.log10(b_env + 1e-6), 1.6)
    flux = np.sqrt(np.mean(np.gradient(log_bands, dt, axis=1) ** 2, axis=0))
    s_steady = np.clip((135.0 - flux) / 85.0, 0.03, 1.0)

    w_vowel = np.clip(ndimage.gaussian_filter1d(s_harm * s_oral * s_open * s_steady, 1.2), 0.0, 1.0)

    # Dead stop-closure silence mask
    e_p85 = ndimage.percentile_filter(e_full, percentile=85, size=max(15, round(1.20 / dt)))
    rel_db = 20.0 * np.log10((e_full + 1e-7) / (e_p85 + 1e-6))
    dead_gap = np.clip((-28.0 - rel_db) / 10.0, 0.0, 1.0) * (1.0 - np.clip(v_gate / 0.5, 0.0, 1.0))

    if times_s is not None:
        out_t = np.asarray(times_s, dtype=np.float64)
        return VowelStretchability(
            times_s=out_t,
            voiced_gate=np.clip(np.interp(out_t, t_stft, v_gate), 0.0, 1.0),
            vowel_weight=np.clip(np.interp(out_t, t_stft, w_vowel), 0.0, 1.0),
            dead_gap=np.clip(np.interp(out_t, t_stft, dead_gap), 0.0, 1.0),
        )
    return VowelStretchability(
        times_s=t_stft.astype(np.float64),
        voiced_gate=v_gate.astype(np.float64),
        vowel_weight=w_vowel.astype(np.float64),
        dead_gap=dead_gap.astype(np.float64),
    )


def warp_open_vowels(
    target_times_s: np.ndarray,
    anchors: Sequence[tuple[float, float]],
    stretchability: VowelStretchability,
    *,
    min_vowel_duration_scale: float = 0.48,
    max_stretch_concentration: float = 3.2,
    strict_stretch_cap: bool = False,
    weight_floor: float = 0.065,
) -> np.ndarray:
    """Solve a monotonic source-time map that stretches open vowel nuclei and shrinks dead gaps.

    Parameters
    ----------
    target_times_s : 1D array of target playback timestamps in seconds.
    anchors : Sequence of ``(target_s, source_s)`` pairs with strictly increasing ``target_s``
        and non-decreasing ``source_s``.
    stretchability : Output of :func:`open_vowel_stretchability`.
    min_vowel_duration_scale : Lower floor on ``dt_out / dt_src`` during compression
        (default ``0.48``, preventing open vowels from compressing faster than ``~2.08x``).
    max_stretch_concentration : Upper cap on local stretch factor ``dt_out / dt_src``.
        By default (``strict_stretch_cap=False``), blended with ``2.1 * r_bar`` for legacy
        long-sustain compatibility. Set ``strict_stretch_cap=True`` to enforce
        ``max_stretch_concentration`` via iterative water-filling whenever ``max_stretch_concentration``
        exceeds the segment's average stretch ``r_bar``.
    strict_stretch_cap : When ``True``, redistribute clipped stretch across surrounding frames
        so post-normalization ``dt_out / dt_src`` never exceeds ``max(r_bar, max_stretch_concentration)``.
    weight_floor : Additive regularizer on ``vowel_weight`` preventing single-frame slivers
        from absorbing an entire word's stretch.
    """
    anc = np.asarray(anchors, dtype=np.float64)
    if anc.ndim != 2 or anc.shape[0] < 2 or anc.shape[1] != 2:
        raise ValueError("anchors must be a sequence of at least 2 (target_s, source_s) pairs")
    if np.any(np.diff(anc[:, 0]) <= 0.0):
        raise ValueError("anchor target_s values must be strictly increasing")
    if np.any(np.diff(anc[:, 1]) < 0.0):
        raise ValueError("anchor source_s values must be non-decreasing")

    t_grid = stretchability.times_s
    w_vowel = stretchability.vowel_weight
    dead_gap = stretchability.dead_gap

    source_pts = [float(anc[0, 1])]
    dest_pts = [float(anc[0, 0])]
    for (a, u), (b, z) in zip(anc[:-1], anc[1:]):
        goal = float(b - a)
        startlen = float(z - u)
        if startlen <= 1e-7:
            dest_pts.append(float(b))
            source_pts.append(float(z))
            continue

        n_steps = max(8, int(startlen * 1000.0) + 1)
        grid = np.linspace(u, z, n_steps)
        mid = 0.5 * (grid[1:] + grid[:-1])
        w_v = np.interp(mid, t_grid, w_vowel)
        w_g = np.interp(mid, t_grid, dead_gap)
        corners = np.clip(np.minimum(mid - u, z - mid) / min(0.035, startlen * 0.18), 0.0, 1.0)
        v_wt = w_v * (0.35 + 0.65 * corners)
        r_bar = goal / startlen

        if r_bar >= 1.0:
            if float(np.mean(w_g)) > 0.05 and float(np.mean(v_wt)) > 0.04:
                base_speed = 1.0 - 0.65 * w_g
            else:
                base_speed = np.ones_like(v_wt)
            avail = r_bar - float(np.mean(base_speed))
            if avail > 0.0 and float(np.mean(v_wt)) > 0.02:
                if strict_stretch_cap:
                    if max_stretch_concentration <= r_bar:
                        speed = np.full_like(v_wt, r_bar)
                    else:
                        cap = float(max_stretch_concentration)
                        speed = np.minimum(base_speed, cap).copy()
                        weights = (v_wt + weight_floor) * np.clip(1.0 - 0.85 * w_g, 0.05, 1.0)
                        for _ in range(8):
                            rem_stretch = r_bar - float(np.mean(speed))
                            if rem_stretch <= 1e-7:
                                break
                            free = speed < cap - 1e-7
                            if not np.any(free):
                                break
                            w_free = weights * free
                            w_mean = float(np.mean(w_free))
                            if w_mean <= 1e-9:
                                speed = np.minimum(cap, speed + rem_stretch / float(np.mean(free)))
                            else:
                                speed = np.minimum(cap, speed + rem_stretch * (w_free / w_mean))
                else:
                    wt_norm = (v_wt + weight_floor) / (float(np.mean(v_wt)) + weight_floor)
                    cap = max(r_bar * 2.1, max_stretch_concentration)
                    speed = np.minimum(base_speed + avail * wt_norm, cap)
            else:
                speed = np.full_like(v_wt, r_bar)
        else:
            deficit = 1.0 - r_bar
            gap_cap = 0.82 * w_g
            gap_avail = float(np.mean(gap_cap))
            if gap_avail >= deficit and gap_avail > 1e-6:
                speed = 1.0 - gap_cap * (deficit / gap_avail)
            else:
                rem = deficit - gap_avail
                non_gap = np.clip(1.0 - w_g, 0.0, 1.0)
                base = 1.0 - gap_cap
                comp_wt = non_gap * (0.22 + 0.78 * v_wt)
                mean_cw = float(np.mean(comp_wt))
                if mean_cw > 1e-6:
                    comp_norm = comp_wt / mean_cw
                    # Enforce min_vowel_duration_scale only on speech so dead stop
                    # silences remain excised at (1 - 0.82 * w_g).
                    floor_arr = min_vowel_duration_scale * non_gap + base * (1.0 - non_gap)
                    speed = np.maximum(floor_arr, base - rem * comp_norm)
                else:
                    speed = np.full_like(v_wt, r_bar)

        length = np.cumsum(np.maximum(0.05, speed))
        dest_pts.extend(a + goal * length / length[-1])
        source_pts.extend(grid[1:])

    return np.interp(np.asarray(target_times_s, dtype=np.float64), dest_pts, source_pts)


def snap_pitch_to_articulation(
    times_s: np.ndarray,
    note_midi: np.ndarray,
    voiced_gate: np.ndarray,
    vowel_weight: np.ndarray,
    *,
    step_events: Sequence[tuple[float, float]] | None = None,
    bend_midi: np.ndarray | None = None,
    search_pre_s: float = 0.115,
    search_post_s: float = 0.055,
    unvoiced_glide_s: float = 0.012,
    sonorant_glide_s: float = 0.026,
    melisma_glide_s: float = 0.056,
    pre_leap_bend_scale: float = 0.15,
    post_leap_bend_scale: float = 0.15,
    unvoiced_settle_ratio: float = 0.0,
    unvoiced_settle_tau_s: float = 0.022,
    unvoiced_settle_cap_st: float = 0.45,
    voiced_arch_max_note_s: float = 0.0,
    dezipper_s: float = 0.008,
) -> np.ndarray:
    """Snap discrete MIDI pitch steps into unvoiced closures or sonorant dips.

    Prevents fixed-width Gaussian pitch smoothing from sweeping large intervals through the
    middle of open vowels when note steps land slightly after syllable onsets:
      - Unvoiced closure (``min(voiced_gate) < 0.25``): ``unvoiced_glide_s`` cosine ramp,
        with optional exponential vocal-fold settle tail (``unvoiced_settle_ratio``)
      - Voiced sonorant/flap dip (``min(vowel_weight) < 0.35``): ``sonorant_glide_s`` ramp
      - Genuine intra-vowel melisma: ``melisma_glide_s`` cosine portamento at ``t_step``
      - Optional continuous laryngeal arch (``voiced_arch_max_note_s > 0``) across short
        continuously voiced passing notes to eliminate flat staircase shelves
    """
    from setloom.audio import gaussian_smooth

    tt = np.asarray(times_s, dtype=np.float64)
    mel = np.asarray(note_midi, dtype=np.float64).copy()
    v_out = np.asarray(voiced_gate, dtype=np.float64)
    w_out = np.asarray(vowel_weight, dtype=np.float64)
    if not (len(tt) == len(mel) == len(v_out) == len(w_out)):
        raise ValueError("times_s, note_midi, voiced_gate and vowel_weight must have equal length")
    if len(tt) < 4:
        return mel + (np.asarray(bend_midi, dtype=np.float64) if bend_midi is not None else 0.0)

    bends = (
        np.zeros_like(mel)
        if bend_midi is None
        else np.asarray(bend_midi, dtype=np.float64).copy()
    )
    if len(bends) != len(tt):
        raise ValueError("bend_midi must match times_s length")

    if step_events is None:
        jumps = np.flatnonzero(np.abs(np.diff(mel)) >= 0.75)
        events = [(float(tt[idx + 1]), float(mel[idx + 1] - mel[idx])) for idx in jumps]
    else:
        events = sorted(
            [(float(t_s), float(dp)) for t_s, dp in step_events if abs(dp) >= 0.75],
            key=lambda item: item[0],
        )

    dt = float(np.median(np.diff(tt)))
    pivots: list[tuple[float, float, float, bool]] = []
    settle_specs: list[tuple[int, int, float, float, float]] = []

    for idx_e, (t_step, _dp) in enumerate(events):
        prev_mid = (
            0.5 * (events[idx_e - 1][0] + t_step) if idx_e > 0 else float(tt[0])
        )
        next_mid = (
            0.5 * (t_step + events[idx_e + 1][0]) if idx_e + 1 < len(events) else float(tt[-1])
        )
        s_lo = max(prev_mid, t_step - search_pre_s)
        s_hi = min(next_mid, t_step + search_post_s)
        i_lo = int(np.searchsorted(tt, s_lo))
        i_hi = int(np.searchsorted(tt, s_hi))
        if i_hi <= i_lo + 2:
            continue

        v_win = v_out[i_lo:i_hi]
        w_win = w_out[i_lo:i_hi]
        t_win = tt[i_lo:i_hi]
        dist_pen = 0.14 * np.abs(t_win - t_step) / 0.10

        is_unvoiced = False
        if float(np.min(v_win)) < 0.25:
            best = i_lo + int(np.argmin(v_win + dist_pen))
            t_piv = float(tt[best])
            glide_s = unvoiced_glide_s
            is_unvoiced = True
        elif float(np.min(w_win)) < 0.35:
            best = i_lo + int(np.argmin(w_win + dist_pen))
            t_piv = float(tt[best])
            glide_s = sonorant_glide_s
        else:
            t_piv = t_step
            glide_s = melisma_glide_s

        probe_dt = min(0.025, 0.4 * max(t_step - prev_mid, dt), 0.4 * max(next_mid - t_step, dt))
        i_bef = int(np.clip(np.searchsorted(tt, t_step - max(probe_dt, dt)), 0, len(tt) - 1))
        i_aft = int(np.clip(np.searchsorted(tt, t_step + max(probe_dt, dt)), 0, len(tt) - 1))
        p_bef = float(mel[i_bef])
        p_aft = float(mel[i_aft])
        if abs(p_aft - p_bef) < 0.5:
            continue

        t_r0 = max(prev_mid, min(t_piv, t_step) - glide_s)
        t_r1 = min(next_mid, max(t_piv, t_step) + glide_s)
        r0 = int(np.searchsorted(tt, t_r0))
        r1 = int(np.searchsorted(tt, t_r1))
        if r1 <= r0:
            continue
        u = np.clip((tt[r0:r1] - (t_piv - 0.5 * glide_s)) / max(glide_s, 1e-4), 0.0, 1.0)
        ramp = 0.5 - 0.5 * np.cos(np.pi * u)
        mel[r0:r1] = p_bef * (1.0 - ramp) + p_aft * ramp
        pivots.append((t_piv, p_bef, p_aft, is_unvoiced))

        if is_unvoiced and unvoiced_settle_ratio > 0.0 and abs(p_aft - p_bef) >= 0.75:
            offset_0 = float(
                np.clip(
                    -unvoiced_settle_ratio * (p_aft - p_bef),
                    -abs(unvoiced_settle_cap_st),
                    abs(unvoiced_settle_cap_st),
                )
            )
            settle_specs.append((r0, r1, t_piv, next_mid, offset_0))

        if abs(p_aft - p_bef) >= 2.8:
            b0 = int(np.searchsorted(tt, max(prev_mid, t_piv - 0.030)))
            b_piv = int(np.clip(np.searchsorted(tt, t_piv), b0, len(tt)))
            b1 = int(np.searchsorted(tt, min(next_mid, t_piv + 0.065)))
            bends[b0:b_piv] *= pre_leap_bend_scale
            bends[b_piv:b1] *= post_leap_bend_scale

    if settle_specs:
        tau = max(unvoiced_settle_tau_s, 1e-4)
        for r0, r1, t_piv, next_mid, offset_0 in settle_specs:
            search_hi = int(np.searchsorted(tt, min(next_mid, t_piv + 0.120)))
            i_start = int(np.clip(np.searchsorted(tt, t_piv), r0, len(tt) - 1))
            voiced_rel = np.flatnonzero(v_out[i_start : max(i_start + 1, search_hi)] >= 0.45)
            i_ton = i_start + int(voiced_rel[0]) if voiced_rel.size > 0 else min(r1, len(tt) - 1)
            t_ton = float(tt[i_ton])
            t_end = min(next_mid, t_ton + 4.5 * tau)
            i_end = int(np.searchsorted(tt, t_end))
            if i_ton > r0:
                u_pre = np.linspace(0.0, 1.0, i_ton - r0, endpoint=False)
                mel[r0:i_ton] += offset_0 * (0.5 - 0.5 * np.cos(np.pi * u_pre))
            if i_end > i_ton:
                dt_post = tt[i_ton:i_end] - t_ton
                span = max(t_end - t_ton, 1e-4)
                taper = 0.5 + 0.5 * np.cos(np.pi * np.clip(dt_post / span, 0.0, 1.0))
                mel[i_ton:i_end] += offset_0 * np.exp(-dt_post / tau) * taper

    if voiced_arch_max_note_s > 0.0 and len(pivots) >= 2 and dt > 0.0:
        unvoiced_times = [p[0] for p in pivots if p[3]]
        for k in range(len(pivots) - 1):
            t_a, p_prev, p_mid, unv_a = pivots[k]
            t_b, _p_mid2, p_next, unv_b = pivots[k + 1]
            note_dur = t_b - t_a
            if unv_a or unv_b or not (0.035 <= note_dur <= voiced_arch_max_note_s):
                continue
            i_va = int(np.searchsorted(tt, max(float(tt[0]), t_a - 0.015)))
            i_vb = int(np.searchsorted(tt, min(float(tt[-1]), t_b + 0.015)))
            if i_vb <= i_va or float(np.min(v_out[i_va:i_vb])) < 0.45:
                continue

            prev_unv = [u_t + 0.015 for u_t in unvoiced_times if u_t < t_a]
            next_unv = [u_t - 0.015 for u_t in unvoiced_times if u_t > t_b]
            w0 = max(max(prev_unv) if prev_unv else float(tt[0]), t_a - 0.30 * note_dur)
            w1 = min(min(next_unv) if next_unv else float(tt[-1]), t_b + 0.30 * note_dur)
            if w1 <= w0 + 2.0 * dt:
                continue

            g_curve = gaussian_smooth(mel, sigma=max(0.5, (0.30 * note_dur) / dt))
            if (p_mid - p_prev) * (p_next - p_mid) < 0.0:
                mid_idx = int(np.clip(np.searchsorted(tt, 0.5 * (t_a + t_b)), 0, len(tt) - 1))
                base_ref = 0.5 * (p_prev + p_next)
                cur_amp = float(g_curve[mid_idx] - base_ref)
                target_amp = (p_mid - base_ref) * 0.96
                if abs(cur_amp) > 1e-4:
                    g_curve = g_curve + (target_amp - cur_amp) * np.exp(
                        -0.5 * ((tt - 0.5 * (t_a + t_b)) / max(0.26 * note_dur, dt)) ** 2
                    )
            taper_w = max(0.35 * note_dur, 2.0 * dt)
            u_l = np.clip((tt - w0) / taper_w, 0.0, 1.0)
            u_r = np.clip((w1 - tt) / taper_w, 0.0, 1.0)
            win = (0.5 - 0.5 * np.cos(np.pi * u_l)) * (0.5 - 0.5 * np.cos(np.pi * u_r))
            mel = mel * (1.0 - win) + g_curve * win

    combined = mel + bends
    if dezipper_s > 0.0 and dt > 0.0:
        sigma = dezipper_s / dt
        if sigma >= 0.4:
            combined = gaussian_smooth(combined, sigma=sigma)
    return combined


def _autocorr_f0_hz(
    x: np.ndarray,
    sr: int,
    hop: int,
    n_frames: int,
    *,
    f0_min_hz: float = 70.0,
    f0_max_hz: float = 560.0,
) -> tuple[np.ndarray, np.ndarray]:
    """Pure NumPy/SciPy parabolic-interpolated autocorrelation F0 tracker (70..560 Hz)."""
    if n_frames <= 0:
        return np.zeros(0, dtype=np.float64), np.zeros(0, dtype=np.float64)
    nyq = 0.46 * sr
    sos_bp = signal.butter(2, [65.0, min(3200.0, nyq)], btype="bandpass", fs=sr, output="sos")
    x_v = np.ascontiguousarray(signal.sosfiltfilt(sos_bp, x.astype(np.float64)), dtype=np.float64)

    win_len = round(0.032 * sr)  # 32 ms (>2.2 periods at 70 Hz)
    n_fft = 1 << int(np.ceil(np.log2(2 * win_len)))
    lag_min = max(2, int(np.floor(sr / f0_max_hz)))
    lag_max = min(win_len - 8, int(np.ceil(sr / f0_min_hz)))
    lags = np.arange(lag_min, lag_max + 1)

    pad = win_len // 2
    req_len = (n_frames - 1) * hop + win_len
    right_pad = max(win_len, req_len - (len(x_v) + pad))
    x_pad = np.pad(x_v, (pad, right_pad), mode="constant")
    windows = np.lib.stride_tricks.as_strided(
        x_pad,
        shape=(n_frames, win_len),
        strides=(x_pad.strides[0] * hop, x_pad.strides[0]),
    )

    f0_hz = np.zeros(n_frames, dtype=np.float64)
    conf = np.zeros(n_frames, dtype=np.float64)
    batch = 2048
    for start in range(0, n_frames, batch):
        end = min(n_frames, start + batch)
        frames = windows[start:end] - np.mean(windows[start:end], axis=1, keepdims=True)
        sq = frames * frames
        energy = np.sum(sq, axis=1)
        valid = energy >= 1e-11
        if not np.any(valid):
            continue
        fv = frames[valid]
        sq_v = sq[valid]
        en_v = energy[valid]
        spec = np.fft.rfft(fv, n=n_fft, axis=1)
        acf = np.fft.irfft(spec * np.conj(spec), n=n_fft, axis=1)[:, lag_min : lag_max + 1]
        csum = np.concatenate(
            [np.zeros((len(fv), 1), dtype=np.float64), np.cumsum(sq_v, axis=1)], axis=1
        )
        denom = np.sqrt(np.maximum(csum[:, win_len - lags] * (en_v[:, None] - csum[:, lags]), 1e-16))
        nacf = acf / denom

        out_f = np.zeros(len(fv), dtype=np.float64)
        out_c = np.zeros(len(fv), dtype=np.float64)
        for row_i in range(len(fv)):
            row = nacf[row_i]
            rmax = float(np.max(row))
            if rmax < 0.45:
                continue
            # Pick the first local peak >= 0.86 * rmax so subharmonics never beat true fundamental,
            # while +12 st double-pulsed waveforms cleanly halve the period and report 2*F0.
            peaks = np.flatnonzero(
                (row[1:-1] >= row[:-2]) & (row[1:-1] >= row[2:]) & (row[1:-1] >= 0.86 * rmax)
            ) + 1
            k = int(peaks[0]) if peaks.size > 0 else int(np.argmax(row))
            lag_est = float(lags[k])
            if 0 < k < len(row) - 1:
                y0, y1, y2 = float(row[k - 1]), float(row[k]), float(row[k + 1])
                d = y0 - 2.0 * y1 + y2
                if abs(d) > 1e-12:
                    lag_est += float(np.clip(0.5 * (y0 - y2) / d, -0.5, 0.5))
            out_f[row_i] = sr / max(lag_est, 1.0)
            out_c[row_i] = float(np.clip(row[k], 0.0, 1.0))

        f0_hz[start:end][valid] = out_f
        conf[start:end][valid] = out_c
    return f0_hz, conf


def _runs(mask: np.ndarray) -> list[tuple[int, int]]:
    if mask.size == 0 or not np.any(mask):
        return []
    edges = np.diff(np.r_[0, mask.astype(np.int8), 0])
    return list(zip(np.flatnonzero(edges > 0).tolist(), np.flatnonzero(edges < 0).tolist()))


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
        for a_i, b_i in _runs(freeze):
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
            for a_i, b_i in _runs(overstretch):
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
        for a_i, b_i in _runs(crush):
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

    f0_ren, conf_ren = _autocorr_f0_hz(y, sr, hop, n_frames)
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
        for a_i, b_i in _runs(chirp):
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
    for va, vb in _runs(voiced_active):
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
            for pa, pb in _runs((d20 < 0.24) & (c_sub > 0.78) & np.isfinite(m_sub))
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
        for a_i, b_i in _runs(drop):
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
        for a_i, b_i in _runs(drop):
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
        f0_ref, conf_ref = _autocorr_f0_hz(ref[:n], sr, hop, n_frames)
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
