# SPDX-License-Identifier: AGPL-3.0-only
"""Render a dry speech phrase on an independent pitch and articulation clock."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from math import gcd

import numpy as np
from scipy import ndimage, signal

# A fixed analysis grid keeps the speech controls independent of the project rate.
_RATE, _HOP, _WINDOW, _FFT = 24_000, 120, 1056, 2048
_MAX_HARMONICS = 172
_BIN = _RATE / _FFT
_FREQ = np.fft.rfftfreq(_FFT, 1 / _RATE)


def _noise_bands() -> np.ndarray:
    centres = 500 * np.expm1(np.linspace(np.log(1.31), np.log(23), 40))
    edges = np.r_[0, centres, _RATE / 2 + _BIN]
    left, centre, right = edges[:-2, None], edges[1:-1, None], edges[2:, None]
    return np.maximum(
        0, np.minimum((_FREQ - left) / (centre - left), (right - _FREQ) / (right - centre))
    ).astype(np.float32)


_BANDS = _noise_bands()


def _resample(x: np.ndarray, src: int, dst: int) -> np.ndarray:
    if src == dst:
        return x
    factor = gcd(src, dst)
    return signal.resample_poly(x, dst // factor, src // factor)


def _spectrum(x: np.ndarray) -> np.ndarray:
    padded = np.pad(x, (0, max(0, _WINDOW - x.size)))
    return signal.stft(padded, _RATE, nperseg=_WINDOW, noverlap=_WINDOW - _HOP, nfft=_FFT)[2].T


def _speech_pitch(mag: np.ndarray) -> np.ndarray:
    """Follow a harmonic series through changes in the strongest partial."""
    grid = 60 * 2 ** (np.arange(144) / 48)
    root = np.sqrt(mag)
    scores = np.zeros((len(mag), len(grid)))
    for k in range(1, 17):
        peak = np.rint(grid * k / _BIN).astype(int)
        valley = np.rint(grid * (k - 0.5) / _BIN).astype(int)
        scores += (root[:, peak] - 0.36 * root[:, valley]) / k**0.38

    # Prefer small movements, but allow a new register after a gap.
    scores /= np.maximum(scores.max(axis=1, keepdims=True), 1e-8)
    steps = abs(np.subtract.outer(np.arange(len(grid)), np.arange(len(grid)))) / 4
    cost = np.minimum(0.105 * steps**1.28, 1.1)
    previous = np.empty(scores.shape, dtype=np.int32)
    best = scores[0]
    for i in range(1, len(scores)):
        paths = best[:, None] - cost
        previous[i] = paths.argmax(axis=0)
        best = paths.max(axis=0) + scores[i]
    path = np.empty(len(mag), dtype=int)
    path[-1] = best.argmax()
    for i in range(len(path) - 1, 0, -1):
        path[i - 1] = previous[i, path[i]]

    # Fit the local peaks to one fundamental. Higher partials resolve small detuning.
    f0 = grid[path]
    k = np.arange(1, 19)
    bins = f0[:, None] * k / _BIN
    b = np.rint(bins).astype(int)
    rows = np.arange(len(mag))[:, None]
    b += mag[rows[:, :, None], b[:, :, None] + np.arange(-3, 4)].argmax(-1) - 3
    left, mid, right = mag[rows, b - 1], mag[rows, b], mag[rows, b + 1]
    offset = np.clip(0.5 * (right - left) / np.maximum(2 * mid - left - right, 1e-9), -0.5, 0.5)
    weights = mid**1.4 * np.minimum(k, 5) ** 0.7 * np.exp(-(((b + offset - bins) / 3) ** 2))
    fit = (weights * (b + offset) * _BIN / k).sum(axis=1)
    f0 = (fit + 1e-8 * f0) / (weights.sum(axis=1) + 1e-8)
    return ndimage.gaussian_filter1d(ndimage.median_filter(f0, 3), 0.72)


def _sample_rows(values: np.ndarray, pos: np.ndarray) -> np.ndarray:
    """Interpolate along frequency at different fractional indices in each frame."""
    pos = np.clip(pos, 0, values.shape[1] - 1)
    lo = np.minimum(pos.astype(int), values.shape[1] - 2)
    row = np.arange(len(values))[:, None]
    return values[row, lo] + (pos - lo) * (values[row, lo + 1] - values[row, lo])


def _noise(levels: np.ndarray, n: int, rng: np.random.Generator) -> np.ndarray:
    spectrum = _spectrum(rng.standard_normal(n, dtype=np.float32))
    power = (2 * abs(spectrum)) ** 2 @ _BANDS.T
    gain = (levels / np.maximum(np.sqrt(power), 0.005)) @ _BANDS
    return signal.istft(
        (spectrum * gain).T, _RATE, nperseg=_WINDOW, noverlap=_WINDOW - _HOP, nfft=_FFT
    )[1][:n]


@dataclass(frozen=True)
class VoiceBox:
    """Phase-free controls for one isolated, monophonic take. Reuse across notes or parts."""

    duration_s: float
    _fundamental: np.ndarray
    _harmonics: np.ndarray
    _noise_levels: np.ndarray

    @classmethod
    def from_audio(cls, audio: np.ndarray, sample_rate: int) -> VoiceBox:
        """Analyze floating-point speech, mono or frames by channels, retaining its timing."""
        if not isinstance(sample_rate, (int, np.integer)) or sample_rate <= 0:
            raise ValueError("sample_rate must be a positive integer")
        x = np.asarray(audio, dtype=np.float32)
        if x.ndim not in (1, 2) or not x.size or not np.isfinite(x).all():
            raise ValueError("Expected a nonempty, finite speech take")
        if x.ndim == 2:
            x = x.mean(axis=1)
        duration = len(x) / sample_rate
        mag = 2 * abs(_spectrum(_resample(x, sample_rate, _RATE)))
        f0 = _speech_pitch(mag)
        partials = np.arange(1, _MAX_HARMONICS + 1)
        centre = f0[:, None] * partials
        peak = _sample_rows(mag, centre / _BIN)
        flank = (
            sum(_sample_rows(mag, (centre + sign * 0.43 * f0[:, None]) / _BIN) for sign in (-1, 1))
            * 0.5
        )
        strength = np.sqrt(np.maximum(peak**2 - 0.8 * flank**2, 0))
        strength *= np.clip((10_100 - centre) / 1700, 0, 1)

        # Inter-harmonic energy supplies the consonants. Keep it separate from pitch.
        nearest = np.maximum(1, np.rint(_FREQ / f0[:, None]))
        distance = np.abs(_FREQ - nearest * f0[:, None])
        mask = np.clip((distance - 23) / 27, 0, 1).astype(np.float32)
        coverage = (mask @ _BANDS.T) / _BANDS.sum(axis=1)
        residual = (mag**2 * mask) @ _BANDS.T / np.maximum(0.15, coverage)
        levels = np.sqrt(np.minimum(1.05**2 * (mag**2 @ _BANDS.T), residual))
        band_hz = (_BANDS @ _FREQ) / _BANDS.sum(axis=1)
        levels *= np.clip((band_hz - 140) / 440, 0.08, 1)
        return cls(
            duration,
            f0,
            ndimage.gaussian_filter1d(strength, 0.72, axis=0),
            ndimage.gaussian_filter1d(levels, 0.85, axis=0),
        )

    def render(
        self,
        pitch_hz: float | Sequence[float] | np.ndarray,
        *,
        duration_s: float | None = None,
        sample_rate: int = 44_100,
        time_map: Sequence[tuple[float, float]] | None = None,
        formant_ratio: float = 1.0,
        tilt_db_per_octave: float = 0.0,
        noise_gain: float = 0.7,
        seed: int = 0,
    ) -> np.ndarray:
        """Return unclipped mono float32 audio. Pitch samples span the output evenly.

        Optional (output second, source second) pairs include both output endpoints.
        Hold a vowel by repeating a source time. With no map, stretch the whole take.
        A formant ratio above one brightens vowels independently of note pitch.
        Tilt adjusts the harmonic slope. Noise gain scales breath and consonants.
        """
        duration = self.duration_s if duration_s is None else duration_s
        if not isinstance(sample_rate, (int, np.integer)) or sample_rate <= 0:
            raise ValueError("sample_rate must be a positive integer")
        if not np.isfinite(duration) or round(duration * sample_rate) < 1:
            raise ValueError("duration_s must span at least one output sample")
        pitch = np.atleast_1d(np.asarray(pitch_hz, dtype=float))
        if (
            pitch.ndim != 1
            or not pitch.size
            or not np.isfinite(pitch).all()
            or pitch.min() <= 0
            or pitch.max() >= min(sample_rate / 2, 10_100)
        ):
            raise ValueError("pitch_hz must contain positive frequencies below the output cutoff")
        if (
            not np.isfinite([formant_ratio, tilt_db_per_octave, noise_gain]).all()
            or formant_ratio <= 0
            or noise_gain < 0
        ):
            raise ValueError(
                "Expected a positive formant ratio, nonnegative noise gain and finite controls"
            )
        if time_map is None:
            time_map = [(0, 0), (duration, self.duration_s)]
        anchors = np.asarray(time_map, dtype=float)
        if (
            anchors.ndim != 2
            or anchors.shape[1] != 2
            or len(anchors) < 2
            or not np.isfinite(anchors).all()
            or anchors[0, 0] != 0
            or not np.isclose(anchors[-1, 0], duration)
            or np.any(np.diff(anchors[:, 0]) <= 0)
            or np.any(np.diff(anchors[:, 1]) < 0)
            or anchors[0, 1] < 0
            or anchors[-1, 1] > self.duration_s + 1e-8
        ):
            raise ValueError("time_map must cover the output and move forward within the take")

        count = round(duration * sample_rate)
        n = (count * _RATE + sample_rate - 1) // sample_rate
        frames = np.arange((max(n, _WINDOW) + _HOP - 1) // _HOP + 1)
        time = frames * (_HOP / _RATE)
        f0 = np.interp(time, np.linspace(0, duration, len(pitch)), pitch)
        src = np.interp(time, anchors[:, 0], anchors[:, 1]) * (_RATE / _HOP)
        lo = np.minimum(src.astype(int), len(self._fundamental) - 2)

        def warp(x: np.ndarray) -> np.ndarray:
            return x[lo] + (src - lo)[:, None] * (x[lo + 1] - x[lo])

        source_pitch = np.interp(src, np.arange(len(self._fundamental)), self._fundamental)
        amplitudes = warp(self._harmonics)
        k = np.arange(1, 1 + min(_MAX_HARMONICS, int(10_100 / min(f0))))
        hz = f0[:, None] * k
        # Keep resonances at their physical frequencies as the carrier moves.
        positions = hz / (formant_ratio * source_pitch[:, None]) - 1
        voice = _sample_rows(amplitudes, positions)
        voice *= positions < amplitudes.shape[1] - 1
        tilt = tilt_db_per_octave * np.log2(hz / 1000)
        voice *= 10 ** (np.clip(tilt, -60, 60) / 20)
        # A higher carrier may sample only the even peaks of a sparse vowel.
        # Keep a weak pitch cue if the source actually supplied a fundamental.
        # Leave normal vowels (and intentionally missing fundamentals) alone.
        peak = voice.max(axis=1)
        odd_peak = voice[:, ::2].max(axis=1)
        cue = np.minimum(0.2 * amplitudes[:, 0], 0.22 * peak - odd_peak)
        voice[:, 0] = np.maximum(voice[:, 0], cue)
        voice *= np.sqrt(
            (amplitudes**2).sum(1, keepdims=True)
            / np.maximum((voice**2).sum(1, keepdims=True), 1e-16)
        )
        voice *= np.clip((10_100 - hz) / 1200, 0, 1)

        # One continuous phase clock keeps partials together across note boundaries.
        clock = np.arange(n) / _HOP
        phase = np.cumsum(np.interp(clock, frames, f0)) * (2 * np.pi / _RATE)
        # A register change changes the number of partials. Keep it from changing
        # the random sequence that shapes fricatives and breath.
        phase_rng, noise_rng = np.random.default_rng(seed).spawn(2)
        offsets = -0.41 * np.pi * np.log(k) + phase_rng.normal(0, 0.22, len(k))
        y = np.zeros(n)
        for harmonic, offset, amp in zip(k, offsets, voice.T):
            if amp.max() > 1e-9:
                y += np.interp(clock, frames, amp) * np.sin(harmonic * phase + offset)
        if noise_gain:
            y += noise_gain * _noise(warp(self._noise_levels), n, noise_rng)
        return _resample(y, _RATE, sample_rate)[:count].astype(np.float32)
