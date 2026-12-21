"""EURYDICE. A continuous stereo performance with six separate spatial returns."""

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import json, sys
from parts import *
from voices import playfile
from perspective import shape_lane, peak_space, partial_echo, reflections, afterimage
from kit import bp, lp, hp, eq, pan, stereo_w, IR_ROOT
from setloom.audio import load_impulse_response
from setloom.audition.media import encode_preview_array
from master import finish, level, dbfs, truepeak
import soundfile as sf

BAR = round(SR * 4 * B)
# Use a separate mix position for every sound. Values are loudest 80 ms
# levels in dBFS, with cutoff frequencies in Hz.
channels = {
    1: (-9.1, 27, 7600),
    2: (-18.9, 42, 930),
    3: (-30.7, 485, 6460),
    4: (-22.1, 348, 10600),
    5: (-26.5, 255, 8320),
    6: (-32.7, 4310, 12200),
    7: (-29.4, 4520, 12500),
    8: (-34, 4720, 12530),
    9: (-23.1, 76, 1830),
    10: (-30.1, 255, 3750),
    11: (-33.2, 3890, 12680),
    12: (-35, 1480, 8190),
    13: (-26.3, 156, 3120),
    14: (-15.8, 24, 91),
    15: (-14.6, 92, 997),
    16: (-26.3, 153, 586),
    17: (-20.3, 29, 285),
    18: (-23.5, 80, 2310),
    19: (-28.6, 156, 3160),
    20: (-19.1, 110, 4050),
    21: (-23.3, 169, 3550),
    22: (-17.9, 229, 6450),
    23: (-30.4, 128, 980),
    24: (-17.7, 166, 4970),
    25: (-22.8, 119, 3200),
    26: (-18.0, 373, 4400),
    27: (-22.1, 733, 5200),
    28: (-24.8, 279, 3890),
    29: (-31.8, 227, 1770),
    30: (-34.7, 1260, 5150),
    31: (-24.4, 127, 2220),
    32: (-29.1, 551, 2850),
    33: (-35.7, 154, 1120),
    34: (-33.1, 1480, 9800),
    35: (-27.1, 33, 233),
    36: (-31, 411, 4920),
    37: (-39.3, 1627, 8200),
    38: (-42.3, 778, 5223),
    39: (-32.6, 747, 4930),
    40: (-35, 2540, 12490),
}
# A few continuous rides, measured in 1-based bars. Rolls begin to open
# before the bass returns so that motion survives a change of register.
rides = {
    1: [
        (1, 0.68),
        (5, 0.86),
        (9, 0.95),
        (17, 1),
        (31, 0.97),
        (33, 1),
        (40, 0.99),
        (42, 0.81),
        (46, 0.91),
        (49, 1),
        (65, 0.99),
        (69, 0.91),
        (72.7, 0.69),
        (105, 1.015),
        (113, 0.98),
        (136, 0.98),
        (145, 1),
        (156, 0.94),
        (161, 0.87),
        (164.9, 0.53),
    ],
    2: [
        (73, 0.99),
        (77, 0.67),
        (83, 0.32),
        (93, 0.28),
        (96, 0.72),
        (103, 1),
        (164, 0.53),
        (168, 0.19),
    ],
    4: [
        (1, 0.68),
        (17, 0.92),
        (36, 0.88),
        (43, 0.57),
        (49, 1),
        (66, 0.78),
        (105, 0.9),
        (114, 0.98),
        (129, 0.87),
        (134, 0.62),
        (137, 0.91),
        (153, 0.67),
        (161, 0.4),
    ],
    7: [
        (6, 0.61),
        (16, 0.84),
        (26, 0.97),
        (32, 0.79),
        (34, 1),
        (40, 0.73),
        (45, 0.68),
        (49, 0.99),
        (65, 0.77),
        (71, 0.42),
        (105, 1),
        (110, 0.86),
        (123, 0.96),
        (129, 0.67),
        (135, 0.48),
        (138, 0.95),
        (146, 0.79),
        (160, 0.47),
    ],
    14: [
        (1, 0.47),
        (5, 0.79),
        (9, 0.94),
        (17, 1),
        (40, 0.98),
        (42, 0.77),
        (48, 0.92),
        (49, 1),
        (68, 0.97),
        (72.87, 0.53),
        (105, 1),
        (113, 0.98),
        (145, 0.99),
        (160, 0.95),
        (164.8, 0.54),
    ],
    15: [
        (1, 0.13),
        (5, 0.56),
        (9, 0.77),
        (16, 0.94),
        (23, 0.86),
        (29, 1),
        (33, 0.93),
        (39, 0.98),
        (42, 0.61),
        (45, 0.72),
        (49, 0.99),
        (58, 0.89),
        (65, 0.97),
        (71, 0.67),
        (73, 0.48),
        (78, 0.31),
        (84, 0.16),
        (93, 0.17),
        (97, 0.39),
        (102, 0.64),
        (104.5, 0.42),
        (105, 1.06),
        (112, 1),
        (114, 0.92),
        (121, 0.99),
        (130, 0.9),
        (136, 0.86),
        (139, 0.98),
        (145, 1),
        (155, 0.97),
        (161, 0.63),
        (164, 0.51),
        (167, 0.15),
    ],
    16: [
        (9, 0.67),
        (17, 0.97),
        (38, 0.83),
        (43, 0.32),
        (49, 1),
        (68, 0.74),
        (72, 0.26),
        (105, 1),
        (116, 0.82),
        (134, 0.51),
        (143, 0.89),
        (154, 0.73),
        (161, 0.44),
    ],
    17: [
        (1, 0.66),
        (4, 0.33),
        (15, 0.38),
        (19, 0.23),
        (41, 0.4),
        (49, 0.29),
        (65, 0.22),
        (72, 0.53),
        (74, 0.93),
        (78, 0.81),
        (85, 0.72),
        (90, 0.62),
        (95, 0.9),
        (102, 1),
        (104.7, 0.69),
        (105, 0.07),
        (161, 0.23),
        (165, 0.71),
        (169, 0.47),
        (172, 0),
    ],
    18: [
        (1, 0.65),
        (40, 0.73),
        (49, 0.56),
        (69, 0.75),
        (76, 0.97),
        (85, 0.83),
        (90, 0.69),
        (94, 0.79),
        (102, 1),
        (104.92, 0.4),
        (113, 0.4),
        (132, 0.6),
        (142, 0.48),
        (165, 0.57),
        (171, 0.28),
    ],
    19: [
        (1, 0.6),
        (41, 0.8),
        (72, 0.79),
        (78, 1),
        (87, 0.87),
        (91, 0.51),
        (95, 0.7),
        (101, 1),
        (105, 0.12),
        (114, 0.52),
        (136, 0.82),
        (161, 0.53),
        (171, 0.28),
    ],
    20: [
        (1, 0.24),
        (16, 0.4),
        (25, 0.53),
        (31.8, 0.64),
        (37, 0.44),
        (44, 0.58),
        (48.4, 0.87),
        (49, 0.26),
        (57, 0.47),
        (62.5, 0.71),
        (66, 0.5),
        (72, 0.83),
        (77, 0.38),
        (84, 0.48),
        (89, 0.24),
        (95, 0.35),
        (98, 0.56),
        (102, 0.71),
        (104.4, 0.9),
        (105, 0.2),
        (112, 0.16),
        (114, 0.77),
        (116.8, 0.68),
        (119.8, 0.89),
        (125, 0.75),
        (128.42, 0.47),
        (130.8, 0.91),
        (134.36, 0.92),
        (136.18, 1.13),
        (137.5, 0.92),
        (141, 0.71),
        (144, 0.62),
        (145, 0.55),
        (145.76, 0.56),
        (146.35, 0.47),
        (147, 0.29),
        (147.66, 0.04),
    ],
    21: [
        (1, 0.89),
        (4.9, 0.57),
        (16, 0.7),
        (20, 0.51),
        (28, 0.7),
        (33, 0.62),
        (41, 0.77),
        (48.7, 0.85),
        (49.5, 0.43),
        (59, 0.61),
        (65, 0.83),
        (70, 0.96),
        (74, 0.78),
        (81, 0.92),
        (90, 0.62),
        (93.7, 0.69),
        (98, 0.85),
        (103.62, 0.93),
        (105, 0.21),
        (112, 0.25),
        (115, 0.65),
        (125, 0.64),
        (128.4, 0.55),
        (132, 0.96),
        (136, 0.95),
        (142, 0.72),
        (145, 0.47),
        (147, 0.59),
        (149, 0.28),
        (150.66, 0.21),
        (152, 0.48),
        (154, 0.45),
        (155.36, 0.31),
        (161, 0.49),
        (166, 0.76),
        (171.7, 0.13),
    ],
    24: [
        (1, 0.18),
        (10, 0.28),
        (18, 0.36),
        (21, 0.26),
        (26, 0.58),
        (29, 0.42),
        (34, 0.57),
        (37.6, 0.47),
        (43, 0.73),
        (46, 0.55),
        (50, 0.65),
        (54, 0.55),
        (59, 0.84),
        (62, 0.52),
        (67, 0.78),
        (69, 0.66),
        (76, 0.66),
        (79, 0.55),
        (82, 0.24),
        (84, 0.17),
        (96, 0.37),
        (99, 0.59),
        (102, 0.33),
        (113, 0.45),
        (115.33, 0.84),
        (117, 0.66),
        (120, 0.83),
        (123, 0.78),
        (126, 0.89),
        (128.6, 0.47),
        (130, 1.075),
        (131.43, 1.085),
        (133.6, 0.86),
        (135.56, 0.99),
        (135.84, 1.105),
        (136.36, 1.14),
        (136.92, 1.06),
        (138.1, 0.78),
        (141.5, 0.68),
        (144.5, 0.47),
    ],
    25: [
        (1, 0.6),
        (17, 0.31),
        (41, 0.32),
        (72, 0.49),
        (77, 0.78),
        (85, 0.81),
        (89, 0.91),
        (90.8, 0.24),
        (92.75, 0.65),
        (93, 0.89),
        (95, 0.63),
        (101, 0.45),
        (105, 0.16),
        (144, 0.17),
        (161, 0.38),
        (166, 0.7),
        (169.3, 0.76),
    ],
    26: [
        (1, 0.14),
        (8, 0.26),
        (14, 0.24),
        (18, 0.4),
        (22, 0.56),
        (25, 0.48),
        (29, 0.74),
        (32.75, 0.48),
        (34, 0.7),
        (38.35, 0.79),
        (42, 0.33),
        (46, 0.45),
        (48.7, 0.57),
        (49, 0.71),
        (53, 0.94),
        (57, 0.68),
        (60.5, 0.95),
        (64, 0.83),
        (69, 0.42),
        (75, 0.26),
        (83, 0.13),
        (94, 0.12),
        (99, 0.46),
        (103, 0.65),
        (104, 0.38),
        (105, 0.01),
        (111, 0.11),
        (112.62, 0.35),
        (113, 0.41),
        (118, 0.7),
        (122, 0.88),
        (126, 0.72),
        (129.2, 0.78),
        (130.15, 0.39),
        (132.82, 0.43),
        (133.51, 0.86),
        (134, 0.91),
        (136.26, 0.66),
        (138, 0.74),
        (142, 0.64),
        (145, 0.31),
        (149, 0.55),
        (153, 0.28),
        (158, 0.25),
        (161, 0.08),
    ],
    27: [
        (1, 0.16),
        (18, 0.26),
        (25, 0.36),
        (32, 0.5),
        (37, 0.57),
        (42, 0.21),
        (47, 0.51),
        (51, 0.79),
        (55, 0.65),
        (58, 0.91),
        (63.8, 1),
        (66, 0.56),
        (73, 0.23),
        (83, 0.08),
        (94, 0.11),
        (101, 0.58),
        (103.87, 0.76),
        (105, 0.01),
        (112, 0.12),
        (116, 0.55),
        (120, 0.79),
        (125, 0.69),
        (129.43, 0.91),
        (130.22, 0.50),
        (132.57, 0.4),
        (133.69, 0.82),
        (134, 0.87),
        (135.51, 0.68),
        (136.41, 0.73),
        (137, 0.87),
        (144, 0.43),
        (149, 0.31),
        (160, 0.16),
    ],
    28: [
        (1, 0.4),
        (17, 0.36),
        (45, 0.39),
        (64, 0.51),
        (75, 0.23),
        (102, 0.31),
        (108.92, 0.18),
        (109.59, 0.79),
        (110.34, 0.68),
        (111.1, 0.32),
        (112, 0.5),
        (117, 0.81),
        (126, 0.89),
        (134, 1),
        (143, 0.62),
        (147, 0.31),
        (148.4, 0.58),
        (149.11, 0.69),
        (150.13, 0.29),
        (151, 0.27),
        (167, 0.15),
    ],
    29: [(1, 0.44), (33, 0.6), (49, 0.61), (67, 0.8), (80, 1), (89, 0.62), (99, 0.45)],
    31: [
        (1, 1),
        (9, 0.72),
        (17, 0.81),
        (33, 0.78),
        (49, 0.89),
        (65, 0.83),
        (78, 0.53),
        (89, 0.61),
        (97, 0.64),
        (105, 0.96),
        (113, 0.71),
        (125, 0.62),
        (137, 0.68),
        (145, 0.86),
        (156, 0.71),
        (171, 0.44),
    ],
    32: [
        (18, 0.56),
        (42, 0.51),
        (63, 0.72),
        (80, 0.44),
        (101, 0.72),
        (125, 0.81),
        (136, 1),
        (143, 0.53),
        (160, 0.45),
        (164, 0.13),
    ],
    34: [
        (1, 0.45),
        (37, 0.58),
        (48.53, 0.94),
        (53, 0.41),
        (71, 0.67),
        (87, 0.32),
        (96, 0.43),
        (103.94, 1),
        (108, 0.34),
        (120, 0.64),
        (134, 0.84),
        (141, 0.58),
        (160, 0.29),
    ],
}


