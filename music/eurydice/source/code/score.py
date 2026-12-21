"""EURYDICE. Bar numbers start at one. Offsets and lengths are in quarter notes."""

from collections import defaultdict
import math
import mido
from parts import *

events, bend = defaultdict(list), defaultdict(list)


def at(bar, beat=0):
    return (bar - 1) * 4 + beat


def n(i, t, k, d, v):
    assert 0 <= t < t + d <= BEATS and 0 < k < 128 and 1 <= v <= 127, (i, t, k, d, v)
    events[i].append((t, t + d, k, int(v)))


def note(i, bar, k, d, v, offset=0):
    n(i, at(bar, offset), k, d, v)


# F remains under the first changes overhead. A flat takes the place
# of the old bass in the ascent, then the same upper C sounds over D flat.
bass_changes = [
    (1, 29),
    (23, 27),
    (25, 29),
    (29, 25),
    (31, 27),
    (33, 29),
    (39, 27),
    (41, 29),
    (45, 25),
    (47, 27),
    (49, 29),
    (55, 27),
    (57, 25),
    (61, 27),
    (63, 29),
    (65, 29),
    (69, 25),
    (73, 25),
    (77, 27),
    (81, 29),
    (85, 25),
    (89, 25),
    (92, 27),
    (95, 29),
    (97, 25),
    (101, 27),
    (104, 24),
    (105, 29),
    (113, 29),
    (117, 25),
    (119, 27),
    (121, 29),
    (125, 32),
    (127, 27),
    (129, 25),
    (133, 27),
    (135, 29),
    (137, 29),
    (141, 25),
    (143, 27),
    (145, 29),
    (151, 27),
    (153, 29),
    (157, 25),
    (159, 27),
    (161, 29),
]


def root(b):
    return next(k for q, k in reversed(bass_changes) if q <= b)


# A pair of calls bitten off before the third beat. The gap between them
# survives every change from wood to the closed filter and finally piano.
calls = [
    1,
    9,
    17,
    25,
    33,
    41,
    49,
    57,
    65,
    73,
    81,
    89,
    97,
    105,
    113,
    121,
    129,
    137,
    145,
    153,
    161,
    169,
]
for b in calls:
    v = (
        92
        if b in (1, 89, 105, 169)
        else 81
        if b in (17, 33, 41, 57, 65, 73, 81, 97, 145, 153)
        else 72
    )
    for j, (d, k) in enumerate(((0.5, 53), (1.25, 60))):
        # On the last call the piano takes over the wood's upper attack.
        knock = (62, 52)[j] if b == 169 else v + 7 * j
        note(31, b, k - 12, 0.32 if j == 0 else 0.55, knock, d)
        if b != 169:
            note(13, b, k, 0.25 if j == 0 else 0.64, v - 3 + 9 * j, d + 0.016)
    if b in (1, 17, 41, 65, 81, 89, 105, 145, 169):
        note(25, b, 48, 2.77, v - 19, 1.265)
    if b in (73, 81, 89, 97, 169):
        note(25, b, 60, 2.08, v - 29, 1.266)


# The answering figure. A small semitone lift is the difference between
# the three human notes and the four the instruments remember.
def phrase(i, b, seq, octave=0):
    for a, k, d, v in seq:
        note(i, b, k + 12 * octave, d, v, a)


near = [(0.5, 72, 2.62, 91), (3.19, 73, 1.31, 78), (4.61, 68, 2.38, 85), (7.19, 67, 4.02, 72)]
wide = [(0.5, 72, 3.93, 94), (4.5, 73, 2.36, 103), (7, 68, 3.31, 84), (10.51, 67, 4.89, 82)]
# Give the sound a recognisable silhouette even when the pitches are veiled.
for b, seq in [
    (10, near[:1]),
    (18, near[:2]),
    (26, near),
    (34, near),
    (42, wide),
    (50, near),
    (58, wide),
    (66, near),
    (74, wide),
    (82, near[:1]),
    (98, near),
]:
    phrase(24, b, seq, -1 if b in (10, 18, 26, 42, 66, 74, 82, 98) else 0)
