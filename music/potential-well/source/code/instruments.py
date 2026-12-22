# SPDX-License-Identifier: AGPL-3.0-only
"""Kick and SubDrop from Skiaphon tools/sound/engine/synth.py. All samples are PCM AIFF."""

import os
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, oaconvolve, resample_poly, sosfilt

SR = 44100
PACKS = Path(os.environ.get("ABLETON_PACKS", Path.home() / "Music/Ableton/Factory Packs"))
_irs = {}


@lru_cache(None)
def region(path):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, axis=1)
    if sr != SR:
        ratio = Fraction(SR, sr).limit_denominator(1000)
        x = resample_poly(x, ratio.numerator, ratio.denominator, axis=0)
    return np.ascontiguousarray(x, dtype=np.float32)


def _read(path):
    return region(PACKS / path)


def convolve(buf: np.ndarray, ir: str, wet: float) -> np.ndarray:
    """The wet signal of a convolution reverb, from a recorded impulse response."""
    if ir not in _irs:
        h = _read(ir)
        _irs[ir] = h / (np.sqrt((h**2).sum(axis=0, keepdims=True)) + 1e-9)
    h = _irs[ir]
    wet_l = oaconvolve(buf[:, 0], h[:, 0])[: len(buf)]  # overlap-add: a long track, a short room
    wet_r = oaconvolve(buf[:, 1], h[:, 1])[: len(buf)]
    return np.stack([wet_l, wet_r], axis=1).astype(np.float32) * wet


def bandnoise(rng, n: int, lo: float, hi: float, channels=2) -> np.ndarray:
    sos = butter(4, [lo, min(hi, SR * 0.45)], "band", fs=SR, output="sos")
    return sosfilt(sos, rng.standard_normal((n, channels)), axis=0)


def _stereo(y: np.ndarray, width: float) -> np.ndarray:
    """Mono to stereo; width delays the right side by up to 12 ms."""
    y = y.astype(np.float32)
    d = int(width * 0.012 * SR)
    right = np.concatenate([np.zeros(d, np.float32), y[:-d]]) if d else y
    return np.stack([y, right], axis=1)


class Kick:
    """Darkness's fitted kick (patches/kick.json), with the note it lands on as f_end."""

    def __init__(
        self,
        f_end=49.08,
        length=0.32,
        drive=0.33,
        c2=0.04,
        body_gain=0.78,
        sweep=((2678.5, 0.00121), (99.5, 0.00383), (247.5, 0.01118)),
        attack=0.00245,
        decay=0.388,
        fade_start=0.161,
        fade_len=0.1135,
        click=(600, 2500, 0.00172, 1.26),
        snap=(3000, 16000, 0.00249, 0.187),
        seed=0,
    ):
        self.__dict__.update({k: v for k, v in locals().items() if k != "self"})
        self.cache: dict[int, np.ndarray] = {}

    def _hit(self) -> np.ndarray:
        n = int(self.length * SR)
        t = np.arange(n) / SR
        f = self.f_end + sum(a * np.exp(-t / tau) for a, tau in self.sweep)
        ph = 2 * np.pi * np.cumsum(f) / SR
        body = np.sin(ph) + self.c2 * np.sin(2 * ph)
        env = (1 - np.exp(-t / self.attack)) * np.exp(-t / self.decay)
        fade = np.clip((t - self.fade_start) / self.fade_len, 0, 1)
        env *= 0.5 * (1 + np.cos(np.pi * fade))
        body *= env * self.body_gain
        body = np.tanh(body * (1 + 3 * self.drive)) / np.tanh(1 + 3 * self.drive)
        rng = np.random.default_rng(self.seed)
        out = np.stack([body, body], axis=1)
        for lo, hi, dec, gain in (self.click, self.snap):
            out += bandnoise(rng, n, lo, hi) * np.exp(-t / dec)[:, None] * gain * 0.25
        return (out / np.abs(out).max()).astype(np.float32)

    def voice(self, key: float = 36, vel: int = 127, dur: float | None = None) -> np.ndarray:
        if 0 not in self.cache:
            self.cache[0] = self._hit()
        return self.cache[0] * (vel / 127) ** 1.2


class SubDrop:
    """A sine falling from `key` by `fall` semitones over the note: the floor going out."""

    def __init__(self, fall=13.0, curve=3.0):
        self.fall, self.curve = fall, curve

    def voice(self, key=36, vel=100, dur=2.0) -> np.ndarray:
        n = int(dur * SR)
        k = np.linspace(0, 1, n)
        f = 440 * 2 ** (
            (key - self.fall * (1 - np.exp(-self.curve * k)) / (1 - np.exp(-self.curve)) - 69) / 12
        )
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * (1 - k) ** 1.5 * np.minimum(1, k * SR / 200)
        return _stereo(y * (vel / 127), 0)
