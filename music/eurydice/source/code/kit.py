# SPDX-License-Identifier: AGPL-3.0-only
"""Factory one-shots. Two layers share a single velocity-sensitive pad."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal
from parts import SR

from setloom.sampler import read_sample_region, repitch

PACKS = Path(
    os.environ.get("ABLETON_PACKS", Path.home() / "Music/Ableton/Factory Packs")
).expanduser()
IR_ROOT = PACKS / "Convolution Reverb/IRs"


def filt(x: np.ndarray, hz, kind: str, order: int = 2) -> np.ndarray:
    return signal.sosfilt(
        signal.butter(order, hz, fs=SR, btype=kind, output="sos"), x, axis=0
    ).astype(np.float32)


def hp(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    return filt(x, hz, "highpass", order)


def lp(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    return filt(x, hz, "lowpass", order)


def bp(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    return filt(x, [lo, hi], "bandpass", order)


def eq(x: np.ndarray, fc: float, gain_db: float, q: float = 0.85) -> np.ndarray:
    b, a = signal.iirpeak(fc, q, fs=SR)
    return (x + (10.0 ** (gain_db / 20.0) - 1.0) * signal.lfilter(b, a, x, axis=0)).astype(
        np.float32
    )


def peak_norm(x: np.ndarray, target: float = 1.0) -> np.ndarray:
    mx = float(np.max(np.abs(x)))
    return (x * (target / max(mx, 1e-8))).astype(np.float32)


def stereo_w(x: np.ndarray, width: float) -> np.ndarray:
    mid = x.mean(axis=1, keepdims=True)
    return (mid + (x - mid) * width).astype(np.float32)


def pan(x: np.ndarray, pos: float) -> np.ndarray:
    pos = float(np.clip(pos, -0.95, 0.95))
    return (x * np.sqrt(np.array([1.0 - pos, 1.0 + pos], dtype=np.float32))).astype(np.float32)


def add_buf(*arrs: np.ndarray) -> np.ndarray:
    n = max(len(a) for a in arrs)
    out = np.zeros((n, 2), dtype=np.float32)
    for a in arrs:
        out[: len(a)] += a
    return out


def load_shot(
    rel_path: str, dur_s: float, *, ratio: float = 1.0, fade_out_s: float = 0.018
) -> np.ndarray:
    x = read_sample_region(PACKS / rel_path, sample_rate=SR)
    if x.ndim == 1:
        x = np.column_stack([x, x])
    mx = float(np.max(np.abs(x)))
    onset = max(0, int(np.argmax(np.abs(x).max(axis=1) > 0.012 * mx)) - 10)
    x = x[onset:]
    n = min(round(dur_s * SR), max(16, int(len(x) / ratio)))
    y = repitch(x, ratio, n) if ratio != 1.0 else x[:n].copy()
    nf = min(len(y), max(4, round(fade_out_s * SR)))
    y[-nf:] *= np.linspace(1.0, 0.0, nf, dtype=np.float32)[:, None]
    return peak_norm(y, 1.0)


# tid: (root_midi, nominal_peak, vel_curve, base_pan)
PADS = {
    1: (36, 0.94, 0.45, 0.00),
    2: (35, 0.24, 1.05, 0.00),
    3: (37, 0.14, 1.20, 0.14),
    4: (39, 0.34, 1.15, 0.00),
    5: (38, 0.26, 1.25, -0.06),
    6: (42, 0.16, 1.35, -0.16),
    7: (46, 0.22, 1.12, 0.14),
    8: (70, 0.13, 1.25, 0.32),
    9: (41, 0.19, 1.15, -0.14),
    10: (63, 0.14, 1.20, 0.24),
    11: (49, 0.17, 1.05, 0.00),
}


@lru_cache
def build_kit() -> dict[int, np.ndarray]:
    kit: dict[int, np.ndarray] = {}

    # Kick with separate midrange body and a short attack.
    k = load_shot(
        "Drum Essentials/Samples/Drums/Kick/Kick FutureProof.aif",
        0.334,
        ratio=0.953,
        fade_out_s=0.068,
    )
    k = stereo_w(k, 0.0)
    k = lp(eq(eq(hp(k, 28.0, 2), 93.0, -0.95, 1.12), 49.0, +2.17, 1.09), 3470.0, 2)
    click = bp(
        load_shot(
            "Drum Machines/Samples/Combined/Kick-909.aif", 0.011, ratio=0.92, fade_out_s=0.008
        ),
        900.0,
        2200.0,
        2,
    )
    chest = bp(
        load_shot(
            "Drum Machines/Samples/Combined/Kick-909.aif", 0.089, ratio=1.22, fade_out_s=0.051
        ),
        116,
        490,
        2,
    )
    kit[1] = add_buf(k, peak_norm(stereo_w(chest, 0), 0.272), peak_norm(stereo_w(click, 0), 0.205))

    # 2. Intro/Bridge muted sub thump
    th = load_shot(
        "Drum Essentials/Samples/Drums/Kick/Kick 808 Thud.aif", 0.20, ratio=0.98, fade_out_s=0.060
    )
    kit[2] = lp(hp(stereo_w(th, 0.0), 34.0, 2), 282.0, 2)

    # 3. Syncopated woody clockwork rim
    kit[3] = bp(
        load_shot("Drum Machines/Samples/Rim/Rim-909.aif", 0.052, ratio=0.86, fade_out_s=0.015),
        650.0,
        6800.0,
        2,
    )

    c1 = load_shot(
        "Build and Drop/Samples/One Shots/Clap/Clap Chopped.aif",
        0.125,
        ratio=1.02,
        fade_out_s=0.040,
    )
    c2 = load_shot(
        "Drive and Glow/Samples/One Shots/Drums/Clap/Clap Ganti.aif",
        0.115,
        ratio=0.98,
        fade_out_s=0.036,
    )
    c2_l = np.pad(peak_norm(c2, 0.54), ((140, 0), (0, 0)))
    c2_r = np.pad(peak_norm(c2, 0.52), ((310, 0), (0, 0)))
    c2_wide = np.zeros((max(len(c2_l), len(c2_r)), 2), dtype=np.float32)
    c2_wide[: len(c2_l), 0] = c2_l[:, 0]
    c2_wide[: len(c2_r), 1] = c2_r[:, 1]
    cl = add_buf(peak_norm(c1, 0.80), c2_wide)
    cl = lp(
        eq(eq(eq(hp(cl, 580.0, 2), 1150.0, +1.8, 0.95), 5400.0, +2.2, 0.85), 10200.0, +3.4, 0.75),
        14500.0,
        2,
    )
    kit[4] = stereo_w(cl, 0.96)

    # 5. Snare fill roll
    s1 = load_shot(
        "Drum Machines/Samples/Combined/Snare-909.aif", 0.156, ratio=0.919, fade_out_s=0.048
    )
    s2 = load_shot(
        "Build and Drop/Samples/One Shots/Snare/Snare 909 Soft.aif",
        0.135,
        ratio=1.05,
        fade_out_s=0.045,
    )
    kit[5] = bp(add_buf(peak_norm(s1, 0.65), peak_norm(s2, 0.48)), 280.0, 11200.0, 2)

    # 6. Crisp 16th closed hi-hat pickup
    kit[6] = lp(
        hp(
            load_shot(
                "Drive and Glow/Samples/One Shots/Drums/Hihat/Hihat Closed Machine Nectarine.aif",
                0.048,
                ratio=1.04,
                fade_out_s=0.016,
            ),
            5200.0,
            2,
        ),
        16000.0,
        2,
    )

    oh1 = load_shot(
        "Drum Machines/Samples/Open Hihat/Hihat-909-Open.aif", 0.183, ratio=0.912, fade_out_s=0.052
    )
    oh2 = load_shot(
        "Build and Drop/Samples/One Shots/Hihat/Hihat Open Interloper Noise.aif",
        0.148,
        ratio=1.00,
        fade_out_s=0.050,
    )
    oh = add_buf(peak_norm(oh1, 0.62), peak_norm(oh2, 0.56))
    oh = lp(eq(eq(hp(oh, 3160.0, 2), 7200.0, -1.8, 0.90), 11500.0, +1.0, 0.75), 14500.0, 2)
    kit[7] = stereo_w(oh, 0.90)

    # 8. Silky 16th micro-shaker & tambourine shimmer
    sh1 = load_shot(
        "Beat Tools/Samples/One-Shots/Drums/Shaker/Shaker Tamb Layer.aif",
        0.080,
        ratio=1.08,
        fade_out_s=0.026,
    )
    sh2 = load_shot(
        "Beat Tools/Samples/One-Shots/Drums/Tambourine/Tambourine Mid Shake.aif",
        0.084,
        ratio=1.02,
        fade_out_s=0.026,
    )
    kit[8] = stereo_w(
        lp(
            eq(
                hp(add_buf(peak_norm(sh1, 0.58), peak_norm(sh2, 0.54)), 4800.0, 2),
                10800.0,
                +1.0,
                0.75,
            ),
            15200.0,
            2,
        ),
        0.92,
    )

    # 9. Muted low tribal tom
    t9 = load_shot(
        "Drum Machines/Samples/Combined/Tom-909-Low.aif", 0.175, ratio=0.92, fade_out_s=0.048
    )
    t8 = load_shot(
        "Drum Essentials/Samples/Drums/Tom/Tom-808-Low.aif", 0.185, ratio=0.95, fade_out_s=0.052
    )
    kit[9] = lp(
        hp(stereo_w(add_buf(peak_norm(t9, 0.58), peak_norm(t8, 0.46)), 0.15), 62.0, 2), 420.0, 3
    )

    # 10. Clockwork woody conga/perc ping
    kit[10] = bp(
        load_shot(
            "Drive and Glow/Samples/One Shots/Drums/Conga/Congas Lide 1.aif",
            0.125,
            ratio=1.08,
            fade_out_s=0.036,
        ),
        220.0,
        3800.0,
        2,
    )

    # 11. Wide downbeat crash impact
    kit[11] = stereo_w(
        bp(
            load_shot(
                "Build and Drop/Samples/One Shots/Cymbal/Crash Bronze.aif",
                2.65,
                ratio=0.90,
                fade_out_s=0.65,
            ),
            1600.0,
            13800.0,
            2,
        ),
        1.15,
    )

    return {tid: peak_norm(buf, PADS[tid][1]) for tid, buf in kit.items()}


def render_drums(
    tid: int, events: list[tuple[float, float, int, int]], n_samples: int
) -> np.ndarray:
    out = np.zeros((n_samples, 2), dtype=np.float32)
    if not events:
        return out
    kit = build_kit()
    src = kit[tid]
    root, _, curve, base_pan = PADS[tid]
    for j, (t, u, p, v) in enumerate(events):
        ratio = 2.0 ** ((p - root) / 12.0)
        hit = src if p == root else repitch(src, ratio, max(8, int(len(src) / ratio)))
        hit = hit * ((max(1, v) / 110.0) ** curve)
        if tid == 7:
            # On the open hat the note-off is the pedal closing.
            gate = max(1, round((u - t) * SR))
            if gate < len(hit):
                hit = hit[:gate].copy()
                release = min(gate, round(0.046 * SR))
                hit[-release:] *= np.cos(np.linspace(0, np.pi / 2, release)[:, None]) ** 2
        # Choke consecutive hi-hat/shaker hits cleanly
        if tid in (6, 7, 8) and j + 1 < len(events):
            max_len = max(8, round((events[j + 1][0] - t) * SR))
            if max_len < len(hit):
                hit = hit[:max_len].copy()
                fade = min(len(hit), 180)
                hit[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
        if tid in (3, 6, 8, 10):
            hit = pan(hit, base_pan * ((-1) ** j))
        elif base_pan != 0.0:
            hit = pan(hit, base_pan)
        pos = round(t * SR)
        if pos >= n_samples:
            continue
        if pos < 0:
            hit = hit[-pos:]
            pos = 0
        ln = min(n_samples - pos, len(hit))
        if ln > 0:
            out[pos : pos + ln] += hit[:ln]
    return out