def ride(pts):
    # Avoid a full double-precision time vector per lane.
    a = np.empty((N, 1), "f")
    j = 0
    prev = pts[0][1]
    for b, val in pts:
        k = max(j, min(round((b - 1) * BAR), N))
        a[j:k, 0] = np.linspace(prev, val, k - j, endpoint=False, dtype="f")
        j = k
        prev = val
    a[j:, 0] = prev
    return a


def active(x):
    # Average the strongest 320 ms of real performance, including tails.
    k = 3840
    rms = np.sqrt(np.maximum(1e-14, np.einsum("ij,ij->i", x, x).reshape(-1, k).mean(1) * 0.5))
    return float(np.mean(np.partition(rms, -4)[-4:]))


def trim(x, d):
    x *= 10 ** (d / 20) / max(1e-8, active(x))
    return x


def drive(x, gain, amount):
    g = gain / max(active(x), 1e-6)
    return x * (1 - amount) + np.tanh(x * g) * (amount / g)


def guard(x, ceiling, ratio=0.89):
    peak = maximum_filter1d(abs(x).max(axis=1), size=1891, origin=472)
    gain = np.minimum(1, (ceiling / np.maximum(peak, 1e-5)) ** ratio)
    window = signal.windows.hann(829).astype("f")
    atten = signal.oaconvolve(1 - gain, window / window.sum(), mode="same")
    x *= 1 - atten[:, None]
    return x