for b in (18, 34, 50, 66, 82):
    note(32, b, 72, 2.51, 56, 0.54)
    if b in (34, 66):
        note(32, b, 73, 1.31, 51, 3.26)
# One human phrase. Keep the original turns, the lead-in and the long G.
for lo, hi, k in [(-VOCAL_PICKUP, 1.6065, 72), (1.6065, 3.072, 68), (3.072, 5.075, 67)]:
    n(22, at(90, 1.43) + lo / B, k, (hi - lo) / B, 96)
    # Forty bars on, the two synthetic voices breathe with the same
    # intervals and onset spacing as the single human performance.
    n(24, at(130, 1.43) + lo / B, k, (hi - lo) / B - 0.031, {72: 104, 68: 100, 67: 91}[k])
    n(
        28,
        at(130, 1.43) + lo / B + 0.033,
        k - 12,
        (hi - lo) / B - 0.059,
        {72: 99, 68: 95, 67: 87}[k],
    )
# A far, slow resonance on C precedes the reply. Align the two
# clear notes with the human take. At its third onset, leave the time
# to the rhythm section. The kick and sub keep walking.
note(28, 107, 60, 5.52, 67, 0.805)
phrase(28, 109, [(0.805, 60, 3.83, 98), (0.805 + 1.9065 / B, 56, 1.4655 / B, 84)])

# The old answer fails on bar 106. Later it sounds in two octaves at
# different speeds. The upper voice holds while the lower changes course.
for b, seq in [(114, wide), (122, near), (138, near)]:
    phrase(24, b, seq, -1 if b == 114 else 0)
