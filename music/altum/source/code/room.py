# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np
from drums import IR_ROOT, bp, eq, hp, lp, pan, stereo_w
from play import load_midi, perform_instrument
from scipy import signal
from session import BAR, SCORE_DIR, SR, STEP, track_files

from setloom.audio import load_impulse_response


def lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x * x) + 1e-18))


def db(v: float) -> float:
    return float(20.0 * np.log10(max(v, 1e-9)))


def idx(t_s: float) -> int:
    return round(t_s * SR)


def bar_curve(first_bar: float, n: int, points: list[tuple[float, float]]) -> np.ndarray:
    bars, vals = zip(*points)
    b_axis = first_bar + np.arange(n, dtype=np.float32) / (BAR * SR)
    return np.interp(b_axis, bars, vals).astype(np.float32)


def kick_sidechain(
    kick_events: list[tuple[float, float, int, int]], start_s: float, n: int
) -> np.ndarray:
    """Sidechain envelope strictly keyed by editable MIDI kick notes (01_kick.mid)."""
    duck = np.zeros(n, dtype=np.float32)
    t = np.arange(idx(0.42), dtype=np.float32) / SR
    shape = np.interp(
        t,
        [0.0, 0.004, 0.048, 0.110, 0.185, 0.275, 0.390],
        [0.25, 1.0, 1.0, 0.82, 0.42, 0.12, 0.0],
    ).astype(np.float32)
    for a, _b, _p, v in kick_events:
        k = idx(a - start_s)
        lo = max(0, -k)
        hi = min(len(shape), n - k)
        if hi > lo:
            duck[k + lo : k + hi] = np.maximum(
                duck[k + lo : k + hi], shape[lo:hi] * min(1.0, v / 110.0)
            )
    return duck


def env_detect(x: np.ndarray, thresh_db: float = -30.0) -> np.ndarray:
    pwr = np.mean(x * x, axis=1)
    a_fast = np.exp(-1.0 / (0.008 * SR))
    a_slow = np.exp(-1.0 / (0.095 * SR))
    e_f = signal.lfilter([1.0 - a_fast], [1.0, -a_fast], pwr).astype(np.float32)
    e_s = signal.lfilter([1.0 - a_slow], [1.0, -a_slow], pwr).astype(np.float32)
    r = np.sqrt(np.maximum(e_f, e_s) + 1e-14)
    return (r / (r + lin(thresh_db))).astype(np.float32)