def mod(x, ms, depth, hz, skew=1.89):
    y = np.empty_like(x)
    for start in range(0, N, 4 * SR):
        stop = min(N, start + 4 * SR)
        a = np.arange(start, stop)
        for c in range(2):
            h = a * (np.pi * 2 * hz / SR) + skew * c
            read = a - (ms + depth * (np.sin(h) + 0.21 * np.sin(1.61 * h))) * (SR / 1000)
            idx = np.maximum(0, read.astype(int))
            frac = read - idx
            y[start:stop, c] = x[idx, 1 - c] * (1 - frac) + x[idx + 1, 1 - c] * frac
    return y


def echo(x, steps, fb, lo, hi, left=True, n=6):
    sig = bp(x, lo, hi)
    y = np.zeros_like(sig)
    for j in range(n):
        dt = round(B * steps * (j + 1) * SR / 4)
        c = (j + int(not left)) % 2
        y[dt:, c] += sig[:-dt, 1 - c] * fb**j
        y[dt:, 1 - c] += sig[:-dt, c] * (0.16 * fb**j)
    return y


def hall(x, preset, lo, hi, ms, dur):
    ir = load_impulse_response(IR_ROOT / preset, sample_rate=SR, highpass_hz=lo, predelay_ms=ms)[
        : round(dur * SR)
    ].astype("f")
    ir[-4800:] *= np.linspace(1, 0, 4800)[:, None]
    return signal.oaconvolve(bp(x, lo, hi), ir, axes=0)[:N].astype("f")


