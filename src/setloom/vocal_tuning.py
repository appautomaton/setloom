# SPDX-License-Identifier: AGPL-3.0-only
"""44.1 kHz single-period TD-PSOLA vocal tuning, expressive humanization, and phrase caching.

Complements ``setloom.formants`` (vowel stretchability, articulation-locked pitch
snapping, and 9-class performance auditing) with waveform-domain glottal-pulse
resynthesis that preserves natural vocal-fold micro-texture at full studio sample
rates without additive-oscillator buzz, paired with a content-addressed phrase
cache that keeps iterative vocal tuning in memory until VBR preview encoding.
"""

from __future__ import annotations

import dataclasses
import hashlib
import math
import os
import threading
import zipfile
import zlib
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy import ndimage, signal

from setloom.audio import DEFAULT_SAMPLE_RATE
from setloom.vocal_acoustics import (
    VowelStretchability,
    autocorr_f0_hz,
    mask_runs,
    open_vowel_stretchability,
)


def _validate_sample_rate(sample_rate: int, *, min_sr: int = 8_000) -> int:
    if isinstance(sample_rate, bool) or not isinstance(sample_rate, int) or sample_rate < min_sr:
        raise ValueError(f"sample_rate must be an integer >= {min_sr} Hz, got {sample_rate!r}")
    return sample_rate


def _bandpass(audio: np.ndarray, low_hz: float, high_hz: float, sample_rate: int) -> np.ndarray:
    nyq = 0.48 * sample_rate
    lo = max(10.0, min(float(low_hz), nyq * 0.85))
    hi = max(lo + 20.0, min(float(high_hz), nyq))
    if len(audio) < 32 or hi <= lo:
        return np.zeros_like(audio, dtype=np.float64)
    sos = signal.butter(2, [lo, hi], fs=sample_rate, btype="bandpass", output="sos")
    return signal.sosfiltfilt(sos, np.asarray(audio, dtype=np.float64), axis=0)


def _rms_envelope(audio: np.ndarray, window_s: float, sample_rate: int) -> np.ndarray:
    x = np.asarray(audio, dtype=np.float64)
    win = max(1, round(window_s * sample_rate))
    return np.sqrt(np.maximum(1e-14, ndimage.uniform_filter1d(x * x, win, axis=0)))


def _box_smooth(values: np.ndarray, window_s: float, sample_rate: int) -> np.ndarray:
    win = max(1, round(window_s * sample_rate))
    return ndimage.uniform_filter1d(np.asarray(values, dtype=np.float64), win, axis=0)


def _greedy_min_spacing(ticks: np.ndarray, min_gap: int) -> np.ndarray:
    if len(ticks) <= 1 or min_gap <= 1:
        return ticks
    kept = [int(ticks[0])]
    last = int(ticks[0])
    for val in ticks[1:]:
        iv = int(val)
        if iv - last > min_gap:
            kept.append(iv)
            last = iv
    return np.asarray(kept, dtype=np.int64)


@dataclass(frozen=True)
class VocalTake:
    """Pre-analyzed mono dry vocal take with octave-repaired F0, glottal epochs, and vowel weights."""

    samples: np.ndarray
    sample_rate: int
    times_s: np.ndarray
    f0_hz: np.ndarray
    voicing_mask: np.ndarray
    high_band_rms: np.ndarray
    glottal_ticks: np.ndarray
    rms_env: np.ndarray
    stretchability: VowelStretchability