phrase(
    24,
    118,
    [(0.48, 65, 2.62, 67), (3.21, 67, 2.38, 79), (5.69, 68, 4.7, 85), (10.59, 60, 3.19, 68)],
)
phrase(
    24, 125, [(0.69, 68, 2.8, 78), (3.62, 72, 2.67, 97), (6.43, 70, 2.15, 76), (8.93, 67, 4.59, 74)]
)
phrase(
    24,
    134,
    [
        (0.56, 67, 2.04, 83),
        (2.68, 68, 1.88, 89),
        (4.64, 72, 2.31, 102),
        (7, 77, 4.38, 96),
        (11.56, 75, 2.57, 80),
    ],
)
phrase(24, 141, [(0.68, 68, 4.03, 76), (4.96, 67, 3.29, 65), (8.45, 65, 4.38, 59)])
# The root turns at a slower rate than the melody. Upper extensions
# do not move with each bar. The ninth becomes the root of the echo.
voicings = {
    "f": [48, 55, 60, 65],
    "m": [48, 56, 60, 67],
    "d": [49, 56, 60, 65],
    "e": [51, 58, 65, 67],
    "b": [46, 53, 60, 65],
    "a": [48, 55, 60, 68],
    "s": [48, 55, 61, 67],
    "v": [43, 51, 58, 65],
    "o": [48, 55, 65],
    "loss": [48, 55, 61],
    "h": [49, 56, 63, 68],
}
chords = [
    (1, 4, "o"),
    (8, 3, "f"),
    (15, 4, "s"),
    (20, 4, "m"),
    (25, 4, "m"),
    (29, 2, "d"),
    (31, 2, "e"),
    (33, 4, "m"),
    (37, 4, "b"),
    (41, 4, "s"),
    (45, 2, "d"),
    (47, 2, "v"),
    (49, 5, "o"),
    (55, 2, "e"),
    (57, 4, "d"),
    (61, 2, "e"),
    (63, 3, "m"),
    (66, 3, "f"),
    (69, 4, "d"),
    (73, 4, "h"),
    (77, 4, "e"),
    (81, 4, "m"),
    (85, 4, "h"),
    (89, 3, "d"),
    (92, 3, "e"),
    (95, 2, "m"),
    (97, 4, "d"),
    (101, 3, "e"),
    (104, 1, "s"),
    (113, 4, "m"),
    (117, 2, "d"),
    (119, 2, "e"),
    (121, 4, "f"),
    (125, 2, "a"),
    (127, 2, "e"),
    (129, 4, "d"),
    (133, 2, "e"),
    (135, 2, "m"),
    (137, 4, "s"),
    (141, 2, "h"),
    (143, 2, "e"),
    (145, 3, "o"),
    # The unresolved minor ninth rises under the last moving figure.
    (150.67, 4.33, "loss"),
    (157, 2, "d"),
    (159, 2, "v"),
    (161, 4, "o"),
    (166, 5, "f"),
]
for b, bars, name in chords:
    notes = voicings[name]
    length = 4 * bars
    for j, k in enumerate(notes):
        onset = (0, 0.31, 1.56)[j] if name == "loss" else j * 0.063
        duration = length - 0.76 - (1.15 if name == "loss" and j == 2 else 0.056 * j)
        # Lift G before the reed moves to A flat. Restore the ninth only
        # after the reed reaches C, keeping the chord's original release.
        if b == 133 and k == 67:
            duration = 5.39 - onset
        if b == 135 and k == 67:
            duration -= 1.14 - onset
            onset = 1.14
        note(21, b, k, duration, 73 - j * 4 + (5 if 115 <= b < 140 else 0), onset)
    if (
        b in (15, 25, 29, 31, 37, 41, 45, 47, 55, 57, 61, 63, 69, 73, 77, 95, 97, 101, 104)
        or 113 <= b < 145
    ):
        for j, k in enumerate(notes[:3]):
            # Let the chord fall apart by degrees. E flat releases first.
            # B flat and F ring over the new bass before the hands lift.
            sustain = (0.28, 4.46, 8.72)[j] if b == 143 else 0
            note(
                20,
                b,
                k,
                length + sustain - (0.45 if b == 104 else 0.91) - 0.07 * j,
                87 - 3 * j + (10 if 120 < b < 140 else 0),
                0.11 + j * 0.046,
            )
    if b in (
        1,
        41,
        45,
        47,
        65,
        66,
        69,
        73,
        77,
        81,
        85,
        89,
        92,
        95,
        97,
        101,
        104,
        113,
        117,
        119,
        129,
        133,
        135,
        141,
        157,
        159,
        166,
    ):
        # One last bow under the hammer. The two players lift separately.
        cello = 13.81 if b == 166 else min(length - 0.53, 11.68)
        viola = 12.94 if b == 166 else min(length - 0.59, 11.06)
        note(18, b, root(b) + 12, cello, 80, 0.071)
        note(19, b, notes[1], viola, 73, 0.127)
    if b in (1, 8, 15, 41, 45, 47, 66, 69, 73, 77, 81, 85, 89, 92, 95, 97, 101, 104, 161, 166):
        note(17, b, root(b), length - 0.52, 89, 0.013)
# Inside the brass, an octave of the four-note shape survives the gaps.
for b in (114, 122, 138):
    for j, (off, k, dyn) in enumerate([(0.5, 60, 83), (4.5, 61, 92), (7, 56, 88), (10.51, 55, 71)]):
        note(28, b, k, (3.82, 2.33, 3.39, 4.81)[j], dyn, off + 0.028)


# Upper partials spiral over a pedal, never restart at the bar line.
# The long filter crest and these accents run on different clocks.
def current(b, stop, pattern, strength, phase=0):
    last = -9.0
    for step in range((stop - b) * 16):
        bar = b + step // 16
        if bar == 111 and step % 16 < 8:
            continue
        pos = step + phase
        k = pattern[pos % len(pattern)]
        if bar == 134 and step % 16 >= 10 and k == 67:
            k = 65  # Fall to the suspended F before the reed lifts.
        if bar in (135, 136):
            # Change the harmony under the roll, never reset its accents.
            k = (72, 68, 65, 72, 68)[pos % 5]
        accent = pos % 3 == 0
        crest = pos % 15 in (0, 6, 9)
        if pos % 3 == 2 and (strength < 75 or pos % 9 == 8):
            continue
        if strength < 56 and not accent:
            continue
        if bar % 8 == 0 and step % 16 >= 13:
            continue
        t = at(b) + step * 0.25
        vel = (
            strength + (8 if crest else 0)
            if accent
            else strength * (0.61 if pos % 3 == 1 else 0.49)
        )
        vel = int(vel + 4 * math.sin(pos * 0.254) + 2.3 * math.sin(pos * 0.39))
        n(26, t, k, 0.222 if accent else 0.138, max(22, vel))
        if accent and t - last >= 0.74 and (crest or strength >= 89):
            n(
                27,
                t,
                k + 12,
                min(0.626 if crest else 0.412, at(stop) - t - 0.015),
                max(40, vel - 10),
            )
            last = t


