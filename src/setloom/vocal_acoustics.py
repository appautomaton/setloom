# SPDX-License-Identifier: AGPL-3.0-only
"""Shared read-only vocal acoustics primitives: voicing, F0, runs, and vowel stretchability."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage, signal


@dataclass(frozen=True)
class VowelStretchability:
    """Frame-rate open-vowel stretchability and stop-closure silence masks on the full timeline."""

    times_s: np.ndarray
    voiced_gate: np.ndarray
    vowel_weight: np.ndarray
    dead_gap: np.ndarray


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


def normalized_autocorr_periodicity(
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

        csum = np.concatenate(
            [np.zeros((len(fv), 1), dtype=np.float64), np.cumsum(sq_v, axis=1)], axis=1
        )
        e_left = csum[:, win_len - lags]
        e_right = en_v[:, None] - csum[:, lags]
        denom = np.sqrt(np.maximum(e_left * e_right, 1e-16))
        r_max[f0:f1][valid] = np.clip(np.max(acf / denom, axis=1), 0.0, 1.0)

    return r_max


def hysteresis_voiced_mask(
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
    return ndimage.binary_dilation(clean, structure=np.ones(7, dtype=bool)) & (
        voiced_db >= db_off - 3.0
    )


def mask_to_spans(mask: np.ndarray, t_src: np.ndarray) -> tuple[tuple[float, float], ...]:
    """Convert a boolean frame mask into inclusive ``(start_s, end_s)`` spans."""
    if mask.size == 0 or not np.any(mask):
        return ()
    padded = np.concatenate([[False], mask, [False]])
    starts = np.flatnonzero(padded[1:] & ~padded[:-1])
    ends = np.flatnonzero(~padded[1:] & padded[:-1]) - 1
    return tuple((float(t_src[s]), float(t_src[e])) for s, e in zip(starts, ends))


def mask_runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Return half-open ``[start, end)`` index intervals for contiguous ``True`` runs."""
    if mask.size == 0 or not np.any(mask):
        return []
    edges = np.diff(np.r_[0, mask.astype(np.int8), 0])
    return list(zip(np.flatnonzero(edges > 0).tolist(), np.flatnonzero(edges < 0).tolist()))


def autocorr_f0_hz(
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
            peaks = (
                np.flatnonzero(
                    (row[1:-1] >= row[:-2]) & (row[1:-1] >= row[2:]) & (row[1:-1] >= 0.86 * rmax)
                )
                + 1
            )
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
        r_max = normalized_autocorr_periodicity(x_stft, sr, hop, n_frames)
        v_bool = hysteresis_voiced_mask(r_max, voiced_db, dt)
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
    s_harm = np.clip((v_gate - 0.82) / 0.16, 0.0, 1.0) * np.clip(
        (-4.0 - fric_ratio_db) / 8.0, 0.0, 1.0
    )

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
