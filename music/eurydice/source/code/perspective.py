"""Phrase-specific movements for the walk, the missing reply and the exit."""

import numpy as np
from scipy import signal
from kit import bp, lp, eq, stereo_w
from parts import B, SR
from setloom.audio import load_impulse_response
from kit import IR_ROOT


def segment(a, b):
    return slice(round(SR * a), round(SR * b))


def curve(region, *points):
    t, v = np.array(points).T
    return np.interp(np.arange(region.start, region.stop) / SR, t, v).astype("f")[:, None]


def center_eq(x, points, freq, amount, q):
    """Only the centre leans back, leaving the fast stereo trails moving."""
    s = segment(points[0][0], points[-1][0])
    mid = x[s].mean(axis=1, keepdims=True)
    x[s] += (eq(mid, freq, amount, q) - mid) * curve(s, *points)


def peak_space(x, amount):
    center_eq(
        x,
        [
            (254.86, 0),
            (256.25, 0.19),
            (257.54, 0.63),
            (258.75, 1),
            (260.47, 0.94),
            (261.1, 0.41),
            (261.86, 0),
        ],
        2370,
        amount,
        1.14,
    )


def delay(x, seconds):
    n = round(seconds * SR)
    y = np.zeros_like(x)
    y[n:] = x[:-n]
    return y


def shape_lane(i, x):
    # The floor stays mono. More chest on the exposed steps, no new sub.
    if i == 1:
        for points in [
            [(1.7, 0), (8, 0.41), (22, 0.43), (40, 0.18), (46, 0)],
            [(199.48, 0), (199.66, 1), (203.5, 0.97), (206.6, 0.54), (210, 0.15), (213, 0)],
            [(275.6, 0), (277, 0.41), (285, 0.24), (294, 0)],
        ]:
            center_eq(x, points, 86, 1.14, 1.3)
    if i in (6, 7, 8):
        # At the place of G the two-beat inhalation belongs to the room.
        s = segment(210.77, 212.47)
        x[s] *= curve(s, (210.77, 1), (211.10, 0.66), (211.42, 0.587), (211.97, 0.63), (212.47, 1))
        s = segment(227, 265)
        x[s] += (eq(x[s], 8680, -1.35, 1.12) - x[s]) * curve(
            s, (227, 0), (232, 0.69), (249, 0.94), (260, 1), (265, 0)
        )
        s = segment(274.7, 308.1)
        x[s] += (lp(x[s], 6210) - x[s]) * curve(
            s, (274.7, 0), (277.3, 0.12), (290, 0.35), (297, 0.46), (306.8, 0.63), (308.1, 0.67)
        )
    if i == 4:
        s = segment(275, 308)
        x[s] *= curve(s, (275, 1), (280, 0.95), (290, 0.8), (301, 0.62), (307.7, 0.48))
    if i == 21:
        # The minor ninth rises before the old chord has fully left the room.
        s = segment(285.6, 298.1)
        x[s] *= curve(s, (285.6, 1), (288, 1.32), (290.76, 1.73), (293.5, 1.63), (297.6, 1))
    if i == 22:
        # Ease the fixed edge of the vowels without blurring their turns.
        x[:] = eq(x, 3640, -1.65, 1.94)
    if i == 24:
        # Keep the body of the top F out front, not its upper partials.
        s = segment(254.6, 262.4)
        x[s] += (eq(x[s], 3220, -2.5, 0.81) - x[s]) * curve(
            s, (254.6, 0), (256.7, 0.3), (258.69, 1), (260.83, 0.9), (262.4, 0)
        )
    if i == 25:
        # Round the two soft hammers under the last knock.
        s = segment(322.9, 323.68)
        x[s] += (eq(x[s], 2150, -2.35, 0.81) - x[s]) * curve(
            s, (322.9, 0), (323.15, 1), (323.22, 1), (323.51, 0)
        )
    if i == 31:
        s = segment(322.45, 324.72)
        x[s] *= curve(s, (322.45, 1), (322.73, 0.65), (323.1, 0.44), (324.12, 1))
    if i == 26:
        s = segment(229, 265)
        amount = curve(
            s, (229, 0), (233, 0.4), (242, 0.66), (248, 0.33), (254, 0.59), (259, 0.73), (264, 0)
        )
        x[s] += (eq(x[s], 3070, -1.42, 1.28) - x[s]) * amount
    if i == 27:
        peak_space(x, -1.95)
    if i == 28:
        s = segment(203.5, 212.55)
        x[s] *= curve(
            s,
            (203.5, 1),
            (204.1, 1.4),
            (205.62, 1.85),
            (206.64, 1.15),
            (207.68, 1.12),
            (208.36, 1.27),
            (209.65, 1.39),
            (210.64, 1.64),
            (211.06, 1.35),
            (211.3, 0.64),
            (212.55, 1),
        )
    if i == 34:
        s = segment(210.4, 212.6)
        x[s] *= curve(s, (210.4, 1), (211.06, 0.52), (211.95, 0.46), (212.59, 1))


def chamber(x, name, lo, hi, predelay, seconds):
    ir = load_impulse_response(
        IR_ROOT / name, sample_rate=SR, highpass_hz=lo, predelay_ms=predelay
    )[: round(seconds * SR)].astype("f")
    ir[-4800:] *= np.linspace(1, 0, 4800)[:, None]
    return signal.oaconvolve(bp(x, lo, hi), ir, axes=0)[: len(x)].astype("f")