def analyze_vocal_take(
    audio: np.ndarray,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    *,
    f0_hz: np.ndarray | None = None,
    f0_times_s: np.ndarray | None = None,
    hop_s: float = 0.005,
    highpass_hz: float = 72.0,
    f0_min_hz: float = 70.0,
    f0_max_hz: float = 560.0,
) -> VocalTake:
    """Analyze a dry vocal take once into octave-repaired F0, glottal epochs, and vowel weights.

    Accepts mono ``(frames,)`` or multi-channel ``(frames, ch)`` float audio. Repairs
    isolated and multi-frame ``+-12 st`` pitch-tracker octave jumps against a 155 ms
    median contour before extracting heterodyne glottal pulse epochs.
    """
    _validate_sample_rate(sample_rate, min_sr=16_000)
    if not math.isfinite(hop_s) or hop_s <= 0.0:
        raise ValueError(f"hop_s must be positive and finite, got {hop_s!r}")
    if not (
        math.isfinite(f0_min_hz)
        and math.isfinite(f0_max_hz)
        and 20.0 <= f0_min_hz < f0_max_hz < 0.45 * sample_rate
    ):
        raise ValueError(
            f"Expected 20 <= f0_min_hz < f0_max_hz < 0.45 * sample_rate, got {(f0_min_hz, f0_max_hz)}"
        )

    raw = np.asarray(audio, dtype=np.float64)
    if raw.ndim == 2:
        raw = raw.mean(axis=1)
    if raw.ndim != 1 or len(raw) < round(0.05 * sample_rate) or not np.isfinite(raw).all():
        raise ValueError("Expected finite mono or 2D vocal audio of at least 50 ms")

    if highpass_hz > 0.0 and len(raw) >= 64:
        sos_hp = signal.butter(
            2, min(float(highpass_hz), 0.25 * sample_rate), fs=sample_rate, btype="highpass", output="sos"
        )
        x = signal.sosfiltfilt(sos_hp, raw).astype(np.float64)
    else:
        x = raw.copy()

    hop = max(1, round(hop_s * sample_rate))
    dt = hop / sample_rate
    n_frames = max(2, int(math.ceil(len(x) / hop)))
    t = np.arange(n_frames, dtype=np.float64) * dt

    if f0_hz is not None:
        raw_f0 = np.asarray(f0_hz, dtype=np.float64)
        if raw_f0.ndim != 1 or len(raw_f0) == 0:
            raise ValueError("f0_hz must be a non-empty 1D array")
        if f0_times_s is not None:
            t_in = np.asarray(f0_times_s, dtype=np.float64)
            if t_in.shape != raw_f0.shape or not np.isfinite(t_in).all():
                raise ValueError("f0_times_s must be finite and match f0_hz shape")
        elif len(raw_f0) == len(t):
            t_in = t
        else:
            t_in = np.linspace(0.0, len(x) / sample_rate, len(raw_f0))
        valid_in = np.isfinite(raw_f0) & (raw_f0 > 0.0)
        if np.any(valid_in):
            v_interp = np.interp(t, t_in, valid_in.astype(np.float64), left=0.0, right=0.0) >= 0.5
            f_interp_only = np.interp(t, t_in[valid_in], raw_f0[valid_in])
            f_track = np.where(v_interp, f_interp_only, 0.0)
        else:
            f_track = np.zeros_like(t)
        f_conf = np.where(f_track >= f0_min_hz, 1.0, 0.0)
    else:
        f_track, f_conf = autocorr_f0_hz(
            x, sample_rate, hop, n_frames, f0_min_hz=f0_min_hz, f0_max_hz=f0_max_hz
        )

    grid = np.arange(len(x), dtype=np.float64) / sample_rate
    env_sample = _rms_envelope(x, 0.014, sample_rate)
    e = np.interp(t, grid, env_sample)
    body_sample = _rms_envelope(
        _bandpass(x, max(65.0, f0_min_hz * 0.9), min(2500.0, 0.45 * sample_rate), sample_rate),
        0.014,
        sample_rate,
    )
    e_body = np.interp(t, grid, body_sample)
    high = _rms_envelope(_bandpass(x, 2250.0, min(11200.0, 0.46 * sample_rate), sample_rate), 0.006, sample_rate)
    e_high = np.interp(t, grid, high)
    loud = float(np.percentile(e, 87.0)) if len(e) else 0.0
    loud_body = float(np.percentile(e_body, 87.0)) if len(e_body) else 0.0
    voiced_raw = (
        (f_track >= f0_min_hz)
        & (f_conf >= 0.54)
        & (e > max(loud * 0.016, 1e-6))
        & (e_body > max(loud_body * 0.042, 1e-6))
        & (e_high < 1.15 * e_body + 1e-6)
    )
    med_v_frames = max(3, int(round(0.015 / dt)) | 1)
    voiced = ndimage.median_filter(voiced_raw, size=med_v_frames) if len(voiced_raw) >= med_v_frames else voiced_raw

    if np.any(voiced):
        f_interp = np.interp(t, t[voiced], f_track[voiced])
        med_frames = max(5, int(round(0.155 / dt)) | 1)
        med_wide = ndimage.median_filter(f_interp, size=med_frames)
        f_fixed = f_track.copy()
        f_fixed[voiced & (f_fixed > 1.72 * med_wide)] *= 0.5
        f_fixed[voiced & (f_fixed < 0.58 * med_wide) & (f_fixed > 0.78 * f0_min_hz)] *= 2.0
        fine_frames = max(3, int(round(0.045 / dt)) | 1)
        repaired = ndimage.median_filter(np.interp(t, t[voiced], f_fixed[voiced]), size=fine_frames)
        keep_raw = voiced & (np.abs(np.log2(np.maximum(f_fixed, 1.0) / np.maximum(repaired, 1.0))) < 0.42)
        f_clean = np.where(keep_raw, f_fixed, repaired)
    else:
        f_clean = np.full_like(t, 160.0)

    period_hz = ndimage.gaussian_filter1d(f_clean, max(0.5, 0.0042 / dt))
    inst_hz = np.interp(grid, t, period_hz)
    phase = np.cumsum(inst_hz) / sample_rate
    analytic = x * np.exp(-2j * np.pi * phase)
    sos_lp = signal.butter(2, min(58.0, 0.2 * sample_rate), fs=sample_rate, output="sos")
    demod = signal.sosfiltfilt(sos_lp, analytic) if len(x) >= 64 else analytic
    inst_phase = phase + np.unwrap(np.angle(demod)) / (2.0 * np.pi)
    ticks = np.flatnonzero(np.diff(np.floor(inst_phase)) > 0)
    min_tick_gap = max(1, int(math.floor(sample_rate / max(780.0, f0_max_hz * 1.25))))
    ticks = _greedy_min_spacing(ticks, min_tick_gap)
    if len(ticks) < 2:
        step = max(16, round(sample_rate / 160.0))
        ticks = np.arange(0, len(x), step, dtype=np.int64)

    mask = np.clip(ndimage.gaussian_filter1d(voiced.astype(np.float64), max(0.5, 0.00475 / dt)), 0.0, 1.0)
    stretch = open_vowel_stretchability(
        x, sample_rate, hop_s=dt, times_s=t, voiced_mask=voiced
    )

    return VocalTake(
        samples=x.astype(np.float32),
        sample_rate=sample_rate,
        times_s=t,
        f0_hz=period_hz,
        voicing_mask=mask,
        high_band_rms=high.astype(np.float32),
        glottal_ticks=ticks.astype(np.int64),
        rms_env=e,
        stretchability=stretch,
    )