for row in [
    (5, 9, [60, 60, 60, 65, 60], 50),
    (13, 16, [60, 65, 60, 60, 67], 54),
    (17, 24, [60, 60, 65, 60, 67], 64),
    (25, 33, [65, 60, 65, 67, 60, 65, 68], 73, 1),
    (33, 39, [65, 67, 65, 72, 67], 80),
    (39, 45, [67, 65, 60, 65, 67], 67, 2),
    (45, 49, [65, 68, 65, 72, 65], 70),
    (49, 57, [72, 65, 67, 72, 65, 68, 67], 89),
    (57, 61, [72, 68, 65, 68, 72], 95, 2),
    (61, 65, [70, 67, 65, 67, 70], 86),
    (65, 70, [65, 60, 67, 65, 60], 73, 1),
    (73, 78, [65, 68, 60, 65, 60], 56),
    (81, 85, [60, 67, 60, 65, 67], 52),
    (94, 97, [60, 65, 67, 60, 65], 57),
    (97, 101, [65, 68, 72, 68, 65], 76, 2),
    (101, 104, [67, 70, 65, 70, 67], 81),
    (111, 113, [60, 60, 65, 60, 65], 50),
    (113, 121, [65, 60, 67, 65, 60], 76, 1),
    (121, 125, [72, 65, 68, 72, 65], 86),
    (125, 129, [72, 68, 70, 68, 67], 89, 2),
    (129, 133, [72, 68, 65, 72, 68, 75, 68], 102),
    (133, 137, [75, 70, 67, 72, 70], 100, 1),
    (137, 141, [72, 65, 67, 72, 68], 90),
    (141, 145, [68, 65, 60, 65, 68], 78),
    (147, 152, [65, 60, 65, 60, 67], 67),
    (155, 161, [60, 65, 60, 67, 65], 58, 1),
]:
    current(*row)

