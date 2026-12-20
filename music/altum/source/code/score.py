# SPDX-License-Identifier: AGPL-3.0-only
"""ALTUM. G minor, 124, 176 bars. Positions and durations in sixteenths."""

import random
from collections import defaultdict

import mido
from current import play_current
from session import BPM, SCORE_DIR, TOTAL_BARS

rng = random.Random(97141)
NAMES = "keel muffled_kick rim clap snare closed_hat loose_hat sand floor_tom hand_drum wash sub engine pressure bow_synth latch night_chord surface copper_line lantern enamel low_answer ping droplets inhale foam current horn cello vibraphone marimba viola_section".split()
events = defaultdict(list)


def note(i, b, s, p, length, v, lag=0):
    t = round(((b - 1) * 16 + s) * 240 + lag)
    end = min(TOTAL_BARS * 3840, t + round(length * 240))
    assert 0 <= t < end and 0 <= p <= 127, (i, b, s, p)
    events[i].append((t, end, p, min(125, max(1, round(v)))))


def drums():
    for b in range(1, 169):
        pos = (b - 1) % 8
        full = 57 <= b <= 88 or 121 <= b <= 152
        move = 9 <= b <= 48 or full or 153 <= b <= 168
        if b in (48, 88, 152, 168):
            cut = {48: 9, 88: 10, 152: 13, 168: 5}[b]
        elif b in (24, 40, 160):
            cut = 12
        else:
            cut = 16
        if move:
            for j in range(0, cut, 4):
                note(1, b, j, 36, 2.2, (114 if full else 104) + [4, -3, 1, -2][j // 4])
            if b > 12 and b < 165:
                # One ghost at the end of the two-beat answer. Never double the open hat.
                for j, v in [(1, 42), (3, 61), (7, 48), (9, 59), (11, 42), (15, 67)]:
                    if j < cut and (full or j in (3, 9, 15) or pos == 7):
                        note(
                            6,
                            b,
                            j,
                            42,
                            0.32,
                            v + (-9 if b < 21 or b > 156 else 4) + rng.randint(-5, 4),
                            rng.randint(9, 20),
                        )
            if 25 <= b <= 160 and b not in (45, 46, 47, 48, 88, 151, 152):
                for j in (2, 6, 10, 14):
                    if j >= cut or (pos in (3, 7) and j == 14) or (b < 25 and j % 8 != 6):
                        continue
                    note(
                        7,
                        b,
                        j,
                        46,
                        1.22,
                        (84 if full else 70) + (8 if j == 6 else -5 if j == 10 else 1),
                        rng.randint(-5, 5),
                    )
            if 33 <= b <= 156 and b not in (45, 46, 47, 48):
                for j in (4, 12):
                    if j < cut and (full or j == 12 or b >= 33):
                        note(
                            4,
                            b,
                            j,
                            39,
                            0.87,
                            (91 if full else 79) + (5 if j == 12 else 0),
                            rng.randint(7, 16),
                        )
            if 25 <= b < 45 or 65 <= b < 88 or 129 <= b <= 156:
                for j in range(16):
                    if j >= cut or j % 4 == 0 or (j % 4 == 1 and b % 2):
                        continue
                    note(
                        8,
                        b,
                        j,
                        70,
                        0.4,
                        [36, 45, 64, 46][j % 4] + rng.randint(-7, 6) - (0 if full else 8),
                        (j % 2) * 11 + rng.randint(-7, 7),
                    )
            if pos % 2 == 0 or b < 23:
                for j, v in [(3, 75), (6, 62), (11, 81)]:
                    if j < cut:
                        note(3, b, j, 37, 0.51, v - (13 if full else 4), rng.randint(5, 17))
            else:
                for j, v in [(2, 52), (7, 71), (10, 63), (14, 90)]:
                    if j < cut and (pos > 3 or j in (7, 14)):
                        note(10, b, j, 63 if j < 10 else 65, 0.9, v, -7 if j == 14 else 14)
        if b in (
            5,
            7,
            8,
            49,
            51,
            53,
            54,
            55,
            97,
            99,
            101,
            102,
            103,
            104,
            105,
            106,
            107,
            108,
            109,
            110,
            111,
            112,
            113,
            114,
            115,
            116,
            117,
            118,
        ):
            for j in [0, 6, 11] if b < 112 else [0, 4, 8, 12]:
                note(
                    2, b, j, 35, 2, (63 if b < 9 else 74 if b < 105 else 85) + (7 if not j else -7)
                )
        if (pos in (3, 7) or 49 <= b <= 55 or 105 <= b <= 118) and b >= 8:
            for j, p, v in [(0, 41, 65), (6, 44, 77), (11, 41, 91), (14, 39, 65)]:
                if j >= cut or (j == 0 and move) or (pos != 7 and j == 14):
                    continue
                note(9, b, j, p, 1.4, v + (7 if pos == 7 else -7), 7)
        if b in (24, 40, 48, 72, 88, 136, 152):
            for j in [9, 10, 11] if b in (48, 88) else [11, 13, 14, 15]:
                note(5, b, j, 38, 0.52, 45 + (j - 9) * 6, rng.randint(4, 14))
    for a, z in ((53, 56), (113, 120)):
        for b in range(a, z + 1):
            ascent = (b - a) / (z - a)
            for j in range(
                0, 7 if b == z else 16, 4 if ascent < 0.3 else 2 if ascent < 0.78 else 1
            ):
                note(
                    5,
                    b,
                    j,
                    36 + round(4 * ascent),
                    0.66,
                    37 + ascent * 53 + (-14 if j % 2 else 4),
                    j % 2 * 8,
                )
    for b, v in [
        (25, 61),
        (49, 58),
        (57, 91),
        (73, 70),
        (89, 56),
        (121, 101),
        (137, 78),
        (153, 60),
        (169, 58),
    ]:
        note(11, b, 0, 47 if b in (89, 169) else 49, 5, v)


# Low register and three playable inner voices with a common D where possible.
H = {
    "g": (31, (50, 57, 58, 65)),
    "e": (27, (51, 55, 62, 65)),
    "c": (36, (51, 55, 58, 62)),
    "f": (29, (48, 55, 57, 65)),
    "b": (34, (50, 53, 57, 62)),
    "d": (38, (48, 54, 57, 62)),
    "s": (38, (48, 55, 57, 62)),
    "a": (33, (48, 55, 58, 63)),
    "l": (36, (52, 55, 58, 62)),
}


def key(b):
    if b < 9:
        return "g" if b <= 6 else "e"
    if b < 25:
        return "g" if b % 8 not in (7, 0) else ("e" if b < 17 else "s")
    if b < 49:
        return ("gecs" if b < 33 else "gebf" if b < 41 else "ecsd")[((b - 1) % 8) // 2]
    if b < 57:
        return "ecsdsdss"[(b - 49)]
    if b < 89:
        return ("gggeggfs" if b < 73 else "gebfgecd")[((b - 57) % 16) // 2]
    if b < 105:
        return "ecgbecsd"[(b - 89) // 2]
    if b < 121:
        return "cegfeasd"[(b - 105) // 2]
    if b < 153:
        return ("efgbecsd" if b < 137 else "efggelgd")[((b - 121) % 16) // 2]
    if b < 169:
        return "gggeggcs"[(b - 153) // 2]
    return "eggg"[(b - 169) // 2]


def low_note(b):
    # Keep D under the change from D7 to E-flat. F over C precedes the low G.
    if 137 <= b <= 138:
        return 38
    if 139 <= b <= 140:
        return 36
    return H[key(b)][0]


def beds():
    for b in range(1, 175):
        k = key(b)
        root, h = H[k]
        beat = 9 <= b <= 48 or 57 <= b <= 88 or 121 <= b <= 168
        if beat:
            for t in range(0, 16, 4):
                if (b in (48, 88, 168) and t >= 8) or (b in (24, 40, 152, 160) and t >= 12):
                    continue
                fall = (t // 4 + (b - 1) * 4) % 8
                lift = b >= 25 and b <= 156
                main = low_note(b)
                # Keep the bass on the far side of the kick. A short octave answers the third hit.
                if b >= 13:
                    note(
                        12,
                        b,
                        t + 1.28,
                        main,
                        2.40,
                        (104 if lift else 86) + (2 if t == 0 else -2 if t == 12 else 0),
                    )
                # The kick is unwavering. Only the upper bass answers the offbeat.
                motif = [
                    [(1, 72), (2, 106)],
                    [(2, 104), (3, 64)],
                    [(1, 75), (2, 109)],
                    [(2, 98)],
                    [(1, 72), (2, 105)],
                    [(2, 102), (3, 70)],
                    [(1, 78), (2, 108)],
                    [(2, 101), (3, 77)],
                ][fall]
                if b < 25 or (b >= 153 and b % 2 == 0):
                    motif = [(2, 96)]
                for j, v in motif:
                    p = low_note(b) + 12 + (12 if j == 3 and fall == 7 and b % 4 == 2 else 0)
                    if t + j == 15 and b % 4 == 0 and b > 24:
                        p = low_note(b + 1) + 12
                    if b < 17 and j != 2:
                        continue
                    note(
                        13,
                        b,
                        t + j,
                        p,
                        1.30 if j == 2 and fall not in (1, 5, 7) else 0.78,
                        v + (3 if b >= 121 else -12 if b < 25 or b > 158 else -2),
                        rng.randint(2, 10),
                    )
        if b % 2 and (b < 13 or 49 <= b < 56 or 89 <= b <= 119 or b >= 169):
            note(
                14,
                b,
                0,
                root + 12 if root < 29 else root,
                23 if b != 119 else 17,
                73 if b < 9 or b >= 169 else 90,
            )
        if b % 2 and (b <= 8 or b >= 25 and b <= 48 or 65 <= b < 153 or b >= 169) and b != 119:
            # Stagger chord entries and keep the ninth above the moving inner voice.
            for a, p in enumerate({137: (55, 58, 63), 139: (53, 57, 67)}.get(b, h[1:])):
                if b < 9 and a == 2:
                    continue
                note(
                    17,
                    b,
                    0.7 + a * 0.69,
                    p,
                    27.3 - a * 1.2,
                    75 + (4, -7, -3)[a] + (6 if 105 <= b < 147 else -3),
                )
        if b % 2 and (b <= 8 or 33 <= b <= 55 or 81 <= b < 119 or 121 <= b <= 151 or b >= 169):
            if b < 173:
                bottom, top = {137: (50, 58), 139: (53, 60)}.get(b, (root + 12, h[0]))
                note(15, b, 0.13, bottom, 19 if b != 55 else 12, 78 if beat else 85)
                note(15, b, 0.46, top, 15 if beat else 22, 65)
        if b in (
            3,
            7,
            29,
            37,
            45,
            49,
            53,
            77,
            85,
            89,
            93,
            97,
            101,
            105,
            109,
            113,
            117,
            123,
            127,
            133,
            141,
            149,
            169,
        ):
            note(18, b, 1.7, h[-1] + 12, 26 if b < 169 else 41, 75)
            note(18, b, 4, h[2] + 12, 32, 68)
        if b % 2 and (
            89 <= b <= 117 or 121 <= b <= 151 or b in (5, 7, 47, 49, 53, 55, 77, 85, 169, 171)
        ):
            if b in (135, 137, 139, 141):
                for s, pitch, duration, vel in {
                    135: [(0.04, 50, 20, 74), (21, 54, 10.8, 76)],
                    137: [(0.04, 55, 15.9, 89), (16, 58, 13.8, 78)],
                    139: [(0.04, 57, 19.2, 85), (20, 53, 11.4, 78)],
                    141: [(0.04, 43, 25.2, 91)],
                }[b]:
                    note(29, b, s, pitch, duration, vel)
            else:
                note(29, b, 0.04, root + 12, 21 if beat else 25.9, 89 if 89 <= b < 121 else 72)
            if 89 <= b < 113:
                note(29, b, 26.1, h[0], 4.7, 65)
        if b in (
            35,
            43,
            47,
            51,
            55,
            67,
            71,
            75,
            79,
            83,
            87,
            91,
            95,
            99,
            103,
            107,
            111,
            115,
            117,
            119,
            123,
            127,
            131,
            135,
            139,
            143,
            147,
            151,
        ):
            note(28, b, 1.7, h[1], 13.2 if b != 119 else 9, 77 if b < 89 or b > 121 else 89)
            if b in (91, 99, 107, 115, 131, 139):
                note(28, b, 15.4, h[2], 9, 77)


def lines():
    # Only the three knocks mark the downbeat. The voice slips in an eighth late.
    for b in (
        1,
        5,
        9,
        13,
        17,
        21,
        25,
        29,
        33,
        37,
        41,
        45,
        49,
        53,
        57,
        65,
        73,
        81,
        89,
        93,
        97,
        101,
        105,
        113,
        121,
        129,
        137,
        145,
        153,
        157,
        161,
        165,
        169,
        173,
    ):
        for j, p, d, v in [(0, 74, 1.68, 95), (3, 69, 1.38, 71), (6, 70, 6.88, 92)]:
            if 57 <= b <= 88 or 121 <= b <= 152:
                continue
            if b == 173 and j == 6:
                continue
            if b in (45, 53, 113, 165) and j == 6:
                p = 72
            if b == 1 or b >= 169 or 89 <= b <= 105:
                note(30, b, j, p, d * 1.16, v + 3, 10 if j else 0)
            if b < 89 or b >= 105:
                note(23, b, j, p, d, v - (13 if b >= 57 and b < 153 else 0), 9 if j == 3 else 0)
            if 9 <= b <= 85 or 121 <= b <= 161:
                note(31, b, j, p - 12, min(d, 2.9), v - 12, 16)
        if b in (1, 5, 25, 33, 89, 97, 105, 169):
            note(30, b + 1, 9, 77 if b != 169 else 74, 3.3, 64, 9)
            note(30, b + 1, 12, 74 if b != 169 else 67, 5.1, 77, 13)
    for b in range(1, 169):
        root, h = H[key(b)]
        if 17 <= b <= 47 or 57 <= b <= 87 or 105 <= b <= 119 or 121 <= b <= 163:
            # Three-cell ostinato. Rotate the inner accents through the backbeat.
            pat = [(1, 0, 65), (4, 2, 82), (7, 1, 93), (10, 0, 70), (13, 3, 80), (15, 2, 62)]
            if b % 2 == 0:
                pat = [(2, 1, 82), (5, 0, 67), (8, 2, 97), (11, 1, 74), (14, 0, 92)]
            for s, index, v in pat:
                if (57 <= b <= 88 or 121 <= b <= 152) and v < 81:
                    continue
                if (b < 25 or b >= 153) and v < 80 or (b % 4 == 0 and s > 10):
                    continue
                note(
                    16,
                    b,
                    s,
                    h[index],
                    2.1 if v > 80 else 1.36,
                    v + (-10 if 105 <= b < 113 else 0),
                    6 * (s % 2),
                )
        if 33 <= b <= 47 or 57 <= b <= 87 or 113 <= b <= 119 or 121 <= b <= 151:
            # A high octave catches only the edge of the resonant bass answer.
            for s, m, d, v in (
                [(2, 1, 1.7, 87), (5, 2, 1.5, 61), (10, 0, 2.75, 96), (14, 1, 1.32, 70)]
                if b % 2
                else [(1, 0, 1, 60), (3, 1, 2, 84), (6, 2, 2.28, 102), (12, 1, 2.9, 83)]
            ):
                if b % 4 == 0 and s > 6 or b < 41 and s in (1, 5, 14):
                    continue
                if (57 <= b <= 88 or 121 <= b <= 152) and s in (1, 5, 12, 14):
                    continue
                note(
                    21,
                    b,
                    s,
                    h[m] + (12 if b % 4 == 2 and s in (6, 12) else 0),
                    d,
                    v + (-8 if b < 57 else 0),
                    9 * (s % 2),
                )
            if b % 4 == 0:
                note(22, b, 9, h[1], 3.25, 101)
                note(22, b, 12.5, h[0], 2.29, 79)
        if b in (
            12,
            20,
            24,
            28,
            32,
            40,
            48,
            56,
            64,
            72,
            80,
            88,
            96,
            104,
            112,
            120,
            128,
            136,
            144,
            152,
            160,
        ):
            for j, s in enumerate([1, 4, 7, 8.5, 11, 13.5]):
                if b in (56, 120) and s >= 8:
                    continue
                note(24, b, s, [81, 82, 86, 81, 79, 74][j], 1.12, 88 - 6 * j)
    # Four-bar phrases, with positions measured through the barline.
    call = [
        (2, 74, 2.2, 91),
        (5, 69, 1.75, 78),
        (8, 70, 8.35, 105),
        (19, 67, 2.5, 80),
        (22, 65, 5.4, 88),
        (29, 62, 1.9, 69),
        (34, 65, 3.3, 94),
        (38, 67, 9.45, 108),
        (50, 62, 3.1, 81),
        (55, 60, 5.4, 75),
    ]
    answer = [
        (2, 74, 2.1, 99),
        (5, 69, 1.67, 81),
        (8, 70, 5.4, 102),
        (14, 72, 3.1, 82),
        (19, 74, 7.6, 101),
        (29, 69, 1.3, 64),
        (32, 67, 5.42, 87),
        (38, 65, 3.2, 75),
        (44, 62, 9.65, 100),
        (56, 66, 4, 83),
        (61, 69, 1.9, 77),
    ]
    # The second arrival lifts the voice, then hangs on the ninth through the chord change.
    lift = [
        (2, 74, 2.22, 103),
        (5, 69, 1.8, 83),
        (8, 70, 8.61, 111),
        (18, 74, 2.44, 96),
        (21, 77, 5.54, 97),
        (28, 75, 1.6, 79),
        (30, 74, 8.54, 98),
        (40, 72, 3.44, 90),
        (45, 69, 1.9, 67),
        (48, 70, 5.6, 94),
        (55, 67, 5.1, 82),
    ]
    crest = [
        (1, 70, 2.1, 86),
        (4, 74, 2.67, 92),
        (8, 77, 6.45, 103),
        (16, 79, 10.3, 110),
        (28, 77, 2.75, 91),
        (31, 74, 5.6, 101),
        (38, 72, 3.61, 80),
        (43, 70, 4.2, 95),
        (50, 69, 4.38, 85),
        (56, 66, 3.3, 87),
        (60, 69, 2.22, 87),
    ]
    for b, mel, offset, delta in [
        (25, call[:3], -12, -8),
        (33, call, -12, -5),
        (41, answer, -12, -4),
        (
            49,
            [
                (0.4, 67, 12.3, 84),
                (14, 65, 5.4, 73),
                (21, 62, 8.9, 77),
                (36, 60, 6.6, 70),
                (46, 62, 8.4, 79),
            ],
            0,
            -5,
        ),
        (77, lift[:7], 0, -4),
        (
            81,
            [(5, 70, 7, 86), (17, 74, 8, 89), (28, 72, 3, 72), (36, 69, 7, 83), (47, 67, 9, 78)],
            0,
            -4,
        ),
        (85, answer[:7], 0, -6),
        (93, call, -12, -11),
        (101, answer, -12, -8),
        (109, call, 0, -8),
        (113, lift, 0, -6),
        (117, crest[:6], 0, -3),
        (157, call[:5], -12, -11),
    ]:
        for j, (s, p, d, v) in enumerate(mel):
            if b in (69, 85, 149) and s >= 46:
                continue
            # D major at the cadence.
            if key(b + int(s // 16)) == "d" and p == 65:
                p = 66
            release = min(0.57, d * 0.13) if j >= 3 and d >= 3.15 else 0
            note(
                19,
                b,
                s,
                p + offset,
                d + release,
                v + delta - (5 if p >= 75 else 0),
                rng.randint(-7, 8),
            )
            if b in (77, 113) and d >= 5.6:
                note(
                    20,
                    b,
                    s + 0.45,
                    p + (12 if p <= 70 else 0),
                    d * 0.96,
                    v - 18,
                    rng.randint(4, 21),
                )
    for b in (
        27,
        31,
        35,
        39,
        43,
        47,
        51,
        59,
        63,
        67,
        71,
        75,
        79,
        83,
        87,
        95,
        99,
        103,
        107,
        111,
        115,
        123,
        127,
        131,
        135,
        139,
        143,
        147,
        151,
        155,
        163,
        171,
    ):
        root, h = H[key(b)]
        for j, s in enumerate((12, 15, 18, 23)):
            if j == 3 and b % 4 == 3:
                continue
            p = [h[2], h[1], h[0], h[1]][j]
            note(22, b, s, p, 2.38 if j != 2 else 4.36, 85 - (j % 2) * 19, 9)
            if b in (31, 39, 51, 71, 75, 83, 95, 99, 111, 127, 135, 143, 155, 171):
                note(30, b, s, p + 12, 4.1, 77 - j * 4, 7)
    for b, p, d, v in [
        (89, 62, 12, 81),
        (90, 65, 5, 70),
        (90.5, 67, 16, 92),
        (92, 63, 10, 70),
        (93, 62, 19, 74),
        (95, 58, 17, 69),
        (96.5, 57, 6, 72),
        (97, 62, 22, 87),
        (99, 60, 14, 78),
        (100, 58, 11, 76),
        (101, 55, 19, 82),
        (103, 57, 16, 81),
        (104.3, 54, 7, 72),
    ]:
        note(20, int(b), (b - int(b)) * 16, p, d, v)
    for b, d, v in [
        (6, 2.8, 71),
        (15, 1.9, 63),
        (21, 3.78, 80),
        (29, 3.89, 83),
        (41, 7.72, 84),
        (53, 3.29, 73),
        (69, 3.93, 88),
        (81, 7.71, 77),
        (95, 1.89, 60),
        (101, 3.79, 79),
        (114, 6.27, 83),
        (129, 7.78, 76),
        (143, 2, 77),
        (147, 5.67, 81),
        (160, 4.71, 56),
    ]:
        note(25, b, 0, 64, d * 16, v)
    for b, v in [
        (1, 75),
        (9, 59),
        (25, 67),
        (49, 84),
        (57, 110),
        (73, 74),
        (89, 98),
        (105, 73),
        (121, 114),
        (137, 87),
        (153, 72),
        (169, 72),
    ]:
        note(26, b, 0, 60, 27, v)


def exchanges():
    # The bell asks a question. The horn finishes it with the missing semitone.
    def bell(b, s, p, v):
        note(23, b, s, p, 1.77, v)
        note(30, b, s, p, 2.7, v - 7, 8)
        note(31, b, s, p - 12, 1.42, v - 14, 16)

    def horn(b, s, p, d, v):
        note(19, b, s, p, d, v, 4)

    for b, arrival, answer in [
        (57, 6, [(17, 67, 4, 83), (23, 65, 5.5, 79)]),
        (59, 7, [(19, 74, 5, 88), (25, 72, 3.7, 76)]),
        (61, 8, [(18, 65, 4.2, 79), (22, 67, 7.8, 91)]),
        (63, 10, [(24, 62, 5.6, 71)]),
        (65, 6, [(19, 67, 8, 82)]),
        (67, 8, [(20, 69, 4, 78), (25, 67, 4.8, 85)]),
        (69, 9, [(20, 72, 3, 85), (24, 69, 3, 74)]),
        (71, 10, [(19, 69, 8.1, 86)]),
        (121, 6, []),
        (123, 7, [(15, 69, 5, 79)]),
        (125, 9, [(22, 67, 6, 82)]),
        (127, 10, [(18, 69, 8.78, 90)]),
    ]:
        bell(b, 0, 74, 108)
        bell(b, 3, 69, 93)
        horn(b, arrival, 70, 7.7 if b not in (123, 127) else 5.7, 101 if b < 121 else 107)
        for s, p, d, v in answer:
            horn(b, s, p, d, v)
    for j, b in enumerate([129, 131, 133, 135, 137, 139, 141, 143]):
        # The bell keeps the call. The wind player changes from doubling to answering.
        bell(b, 0, 74, [101, 86, 102, 91, 88, 84, 109, 92][j])
        bell(b, 3, 69, [84, 76, 81, 80, 72, 73, 89, 71][j])
        if j in (0, 2, 5, 6, 7):
            bell(b, 6, 70, [101, 0, 89, 0, 0, 86, 105, 94][j])
        for s, p, d, v in [
            [
                (0, 74, 2.28, 102),
                (3, 69, 1.78, 88),
                (6, 70, 7.47, 104),
                (17, 67, 4.2, 88),
                (23, 65, 6.52, 79),
            ],
            [(6.25, 70, 8.76, 93), (16, 63, 6.38, 84), (25, 67, 4.16, 94)],
            [
                (0, 74, 2.53, 99),
                (3, 69, 1.76, 81),
                (6, 70, 6.2, 96),
                (16, 74, 3.7, 85),
                (20, 77, 6.99, 98),
                (28, 72, 2.45, 77),
            ],
            [(0, 74, 3.02, 95), (6.27, 69, 6.75, 81), (15, 69, 5.48, 91), (22, 66, 6.48, 94)],
            [(8, 70, 11.49, 94), (22, 67, 7.14, 78)],
            [(3, 69, 2.43, 84), (6, 70, 6.91, 96), (16, 72, 3.11, 85), (20, 77, 7.5, 99)],
            [
                (0, 74, 2.31, 104),
                (3, 69, 1.93, 86),
                (6, 70, 4.34, 101),
                (11.4, 74, 1.77, 79),
                (13.6, 77, 2.17, 94),
                (16, 79, 9.91, 108),
                (27, 77, 2.07, 88),
                (29.25, 72, 2.26, 87),
            ],
            [(0, 74, 2.25, 105), (3, 69, 1.97, 91), (6, 70, 10.45, 105), (19, 67, 9.87, 94)],
        ][j]:
            horn(b, s, p, d, v)
    # The acoustic horn steps into the space where the short synth figure used to repeat.
    horn_calls = [
        (136, 10.7, 57, 5.0, 63),
        (137, 0.1, 58, 9.97, 81),
        (138, 4.1, 55, 9.1, 76),
        (141, 1.4, 55, 11.6, 82),
    ]
    for b, s, p, d, v in horn_calls:
        note(28, b, s, p, d, v)
    for b, p in [(73, 74), (75, 77), (145, 74), (149, 74)]:
        bell(b, 0, p, 92)
        bell(b, 3, p - 5, 77)
    for b, s, p, d, v in [
        (145, 6, 70, 10.1, 93),
        (146, 4, 67, 7.7, 81),
        (147, 1, 64, 12, 85),
        (148, 8, 60, 6.1, 67),
        (149, 8, 70, 7.1, 86),
        (150, 5, 67, 6.4, 81),
        (151, 0, 62, 13.9, 82),
        (152, 3, 57, 4.3, 65),
    ]:
        horn(b, s, p, d, v)


def write():
    drums()
    beds()
    lines()
    play_current(note, key)
    exchanges()
    # The section holds D through the cut. At the return it becomes the major seventh of E flat.
    for b, s, p, d, v in [
        (95, 4, 65, 20, 63),
        (97, 0, 67, 25, 70),
        (99, 1, 63, 21, 62),
        (101, 5, 62, 25, 73),
        (109, 3, 62, 27, 64),
        (111, 1, 65, 24, 71),
        (113, 3, 67, 24, 77),
        (115, 1, 63, 26, 79),
        (117, 1, 60, 19, 70),
        (118, 6, 65, 8.9, 75),
        (119, 0, 66, 15.8, 77),
        (120, 0.25, 74, 34, 94),
        (122, 3, 70, 13.4, 83),
        (123, 0, 69, 20, 83),
        (124, 5, 72, 9, 77),
        (125, 0.3, 67, 26.5, 87),
        (127, 1, 65, 18, 75),
        (128, 5, 62, 10, 71),
        (129, 0, 67, 26, 82),
        (131, 0, 63, 19, 79),
        (133, 1, 62, 24, 79),
        (135, 1, 66, 21, 75),
        (136, 6, 69, 7, 83),
        (136, 13.25, 72, 2.68, 72),
        (137, 0, 74, 21.6, 92),
        (138, 7, 70, 8, 77),
        (139, 1, 69, 27, 78),
        (141, 1.6, 67, 13.8, 90),
        (142, 0.02, 65, 9.7, 75),
        (142, 10.4, 62, 5.2, 68),
        (143, 0, 62, 23, 78),
        (145, 4, 67, 16, 71),
        (147, 1, 64, 23, 74),
        (149, 0, 62, 27, 66),
        (151, 2, 57, 18, 65),
    ]:
        note(32, b, s, p, d, v)
    assert len(NAMES) == len(events) == 32
    length = 3840 * TOTAL_BARS
    meta = [
        mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(BPM)),
        mido.MetaMessage("time_signature", numerator=4, denominator=4),
        mido.MetaMessage("key_signature", key="Gm"),
    ]
    score = mido.MidiFile(type=1, ticks_per_beat=960)
    score.tracks.append(mido.MidiTrack(meta + [mido.MetaMessage("end_of_track", time=length)]))
    for i, name in enumerate(NAMES, 1):
        seq = []
        prev = {}
        for t, e, p, v in sorted(events[i]):
            if p in prev and prev[p][0] >= t:
                s = prev[p]
                if s[0] == t and s[2] == t:
                    continue
                s[0] = t - 1
            seq.append([t, 1, t, p, v])
            prev[p] = [e, 0, t, p, 0]
            seq.append(prev[p])
        tr = mido.MidiTrack([mido.MetaMessage("track_name", name=name.replace("_", " ").title())])
        cursor = 0
        for t, on, begin, p, v in sorted(seq):
            assert t >= begin
            tr.append(
                mido.Message(
                    "note_on" if on else "note_off",
                    time=t - cursor,
                    channel=9 if i <= 11 else [c for c in range(16) if c != 9][(i - 12) % 15],
                    velocity=v,
                    note=p,
                )
            )
            cursor = t
        tr.append(mido.MetaMessage("end_of_track", time=length - cursor))
        if i == 19:
            from phrasing import mark

            tr = mark(tr, 7)
        score.tracks.append(tr)
        mf = mido.MidiFile(type=0, ticks_per_beat=960)
        mf.tracks.append(mido.MidiTrack(meta + tr))
        mf.save(SCORE_DIR / f"{i:02}_{name}.mid")
    score.save(SCORE_DIR / "ensemble.mid")
    print(len(NAMES), sum(map(len, events.values())))


if __name__ == "__main__":
    write()