def render_psola_phrase(
    take: VocalTake,
    source_map_s: np.ndarray,
    target_freq_hz: np.ndarray,
    *,
    lower_formants: bool = True,
    formant_scale: float | None = None,
    affricate_ceiling_ratio: float = 0.40,
) -> tuple[np.ndarray, np.ndarray]:
    """Synthesize a tuned vocal phrase via 44.1 kHz single-period TD-PSOLA.

    - Bounds grain half-width to at most one native pitch period (``1.03 / (f_native * rate)``)
      so downward shifts never leak adjacent glottal pulses into an octave-up shimmer.
    - Couples downward pitch shifts (``lower_formants=True``) with smooth formant lowering
      (down to ``~0.865``), relaxing high-larynx timbre into chest warmth while widening
      glottal grain duty cycle by ``12-16%``. Passing ``lower_formants=False`` preserves
      strict ``1.0`` formant scale unless ``formant_scale`` overrides it.
    - Copies unvoiced consonants at native ``1:1`` waveform speed without varispeeding
      fricative noise, excising excess duration from quiet stop-closure midpoints.

    Returns ``(audio_f32, voiced_envelope_f32)`` of shape ``(len(source_map_s),)``.
    """
    sr = _validate_sample_rate(take.sample_rate, min_sr=16_000)
    x = np.asarray(take.samples, dtype=np.float64)
    source = np.asarray(source_map_s, dtype=np.float64)
    raw_freq = np.asarray(target_freq_hz, dtype=np.float64)
    if source.ndim != 1 or raw_freq.shape != source.shape:
        raise ValueError("source_map_s and target_freq_hz must be 1D arrays of identical length")
    if not (np.isfinite(source).all() and np.isfinite(raw_freq).all()):
        raise ValueError("source_map_s and target_freq_hz must be finite")
    n = len(source)
    if n == 0:
        return np.zeros(0, dtype=np.float32), np.zeros(0, dtype=np.float32)

    frequency = np.clip(raw_freq, 50.0, 0.45 * sr)
    t = take.times_s
    f = take.f0_hz
    mask = take.voicing_mask
    noise = np.asarray(take.high_band_rms, dtype=np.float64)
    ticks = take.glottal_ticks
    e = take.rms_env

    phi = np.cumsum(frequency) / sr
    centres = np.r_[0, np.flatnonzero(np.diff(np.floor(phi)) > 0)]
    pos = source[centres] * sr
    right = np.clip(np.searchsorted(ticks, pos), 1, len(ticks) - 1)
    left = right - 1
    mix = np.clip((pos - ticks[left]) / np.maximum(1.0, ticks[right] - ticks[left]), 0.0, 1.0)

    out = np.zeros(n, dtype=np.float64)
    weight = np.zeros(n, dtype=np.float64)
    voiced = np.clip(np.interp(source, t, mask), 0.0, 1.0)
    native = np.maximum(np.interp(source[centres], t, f), 65.0)
    ratio = frequency[centres] / native

    if formant_scale is not None:
        if not math.isfinite(formant_scale) or not 0.5 <= formant_scale <= 2.0:
            raise ValueError(f"formant_scale must be in [0.5, 2.0], got {formant_scale!r}")
        rate = np.full(len(centres), float(formant_scale), dtype=np.float64)
    elif not lower_formants:
        rate = np.ones(len(centres), dtype=np.float64)
    else:
        v_c = voiced[centres] > 0.60
        r_med = float(np.median(ratio[v_c])) if np.any(v_c) else 1.0
        c_dt = max(1e-3, float(np.median(np.diff(centres))) / sr) if len(centres) > 2 else 0.005
        # Continuous curve across r_med: 1.0 at r_med >= 1.0, smoothly settling to ~0.865 on deep downshifts.
        down_blend = float(np.clip((1.0 - r_med) / 0.08, 0.0, 1.0))
        low_target = float(np.clip((min(r_med, 0.96) / 0.96) ** 0.28 * 0.945, 0.865, 0.945))
        rate_base = (1.0 - down_blend) * min(1.015, max(1.0, r_med**0.08)) + down_blend * low_target
        raw_rate = np.clip(
            rate_base * np.clip((ratio / max(r_med, 0.25)) ** 0.18, 0.975, 1.030),
            0.862,
            1.020,
        )
        rate = np.clip(ndimage.gaussian_filter1d(raw_rate, max(1.0, 0.30 / c_dt)), 0.862, 1.020)

    max_idx = len(x) - 1.001
    for i, q in enumerate(centres):
        if voiced[q] < 0.003:
            continue
        half_target = 1.04 / max(frequency[q], 65.0)
        half_native = 1.03 / max(native[i] * rate[i], 65.0)
        half = max(8, round(sr * min(half_target, half_native)))
        lo = max(0, int(q) - half)
        hi = min(n, int(q) + half + 1)
        if hi <= lo:
            continue
        window = np.arange(lo, hi, dtype=np.float64) - q
        w = 0.5 + 0.5 * np.cos(np.pi * window / max(1, half))
        segment = np.zeros_like(w)
        for tick_idx, amount in ((left[i], 1.0 - mix[i]), (right[i], mix[i])):
            if amount < 0.0001:
                continue
            idx = np.clip(ticks[tick_idx] + window * rate[i], 0.0, max_idx)
            z = idx.astype(np.int64)
            segment += amount * (x[z] + (idx - z) * (x[z + 1] - x[z]))
        out[lo:hi] += segment * w
        weight[lo:hi] += w

    smooth_w = _box_smooth(weight, 0.022, sr)
    out /= np.maximum(0.16, np.maximum(0.62 * smooth_w, weight))

    # Native 1:1 unvoiced consonant placement with quiet stop-closure excision.
    natural = np.zeros(n, dtype=np.float64)
    boundaries = np.diff(np.r_[False, voiced < 0.998, False].astype(np.int8))
    x_rms = _rms_envelope(x, 0.008, sr)
    for a, z in zip(np.flatnonzero(boundaries > 0), np.flatnonzero(boundaries < 0)):
        out_len = int(z - a)
        if out_len <= 0:
            continue
        ia = int(np.clip(round(source[a] * sr), 0, len(x) - 1))
        iz = int(np.clip(round(source[z - 1] * sr) + 1, ia + 1, len(x)))
        src_len = iz - ia
        delta = out_len - src_len
        if delta < -round(0.006 * sr) and out_len > round(0.018 * sr):
            cut = -delta
            q_rel = int(np.argmin(x_rms[ia:iz]))
            fade = min(round(0.008 * sr), max(4, out_len // 4))
            pre_len = int(np.clip(q_rel - cut // 2, fade, out_len - fade))
            post_len = out_len - pre_len
            buf = np.zeros(out_len, dtype=np.float64)
            p_copy = min(pre_len, len(x) - ia)
            buf[:p_copy] = x[ia : ia + p_copy]
            s_start = max(0, iz - post_len)
            s_copy = min(post_len, len(x) - s_start)
            buf[out_len - s_copy :] = x[s_start : s_start + s_copy]
            if pre_len >= fade and s_start >= fade and ia + pre_len <= len(x):
                xf = 0.5 - 0.5 * np.cos(np.pi * np.arange(fade, dtype=np.float64) / fade)
                left_tail = x[ia + pre_len - fade : ia + pre_len]
                right_head = x[s_start - fade : s_start]
                buf[pre_len - fade : pre_len] = left_tail * (1.0 - xf) + right_head * xf
            natural[a:z] = buf
            continue

        crest = int(np.argmax(noise[ia:iz]))
        shift = int(np.clip(round(delta * crest / max(1, src_len)), min(0, delta), max(0, delta)))
        loc = ia + np.arange(out_len, dtype=np.int64) - shift
        keep = (loc >= ia - round(0.005 * sr)) & (loc < iz + round(0.005 * sr))
        fragment = x[np.clip(loc, 0, len(x) - 1)]
        if not np.all(keep):
            fragment = fragment * _box_smooth(keep.astype(np.float64), 0.005, sr)
        natural[a:z] = fragment

    # Scale level-dependent floors relative to the phrase's actual voiced RMS so quiet & loud takes behave identically.
    native_energy = np.interp(source, t, e)
    voiced_out_rms = _rms_envelope(out * voiced, 0.024, sr)
    active_v = voiced > 0.60
    phrase_v_p85 = float(np.percentile(voiced_out_rms[active_v], 85.0)) if np.any(active_v) else 0.0
    rms_floor = max(0.20 * phrase_v_p85, 1e-5)

    native_f0_sample = np.maximum(np.interp(source, t, f), 65.0)
    loss = np.clip(native_energy / np.maximum(_rms_envelope(out, 0.024, sr), rms_floor), 1.0, 2.65)
    up = np.clip((frequency / native_f0_sample - 1.30) / 0.42, 0.0, 1.0)
    comp = _box_smooth((loss - 1.0) * up * np.clip((voiced - 0.74) / 0.24, 0.0, 1.0), 0.022, sr)
    out *= 1.0 + comp

    if lower_formants and formant_scale is None and n >= 64:
        inst_ratio = frequency / native_f0_sample
        down = _box_smooth(
            np.clip((0.94 - inst_ratio) / 0.22, 0.0, 1.0) * np.clip((voiced - 0.55) / 0.35, 0.0, 1.0),
            0.024,
            sr,
        )
        if np.any(down > 0.01):
            h1_warm = _bandpass(out, 135.0, 340.0, sr)
            pressed_glare = _bandpass(out, 1850.0, 4800.0, sr)
            out = out + down * (0.22 * h1_warm - 0.24 * pressed_glare)

    y = out * voiced + natural * (1.0 - voiced)

    if affricate_ceiling_ratio > 0.0 and n >= 64 and phrase_v_p85 > 1e-6:
        unv_mask = np.clip((0.40 - voiced) / 0.35, 0.0, 1.0)
        if np.any(unv_mask > 0.05):
            aff = _bandpass(y, 2000.0, 5800.0, sr)
            aff_env = _rms_envelope(aff, 0.008, sr)
            vow_ref = np.maximum(_rms_envelope(out * voiced, 0.180, sr), max(0.35 * phrase_v_p85, 1e-5))
            aff_cap = float(affricate_ceiling_ratio) * vow_ref
            att = _box_smooth(np.clip((aff_cap / (aff_env + 1e-6)) ** 0.72, 0.36, 1.0), 0.008, sr)
            y = y - aff * (1.0 - att) * unv_mask

    return y.astype(np.float32), voiced.astype(np.float32)


def extract_syllabic_micro_inflection(
    take: VocalTake,
    source_map_s: np.ndarray,
    *,
    max_cents: float = 32.0,
    fast_smooth_s: float = 0.018,
    slow_baseline_s: float = 0.240,
) -> np.ndarray:
    """Extract zero-DC syllabic pitch micro-arcs (in semitones) from a take's natural F0 contour.

    Uses voicing-weighted normalized Gaussian smoothing strictly inside each contiguous
    voiced island so unvoiced ``0.0``/``NaN`` frames and pitch leaps across rests never
    bias syllable onsets out of tune.
    """
    source = np.asarray(source_map_s, dtype=np.float64)
    if source.ndim != 1:
        raise ValueError("source_map_s must be a 1D array")
    if len(source) == 0 or max_cents <= 0.0:
        return np.zeros(len(source), dtype=np.float32)

    dt = float(np.median(np.diff(take.times_s))) if len(take.times_s) > 1 else 0.005
    f0 = np.asarray(take.f0_hz, dtype=np.float64)
    vmask = np.clip(np.asarray(take.voicing_mask, dtype=np.float64), 0.0, 1.0)
    valid = np.isfinite(f0) & (f0 >= 40.0) & (vmask > 0.25)

    band_st = np.zeros(len(f0), dtype=np.float64)
    sig_fast = max(0.5, fast_smooth_s / max(dt, 1e-4))
    sig_slow = max(1.5, slow_baseline_s / max(dt, 1e-4))

    for a, b in mask_runs(valid):
        if b - a < 3:
            continue
        w = vmask[a:b]
        midi_seg = 69.0 + 12.0 * np.log2(f0[a:b] / 440.0)
        w_fast = np.maximum(ndimage.gaussian_filter1d(w, sig_fast, mode="nearest"), 1e-8)
        w_slow = np.maximum(ndimage.gaussian_filter1d(w, sig_slow, mode="nearest"), 1e-8)
        fast = ndimage.gaussian_filter1d(midi_seg * w, sig_fast, mode="nearest") / w_fast
        slow = ndimage.gaussian_filter1d(midi_seg * w, sig_slow, mode="nearest") / w_slow
        diff = fast - slow
        # Enforce exact zero weighted mean inside each voiced island so sustained pitch centers stay pure.
        diff -= float(np.sum(diff * w) / max(float(np.sum(w)), 1e-8))
        band_st[a:b] = diff

    cap_st = float(max_cents) / 100.0
    shaped = cap_st * np.tanh(band_st / max(cap_st, 1e-4))
    warped = np.interp(source, take.times_s, shaped, left=0.0, right=0.0)
    v_gate = np.clip((np.interp(source, take.times_s, vmask, left=0.0, right=0.0) - 0.55) / 0.35, 0.0, 1.0)
    return (warped * v_gate).astype(np.float32)


def apply_floor_prosody_rider(
    audio: np.ndarray,
    voicing: np.ndarray,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    *,
    floor_db: float = -5.8,
    max_boost_db: float = 4.2,
    smooth_s: float = 0.140,
) -> np.ndarray:
    """Lift weak voiced function words only when voiced body falls below ``floor_db`` of phrase arch.

    Preserves natural stressed/unstressed English prosody instead of pushing every
    syllable up to a uniform TTS ceiling, and leaves unvoiced consonants and breaths
    completely unboosted.
    """
    _validate_sample_rate(sample_rate, min_sr=8_000)
    y = np.asarray(audio, dtype=np.float64)
    v_raw = np.asarray(voicing, dtype=np.float64)
    if y.ndim != 1 or v_raw.shape != y.shape:
        raise ValueError(
            f"audio and sample-rate voicing must be 1D arrays of matching shape, got {y.shape} and {v_raw.shape}"
        )
    if len(y) < 64 or max_boost_db <= 0.0:
        return y.astype(np.float32)

    v = np.clip(v_raw, 0.0, 1.0)
    body = _bandpass(y, 140.0, min(2600.0, 0.45 * sample_rate), sample_rate)
    local_rms = _rms_envelope(body, smooth_s, sample_rate)
    voiced_samples = local_rms[v > 0.65]
    if voiced_samples.size == 0:
        return y.astype(np.float32)

    arch_ref = float(np.percentile(voiced_samples, 82.0))
    if arch_ref <= 1e-8:
        return y.astype(np.float32)
    floor_lin = arch_ref * (10.0 ** (float(floor_db) / 20.0))
    max_gain = 10.0 ** (float(max_boost_db) / 20.0)
    needed = np.clip(floor_lin / np.maximum(local_rms, arch_ref * 1e-4), 1.0, max_gain)
    v_gate = _box_smooth(v * v, 0.030, sample_rate)
    gain = 1.0 + (needed - 1.0) * v_gate
    gain = _box_smooth(gain, max(0.040, smooth_s * 0.5), sample_rate)
    return (y * gain).astype(np.float32)


def add_formant_coupled_aspiration(
    audio: np.ndarray,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    *,
    voicing: np.ndarray | None = None,
    amount: float = 0.058,
    air_band_hz: tuple[float, float] = (2900.0, 11800.0),
    formant_band_hz: tuple[float, float] = (1600.0, 6800.0),
    seed: int = 30,
) -> np.ndarray:
    """Layer open-glottis whisper air modulated by upper-vowel resonance so breath tracks mouth opening."""
    _validate_sample_rate(sample_rate, min_sr=8_000)
    y = np.asarray(audio, dtype=np.float64)
    if y.ndim != 1:
        raise ValueError(f"audio must be a 1D mono array, got shape {y.shape}")
    if voicing is not None:
        v_arr = np.asarray(voicing, dtype=np.float64)
        if v_arr.shape != y.shape:
            raise ValueError(
                f"voicing must match 1D audio shape {y.shape}, got {v_arr.shape}"
            )
    else:
        v_arr = None

    if len(y) < 64 or amount <= 0.0:
        return y.astype(np.float32)

    rng = np.random.default_rng(seed)
    noise_air = _bandpass(rng.standard_normal(len(y)), air_band_hz[0], air_band_hz[1], sample_rate)
    std_air = float(np.std(noise_air))
    if std_air <= 1e-12:
        return y.astype(np.float32)
    noise_air /= std_air

    env_v = _rms_envelope(y, 0.028, sample_rate)
    peak_ref = float(np.percentile(env_v[env_v > 0.0], 90.0)) if np.any(env_v > 0.0) else 0.0
    if peak_ref <= 1e-8:
        return y.astype(np.float32)

    env_form = _rms_envelope(
        _bandpass(y, formant_band_hz[0], formant_band_hz[1], sample_rate), 0.036, sample_rate
    )
    env_blend = 0.55 * env_v + 1.15 * env_form
    gate_lo = max(peak_ref * 0.025, 1e-7)
    gate_span = max(peak_ref * 0.075, 1e-7)
    act = _box_smooth(np.clip((env_v - gate_lo) / gate_span, 0.0, 1.0), 0.040, sample_rate)
    if v_arr is not None:
        v_air = _box_smooth(np.clip(v_arr, 0.0, 1.0), 0.055, sample_rate)
        gate = act * (0.30 + 0.70 * v_air)
    else:
        gate = act
    return (y + float(amount) * env_blend * gate * noise_air).astype(np.float32)


def _hash_fingerprint_value(hasher: hashlib.blake2b, value: Any) -> None:
    """Deterministically hash nested primitives, paths, dataclasses, and full NumPy buffers."""
    if value is None:
        hasher.update(b"N;")
    elif isinstance(value, (bool, np.bool_)):
        hasher.update(b"B1;" if bool(value) else b"B0;")
    elif isinstance(value, (int, np.integer)):
        hasher.update(f"I:{int(value)};".encode("utf-8"))
    elif isinstance(value, (float, np.floating)):
        fval = float(value)
        if math.isnan(fval):
            hasher.update(b"F:nan;")
        else:
            hasher.update(f"F:{fval!r};".encode("utf-8"))
    elif isinstance(value, str):
        raw = value.encode("utf-8")
        hasher.update(f"S:{len(raw)}:".encode("utf-8") + raw + b";")
    elif isinstance(value, (bytes, bytearray, memoryview)):
        bval = bytes(value)
        hasher.update(f"Y:{len(bval)}:".encode("utf-8") + bval + b";")
    elif isinstance(value, Path):
        raw = value.as_posix().encode("utf-8")
        hasher.update(f"P:{len(raw)}:".encode("utf-8") + raw + b";")
    elif isinstance(value, np.ndarray):
        le_dtype = value.dtype.newbyteorder("<") if value.dtype.byteorder not in ("|", "=") else value.dtype
        contig = np.ascontiguousarray(value, dtype=le_dtype)
        header = f"A:{le_dtype.str}:{contig.shape}:".encode("utf-8")
        hasher.update(header)
        hasher.update(memoryview(contig).cast("B"))
        hasher.update(b";")
    elif dataclasses.is_dataclass(value) and not isinstance(value, type):
        cls_name = type(value).__qualname__.encode("utf-8")
        hasher.update(f"DC:{len(cls_name)}:".encode("utf-8") + cls_name + b"{")
        for fld in dataclasses.fields(value):
            hasher.update(fld.name.encode("utf-8") + b"=")
            _hash_fingerprint_value(hasher, getattr(value, fld.name))
        hasher.update(b"}")
    elif isinstance(value, Mapping):
        items = sorted(((str(k), k, v) for k, v in value.items()), key=lambda item: item[0])
        hasher.update(f"M:{len(items)}:{{".encode("utf-8"))
        for _, orig_k, v in items:
            _hash_fingerprint_value(hasher, orig_k)
            hasher.update(b":")
            _hash_fingerprint_value(hasher, v)
            hasher.update(b",")
        hasher.update(b"}")
    elif isinstance(value, (set, frozenset)):
        elems = []
        for elem in value:
            sub = hashlib.blake2b(digest_size=12)
            _hash_fingerprint_value(sub, elem)
            elems.append(sub.digest())
        elems.sort()
        hasher.update(f"SET:{len(elems)}:[".encode("utf-8") + b"".join(elems) + b"]")
    elif isinstance(value, Sequence):
        hasher.update(f"L:{len(value)}:[".encode("utf-8"))
        for elem in value:
            _hash_fingerprint_value(hasher, elem)
            hasher.update(b",")
        hasher.update(b"]")
    else:
        raise TypeError(
            f"Unsupported type in PhraseRenderSpec.fingerprint_data: {type(value).__name__}"
        )


@dataclass(frozen=True)
class PhraseRenderSpec:
    """Declarative single-phrase render unit for ``IncrementalVocalRenderer``."""

    phrase_id: str
    start_s: float
    fingerprint_data: Any
    render_fn: Callable[[], np.ndarray | tuple[np.ndarray, np.ndarray]]


class IncrementalVocalRenderer:
    """Content-addressed per-phrase vocal cache that eliminates full-song stem rewrites.

    Caches only compact short phrase clips (``~150-400 KB`` compressed float32 per
    phrase) keyed by ``(phrase_id, start_s, fingerprint_data)``, automatically
    unlinking superseded digests for that exact ``phrase_id`` without prefix
    collisions and assembling full-timeline arrays directly in RAM.
    """

    def __init__(self, cache_root: str | Path, *, sample_rate: int = DEFAULT_SAMPLE_RATE):
        _validate_sample_rate(sample_rate, min_sr=8_000)
        self.cache_root = Path(cache_root)
        self.sample_rate = sample_rate

    def _cache_prefix(self, phrase_id: str) -> str:
        raw_id = str(phrase_id)
        if not raw_id.strip():
            raise ValueError(f"Invalid empty phrase_id: {phrase_id!r}")
        slug = "".join(ch if (ch.isascii() and (ch.isalnum() or ch == "_")) else "_" for ch in raw_id)[:32]
        id_tag = hashlib.blake2b(raw_id.encode("utf-8"), digest_size=6).hexdigest()
        return f"{slug}-{id_tag}"

    def _digest(self, spec: PhraseRenderSpec) -> str:
        if not math.isfinite(float(spec.start_s)):
            raise ValueError(f"Non-finite start_s in phrase {spec.phrase_id!r}: {spec.start_s}")
        h = hashlib.blake2b(digest_size=12)
        _hash_fingerprint_value(
            h,
            (str(spec.phrase_id), self.sample_rate, round(float(spec.start_s), 6), spec.fingerprint_data),
        )
        return h.hexdigest()

    def render_phrase(self, spec: PhraseRenderSpec) -> tuple[np.ndarray, np.ndarray | None, bool]:
        """Return ``(audio_f32, voicing_or_none, was_cache_hit)`` for one phrase."""
        prefix = self._cache_prefix(spec.phrase_id)
        digest = self._digest(spec)
        target = self.cache_root / f"{prefix}--{digest}.npz"
        if target.is_file():
            try:
                with np.load(target, allow_pickle=False) as archive:
                    audio = np.asarray(archive["audio"], dtype=np.float32)
                    voicing = (
                        np.asarray(archive["voicing"], dtype=np.float32)
                        if "voicing" in archive
                        else None
                    )
                if np.isfinite(audio).all() and (
                    voicing is None or (voicing.shape == (len(audio),) and np.isfinite(voicing).all())
                ):
                    return audio, voicing, True
            except (OSError, ValueError, KeyError, zipfile.BadZipFile, EOFError, zlib.error):
                pass

        result = spec.render_fn()
        if isinstance(result, tuple) and len(result) == 2:
            audio_raw, voicing_raw = result
            voicing = np.asarray(voicing_raw, dtype=np.float32) if voicing_raw is not None else None
        else:
            audio_raw = result  # type: ignore[assignment]
            voicing = None
        audio = np.asarray(audio_raw, dtype=np.float32)
        if audio.ndim not in (1, 2) or not np.isfinite(audio).all():
            raise ValueError(f"Expected finite 1D or 2D rendered audio in phrase {spec.phrase_id!r}")
        if voicing is not None:
            if voicing.shape != (len(audio),) or not np.isfinite(voicing).all():
                raise ValueError(
                    f"Voicing envelope in phrase {spec.phrase_id!r} must be finite 1D length {len(audio)}"
                )

        self.cache_root.mkdir(parents=True, exist_ok=True)
        pending = self.cache_root / f".{prefix}.{os.getpid()}.{threading.get_ident()}.pending.npz"
        try:
            with pending.open("wb") as handle:
                if voicing is not None:
                    np.savez_compressed(handle, audio=audio, voicing=voicing)
                else:
                    np.savez_compressed(handle, audio=audio)
            pending.replace(target)
            for old in self.cache_root.glob(f"{prefix}--*.npz"):
                if old != target:
                    old.unlink(missing_ok=True)
        finally:
            pending.unlink(missing_ok=True)

        return audio, voicing, False

    def assemble_timeline(
        self,
        specs: Sequence[PhraseRenderSpec],
        *,
        duration_s: float,
        channels: int = 1,
    ) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
        """Render only changed phrases and sum all phrases onto a full-song RAM timeline.

        Returns ``(timeline_audio_f32, timeline_voicing_f32, stats_dict)`` where
        ``stats_dict`` reports ``{"rendered": [...], "cached": [...]}``.
        """
        if channels not in (1, 2):
            raise ValueError(f"channels must be 1 or 2, got {channels}")
        if not math.isfinite(float(duration_s)) or float(duration_s) < 0.0:
            raise ValueError(f"duration_s must be finite and nonnegative, got {duration_s!r}")

        seen_ids: set[str] = set()
        for spec in specs:
            pid = str(spec.phrase_id)
            if pid in seen_ids:
                raise ValueError(f"Duplicate phrase_id in assemble_timeline: {pid!r}")
            seen_ids.add(pid)

        n_frames = max(0, round(float(duration_s) * self.sample_rate))
        timeline = (
            np.zeros(n_frames, dtype=np.float32)
            if channels == 1
            else np.zeros((n_frames, 2), dtype=np.float32)
        )
        voicing_tl = np.zeros(n_frames, dtype=np.float32)
        rendered_ids: list[str] = []
        cached_ids: list[str] = []

        for spec in specs:
            clip, v_clip, hit = self.render_phrase(spec)
            if hit:
                cached_ids.append(spec.phrase_id)
            else:
                rendered_ids.append(spec.phrase_id)

            start_idx = round(float(spec.start_s) * self.sample_rate)
            src_lo = max(0, -start_idx)
            dst_lo = max(0, start_idx)
            copy_len = min(len(clip) - src_lo, n_frames - dst_lo)
            if copy_len <= 0:
                continue

            sub = clip[src_lo : src_lo + copy_len]
            if channels == 1:
                mono = sub.mean(axis=1) if sub.ndim == 2 else sub
                timeline[dst_lo : dst_lo + copy_len] += mono
            else:
                stereo = np.column_stack([sub, sub]) if sub.ndim == 1 else sub[:, :2]
                timeline[dst_lo : dst_lo + copy_len] += stereo

            if v_clip is not None:
                voicing_tl[dst_lo : dst_lo + copy_len] = np.maximum(
                    voicing_tl[dst_lo : dst_lo + copy_len],
                    v_clip[src_lo : src_lo + copy_len],
                )

        return timeline, voicing_tl, {"rendered": rendered_ids, "cached": cached_ids}