# On each quarter, keep the sub straight. Play the upper bass around it.
# Columns are e, &, a. Each pair gives velocity and the length in ticks.
# A hard last sixteenth leans into the next kick, then the tom takes the
# empty slot at the end of the first bar.
roll = [
    [(84, 112), (114, 161), (88, 119)],
    [(86, 122), (91, 109), (115, 147)],
    [(99, 142), (113, 153), (73, 93)],
    [None, (110, 230), None],
    [(84, 104), (117, 175), (91, 124)],
    [(99, 135), (78, 89), (119, 158)],
    [(73, 85), (110, 143), (101, 134)],
    [(83, 115), (102, 128), None],
]
# Delay the inner strokes just enough to let the kick pass. The offbeat
# stays at the centre. The last accent on beat two pushes back against it.
push_ms = [
    (9, 0, 10),
    (10, -3, 4),
    (8, 0, 12),
    (8, -2, 6),
    (9, 0, 10),
    (10, -3, 4),
    (11, 0, 7),
    (7, -1, 5),
]
# The feet continue under the missing answer. Across the long suspension
# only the dark oscillator and a distant felt stroke mark the pace.
for b in range(1, 169):
    r = root(b)
    walking = b <= 72 or 105 <= b <= 164
    heat = (
        1 if 49 <= b < 65 or 105 <= b < 145 else 0.84 if 17 <= b < 73 or 145 <= b <= 156 else 0.64
    )
    for q in range(4):
        start = at(b, q)
        k = q + 4 * ((b - 1) % 2)
        hit = walking and not ((b in (32, 48, 72, 164) and q == 3) or b == 1 and q == 0)
        if hit:
            n(1, start, 35, 0.83, (124, 118, 121, 117)[q] - (8 if b < 5 else 0))
        if not hit and b in (32, 48, 72, 164):
            continue
        if (b >= 5 and walking) or b in (1, 2, 3, 4):
            n(14, start + 0.032, r, 0.86, (114, 106, 112, 109)[q])
        if not walking and q % 2 == 0 and (73 <= b <= 84 or 93 <= b <= 104 or 165 <= b < 168):
            n(2, start, 35, 0.46, 67 + int(20 * (b >= 98)))
        if b < 3 or 84 <= b <= 92 or b == 104 and q >= 2 or b > 166:
            continue
        for j, stroke in enumerate(roll[k]):
            if stroke is None:
                continue
            if (b <= 4 or not walking and b < 99) and j == 0:
                continue
            if not walking and b <= 98 and j == 2 and (b % 2 == 0 or q in (1, 3)):
                continue
            vel, gate = stroke
            if q == 3 and j == 1 and b % 4 == 0:
                vel, gate = 105, 186
            if j == 2 and b % 8 == 0 and q == 2:
                continue
            offset = (j + 1) * 0.25 + push_ms[k][j] / (1000 * B)
            pitch = r + 12 if k == 7 and j == 1 and b in (16, 34, 50, 58, 66, 116, 136, 148) else r
            n(15, start + offset, pitch, gate / TICKS, vel if walking else round(vel * 0.81))
            if (
                walking
                and b >= 9
                and (k, j) in {(0, 1), (1, 2), (2, 0), (3, 1), (4, 1), (5, 2), (6, 2), (7, 0)}
            ):
                n(16, start + offset + 0.006, r + 12, 0.125 if j == 1 else 0.088, vel - 12)
        if not walking:
            continue
        if (
            b >= 9
            and b <= 160
            and q in [1, 3]
            and not (b in (40, 64, 136, 144, 152) and q == 3 or 67 <= b <= 72 or 105 <= b <= 106)
        ):
            n(4, start + 0.006, 39, 0.4, (95 if q == 1 else 103) - (14 if b < 17 else 0))
        if (
            b >= 6
            and b <= 160
            and not (41 <= b <= 44 or 69 <= b <= 72 or 130 <= b <= 136 and q % 2 == 1)
        ):
            if not (q == 3 and b % 2 == 0) and (b >= 9 or q % 2 == 0):
                n(
                    7,
                    start + 0.5 + 0.004 * math.sin(start * 2),
                    46,
                    (0.19 if q % 2 else 0.29) + 0.03 * math.sin(b * 0.69),
                    round(86 * heat + 8 * math.sin(0.7 * start)),
                )
        if b >= 4 and b < 162 and b not in (41, 42, 71, 72, 105, 106):
            if q in [0, 2] or b % 2:
                n(6, start + 0.268, 42, 0.102, int((72 if q == 2 else 54) * heat))
            if (q + b) % 3 != 0 and b > 12:
                n(6, start + 0.765, 42, 0.116, int((68 + 7 * math.sin(b * q + 1)) * heat))
        if 21 <= b <= 32 or 45 <= b <= 68 or 109 <= b <= 128 or 137 <= b <= 152:
            for off, w in ((0.018, 48), (0.273, 61), (0.746, 71)):
                if off < 0.1 and q % 2 or off > 0.7 and k == 7:
                    continue
                n(
                    8,
                    start + off + 0.007 * math.cos(start + off),
                    70,
                    0.14,
                    w + round(9 * math.sin(start * 0.578)),
                )
    if walking and b % 2 == 0 and 6 <= b < 160:
        note(3, b, 37, 0.12, 56 + int(7 * math.sin(b)), 2.766 if b % 4 else 1.776)
    if walking and b % 4 in (0, 3) and 5 <= b < 161:
        note(9, b, 41 if r == 29 else 39, 0.315, 79 + (b % 3) * 5, 3.74 if b % 4 == 3 else 2.75)
    if walking and 24 <= b < 153 and b % 8 in (4, 5, 7):
        note(10, b, 63, 0.19, 62, 1.744)
        if b % 8 == 7:
            note(10, b, 64, 0.14, 53, 2.507)
    if walking and 17 <= b <= 156 and b % 8 in (2, 5, 7):
        for offset, key, v in [(1.75, 41, 72), (3.25, 48, 85)]:
            note(31, b, key, 0.128, v, offset)