def level(x, db):
    # A fixed send level for each whole phrase, independent of the master.
    blocks = x[: len(x) // 3840 * 3840].reshape(-1, 3840, 2)
    amp = np.sqrt(np.mean(np.square(blocks), axis=(1, 2)))
    x *= 10 ** (db / 20) / max(0.00001, np.mean(np.sort(amp)[-4:]))
    return x


def reflections(wet, y, sc, stone):
    # A little stone behind both rhythm-only stretches. No kick or sub here.
    for a, b, points in [
        (0, 48, [(0, 0), (3, 0.23), (9, 0.87), (22, 1), (35, 0.79), (47.64, 0)]),
        (198, 218, [(198, 0), (200, 0.28), (204, 0.55), (209, 0.64), (212, 0.44), (217.6, 0)]),
        (
            273,
            310,
            [(273, 0), (277, 0.35), (286, 0.69), (294, 0.92), (302, 1), (306.9, 0.34), (309, 0)],
        ),
    ]:
        s = segment(a, b)
        source = 0.55 * y[4][s] + 0.38 * y[3][s] + 0.8 * y[13][s] + 0.54 * y[31][s] + 0.26 * y[9][s]
        tail = chamber(source, stone, 348, 4230, 41, 1.62)
        tail = stereo_w(tail + 0.4 * delay(tail[:, ::-1], 0.18), 1.23)
        wet[s] += level(tail, -31.25) * curve(s, *points) * (1 - 0.28 * sc[s])
    # A distinct return to the paired knock. It arrives behind the left
    # speaker, then meets the right side on the next offbeat. At the end
    # of the walk the second reflection has gone.
    for a, b in [(0, 43.0), (274.5, 305.0)]:
        s = segment(a, b)
        dry = bp(y[13][s] + 0.7 * y[31][s], 330, 2440)
        one = delay(dry, 0.48) * np.array([0.56, 0.13])
        two = delay(dry, 0.84) * np.array([0.12, 0.44]) if a == 0 else 0
        halo = chamber(one + two, stone, 290, 3120, 26, 1.54)
        envelope = curve(s, (a, 0), (a + 0.15, 1), (b - 1.7, 1), (b, 0))
        wet[s] += (0.89 * one + 0.78 * two + level(halo, -33.0)) * (1 - 0.3 * sc[s]) * envelope
    return wet


def partial_echo(wet, y):
    s = segment(202, 214.45)
    x = bp(y[28][s], 293, 2310)
    taps = delay(x, 0.36) * np.array([0.45, 0.17]) + delay(x[:, ::-1], 0.72) * np.array(
        [0.14, 0.33]
    )
    wet[s] += taps * curve(
        s,
        (202, 0),
        (204, 0.77),
        (206.32, 1.16),
        (209, 0.77),
        (210.76, 0.6),
        (211.28, 0.11),
        (212.34, 0),
    )
    return wet


def afterimage(wet, y, sc, deep, dark, stone_name):
    # Carry the old room for precisely two beats after the downbeat.
    s = segment(198, 201)
    w = bp(wet[s], 342, 3480)
    cross = 0.55 * delay(w, 0.36) + 0.44 * delay(w[:, ::-1], 0.64)
    wet[s] += cross * curve(s, (199.47, 0), (199.68, 1), (200.19, 0.96), (200.68, 0))
    # Diffuse the anticipation, then leave only air on the missing G.
    s = segment(202.4, 215.34)
    air = chamber(y[28][s], deep, 283, 2030, 73, 2.36)
    amount = curve(
        s,
        (202.4, 0),
        (204.1, 0.42),
        (205.8, 0.86),
        (207.3, 0.74),
        (209.63, 0.54),
        (211.1, 0.18),
        (212.48, 0),
    )
    wet[s] += level(stereo_w(air, 1.26), -31.6) * amount
    empty = chamber(y[34][s] + 0.29 * y[8][s], stone_name, 871, 3700, 49, 1.61)
    wet[s] += level(stereo_w(empty, 1.23), -39.1) * curve(
        s, (210.9, 0), (211.32, 0.96), (211.86, 0.67), (212.35, 0)
    )
    # The last brass voicing rings lower and further back. Each reflection
    # loses more upper partials. The piano ending has no send to this path.
    s = segment(269, 287)
    horn = (y[20][s] + 0.32 * y[24][s] + 0.39 * y[21][s]) * curve(
        s, (269, 0), (271, 0.34), (274.75, 1), (276.16, 0.87), (276.55, 0)
    )
    tail = chamber(horn, dark, 183, 792, 66, 5.5)
    for t, g in [(0.96, 0.64), (1.44, 0.53), (1.92, 0.46)]:
        tail += g * lp(delay(tail[:, ::-1], t), 704)
    wet[s] += (
        level(stereo_w(tail, 1.24), -25.7)
        * curve(
            s,
            (271, 0),
            (274.9, 0.3),
            (276.64, 0.87),
            (278.1, 1),
            (281, 0.86),
            (283.6, 0.44),
            (285, 0),
        )
        * (1 - 0.34 * sc[s])
    )
    # Let the handclap recede from the listener as the chord surfaces.
    s = segment(274, 311)
    h = chamber(y[4][s] + 0.37 * y[13][s], deep, 345, 2860, 36, 2.16)
    wet[s] += (
        level(h, -32.7)
        * curve(s, (275, 0), (281, 0.27), (293, 0.7), (304, 1), (308.4, 0))
        * (1 - 0.32 * sc[s])
    )
    return wet