@lru_cache
def cached_ir(rel_path: str, pre_ms: float, hp_hz: float, dur_s: float) -> np.ndarray:
    ir = load_impulse_response(
        IR_ROOT / rel_path,
        sample_rate=SR,
        trim_direct_ms=2.5,
        highpass_hz=hp_hz,
        predelay_ms=pre_ms,
    )[: idx(dur_s)]
    nf = min(len(ir) // 3, idx(0.22))
    ir[-nf:] *= np.linspace(1.0, 0.0, nf, dtype=np.float32)[:, None]
    return ir.astype(np.float32)


def hall_send(
    x: np.ndarray, rel_path: str, lo_hz: float, hi_hz: float, pre_ms: float, dur_s: float
) -> np.ndarray:
    inp = bp(x, lo_hz, hi_hz, order=2)
    if float(np.max(np.abs(inp))) < 1e-7:
        return np.zeros_like(x)
    wet = signal.oaconvolve(inp, cached_ir(rel_path, pre_ms, lo_hz, dur_s), axes=0)[
        : len(x)
    ].astype(np.float32)
    return (wet * (rms(inp) / max(rms(wet), 1e-7))).astype(np.float32)


def ping_pong(
    x: np.ndarray,
    steps: float,
    level: float,
    feedback: float,
    taps: int,
    *,
    start_left: bool = True,
    lo_hz: float = 260.0,
    hi_hz: float = 4800.0,
) -> np.ndarray:
    y = bp(x, lo_hz, hi_hz, order=2)
    out = np.zeros_like(x)
    g = level
    for k in range(taps):
        off = idx((k + 1) * steps * STEP + (0.0025 if k % 2 else 0.0))
        if off >= len(out):
            break
        side = (k + int(not start_left)) % 2
        out[off:, side] += g * (0.88 * y[:-off, 1 - side] + 0.18 * y[:-off, side])
        out[off:, 1 - side] += g * 0.16 * y[:-off, side]
        g *= feedback
        y = lp(y, max(900.0, hi_hz / (1.0 + 0.11 * k)), order=1)
    return out


def mod_chorus(
    x: np.ndarray, base_ms: float = 15.0, depth_ms: float = 2.4, rate_hz: float = 0.38
) -> np.ndarray:
    """Smooth stereo modulated diffusion for wet returns (keeps dry core un-comb-filtered)."""
    out = np.zeros_like(x)
    chunk = SR * 4
    for s0 in range(0, len(x), chunk):
        t = np.arange(s0, min(len(x), s0 + chunk))
        for ch, ph in enumerate((0.0, 2.15)):
            lfo = np.sin(2.0 * np.pi * (rate_hz + 0.07 * ch) * t / SR + ph)
            q = t - SR * 0.001 * (base_ms + depth_ms * lfo)
            k = np.floor(q).astype(np.int64)
            f = (q - k).astype(np.float32)
            k0 = np.clip(k, 0, len(x) - 2)
            out[s0 : s0 + len(t), ch] = ((1.0 - f) * x[k0, 1 - ch] + f * x[k0 + 1, 1 - ch]) * (
                k >= 0
            )
    return out


# One isolated instrument host per worker.
def player_job(q):
    import os
    import tempfile

    tid, path, first_bar, start_s, dur_s, sc = q
    with tempfile.TemporaryDirectory(dir=path.parent.parent) as home:
        os.environ["SETLOOM_SURGE_HOME"] = home
        x = perform_instrument(tid, path, start_s=start_s, duration_s=dur_s)
        return tid, process_strip(tid, x, float(first_bar), sc)


def perform_window(
    first_bar: int = 1, end_bar: int = 177, folder: Path = SCORE_DIR, verbose: bool = False
) -> dict[int | str, np.ndarray]:
    start_s = (first_bar - 1) * BAR
    dur_s = (end_bar - first_bar) * BAR
    tracks = track_files(folder)
    sc = kick_sidechain(load_midi(tracks[1]), start_s, round(dur_s * SR))
    y: dict[int | str, np.ndarray] = {}
    # Each CPU worker owns its own Surge instance inside this single
    # sandboxed rendering job. Return individual performances through RAM.
    import concurrent.futures
    import multiprocessing
    from concurrent.futures import ProcessPoolExecutor

    heavy = [13, 19, 17, 16, 21, 12, 15, 18, 20, 22, 23, 24, 25, 26, 27]
    order = heavy + [i for i in tracks if i not in heavy]
    with ProcessPoolExecutor(
        max_workers=5, mp_context=multiprocessing.get_context("spawn")
    ) as pool:
        futures = [
            pool.submit(player_job, (i, tracks[i], first_bar, start_s, dur_s, sc)) for i in order
        ]
        for future in concurrent.futures.as_completed(futures):
            tid, v = future.result()
            y[tid] = v
            if verbose:
                print("played", tid, round(db(rms(v)), 2), flush=True)
    del futures, future, v
    y = dict(sorted(y.items()))
    out = build_returns(y, first_bar=float(first_bar), sc=sc)
    return out


# Gain is set against a played note on each instrument, before the shared sends.
TRIMS = [
    -99,
    -1.45,
    4.2,
    4.7,
    1.1,
    2.0,
    3.2,
    1.55,
    3.9,
    -0.3,
    1.1,
    -2.2,
    -0.25,
    0.8,
    -0.5,
    -3,
    -2.8,
    -2.3,
    -4.2,
    0.95,
    -2.8,
    -2.6,
    -1.1,
    -2.3,
    -3.3,
    -2.9,
    -4.6,
    0.65,
    -4.7,
    -4.4,
    -0.55,
    -5.4,
    -2.1,
]
FADERS = {
    1: [
        (9, 0.67),
        (16.9, 0.91),
        (17, 1),
        (48, 1),
        (57, 1.025),
        (88, 1),
        (121, 1.04),
        (152, 1),
        (161, 0.94),
        (168, 0.64),
    ],
    12: [
        (13, 0.75),
        (22, 1),
        (48, 0.98),
        (57, 1.03),
        (88, 0.99),
        (121, 1.01),
        (152, 1.025),
        (161, 0.91),
        (168, 0.7),
    ],
    13: [
        (9, 0.39),
        (16, 0.73),
        (24, 1),
        (32, 0.91),
        (44, 0.94),
        (57, 1),
        (70, 1.08),
        (81, 1.03),
        (88, 1),
        (121, 1.04),
        (140, 1.09),
        (152, 1),
        (160, 0.84),
        (168, 0.57),
    ],
    15: [
        (1, 0.78),
        (7, 0.97),
        (33, 0.76),
        (47, 0.92),
        (49, 0.83),
        (55, 1.05),
        (85, 0.84),
        (89, 1.07),
        (97, 0.93),
        (109, 0.94),
        (119, 0.88),
        (121, 0.77),
        (141, 0.89),
        (150, 0.76),
        (169, 0.61),
    ],
    16: [
        (17, 0.51),
        (25, 0.88),
        (33, 1),
        (47, 0.78),
        (57, 0.81),
        (73, 0.61),
        (87, 0.77),
        (105, 0.55),
        (117, 0.97),
        (121, 0.71),
        (141, 0.67),
        (152, 0.94),
        (163, 0.44),
    ],
    17: [
        (1, 0.54),
        (6, 1.02),
        (25, 0.86),
        (33, 1.03),
        (41, 0.92),
        (65, 0.89),
        (89, 1.09),
        (105, 0.92),
        (118, 1.2),
        (121, 1.03),
        (136, 1.06),
        (141, 1.09),
        (152, 0.75),
        (169, 0.72),
        (174, 0.39),
    ],
    18: [
        (1, 0.72),
        (41, 0.87),
        (49, 1.04),
        (77, 0.65),
        (89, 1.08),
        (113, 1.12),
        (121, 0.93),
        (146, 0.78),
        (169, 0.55),
    ],
    19: [
        (25, 0.72),
        (33, 0.94),
        (43, 0.93),
        (49, 0.93),
        (57, 1.1),
        (71, 1),
        (77, 1.08),
        (85, 1.01),
        (93, 0.87),
        (101, 0.96),
        (109, 0.94),
        (117, 1.06),
        (121, 1.09),
        (132, 1.1),
        (142, 1.12),
        (149, 0.91),
        (157, 0.68),
    ],
    20: [
        (77, 0.78),
        (89, 1.11),
        (97, 1.12),
        (103, 1.04),
        (113, 0.85),
        (121, 0.75),
        (131, 0.84),
        (142, 0.93),
    ],
    21: [
        (33, 0.7),
        (41, 0.92),
        (47, 0.99),
        (57, 0.9),
        (65, 0.92),
        (72, 1.18),
        (75, 1.1),
        (78, 0.79),
        (81, 1.14),
        (87, 0.91),
        (113, 0.41),
        (119, 1.09),
        (121, 0.89),
        (137, 0.75),
        (144, 0.79),
        (152, 0.97),
    ],
    23: [
        (1, 1.15),
        (9, 1.07),
        (21, 1.03),
        (33, 0.87),
        (48, 0.93),
        (57, 0.81),
        (73, 0.94),
        (89, 1),
        (105, 1),
        (121, 0.86),
        (149, 0.82),
        (157, 1.09),
        (169, 0.72),
        (174, 0.61),
    ],
    25: [
        (1, 0.47),
        (33, 0.85),
        (45, 0.77),
        (50, 0.41),
        (55.7, 1.17),
        (57, 0.77),
        (70, 0.58),
        (89, 0.71),
        (104, 0.73),
        (111, 0.28),
        (117, 0.88),
        (120.4, 1.25),
        (121, 0.64),
        (136, 0.77),
        (153, 0.89),
        (169, 0.4),
    ],
    27: [
        (16, 0.08),
        (17, 0.19),
        (21, 0.36),
        (24, 0.43),
        (25, 0.31),
        (32, 0.58),
        (33, 0.46),
        (39, 0.62),
        (41, 0.49),
        (45, 0.71),
        (47.72, 0.48),
        (48, 0.12),
        (51, 0.19),
        (53, 0.39),
        (55, 0.79),
        (56.31, 0.93),
        (56.93, 0.1),
        (57, 1.07),
        (60, 1.13),
        (63, 0.99),
        (65, 1.12),
        (68, 1.15),
        (71, 1.21),
        (73, 1.33),
        (76, 1.26),
        (77, 1.08),
        (81, 1.22),
        (84, 1.28),
        (87, 1.07),
        (88.65, 0.45),
        (93, 0.27),
        (98, 0.39),
        (102, 0.54),
        (105, 0.45),
        (109, 0.60),
        (113, 0.81),
        (117, 1.06),
        (119.87, 1.22),
        (120.22, 0.49),
        (120.92, 0.12),
        (121, 1.12),
        (124, 1.20),
        (128, 1.18),
        (129, 1.19),
        (132, 1.27),
        (135, 1.16),
        (137, 1.22),
        (141, 1.31),
        (144, 1.35),
        (145, 1.18),
        (149, 1.23),
        (152, 0.90),
        (153, 0.74),
        (158, 0.58),
        (161, 0.45),
        (164, 0.29),
        (167, 0.17),
        (168, 0),
    ],
    29: [
        (5, 0.65),
        (51, 0.8),
        (89, 1.09),
        (97, 1.01),
        (109, 0.95),
        (121, 0.67),
        (149, 0.71),
        (169, 0.61),
    ],
    30: [
        (1, 1.23),
        (5, 1.03),
        (25, 0.88),
        (84, 0.86),
        (89, 1.11),
        (104, 1.04),
        (127, 0.81),
        (146, 0.85),
        (169, 1.1),
    ],
}


def process_strip(tid, x, first, sc):
    i = tid
    if i == 1:
        x = eq(x, 116, 1.65, 1.1)
        x = 0.85 * np.tanh(1.42 * x)
        cl = bar_curve(first, len(x), [(9, 0.3), (16, 0.72), (17, 1), (160, 1), (168, 0.22)])
        dark = lp(x, 398)
        x = dark + cl[:, None] * (x - dark)
    if i in (4, 6, 7, 8):
        x *= bar_curve(
            first,
            len(x),
            [
                (25, 0.75),
                (41, 0.89),
                (48, 0.78),
                (57, 0.84),
                (73, 0.95),
                (88, 0.88),
                (121, 0.84),
                (137, 0.96),
                (152, 0.84),
                (165, 0.61),
            ],
        )[:, None]
    if i == 4:
        x = eq(x, 4900, -1.82, 0.99)
    if i in (6, 7, 8):
        x = eq(x, 8900, -1.48, 1.19)
    if i == 12:
        x = lp(hp(stereo_w(x, 0), 26), 162)
    if i == 13:
        x = lp(eq(hp(stereo_w(x, 0.11), 61), 163, 2.8, 1.04), 1030)
        x = np.tanh(3.13 * x) * 0.423
    if i == 14:
        x = lp(hp(stereo_w(x, 0.11), 29), 354)
    if i == 15:
        x = eq(hp(x, 111), 478, -1.61, 0.91)
    if i == 16:
        x = pan(bp(x, 154, 3520), -0.17)
    if i in (17, 18):
        x = eq(hp(x, 181 if i == 17 else 498), 1800, -1.82, 1.12)
    if i == 19:
        x = eq(eq(eq(hp(x, 148), 442, 1.65, 1.2), 1710, -1.92, 1.31), 3310, -1.05, 1.6)
        x = 0.64 * x + 0.36 * np.tanh(4.3 * x) / 3.89
    if i == 20:
        x = pan(hp(eq(x, 2870, -2.87, 1.17), 205), 0.13)
    if i == 21:
        x = eq(hp(x, 143), 1760, -1.58, 0.94)
    if i == 22:
        x = pan(bp(x, 188, 3990), 0.22)
    if i in (23, 24):
        x = hp(eq(x, 2980, -1.43, 1.78), 341)
    if i == 25:
        x = hp(eq(x, 3610, -2.83, 1.75), 490)
    if i == 26:
        x = bp(x, 256, 9780)
    if i == 27:
        x = eq(eq(hp(x, 605), 1160, -2.4, 1.26), 3040, 0.98, 0.87)
        x = lp(x, 8230)
        # Keep the two accents together in the centre; let their upper partials widen.
        x = stereo_w(x, 1.02)
        x *= bar_curve(
            first,
            len(x),
            [
                (b + beat, g)
                for b in range(1, 177, 2)
                for beat, g in ((0, 0.86), (0.72, 0.96), (1.45, 1.12), (1.91, 1.02))
            ],
        )[:, None]
    if i in (28, 29):
        x = hp(eq(x, 828, -1.45, 0.93), 114 if i == 28 else 76)
    if i in (30, 31):
        x = hp(x, 272 if i == 30 else 141)
    if i == 32:
        x = eq(hp(x, 213), 2410, -2.4, 1.04)
        x *= bar_curve(
            first,
            len(x),
            [
                (1, 1),
                (117, 1),
                (119.9, 0.83),
                (120.55, 0.77),
                (121.2, 0.97),
                (125, 0.92),
                (129, 1.16),
                (133, 1.21),
                (137, 1.28),
                (143, 1.18),
                (152, 0.96),
            ],
        )[:, None]
    if i in (7, 8, 11):
        x *= bar_curve(
            first,
            len(x),
            [
                (1, 1),
                (57, 1.13),
                (69, 1.06),
                (73, 1.14),
                (89, 1),
                (121, 1.2),
                (129, 1.28),
                (142, 1.26),
                (152, 1.09),
                (160, 1),
            ],
        )[:, None]
    if i == 25:
        x *= bar_curve(
            first,
            len(x),
            [
                (1, 0.93),
                (56, 0.85),
                (89, 0.96),
                (110, 0.83),
                (118, 0.72),
                (120.4, 0.85),
                (121, 0.92),
            ],
        )[:, None]
    if i == 19:
        x *= bar_curve(
            first,
            len(x),
            [
                (33, 1),
                (41, 0.91),
                (48, 0.84),
                (49, 1.02),
                (55, 0.84),
                (57, 0.89),
                (73, 0.87),
                (77, 0.85),
                (88, 0.87),
                (89, 1),
                (113, 0.96),
                (117, 0.87),
                (121, 0.86),
                (128, 0.91),
                (129, 0.79),
                (137, 0.78),
                (145, 0.85),
                (153, 0.88),
            ],
        )[:, None]
    if i in (21, 22, 16):
        x *= bar_curve(
            first,
            len(x),
            [
                (25, 1),
                (45, 0.82),
                (57, 0.72),
                (69, 0.68),
                (73, 0.96),
                (77, 0.75),
                (89, 1),
                (114, 0.81),
                (121, 0.69),
                (137, 0.65),
                (149, 0.78),
                (159, 0.94),
            ],
        )[:, None]
    if i in (25, 26):
        x *= bar_curve(
            first,
            len(x),
            [
                (46, 0.83),
                (50, 0.63),
                (56, 0.53),
                (57, 0.71),
                (83, 0.75),
                (89, 1),
                (105, 0.84),
                (118, 0.59),
                (121, 0.73),
                (138, 0.86),
                (155, 0.71),
                (168, 0.45),
                (169, 0.83),
            ],
        )[:, None]
    if i in FADERS:
        x *= bar_curve(first, len(x), FADERS[i])[:, None]
    side = {
        12: 0.83,
        13: 0.66,
        14: 0.53,
        15: 0.46,
        16: 0.31,
        17: 0.43,
        18: 0.29,
        19: 0.17,
        20: 0.24,
        21: 0.19,
        22: 0.27,
        23: 0.19,
        24: 0.14,
        25: 0.26,
        26: 0.37,
        27: 0.14,
        28: 0.33,
        29: 0.44,
        30: 0.17,
        31: 0.19,
        32: 0.34,
        9: 0.31,
        11: 0.17,
    }.get(i, 0)
    return (x * lin(TRIMS[i]) * (1 - side * sc[:, None])).astype("f")


def build_returns(y, first_bar, sc):
    def auto(*points):
        return bar_curve(first_bar, len(sc), points)[:, None]

    # At both pickups, pull even the sends down before the bass lands.
    breath = auto(
        (1, 1),
        (48.76, 1),
        (49, 0.85),
        (49.42, 1),
        (56.39, 1),
        (56.73, 0.39),
        (56.96, 0.24),
        (57, 1),
        (88.51, 1),
        (88.94, 0.47),
        (89.22, 1),
        (120.32, 1),
        (120.51, 0.56),
        (120.78, 0.13),
        (120.985, 0.14),
        (121, 1),
        (152.62, 1),
        (152.95, 0.43),
        (153, 1),
        (174.2, 1),
        (176.97, 0),
    )
    sc = sc[:, None]
    # D remains beneath the E-flat chord. Let the lower strings open up as the
    # percussion steps back. The quarter-note kick does not leave the floor.
    turn = auto(
        (134, 0),
        (135.55, 0.16),
        (136.58, 0.58),
        (136.88, 0.97),
        (137.37, 1),
        (138.68, 0.68),
        (139.58, 0.43),
        (140.52, 0.15),
        (140.98, 0),
    )
    for i, depth in [
        (6, 0.39),
        (7, 0.53),
        (8, 0.35),
        (16, 0.56),
        (21, 0.48),
        (22, 0.41),
        (24, 0.6),
    ]:
        y[i] *= 1 - depth * turn
    for i, g in [(15, 0.18), (17, 0.19), (28, 0.21), (29, 0.39), (32, 0.16)]:
        y[i] *= 1 + g * turn
    y[13] *= auto(
        (135, 1),
        (136.8, 0.92),
        (137.45, 0.82),
        (139, 0.9),
        (140.76, 0.97),
        (141, 1.11),
        (142.2, 1.06),
        (144, 1),
    )
    y[12] *= auto((135, 1), (137, 0.94), (140.65, 0.96), (141, 1.045), (143, 1))
    # Lean through the pickup. Keep the pitch slide at the top below the next accent.
    y[19] *= auto(
        (129, 1),
        (132, 1.025),
        (134.65, 0.96),
        (136.7, 0.93),
        (137.35, 1),
        (138.4, 1.06),
        (140.92, 0.99),
        (141.82, 0.98),
        (142.25, 0.9),
        (143, 0.98),
        (146, 1),
    )
    solo = y[19] + 0.63 * y[20]
    active = env_detect(solo, -28)[:, None]
    # Let the held D ring throughout the stop. Only bow down under the next sung phrase.
    y[32] *= 1 - active * auto(
        (1, 0.13),
        (119, 0.13),
        (120.98, 0.06),
        (121.21, 0.37),
        (128, 0.32),
        (136, 0.29),
        (143, 0.33),
        (151, 0.18),
    )
    for i, depth in [
        (17, 0.22),
        (16, 0.21),
        (18, 0.28),
        (21, 0.27),
        (23, 0.43),
        (30, 0.36),
        (24, 0.21),
        (27, 0.115),
        (28, 0.17),
    ]:
        y[i] *= 1 - depth * active
    dots = y[23] + 0.82 * y[30] + 0.43 * y[31] + 0.29 * y[3] + 0.32 * y[24]
    arches = (
        y[17]
        + 0.88 * y[18]
        + 0.76 * y[28]
        + 0.64 * y[29]
        + 0.83 * y[32]
        + 0.34 * y[15]
        + 0.31 * y[25]
        + 0.38 * y[26]
    )
    y["ripple"] = ping_pong(dots, 3, 0.46, 0.58, 8, lo_hz=372, hi_hz=5940)
    y["ripple"] += ping_pong(
        0.55 * y[16] + 0.61 * y[21] + 0.27 * y[10],
        1.5,
        0.39,
        0.43,
        5,
        start_left=False,
        lo_hz=331,
        hi_hz=4320,
    )
    y["ripple"] *= 1 - 0.25 * active - 0.23 * sc
    # A dotted eighth moves the ringing part of the strike to the opposite shoulder.
    # Use a different predelay for the continuous field so the beat stays readable.
    # The player recedes into the hall at cadences, then steps forward during rests.
    throw = auto(
        (17, 0.65),
        (32, 0.79),
        (48, 0.76),
        (55, 0.84),
        (57, 0.93),
        (63, 0.84),
        (67, 0.95),
        (72, 0.84),
        (73, 1),
        (76, 0.97),
        (80, 0.85),
        (85, 0.91),
        (88, 0.83),
        (104, 0.66),
        (114, 0.82),
        (119, 0.72),
        (121, 0.96),
        (127, 0.88),
        (129, 0.79),
        (133, 0.90),
        (137, 0.82),
        (142, 1.01),
        (146, 0.88),
        (152, 0.83),
        (157, 0.68),
        (163, 0.48),
        (168, 0.31),
    )
    high = bp(y[27], 830, 7200) * throw
    y[27] *= auto(
        (1, 0.7),
        (17, 0.61),
        (33, 0.63),
        (42, 0.70),
        (49, 0.56),
        (55, 0.71),
        (57, 0.81),
        (59.3, 0.74),
        (61, 0.64),
        (64.7, 0.83),
        (65, 0.59),
        (67, 0.74),
        (69, 0.8),
        (71, 0.57),
        (73, 0.83),
        (75, 0.76),
        (77, 0.63),
        (81, 0.77),
        (83.4, 0.71),
        (85, 0.63),
        (88, 0.68),
        (93, 0.52),
        (105, 0.62),
        (111, 0.66),
        (116, 0.68),
        (119.4, 0.52),
        (121, 0.77),
        (124, 0.65),
        (127, 0.8),
        (129, 0.61),
        (131, 0.50),
        (133, 0.69),
        (136, 0.72),
        (137, 0.63),
        (140, 0.54),
        (141, 0.46),
        (142.7, 0.61),
        (145, 0.83),
        (149, 0.68),
        (153, 0.55),
        (155, 0.44),
        (159, 0.32),
        (163, 0.24),
        (167, 0.14),
    ) * (1 - 0.07 * active)
    y[19] *= auto((1, 1), (119, 0.93), (121, 1), (129, 0.97), (137, 0.94), (143, 0.97), (150, 1))
    y[16] *= auto(
        (1, 1),
        (56, 0.95),
        (57, 0.83),
        (73, 0.96),
        (109, 1),
        (126, 0.87),
        (129, 0.69),
        (144, 0.62),
        (153, 1),
    )
    y[21] *= auto(
        (1, 1),
        (53, 1),
        (57, 0.86),
        (73, 0.97),
        (81, 0.83),
        (95, 1),
        (121, 0.79),
        (129, 0.66),
        (144, 0.63),
        (153, 0.91),
    )
    # Only the direct strokes bow away. The previous strike still crosses
    # the stereo field, so the motion survives the two long horn breaths.
    retreat = auto(
        (134.4, 0),
        (135.16, 0.16),
        (136.6, 0.06),
        (136.89, 0.65),
        (137.09, 0.80),
        (137.43, 0.74),
        (137.9, 0.04),
        (138.4, 0),
        (139.89, 0.04),
        (140.26, 0.43),
        (140.71, 0),
        (141.8, 0),
        (142.01, 0.52),
        (142.21, 0.41),
        (142.46, 0.0),
        (143.29, 0),
        (144.08, 0.18),
        (144.39, 0.27),
        (144.82, 0),
    )
    y[27] *= 1 - retreat
    high *= 1 - 0.49 * retreat
    y[27] *= auto(
        (136, 1),
        (137.62, 1),
        (138, 1.14),
        (139, 1),
        (140.8, 1.08),
        (141.85, 1.03),
        (142.6, 1),
        (142.84, 1.36),
        (143.18, 1.20),
        (144, 1.08),
        (145, 1),
    )
    trail = ping_pong(high, 3, 0.42, 0.55, 7, start_left=True, lo_hz=1140, hi_hz=6580)
    trail += 0.24 * mod_chorus(high, 31.4, 2.48, 0.279)
    space = hall_send(
        high + 0.37 * trail,
        "03 Chambers and Large Rooms/BM7 Large & Dark Chamb.aif",
        936,
        6250,
        37,
        2.15,
    )
    y["ripple"] += (trail + 0.505 * space) * (1 - 0.24 * sc - 0.12 * active)
    del trail, space, high
    y["channel"] = ping_pong(
        solo + 0.46 * y[22], 3, 0.398, 0.492, 7, start_left=False, lo_hz=191, hi_hz=4730
    )
    y["channel"] += ping_pong(solo + 0.36 * y[28], 5, 0.255, 0.467, 5, lo_hz=311, hi_hz=3540)
    y["channel"] += 0.21 * mod_chorus(hp(solo, 235), 36, 3.25, 0.31)
    # Three isolated phrase ends feed a darker three-beat answer. The same
    # instrument owns the pitch movement and its reflections.
    end_send = auto(
        (133.95, 0),
        (134.47, 0.22),
        (134.91, 0),
        (136.38, 0),
        (136.67, 0.49),
        (136.94, 0),
        (137.88, 0),
        (138.18, 0.22),
        (138.49, 0),
        (142.06, 0),
        (142.48, 0.42),
        (142.64, 0.41),
        (142.82, 0),
        (144.08, 0),
        (144.66, 0.28),
        (144.92, 0),
    )
    y["channel"] += ping_pong(y[19] * end_send, 6, 0.77, 0.49, 4, lo_hz=364, hi_hz=3610)
    y["channel"] *= 1 - 0.33 * active - 0.18 * sc
    y["plate"] = (
        hall_send(
            y[4]
            + 0.79 * y[5]
            + 0.55 * y[3]
            + 0.42 * y[10]
            + 0.38 * y[8]
            + 0.27 * y[7]
            + 0.31 * y[31],
            "08 Plates Digital/BM7 Small Plate.aif",
            484,
            10200,
            21,
            1.48,
        )
        * 0.34
        * (1 - 0.29 * sc)
    )
    y["hull"] = (
        hall_send(
            0.45 * y[9] + 0.29 * y[2] + 0.14 * y[1] + 0.48 * y[13] + 0.36 * y[15] + 0.41 * y[22],
            "02 Ambience and Small Rooms/BM7 Deep Stone.aif",
            135,
            2340,
            17,
            0.89,
        )
        * 0.36
        * (1 - 0.53 * sc)
    )
    y["vault"] = (
        hall_send(
            solo + 0.71 * y[21] + 0.46 * y[22] + 0.56 * dots + 0.52 * y["channel"] + 0.33 * y[27],
            "05 Halls/BM7 Large & Deep.aif",
            257,
            5490,
            62,
            4.25,
        )
        * 0.50
    )
    y["vault"] *= auto(
        (1, 1.2),
        (25, 0.89),
        (57, 0.87),
        (72, 1.03),
        (89, 1.31),
        (113, 1.16),
        (120, 1.12),
        (121, 0.86),
        (137, 1),
        (153, 1.14),
        (169, 1.32),
    ) * (1 - 0.26 * active - 0.29 * sc)
    y["blue"] = (
        hall_send(
            arches + 0.34 * dots + 0.31 * y["ripple"] + 0.33 * solo,
            "06 Bigger Spaces/BM7 West Church.aif",
            218,
            4350,
            42,
            6.24,
        )
        * 0.72
    )
    y["blue"] += 0.42 * mod_chorus(hp(arches + 0.22 * y[27], 305), 47, 4.29, 0.206)
    y["blue"] *= 1 - 0.19 * active - 0.33 * sc
    # Room microphones have no dry path. Keep the sub in the centre.
    for k in ("blue", "vault", "plate", "ripple", "channel", "hull"):
        y[k] = stereo_w(
            y[k],
            {"blue": 0.83, "vault": 0.887, "plate": 0.89, "hull": 0.63, "ripple": 0.92}.get(
                k, 0.94
            ),
        )
    ride = auto(
        (1, 1.16),
        (5, 1.2),
        (9, 1),
        (22, 1),
        (46, 1),
        (49, 1.17),
        (54, 1.1),
        (57, 1),
        (88, 1),
        (89, 1.14),
        (97, 1.23),
        (107, 1.12),
        (118, 1.01),
        (121, 1),
        (153, 0.985),
        (167, 1),
        (169, 1.14),
        (174, 0.88),
    )
    for k in y:
        continuity = auto((119.9, 0), (120.4, 0.68), (121, 0.66), (121.08, 0)) if k == 32 else 0
        y[k] *= (breath + (1 - breath) * continuity) * ride
    return y