# The repeated pattern slowly disappears into its own reflection.
for b in (8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 120, 128, 136, 144, 152, 160):
    if b not in (72, 80, 88, 96, 104, 112, 144, 160):
        for t, v in [(2.75, 59), (3.243, 63), (3.77, 77)]:
            if b in (32, 48, 64, 120, 136) or t > 3.6:
                note(5, b, 38, 0.103, v, t)
    if b in (16, 32, 48, 64, 72, 104, 120, 136, 144, 160):
        note(12, b, 56, 0.19, 61, 1.747)
    if b in (32, 48, 72, 104, 120, 136, 144):
        note(35, b - 1, root(b), 6.9, 86, 0.35)
    if b in (16, 32, 48, 64, 72, 80, 88, 96, 104, 112, 128, 136, 144, 160):
        if b in (32, 48, 64, 104, 128, 144):
            note(33, b - 1, 53 if b % 3 else 48, 6.41, 72, 0.69)
for off, v in [
    (0, 46),
    (1, 48),
    (2.5, 52),
    (3.5, 54),
    (4.75, 59),
    (5.5, 64),
    (6, 65),
    (6.5, 69),
    (6.75, 70),
    (7, 74),
    (7.25, 77),
    (7.51, 81),
]:
    note(5, 103, 38, 0.15, v, off)
for b in (33, 49, 105, 113, 129, 137, 145):
    note(11, b, 48, 0.79, 83 if b in (49, 105, 129) else 61, 0.017)
for b in (4, 12, 28, 35, 51, 55, 63, 115, 127, 150, 163):
    note(37, b, 67, 0.14, 57, 2.765)
for b in (6, 20, 36, 46, 54, 62, 70, 100, 120, 132, 140, 156):
    note(30, b, 72 if b in (70, 78, 86, 100) else 77, 0.23, 64, 0.52)
for b in (1, 16, 32, 48, 64, 72, 80, 88, 96, 104, 112, 120, 128, 136, 144, 154, 164):
    note(38, b, 60, 7.6, 63)
for b in (1, 33, 49, 65, 73, 81, 97, 105, 113, 129, 145, 161):
    note(40, b, 56, 3.43, 78, 0.04)
for b, d in [
    (13, 11),
    (29, 14),
    (45, 15),
    (61, 13),
    (69, 13),
    (77, 11),
    (85, 9),
    (96, 17),
    (101, 15),
    (110, 11),
    (117, 12),
    (125, 15),
    (133, 13),
    (141, 14),
    (157, 15),
]:
    note(34, b, 62, d, 84)
# Fragile and distant vowels before the only complete human statement.
for b, k, d, v in [
    (17, 60, 3.16, 76),
    (33, 68, 3.1, 69),
    (49, 60, 3.26, 71),
    (65, 68, 3.8, 73),
    (81, 60, 3.15, 73),
    (89, 60, 3.14, 70),
    (97, 68, 2.91, 75),
]:
    note(29, b, k, d, v, 0.49)
for b in (33, 49, 65, 81, 89, 97, 113, 129, 145, 161):
    note(39, b, 72, 2.13, 67, 1.29)
for b in (26, 42, 58, 74, 97, 114, 122, 138):
    note(36, b, 65 if b != 58 else 68, 7.65, 60, 0.16)
    note(36, b, 60, 8.85, 55, 0.21)
