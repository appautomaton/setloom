# SPDX-License-Identifier: AGPL-3.0-only
"""Stereo bus with true-peak lookahead and a codec check in memory."""

import io
import subprocess

import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from parts import N as FRAMES, SR

from setloom.audio import integrated_lufs, true_peak_amp
from setloom.audition.media import encode_preview_array


def level(x):
    return float(integrated_lufs(x, sample_rate=SR))


def dbfs(x):
    return 20 * float(np.log10(max(1e-12, x)))


def truepeak(x):
    out = np.empty(len(x), "f")
    for a in range(0, len(x), 8 * SR):
        b = min(len(x), a + 8 * SR)
        start = max(0, a - 96)
        out[a:b] = true_peak_amp(x[start : b + 96])[a - start : b - start]
    return out


def codec(y):
    # Non-seekable transport only. The check never opens an MP3 file.
    buf = subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "f32le",
            "-ar",
            str(SR),
            "-ac",
            "2",
            "-i",
            "pipe:0",
            "-c:a",
            "libmp3lame",
            "-q:a",
            "0",
            "-f",
            "mp3",
            "pipe:1",
        ],
        input=y.astype("<f4", copy=False).tobytes(),
        stdout=subprocess.PIPE,
        check=True,
    ).stdout
    z, s = sf.read(io.BytesIO(buf), dtype="float32", always_2d=True)
    assert s == SR
    return z[1105 : 1105 + len(y)]


def finish(x, dst, target=-12.4, ceiling=-1.82):
    assert x.shape == (FRAMES, 2) and np.isfinite(x).all()
    source = level(x)
    # Hold over several bass half-cycles. The linked envelope looks 12 ms
    # forward and 38 ms back. A second moving average softens the release.
    future = maximum_filter1d(truepeak(x), 2401, origin=624)
    max_pre = ceiling + 1.75 - dbfs(future.max())
    goal = min(target, source + max_pre - 0.11)
    target = goal
    pre = target - source
    for trial in range(5):
        for _ in range(10):
            pre = min(pre, max_pre)
            g = 10 ** (pre / 20)
            reduction = np.minimum(1.0, 10 ** (ceiling / 20) / (future * g + 1e-10))
            fast = uniform_filter1d(reduction, 885)
            slow = uniform_filter1d(reduction, 4081, origin=2040)
            factor = np.minimum(fast, slow)
            y = (x * (g * factor[:, None])).astype("f")
            measured = level(y)
            print(
                "gain",
                round(pre, 3),
                "ceiling",
                round(ceiling, 3),
                "LUFS",
                round(measured, 4),
                flush=True,
            )
            if abs(target - measured) < 0.006 or (pre >= max_pre and measured < target):
                goal = min(goal, measured + 0.008)
                break
            if _ < 9:
                pre += min(2.5, max(-2.5, 1.76 * (target - measured)))
        decoded = codec(y)
        tp = dbfs(truepeak(decoded).max())
        actual = level(decoded)
        print("codec", round(actual, 4), round(tp, 4), flush=True)
        if tp <= -1.055 and abs(actual - goal) < 0.026:
            break
        if tp > -1.055:
            ceiling -= tp + 1.16
            max_pre = ceiling + 1.75 - dbfs(future.max())
            goal = min(goal, source + max_pre - 0.11)
        # Allow for psychoacoustic coding loss on the next pass.
        if abs(actual - goal) >= 0.026:
            target = goal + measured - actual
    else:
        raise RuntimeError("Failed to meet output specification")
    encode_preview_array(y, SR, dst, vbr_quality=0, reuse=False)
    return dict(
        input_lufs=source,
        pre_db=pre,
        limiter_dbtp=ceiling,
        predicted_dbtp=tp,
        predicted_lufs=actual,
        attenuation_db=[dbfs(q) for q in np.percentile(factor, [0, 1, 10, 50])],
    )
