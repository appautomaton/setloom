# SPDX-License-Identifier: AGPL-3.0-only
"""The glass line. Repeated high notes carry the rhythm, a slower voice moves within it."""

# Anchor, lower neighbour, resolution, lower support, passing note, upper crest.
# The D that opens the piece is also the major seventh across the change to E flat.
VOICING = {
    "g": (86, 81, 82, 79, 84, 89),
    "e": (86, 79, 82, 77, 87, 89),
    "c": (86, 79, 82, 75, 84, 87),
    "f": (84, 79, 81, 77, 86, 89),
    "b": (86, 81, 82, 77, 84, 89),
    "s": (86, 79, 81, 74, 84, 89),
    "d": (86, 78, 81, 74, 84, 90),
    "l": (86, 79, 82, 76, 84, 88),
    "a": (84, 79, 81, 75, 82, 87),
}
# Two bars. Three pairs of attacks float over four beats; the last pair lands the phrase.
TURNS = [
    "001122 001132 001122 004422 001132 11",
    "001122 001144 002244 001122 331122 00",
    "001122 004422 001122 550044 221133 22",
    "002233 001122 004422 001133 221144 00",
    "004422 001122 005544 002244 001122 44",
]


# Each row is one two-bar breath. Shift the bow weight inside the six strokes.
# The final two notes are either a pickup or a release, never a looped accent.
WEIGHTS = (
    (
        (102, 65, 78, 69, 91, 70),
        (75, 61, 95, 78, 82, 62),
        (91, 76, 72, 55, 94, 82),
        (70, 82, 98, 59, 83, 69),
        (88, 67, 74, 87, 99, 77),
        (72, 62),
    ),
    (
        (82, 62, 82, 101, 76, 60),
        (92, 75, 70, 57, 94, 82),
        (73, 68, 83, 97, 74, 57),
        (97, 71, 86, 74, 70, 64),
        (73, 88, 98, 68, 88, 73),
        (84, 94),
    ),
    (
        (94, 74, 90, 57, 79, 60),
        (75, 58, 86, 73, 96, 72),
        (93, 80, 78, 67, 76, 84),
        (82, 99, 68, 63, 86, 77),
        (99, 78, 89, 71, 76, 62),
        (68, 83),
    ),
    (
        (86, 65, 98, 76, 72, 55),
        (78, 85, 74, 65, 91, 73),
        (82, 67, 95, 77, 89, 67),
        (77, 63, 73, 90, 101, 72),
        (81, 73, 93, 80, 73, 56),
        (60, 51),
    ),
)


def play_current(note, key):
    for b in range(1, 169):
        if 17 <= b <= 24:
            slots = range(8, 16) if b % 2 == 0 else (0, 1, 6, 7)
        elif 25 <= b <= 32:
            slots = range(16) if b % 4 in (2, 0) else range(8, 16)
        elif 33 <= b <= 47:
            slots = range(16) if b % 4 else range(12)
        elif 51 <= b <= 56:
            slots = range(12, 16) if b <= 52 else range(16 if b < 56 else 6)
        elif 57 <= b <= 88 or 121 <= b <= 152:
            slots = range(16 if b not in (88, 152) else 10)
        elif b in (94, 98, 102):
            slots = range(10, 16)
        elif 105 <= b <= 120:
            slots = range(8, 16) if b < 109 else range(16 if b < 120 else 3)
        elif 153 <= b <= 167:
            slots = range(16) if b < 159 else range(8 if b < 163 else 4)
        else:
            continue
        k = key(b)
        tones = VOICING[k]
        # The first passage dwells on the lower half of the figure. The last turn
        # opens the top octave only after the bell and horn have come together.
        if b < 57:
            form = 0 if b < 41 else 1
        elif b < 89:
            form = (0, 0, 1, 0, 1, 2, 1, 3, 2, 1, 2, 0, 3, 1, 2, 3)[(b - 57) // 2]
        elif b < 121:
            form = 1 if b < 115 else 3
        elif b < 153:
            form = (0, 1, 0, 3, 2, 1, 4, 2, 4, 2, 3, 4, 2, 0, 1, 3)[(b - 121) // 2]
        else:
            form = 1 if b < 159 else 0
        cells = TURNS[form].replace(" ", "")
        for s in slots:
            j = 16 * ((b - 1) % 2) + s
            degree = int(cells[j])
            p = tones[degree]
            if b < 41 or 91 < b < 109 or b > 160:
                p -= 12
            if 57 <= b < 65 and p == 86 and j in (6, 7, 18, 19):
                p = 77
            if 121 <= b <= 122 and j in (12, 13, 24, 25):
                p = 87
            if 129 <= b <= 152 and j in (11, 23) and degree != 5:
                p = tones[4]
            hand = ((b - 1) // 2) % 4
            if 121 <= b < 153:
                hand = (hand + 1) % 4
            v = WEIGHTS[hand][j // 6][j % 6]
            # An accented note leans into a short, soft pickup. A lingering light
            # second strike can carry colour from the first into the next pitch.
            length = 0.47 + 0.0082 * (v - 48)
            if j in (5, 11, 21, 27) and hand in (1, 2):
                length += 0.20
            if j in (9, 19, 29) and hand in (0, 3):
                length -= 0.12
            length = max(0.40, min(0.966, length))
            if b % 2 == 0:
                v += 4
            if degree == 5:
                v -= 11
            if b in (55, 71, 76, 83, 118, 128, 136, 142, 150) and s >= 8:
                v += 6
            if b in (56, 88, 120, 152):
                v -= int(s * 1.7)
            if b < 33 or 89 < b < 109 or b > 160:
                v -= 10
            note(27, b, s, p, length, v, (0, 5, -2, 3)[s % 4])