for b in (41, 73, 81, 93, 101, 141, 157):
    note(23, b, 51, 2.73, 56, 1.05)
    note(23, b, 58, 1.46, 47, 4.17)
for b, k, d, v, t in [
    (77, 55, 5.1, 44, 2.52),
    (85, 53, 2.61, 47, 1.68),
    (88, 58, 2.1, 39, 1.5),
    (89, 53, 3.13, 55, 0.5),
    (93, 60, 1.11, 64, 0),
    (93, 56, 1.14, 53, 1.5),
    (93, 55, 1.21, 50, 3),
    (94, 48, 2.16, 60, 0.5),
    (101, 48, 2.86, 54, 1.26),
    (166, 53, 4, 41, 0.53),
]:
    note(25, b, k, d, v, t)
for b, seq in [
    (37, [(0.75, 67, 4.21, 54), (5.24, 65, 5.46, 69)]),
    (61, [(0.18, 70, 3.6, 62), (4.1, 67, 3.45, 67)]),
    (71, [(0.69, 65, 6.2, 56)]),
    (84, [(1.24, 67, 3.58, 56)]),
    (96, [(0.23, 65, 5.1, 63)]),
    (102, [(0.52, 70, 3.21, 67), (4, 67, 5.62, 65)]),
    (121, [(0.56, 72, 5.12, 71)]),
    (135, [(0.66, 72, 2.27, 69), (3.12, 77, 4.43, 84)]),
    (141, [(0.66, 68, 3.2, 56), (4.12, 67, 4.8, 51)]),
    (161, [(1.46, 73, 2.33, 35), (4.15, 72, 5.96, 36)]),
]:
    phrase(32, b, seq)
for b in (2, 14, 22, 30, 39, 46, 54, 62, 70, 84, 99, 148, 156, 165):
    note(28, b, 60 if b % 3 else 55, 6.91, 72, 0.5)
# Keep the final two empty bars for the real room decay.
for i in events:
    ends = {}
    for start, end, key, v in sorted(events[i]):
        assert start >= ends.get(key, -1) - 1e-6, (i, key, start, ends.get(key))
        ends[key] = end
# A conventional MIDI bend range of 12 semitones for these expressive patches.
meta = [
    mido.MetaMessage("time_signature", numerator=4, denominator=4),
    mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(BPM)),
    mido.MetaMessage("key_signature", key="Fm"),
]
ensemble = mido.MidiFile(type=1, ticks_per_beat=TICKS)
ensemble.tracks.append(
    mido.MidiTrack(meta + [mido.MetaMessage("end_of_track", time=BEATS * TICKS)])
)
for i in range(1, 41):
    seq = []
    ch = 9 if i < 12 else 0
    assert events[i], i
    for a, b, k, v in events[i]:
        seq.extend(
            [
                (round(a * TICKS), 2, mido.Message("note_on", channel=ch, note=k, velocity=v)),
                (round(b * TICKS), 0, mido.Message("note_off", channel=ch, note=k, velocity=0)),
            ]
        )
    if bend[i]:
        for cc, v in [(101, 0), (100, 0), (6, 12), (38, 0), (101, 127), (100, 127)]:
            seq.append((0, 1, mido.Message("control_change", control=cc, value=v)))
        for t, v in sorted(bend[i]):
            seq.append(
                (round(t * TICKS), 1, mido.Message("pitchwheel", pitch=round(v * 8192 / 12)))
            )
    tr = mido.MidiTrack([mido.MetaMessage("track_name", name=NAMES[i])])
    last = 0
    for tick, _, msg in sorted(seq, key=lambda x: x[:2]):
        tr.append(msg.copy(time=tick - last))
        last = tick
    tr.append(mido.MetaMessage("end_of_track", time=TICKS * BEATS - last))
    ensemble.tracks.append(tr)
    f = mido.MidiFile(type=0, ticks_per_beat=TICKS)
    f.tracks.append(mido.MidiTrack(meta + tr))
    f.save(midi(i))
ensemble.save(SCORE / "ensemble.mid")
print(sum(len(v) for v in events.values()), "notes")
