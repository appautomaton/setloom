# SPDX-License-Identifier: AGPL-3.0-only
"""Read passages of a recording that is either a file or already in memory."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import soundfile as sf

Audio = str | Path | tuple[np.ndarray, int]


@dataclass(frozen=True)
class Recording:
    """What inspection needs to know before it reads any samples."""

    name: str
    path: Path | None
    sample_rate: int
    frames: int
    channels: int
    samples: np.ndarray | None = field(default=None, repr=False, compare=False)

    @classmethod
    def open(cls, audio: Audio) -> Recording:
        """Accept a path, or ``(samples, sample_rate)`` with float samples.

        ``samples`` is mono ``(frames,)`` or ``(frames, channels)``, as ``soundfile`` returns it.
        """
        if isinstance(audio, (str, Path)):
            path = Path(audio)
            info = sf.info(path)
            return cls(path.name, path, info.samplerate, info.frames, info.channels)
        if not (isinstance(audio, tuple) and len(audio) == 2):
            raise TypeError("Pass a path, or audio in memory as (samples, sample_rate)")
        samples, rate = np.asarray(audio[0]), audio[1]
        if isinstance(rate, bool) or not isinstance(rate, (int, np.integer)) or rate <= 0:
            raise ValueError(f"The sample rate must be a positive integer, got {rate!r}")
        if samples.dtype.kind != "f":
            raise ValueError(f"Audio in memory must be float, with 1.0 at full scale: {samples.dtype}")
        if samples.ndim == 1:
            samples = samples[:, None]
        if samples.ndim != 2 or not 1 <= samples.shape[1] <= 32:
            raise ValueError(f"Expected (frames,) or (frames, channels), got {samples.shape}")
        return cls("audio in memory", None, int(rate), *samples.shape, samples)

    def read(self, start: int = 0, stop: int | None = None) -> np.ndarray:
        """Return frames ``start`` to ``stop`` as a new float32 array of ``(frames, channels)``."""
        if self.samples is not None:
            return self.samples[start:stop].astype(np.float32)
        return sf.read(self.path, start=start, stop=stop, dtype="float32", always_2d=True)[0]
