# SPDX-License-Identifier: AGPL-3.0-only
"""An editable Surge wavetable made from the G-minor theme's electron cloud."""

import numpy as np
from paths import read_score
from performance import Cloud


def contours():
    score = read_score()
    cloud = Cloud(score)
    # Interpolate the measured spectra in order of internuclear distance. Rotate the
    # first partial to a common phase so scanning through the frames keeps its pitch.
    rows = [round(s["t"] / score["step"]) for s in sorted(score["stops"], key=lambda s: s["R"])]
    partials = np.arange(1, 49)
    h = cloud.H[rows, : len(partials)]
    h *= np.exp(-1j * np.angle(h[:, :1]) * partials)
    x = np.linspace(0, len(rows) - 1, 48)
    positions = np.arange(len(rows))
    mag = np.array([np.interp(x, positions, np.abs(col)) for col in h.T]).T
    phase = np.array([np.interp(x, positions, np.unwrap(np.angle(col))) for col in h.T]).T
    # Move the spectral emphasis across the lower partials while the note opens.
    focus = np.linspace(2.0, 8.0, len(x))[:, None]
    amp = mag**0.64 / partials**0.64 * (1 + 1.6 * np.exp(-0.5 * ((partials - focus) / 1.68) ** 2))
    spec = amp * np.exp(1j * phase)
    wave = np.fft.irfft(np.pad(spec, ((0, 0), (1, 0))), n=512)
    return np.rint(15300 * wave / np.abs(wave).max(axis=1, keepdims=True)).astype("<i2")