def pump():
    sc = np.zeros((N, 1), "f")
    shape = np.interp(
        np.arange(round(0.39 * SR)) / SR,
        [0, 0.003, 0.049, 0.104, 0.161, 0.23, 0.35, 0.39],
        [0.01, 1, 1, 0.84, 0.41, 0.11, 0.007, 0],
    )
    for a, *_ in playfile(1)[0]:
        j = round(a * SR)
        sc[j : j + len(shape), 0] = shape
    return sc


def one(i, raw, sc):
    d, lo, hi = channels[i]
    x = bp(raw, lo, hi, 3 if i == 15 else 2)
    if i in (1, 2, 14, 15, 17, 35):
        x = stereo_w(x, 0)
    if i == 1:
        x = eq(eq(x, 103, 4.85, 1.05), 224, 1.65, 1.17)
        x = drive(x, 0.41, 0.13) + 0.084 * bp(np.tanh(2.2 * x), 122, 311)
        x += 0.49 * hp(x, 1210)
        env = [1, 1, 0.78, 0.39, 0.37, 0.71, 1]
        cycle = np.interp(
            np.arange(BAR // 4) / (BAR // 4), [0, 0.15, 0.26, 0.434, 0.575, 0.75, 1], env
        )
        trim(x, d)
        x.reshape(-1, BAR // 4, 2)[:] *= cycle[None, :, None]
        shade = ride(
            [
                (1, 0.68),
                (6, 0.1),
                (11, 0),
                (39, 0),
                (42, 0.48),
                (48, 0),
                (67, 0),
                (72.9, 0.73),
                (105, 0),
                (152, 0),
                (161, 0.32),
                (165, 0.87),
            ]
        )
        x += (lp(x, 395) - x) * shade
    if i == 4:
        x = drive(eq(eq(x, 740, 2.4, 1.01), 9100, -1.65, 1.43), 0.67, 0.38)
    if i in (6, 7, 8):
        x = drive(eq(x, 8100, -2.1, 1.1), 0.63, 0.3)
    if i == 14:
        x = lp(x, 108)
        cycle = np.interp(
            np.arange(BAR // 4) / (BAR // 4),
            [0, 0.28, 0.42, 0.54, 0.69, 0.82, 0.955, 1],
            [1, 1, 0.98, 0.93, 0.96, 0.84, 0.79, 1],
        )
        x.reshape(-1, BAR // 4, 2)[:] *= cycle[None, :, None]
    if i == 15:
        x = eq(eq(eq(x, 286, 1.75, 0.84), 157, 2.2, 1.05), 520, -1.5, 1.15)
        x = drive(x, 0.79, 0.29)
        closed = ride(
            [
                (1, 0.92),
                (8, 0.39),
                (16, 0.13),
                (26, 0),
                (39, 0),
                (43, 0.43),
                (48, 0),
                (65, 0),
                (73, 0.57),
                (82, 0.72),
                (95, 0.69),
                (104, 0.2),
                (105, 0.01),
                (115, 0),
                (149, 0),
                (162, 0.39),
                (167, 0.94),
            ]
        )
        x += (lp(x, 233) - x) * closed
    if i == 16:
        x = lp(eq(x, 545, -3.5, 1.08), 605, 3)
    if i == 17:
        x = drive(x, 0.91, 0.47)
    if i in (20, 21, 32, 36):
        x = stereo_w(x + 0.33 * mod(x, 19.4, 0.74, 0.169 + i * 0.003), 1.14)
        if i == 20:
            x = drive(eq(x, 1730, -1.6, 1.2), 1.06, 0.51)
    if i == 18:
        x = pan(drive(x, 0.62, 0.23), -0.18)
    if i == 19:
        x = pan(x, 0.23)
    if i == 22:
        x = eq(stereo_w(x, 0.22), 2670, -1.67, 1.1)
    if i == 23:
        x = pan(x, -0.29)
    if i == 24:
        x = eq(eq(drive(stereo_w(x, 0.75), 0.97, 0.47), 1090, -2.2), 1835, -1.68, 1.48)
        x += 0.16 * mod(x, 33, 0.68, 0.31)
    if i == 25:
        x = eq(stereo_w(x, 0.81), 330, -2.3)
    if i == 26:
        x = eq(eq(drive(x, 0.91, 0.38), 1030, -2.15), 2120, -1.46)
        x = stereo_w(x, 0.74) + 0.23 * mod(x, 25, 1.21, 0.143)
    if i == 27:
        x = eq(x, 2750, -1.7, 1.1)
        x += 0.37 * mod(x, 29.8, 1.6, 0.237)
    if i in (28, 30, 39):
        x += 0.27 * mod(x, 31, 1.61, 0.25)
    if i == 31:
        x = drive(eq(x, 840, -2.11), 0.89, 0.34)
    if i in (9, 10, 13, 37):
        x = pan(x, {9: -0.08, 10: 0.19, 13: -0.23, 37: 0.27}[i])
    if i != 1:
        trim(x, d)
    if i in rides:
        x *= ride(rides[i])
    shape_lane(i, x)
    if i == 33:
        # Strip the mallet transient off the reversed tail.
        for a, b, *_ in playfile(33)[0]:
            end = round((b + 0.018) * SR)
            n = round(0.23 * SR)
            x[end - n : end] *= (np.cos(np.linspace(0, np.pi / 2, n)) ** 2)[:, None]
    if i == 22:
        for a, _, key, vel in playfile(i)[0][:1]:
            j = round(a * SR)
            s = x[j : j + 2 * SR]
            t = np.arange(len(s)) / SR
            amp = np.interp(
                t, [0, 0.16, 0.36, 0.62, 0.92, 1.45, 1.85], [0.06, 0.13, 0.27, 0.58, 0.79, 0.89, 1]
            )
            opening = np.interp(t, [0, 0.22, 0.5, 0.87, 1.38], [0, 0.04, 0.31, 0.74, 1])
            low = signal.sosfiltfilt(signal.butter(2, 860, fs=SR, output="sos"), s, axis=0)
            s[:] = (s + (low - s) * (0.84 * (1 - opening))[:, None]) * amp[:, None]
    if i == 15:
        x *= 1 - 0.91 * sc**1.64
        guard(x, 0.427)
    elif i in (14, 16):
        x *= 1 - (0.994 if i == 14 else 0.775) * sc
    elif i in (17, 18, 19, 20, 21, 23, 24, 25, 26, 27, 28, 29, 32, 33, 34, 35, 36, 39, 40):
        amount = {
            17: 0.91,
            18: 0.48,
            20: 0.41,
            21: 0.42,
            24: 0.185,
            25: 0.27,
            26: 0.31,
            27: 0.25,
            28: 0.37,
            35: 0.71,
        }.get(i, 0.28)
        x *= 1 - amount * sc
    if i in (17, 18, 19, 20, 21, 23, 24, 25, 26, 27, 28, 31, 35):
        guard(x, 0.32 if i != 17 else 0.282, 0.86)
    if i in (3, 4, 5, 9, 12, 13):
        guard(x, 0.27, 0.73)
    return x.astype("f", copy=False)


def direct(dry, sc):
    with ThreadPoolExecutor(4) as pool:
        out = {}
        for i, x in zip(range(1, 41), pool.map(lambda i: one(i, dry[i], sc), range(1, 41))):
            out[i] = x
            print("strip", i, round(dbfs(active(x)), 2), round(dbfs(np.max(abs(x))), 2), flush=True)
    return out


STONE = "02 Ambience and Small Rooms/BM7 Deep Stone.aif"
DARK = "05 Halls/BM7 Large & Dark.aif"
DEEP = "05 Halls/BM7 Large & Deep.aif"
PLATE = "08 Plates Digital/BM7 Small Plate.aif"


def space(i, y, sc):
    if i == 41:
        early = (
            0.23 * y[1]
            + 0.43 * y[4]
            + y[3]
            + 0.41 * y[9]
            + y[10]
            + 0.61 * y[13]
            + 0.28 * y[15]
            + 0.47 * y[16]
            + 0.34 * y[31]
            + 0.24 * y[25]
        )
        room = hall(early, STONE, 124, 5200, 8, 0.67)
        return reflections(trim(room, -28.9) * (1 - 0.41 * sc), y, sc, STONE)
    if i == 42:
        # The orbit alternates sides every three sixteenths. A slower
        # reflection stays behind the long notes of the resonant filter.
        sparks = y[26] + 0.55 * y[30] + 0.31 * y[39] + 0.39 * y[31]
        body = echo(sparks, 3, 0.477, 771, 5120, True)
        slow = echo(y[27], 5, 0.4, 897, 4110, False, 4)
        mist = mod(body, 35, 1.82, 0.176)
        return trim(stereo_w(body + 0.72 * slow + 0.53 * mist, 1.14), -26.2) * (1 - 0.25 * sc)
    if i == 43:
        # He hears his own knock when the answer fails. Only a little
        # low reflection follows those two strokes across bar 105.
        tongued = y[24] + 0.38 * y[25] + 0.33 * y[13] + 0.51 * y[31] + 0.61 * y[28] + 0.4 * y[22]
        throat = echo(tongued, 3, 0.59, 412, 3180, False)
        reply = echo(tongued, 5, 0.46, 329, 3350, True, 5)
        wet = throat + 0.46 * reply + 0.28 * mod(throat, 59, 1.19, 0.282)
        trim(wet, -26.1)
        wet *= ride(
            [
                (1, 1.23),
                (14, 1.06),
                (28, 0.87),
                (41, 1.15),
                (49, 0.86),
                (65, 1.04),
                (76, 1.23),
                (89, 1),
                (91, 0.62),
                (93, 0.97),
                (99, 1.24),
                (104, 0.93),
                (105.23, 0.35),
                (112, 0.23),
                (114, 0.83),
                (122, 0.94),
                (133, 0.69),
                (140, 0.93),
                (145, 1.13),
                (157, 1.16),
                (169, 1.38),
                (172, 0.71),
            ]
        )
        return partial_echo(wet, y) * (1 - 0.25 * sc)
    if i == 44:
        plate = hall(
            y[4]
            + 0.5 * y[5]
            + 0.27 * y[7]
            + 0.7 * y[9]
            + 0.74 * y[12]
            + 0.24 * y[13]
            + 0.42 * y[11]
            + 0.36 * y[30]
            + 0.22 * y[31]
            + y[37],
            PLATE,
            397,
            8710,
            21,
            1.43,
        )
        return trim(plate, -30.3) * (1 - 0.23 * sc)
    if i == 45:
        singer = y[22] * ride(
            [(1, 1.4), (90, 1.7), (90.66, 1.36), (91, 0.78), (92.45, 0.72), (93.25, 1.21)]
        )
        # Let the same hall carry the bowed chord under the final piano.
        last = slice(round(318 * SR), None)
        handover = 0.48 * y[18] + 0.55 * y[19] + 0.57 * y[25]
        handover[last] *= np.interp(
            np.arange(last.start, N) / SR, [318, 321.2, 322.9, 323.25, 324.68, 327],
            [1, 1.22, 1.58, 1.34, 1.20, 1],
        )[:, None]
        wash = hall(
            handover
            + 0.41 * y[20]
            + 0.63 * y[21]
            + 1.09 * singer
            + 0.61 * y[23]
            + 0.68 * y[24]
            + 1.63 * y[29]
            + 0.38 * y[31]
            + 0.36 * y[33]
            + 0.5 * y[36]
            + 0.37 * y[38]
            + 0.32 * y[28],
            DEEP,
            204,
            5340,
            57,
            5.32,
        )
        trim(wash, -22.85)
        wash *= ride(
            [
                (1, 1.46),
                (12, 1.12),
                (26, 0.92),
                (34, 0.84),
                (44, 1),
                (52, 0.89),
                (61, 0.8),
                (69, 1.03),
                (78, 1.29),
                (87, 1.15),
                (91, 1.03),
                (93, 1.04),
                (102, 0.89),
                (104.2, 1.05),
                (105, 0.86),
                (106.9, 0.32),
                (112, 0.23),
                (114, 0.92),
                (121, 0.97),
                (130, 1),
                (136, 0.8),
                (140, 0.96),
                (145, 1.17),
                (154, 1),
                (166, 1.48),
                (172, 1.21),
            ]
        )
        return afterimage(stereo_w(wash, 1.14) * (1 - 0.33 * sc), y, sc, DEEP, DARK, STONE)
    if i == 46:
        # A single shared nonlinear return drives the upper brass and bow.
        # Keep the sub and the singer completely outside this circuit.
        rise = ride(
            [
                (1, 0.2),
                (24, 0.07),
                (33, 0.31),
                (41, 0.42),
                (47, 0.67),
                (49, 0.23),
                (58, 0.49),
                (61, 0.56),
                (72, 0.49),
                (81, 0.22),
                (86, 0.13),
                (91, 0.05),
                (99, 0.47),
                (103.51, 0.76),
                (105, 0),
                (112, 0),
                (113, 0.23),
                (115, 0.71),
                (117, 0.46),
                (120, 0.79),
                (122, 0.93),
                (124, 0.54),
                (126, 0.87),
                (128.3, 0.38),
                (130, 0.92),
                (132, 0.78),
                (134.43, 0.97),
                (136.33, 1.11),
                (138.15, 0.72),
                (142, 0.74),
                (144.82, 0.23),
                (148, 0.12),
                (163, 0.04),
                (170, 0),
            ]
        )
        chord = bp(y[20] + 0.67 * y[21] + 0.71 * y[24] + 0.41 * y[28], 228, 4220) * rise
        src = signal.resample_poly(chord, 2, 1, axis=0)
        src *= 1.35 / max(active(chord), 0.00001)
        edge = signal.resample_poly(
            np.tanh(src + 0.09) - np.tanh(0.09) - 0.57 * src, 1, 2, axis=0
        ).astype("f")
        del src
        edge = trim(eq(bp(edge, 593, 5300), 1820, -1.5, 1.3), -25.7) * rise
        flow = bp(0.71 * y[26] + y[27] + 0.53 * y[32], 772, 5900)
        lace = (
            mod(flow, 76, 1.47, 0.211)
            + 0.78 * mod(flow, 168, 1.66, 0.343)
            + 0.41 * mod(flow, 309, 2.18, 0.187)
        )
        trim(lace, -29.5)
        loft = hall(0.67 * chord + 0.37 * edge + flow + 0.53 * lace, DARK, 443, 5690, 39, 3.91)
        trim(loft, -24.8)
        result = (edge + stereo_w(loft + 0.9 * lace, 1.19)) * (1 - 0.31 * sc)
        peak_space(result, -1.65)
        # The long F is the foreground. Give up some reflected brilliance
        # from the end of the answer until the first descending step.
        result *= ride([
            (128.6, 1), (130.15, 0.95), (132, 0.93), (133.55, 0.82),
            (135.64, 0.72), (136.43, 0.68), (137.13, 0.85), (138, 1),
        ])
        return result
    raise ValueError(i)


def route(y, sc):
    with ThreadPoolExecutor(3) as pool:
        wet = {}
        for i, x in zip(range(41, 47), pool.map(lambda i: space(i, y, sc), range(41, 47))):
            wet[i] = x.astype("f", copy=False)
            print("return", i, dbfs(active(x)), flush=True)
    return {**y, **wet}


def bus(y):
    w = ride(
        [(1, 0), (1.015, 1), (170.8, 1), (171.63, 0.8), (172.46, 0.43), (172.93, 0.013), (173, 0)]
    )
    fixed = {1, 14, 15, 16}
    body = hp(sum(y[i] for i in sorted(fixed)), 23)
    other = hp(sum(y[i] for i in y if i not in fixed), 23)
    peak = np.maximum(abs(body + other) - 0.748, 0)
    duck = np.clip(peak / np.maximum(abs(other), 0.0001), 0, 0.34).max(axis=1)
    window = signal.windows.hann(1513).astype("f")
    gain = (
        1
        - signal.oaconvolve(
            maximum_filter1d(duck, 3281, origin=812), window / window.sum(), mode="same"
        )
    )[:, None]
    total = (body + other * gain) * w
    # A soft linked gain change catches only rare coincidences between
    # the kick and a chord attack. Never waveshape this full-band bus.
    guard(total, 0.756, 0.85)
    return total, w, gain


def main(dry, cmd):
    sc = pump()
    import session_render

    if cmd.startswith("recall") and hasattr(session_render, "console"):
        desk = session_render.console
    else:
        desk = direct(dry, sc)
        session_render.console = desk
    if cmd == "desk":
        return
    y = route(desk, sc)
    total, w, gain = bus(y)
    print("premaster", level(total), dbfs(np.max(abs(total))), flush=True)
    info = finish(total, ROOT / "audio/mix.mp3", target=-11.85, ceiling=-1.63)
    print(info, flush=True)
    if not cmd.endswith("mix"):

        def save(i):
            x = y[i] * w
            if i not in (1, 14, 15, 16):
                x *= gain
            g = min(10 ** (info["pre_db"] / 20), 0.875 / max(abs(x).max(), 1e-7))
            assert np.isfinite(x).all() and abs(x).max() > 1e-7
            encode_preview_array(x * g, SR, ROOT / audio(i), vbr_quality=2, reuse=False)
            print("mp3", i, end=" ", flush=True)
            return dict(id=i, gain=float(g), peak=dbfs(abs(x).max() * g))

        with ThreadPoolExecutor(5) as pool:
            info["stems"] = list(pool.map(save, range(1, 47)))
    (ROOT / "proof/master.json").write_text(json.dumps(info, indent=2))
