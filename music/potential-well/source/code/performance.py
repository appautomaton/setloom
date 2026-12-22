# SPDX-License-Identifier: AGPL-3.0-only
"""Potential Well. The original 40 voices follow the geometry of a molecular bond.

The performance follows the original Skiaphon film. The cloud, energy, distances and
section markers are frozen in score.json. This copy runs independently of the film.

  the cloud      The lead, the bass line and the pads are one oscillator. Its wave is the cloud along
                 the line through both nuclei, taken as a slope, so the cusp buzzes like a saw and a
                 round Gaussian hums. When the film swaps one for the other, the sound follows.
  the distance   Two hits, helium low and hydrogen high. The time between them is the distance between
                 the nuclei, and the most stable distance is a dotted eighth: any other one falls
                 beside the beat.
  the energy     The held note wobbles as fast as the energy is high and stands still at the lowest point.
                 It does so for the width, for the mix of two blocks and for the distance.
  the loop       From the guess on, every drum is late or early by how far that pass still is from
                 the answer. When the loop has converged the groove is on the grid, and it drops.
  the curve      The tune is the energy at seven distances, near to far: it falls to the lowest point and
                 climbs again. All three drops carry it.
  the error      Hartree-Fock leaves part of the energy out, and the low end goes with it. It comes
                 back while the PBE curve comes down, now ducking under the kick.

Bars and what plays:

    0 opening    a drone, a tick for every electron found, the blade, the lines standing up
   12 question   the two hits drift and settle      16 title   first drop
   20 energy     the search by distance             30 dodge   two electrons that never sound together
   35 store      a voice for every place, piling up until bar 40, then thinning to one
   46 width      the search by width                52 blocks  the cusp goes, three Gaussians bring it back
   61 mix        the search by mix                  66 wall    110 faders ticking
   70 loop       the drums fall into place          86 curve   second drop, then the curve comes down
   98 missing    no low end                        110 density the density read in eighths
  116 DFT        third drop, ducking               125 name    2, 10, 28 and 110 partials, last chord
"""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
from instruments import SR, Kick, SubDrop, region
from scipy.signal import butter, sosfilt

TAU = 2 * np.pi
BEAT = 60 / 128
BAR = 4 * BEAT
STEP = BEAT / 4
SWING = 0.011  # how late every second sixteenth is
T909 = Path(
    os.environ.get(
        "LOGIC_909_DIR",
        Path.home()
        / "Music/Logic Pro Library.bundle/Samples/Drums & Percussion/Electronic Drums/Roland TR-909 Unprocessed Kit",
    )
)
HALL = "Convolution Reverb/IRs/05 Halls/BM7 Clear Hall.aif"
ROOM = "Convolution Reverb/IRs/04 Made for Drums/Drum Room.aif"

# Each harmony: the root of the riff, the root of the sub, four upper voices, and the two notes above its
# root that the riff may take.
CHORDS = {
    "G": (43, 31, (58, 62, 65, 69), 7, 10),
    "Eb": (39, 39, (58, 62, 65, 67), 7, 12),
    "F": (41, 29, (57, 60, 62, 67), 7, 9),
    "C": (48, 36, (58, 62, 63, 67), 7, 10),
    "D": (38, 38, (57, 60, 62, 67), 7, 10),
    "Bb": (46, 34, (57, 62, 65, 69), 7, 9),
    "A": (45, 33, (57, 60, 65, 69), 8, 10),  # F over A
}
# One harmony a bar, from the first bar of the film to the last.
ROAD = (
    "G G G G G G G G G G G G  G G Eb F  G G Eb F  G G C C Eb F  G G C D "  # opening, question, title, energy
    "C C C C D  D D D D D  Eb Eb Eb Eb C D  G G C C Eb G  G G G G G "  # dodge, store, averaged, width, blocks
    "Eb Eb F F  C C G G G  D D D D  G G G G G G  Eb Eb Eb F F  D D D D D "  # set, mix, wall, loop
    "G G Eb Eb F G  C C Bb A G G  Eb Eb Eb C C D  C C G G D D  Eb Eb F F D D "  # curve, falling, missing, apart, density
    "G G Eb F  G G Eb F F  G G Eb G G G G"
).split()  # DFT, estimates, name
MINOR = (67, 70, 72, 74, 77, 79, 82, 84)


def at(bar: float, beat: float = 0.0) -> float:
    return (bar * 4 + beat) * BEAT


def clock(seconds: float) -> np.ndarray:
    return np.arange(max(1, round(seconds * SR))) / SR


def hz(key):
    return 440.0 * 2 ** ((np.asarray(key, dtype=float) - 69) / 12)


def ramp(t, a, b):
    q = np.clip((t - a) / (b - a), 0, 1)
    return q * q * (3 - 2 * q)


def edge(t, attack, release):
    return np.minimum(1, t / attack) * np.minimum(1, (t[-1] - t + 1 / SR) / release)


def band(x, lo, hi, order=2):
    return sosfilt(butter(order, (lo, hi), "band", fs=SR, output="sos"), x, axis=0)


def high(x, f, order=4):
    return sosfilt(butter(order, f, "high", fs=SR, output="sos"), x, axis=0)


def stereo(x, pan=0.0):
    pan = min(1.0, max(-1.0, pan))
    return np.column_stack((x * np.sqrt((1 - pan) / 2), x * np.sqrt((1 + pan) / 2))).astype(
        np.float32
    )


def follow(points):
    """A level that glides through (bar, value) points, read in seconds."""
    x, y = np.array([p[0] for p in points]) * BAR, np.array([p[1] for p in points], dtype=float)
    return lambda t: np.interp(t, x, y)


class Cloud:
    """An oscillator whose wave is the electron cloud on the screen at that moment."""

    TURN, K, RATE = (
        16.0,
        110,
        441,
    )  # bohr in one turn of the wave, harmonics kept, control values a second

    def __init__(self, score):
        line, states = score["line"], score["states"]
        self.grid = np.arange(len(states)) * score["step"]
        x, k = line["x0"] + line["dx"] * np.arange(line["n"]), np.arange(1, self.K + 1)
        waves = np.array([s[2] for s in states])
        H = (
            (waves @ np.exp(-1j * TAU * np.outer(k, x) / self.TURN).T) * line["dx"] * k
        )  # k-th harmonic of the slope
        power = np.sqrt((np.abs(H) ** 2).sum(axis=1))
        self.H = (
            H / power[0] * (power[0] / np.maximum(power, 1e-6))[:, None] ** 0.55
        )  # a wide cloud is quieter, though not lost
        self.R = np.array([s[0] for s in states])
        gap = np.array([s[1] for s in states])
        # The wobble: its rate follows the energy above the lowest point, and at the lowest point it is gone.
        self.tc = np.arange(int(self.grid[-1] * self.RATE) + 1) / self.RATE
        g = np.interp(self.tc, self.grid, gap)
        turns = np.cumsum(np.minimum(8.5, 1.2 + 11 * np.sqrt(g))) / self.RATE
        self.wobble = 1 - 0.72 * (1 - np.exp(-g / 0.006)) * (0.5 - 0.5 * np.cos(TAU * turns))

    def distance(self, t):
        return float(np.interp(t, self.grid, self.R))

    def _weights(self, k, t):
        return np.interp(t, self.grid, self.H[:, k - 1].real), np.interp(
            t, self.grid, self.H[:, k - 1].imag
        )

    def drone(self, t0, t1, key, level, bright, floor=None, partials=48, spread=0.9):
        """A held note. key is a number or a function of time, level and bright (Hz) are functions of time,
        floor is how much of what lies under 190 Hz is let through."""
        t = t0 + clock(t1 - t0)
        tc = np.arange(t0, t1 + 1 / self.RATE, 1 / self.RATE)
        fc = hz(key(tc)) if callable(key) else np.full(len(tc), float(hz(key)))
        phase = TAU * np.cumsum(np.interp(t, tc, fc)) / SR
        wob, cut, low = (
            np.interp(tc, self.tc, self.wobble),
            bright(tc),
            1.0 if floor is None else floor(tc),
        )
        out = np.zeros((len(t), 2), np.float32)
        for k in range(1, partials + 1):
            f = k * fc
            if f.min() > 13000:
                break
            a = (
                wob ** min(1.3, 0.35 + 0.06 * k)
                / (1 + (f / cut) ** 4) ** 0.5
                * np.where(f < 190, low, 1.0)
                * level(tc)
            )
            if a.max() < 2e-4:
                continue
            re, im = self._weights(k, tc)
            re, im = np.interp(t, tc, re * a), np.interp(t, tc, im * a)
            for side, turn in enumerate(
                (0.0, 0.0)
                if f.mean() < 170
                else (-spread * np.sin(1.7 * k), spread * np.sin(1.7 * k))
            ):
                out[:, side] += re * np.cos(k * phase + turn) - im * np.sin(k * phase + turn)
        return out * edge(t - t0, 0.01, 0.03)[:, None].astype(np.float32)

    def tone(
        self,
        t0,
        key,
        length,
        decay=0.16,
        bright=2600.0,
        fall=0.012,
        low=1.0,
        wobble=0.6,
        partials=44,
        spread=0.7,
    ):
        """A struck note: the upper harmonics die first, `fall` seconds sooner for each."""
        t, f0 = clock(length), float(hz(key))
        k = np.arange(1, min(partials, int(12500 / f0)) + 1)
        i = min(len(self.grid) - 1, int(round((t0 + 0.02) / (self.grid[1]))))
        H = (
            self.H[i, k - 1]
            / (1 + (k * f0 / bright) ** 4) ** 0.5
            * np.where(k * f0 < 190, low, 1.0)
        )
        env = np.exp(-t[None, :] * (1 / decay + k[:, None] * fall / decay**1.5))
        turn = np.where(k * f0 < 170, 0.0, spread * np.sin(1.7 * k))
        ph = TAU * f0 * k[:, None] * t[None, :]
        y = np.column_stack(
            [
                (
                    H.real[:, None] * env * np.cos(ph + s * turn[:, None])
                    - H.imag[:, None] * env * np.sin(ph + s * turn[:, None])
                ).sum(axis=0)
                for s in (-1, 1)
            ]
        )
        w = 1 - wobble + wobble * np.interp(t0 + t, self.tc, self.wobble)
        return (y * (w * edge(t, 0.006, min(0.03, length / 3)))[:, None]).astype(np.float32)


class Desk:
    """Keep every dry voice on its own timeline with the gates needed by the MIDI score."""

    def __init__(self, seconds):
        self.n = round(seconds * SR)
        self.dry = {}
        self.kicks = []
        self.notes = []

    def put(self, name, t, buf, gain=1.0, key=None):
        if name not in self.dry:
            self.dry[name] = np.zeros((self.n, 2), np.float32)
        onset = round(t * SR)
        start, skip = max(0, onset), max(0, -onset)
        n = min(len(buf) - skip, self.n - start)
        if n <= 0:
            return
        self.dry[name][start : start + n] += buf[skip : skip + n] * gain
        self.notes.append(dict(part=name, t=t, key=key, length=n / SR, gain=gain))


def compose(score):
    end = score["duration"]
    d, cloud, rng = Desk(end), Cloud(score), np.random.default_rng(1281)
    chord = lambda bar: CHORDS[ROAD[min(len(ROAD) - 1, int(bar + 1e-6))]]  # noqa: E731
    assert len(ROAD) >= int(np.ceil(end / BAR)), len(ROAD)

    # ------------------------------------------------------------ single sounds
    thump = Kick(
        f_end=float(hz(31)),
        length=0.36,
        decay=0.33,
        fade_start=0.18,
        fade_len=0.16,
        drive=0.36,
        c2=0.10,
        click=(800, 2900, 0.0018, 0.95),
    ).voice()
    knock = high(thump, 210).astype(np.float32) * 1.5  # the same kick without its low end
    muffled = sosfilt(butter(2, 150, "low", fs=SR, output="sos"), thump, axis=0).astype(np.float32)
    shot = {
        k: region(T909 / f"{v} - TR-909 Unprocessed.aif")
        for k, v in dict(
            clap="Clap 1",
            hat="Hi-Hat 1",
            open="Hi-Hat Open",
            rim="Rim",
            tom="Tom Short",
            ride="Ride",
            crash="Crash",
        ).items()
    }
    shot = {k: v / np.abs(v).max() for k, v in shot.items()}
    shot["hat"], shot["open"] = (
        high(shot["hat"], 5200, 2).astype(np.float32),
        high(shot["open"], 4200, 2).astype(np.float32),
    )
    shot["clap"], shot["ride"] = (
        high(shot["clap"], 420, 2).astype(np.float32),
        high(shot["ride"], 3000, 2).astype(np.float32),
    )

    def grain(f, length=0.006, pan=0.0, bend=0.0):
        t = clock(length * 5)
        return stereo(
            np.sin(TAU * f * (t - bend * t * t)) * np.exp(-t / length) * np.minimum(1, t / 0.0004),
            pan,
        )

    def kick(t, level=1.0, kind="full"):
        d.put(
            "kick",
            t,
            {"full": thump, "thin": knock, "soft": muffled}[kind],
            (0.86 if kind != "soft" else 0.5) * level,
        )
        if kind != "thin":
            d.kicks.append((t, min(1.0, level)))

    # A hat is a handful of the opening's ticks caught in one instant, over the noise of a 909.
    def hat(t, level, pan=0.0, open_=False):
        body = shot["open" if open_ else "hat"][: int((0.19 if open_ else 0.06) * SR)]
        body = body * edge(np.arange(len(body)) / SR, 0.0004, 0.03)[:, None].astype(np.float32)
        d.put("open" if open_ else "closed", t, body, (0.42 if open_ else 0.32) * level)
        for _ in range(4):
            d.put(
                "hat-dust",
                t + rng.uniform(0, 0.01),
                grain(rng.uniform(5200, 11000), 0.004, pan + rng.uniform(-0.3, 0.3)),
                0.045 * level,
            )

    def perc(name, t, level, pan=0.0):
        d.put(
            name,
            t,
            shot[name][: int(0.9 * SR)]
            * np.array([np.sqrt(1 - pan), np.sqrt(1 + pan)], np.float32),
            level,
        )

    # The two nuclei. Helium is a struck block, hydrogen a small bar that rings longer.
    def helium(t, level=1.0, key=55, pan=-0.30):
        x = clock(0.55)
        p = TAU * float(hz(key)) * (x + 0.0007 * (1 - np.exp(-x / 0.006)))
        y = (
            np.sin(p) * np.exp(-x / 0.13)
            + 0.42 * np.sin(2 * p) * np.exp(-x / 0.06)
            + 0.30 * np.sin(3.93 * p) * np.exp(-x / 0.022)
            + 0.12 * np.sin(9.2 * p) * np.exp(-x / 0.006)
        )
        d.put("helium", t, stereo(y * edge(x, 0.0012, 0.05), pan), 0.34 * level, key)

    def hydrogen(t, level=1.0, key=74, pan=0.34):
        x = clock(0.9)
        p = TAU * float(hz(key)) * x
        y = (
            np.sin(p) * np.exp(-x / 0.24)
            + 0.46 * np.sin(2.756 * p) * np.exp(-x / 0.09)
            + 0.22 * np.sin(5.404 * p) * np.exp(-x / 0.03)
        )
        d.put("hydrogen", t, stereo(y * edge(x, 0.0012, 0.08), pan), 0.21 * level, key)

    def pair(t, level=1.0, he=55, h=74):
        """Helium, then hydrogen as much later as the two nuclei are apart."""
        helium(t, level, he)
        hydrogen(t + 0.75 * BEAT * cloud.distance(t) / score["equilibrium"], level, h)

    def stab(t, notes, level, decay=0.17, bright=2400, partials=30):
        for i, key in enumerate(notes):
            d.put(
                "stab",
                t + 0.002 * i,
                cloud.tone(t, key, decay * 6, decay, bright, partials=partials, wobble=0.25),
                0.085 * level * (1 - 0.08 * i),
                key,
            )

    def throw(bar, beat_=3.5, level=0.8):
        """A last chord let ring over a cut: the echo and the hall carry it into the quiet."""
        stab(at(bar, beat_), chord(bar)[2], level, 0.16, 1900)

    def sub(t, key, length, level=1.0):
        x = clock(length)
        p = TAU * float(hz(key)) * x
        y = np.tanh(1.5 * (np.sin(p) + 0.34 * np.sin(2 * p + 0.2) + 0.12 * np.sin(3 * p)))
        d.put("sub", t, stereo(y * edge(x, 0.008, 0.05)), 0.4 * level, key)

    # ------------------------------------------------------------ patterns
    RIFF = [
        [
            (2, 0, 0.8),
            (3, 12, 0.55),
            (6, 0, 1),
            (7, 0, 0.5),
            (10, "v", 0.85),
            (11, 0, 0.6),
            (14, "n", 0.95),
            (15, 0, 0.55),
        ],
        [
            (2, 0, 0.8),
            (3, 12, 0.55),
            (6, 0, 1),
            (9, 12, 0.6),
            (10, "n", 0.8),
            (13, "v", 0.7),
            (14, 0, 1),
            (15, 12, 0.5),
        ],
    ]

    def riff(bar, level, bright, low=1.0, decay=0.15, from_=0, to=16):
        root, _, _, fifth, near = chord(bar)
        for s, deg, vel in RIFF[1 if bar % 4 == 3 else 0]:
            if not from_ <= s < to:
                continue
            t = at(bar) + s * STEP + (SWING if s % 2 else 0)
            key = root + {"n": near, "v": fifth}.get(deg, deg)
            d.put(
                "riff",
                t,
                cloud.tone(
                    t, key, 0.32, decay * (0.8 + 0.5 * vel), bright * (0.55 + 0.6 * vel), low=low
                ),
                0.33 * level * vel,
                key,
            )

    def bassline(bar, level, to=4):
        low = chord(bar)[1]
        for b in np.arange(0.5, to, 1.0):
            sub(at(bar, b), low, 0.40 * BEAT, level)
            sub(at(bar, b + 0.27), low, 0.18 * BEAT, 0.55 * level)

    def hats(bar, level, sixteenths=True, open_=True, to=4):
        for b in range(to):
            hat(at(bar, b + 0.5), level, 0.1, open_)
            if sixteenths:
                hat(at(bar, b + 0.25) + SWING, 0.42 * level, -0.35)
                hat(at(bar, b + 0.75) + SWING, 0.58 * level, 0.35)

    def beat(bar, level=1.0, kind="full", beats=(0, 1, 2, 3)):
        for b in beats:
            kick(at(bar, b), level * (1.0 if b == 0 else 0.96), kind)

    def claps(bar, level=0.30):
        perc("clap", at(bar, 1), level, -0.05)
        perc("clap", at(bar, 3), level, 0.05)

    def drop(bar, level=1.0, ride=0.0, motif=0.8, riffs=1.0, bright=2600):
        """The whole groove for one bar."""
        beat(bar)
        bassline(bar, level)
        riff(bar, riffs, bright)
        hats(bar, 0.85)
        claps(bar)
        if motif:
            pair(at(bar), motif, h=chord(bar)[2][1] + 12)
            pair(at(bar, 2), 0.72 * motif, h=chord(bar)[2][3 if bar % 2 else 2] + 12)
        if bar % 2 == 1:
            stab(at(bar, 1.75), chord(bar)[2], 0.62)
        if ride:
            for b in np.arange(0, 4, 0.5):
                perc("ride", at(bar, b), ride * (0.7 if b % 1 else 1.0), 0.2)

    def pads(b0, b1, level, bright, floor=None):
        """The harmony held, a voice moving only when its note does."""
        for v in range(4):
            start = b0
            for bar in range(b0, b1):
                key = chord(bar)[2][v]
                if bar + 1 == b1 or chord(bar + 1)[2][v] != key:
                    t0, t1 = at(start) - 0.10, min(end, at(bar + 1) + 0.55)

                    def swell(t, a=t0, z=t1):
                        return level(t) * ramp(t, a, a + 0.5) * (1 - ramp(t, z - 0.62, z))  # noqa: E731

                    buf = cloud.drone(
                        max(0, t0), t1, key, swell, bright, floor, partials=14, spread=1.3
                    )
                    d.put("pad", max(0, t0), buf, 0.062 * (1, 0.9, 0.8, 0.72)[v], key)
                    start = bar + 1

    def glide(bars):
        """The drone's own line: each bar's root, reached in a sixteenth."""
        x, y = [], []
        for bar in range(*bars):
            x += [at(bar) - 0.02, at(bar) + STEP]
            y += [chord(max(bars[0], bar - 1))[0], chord(bar)[0]]
        return lambda t: np.interp(t, x, y)

    # The tune is the energy curve. Seven distances were calculated, each energy is a note, and from near to
    # far they fall to the lowest point and climb again, a dotted eighth apart like the two nuclei.
    stops = score["stops"]
    top = max(s["gap"] for s in stops)
    note = lambda s: MINOR[int(round((max(0, s["gap"]) / top) ** 0.6 * 7))]  # noqa: E731
    TUNE = [note(s) for s in sorted(stops, key=lambda s: s["R"])]

    def tune(bar, level, bright=3000, octave=0):
        """The seven notes over two bars, from the first beat of `bar`."""
        for i, key in enumerate(TUNE):
            t = at(bar, 0.75 * i)
            for k, g in ((key + octave, 1.0), (key + octave - 12, 0.5)):
                d.put(
                    "tune",
                    t,
                    cloud.tone(t, k, 0.9, 0.24, bright, wobble=0, partials=26),
                    0.17 * level * g,
                    k,
                )

    # ------------------------------------------------------------ bars 0 to 12: the picture explained
    # The drone is the cloud seen whole, so only its low harmonics come through until it is cut open, and
    # the top of the wave arrives as the lines stand up into the cusp.
    opens = follow(
        [
            (0, 260),
            (4, 330),
            (5, 380),
            (6, 900),
            (7.2, 800),
            (8.3, 1700),
            (11, 1500),
            (12, 1300),
            (15.5, 2000),
            (16, 500),
        ]
    )
    d.put(
        "drone",
        0,
        cloud.drone(
            0,
            at(16),
            43,
            follow(
                [
                    (0, 0),
                    (0.6, 0.8),
                    (7, 0.7),
                    (8.3, 0.62),
                    (12, 0.5),
                    (15.4, 0.8),
                    (15.55, 0),
                    (16, 0),
                ]
            ),
            opens,
        ),
        0.2,
        43,
    )
    d.put(
        "drone",
        0,
        cloud.drone(
            0,
            at(15.6),
            50,
            follow([(0, 0), (1.5, 0.5), (7, 0.5), (8.3, 0.5), (12, 0.35), (15.4, 0.6), (15.55, 0)]),
            opens,
        ),
        0.12,
        50,
    )
    pads(
        7,
        16,
        follow([(7, 0), (8.3, 0.62), (11.6, 0.55), (13, 0.34), (15.4, 0.5), (15.55, 0), (16, 0)]),
        follow([(0, 1700)]),
    )
    for g in score["found"]:  # nearer the nuclei the ticks are lower and closer together
        d.put(
            "found",
            g["t"],
            grain(
                1500 * 2 ** (min(2.6, g["r"]) * 1.0), 0.005, float(np.clip(g["x"] / 3, -0.9, 0.9))
            ),
            0.085,
        )
    a, z = score[
        "blade"
    ]  # the blade: air closing on a held G and D, right to left, as it slides in
    x = clock(z - a)
    sweep = sum(
        np.sin(TAU * f * x + i) / (i + 1.0) ** 1.6 for i, f in enumerate((392, 587.3, 784, 1174.7))
    )
    sweep = (
        (0.55 * sweep + 0.55 * band(rng.standard_normal(len(x)), 900, 2600))
        * (x / x[-1]) ** 2.2
        * edge(x, 0.02, 0.012)
    )
    pan = np.linspace(0.8, -0.6, len(x))
    d.put(
        "blade",
        a,
        np.column_stack((sweep * np.sqrt((1 - pan) / 2), sweep * np.sqrt((1 + pan) / 2))).astype(
            np.float32
        ),
        0.1,
    )
    perc("rim", z, 0.3, -0.3)
    kick(z, 0.55, "soft")
    a, z = score["lift"]  # the upper half leaves, and so do the upper harmonics
    away = lambda t: ramp(t, a, a + 0.2) * (1 - ramp(t, a + 0.5, z))  # noqa: E731
    for key in (62, 67, 74):
        d.put(
            "lift",
            a,
            cloud.drone(
                a, z, key, away, lambda t: 700 + 2900 * ramp(t, a, z), partials=20, spread=1.4
            ),
            0.06,
            key,
        )
    for i, key in enumerate(
        (55, 58, 60, 62, 65, 67, 70, 74)
    ):  # each line that stands up is a note above the last
        d.put(
            "line",
            at(7, 1 + 0.5 * i),
            cloud.tone(at(7, 1 + 0.5 * i), key, 1.4, 0.42, 620 + 90 * i),
            0.07,
            key,
        )
    for key in (
        55,
        62,
        67,
        70,
        79,
    ):  # they come to rest as the cusp is complete, and ring until the pull begins
        d.put("line", at(8, 1), cloud.tone(at(8, 1), key, 4.2, 1.3, 1000, wobble=0), 0.055, key)
    for i in range(24):  # and then the pull, a quiet pulse that comes nearer
        key = (55, 62, 58, 65)[i % 4]
        d.put(
            "pull",
            at(9, 0.5 * i),
            cloud.tone(at(9, 0.5 * i), key, 0.5, 0.11, 700 + 55 * i),
            0.055 + 0.0035 * i,
            key,
        )
    for bar in range(9, 12):  # each tug of the nuclei
        kick(at(bar), 0.50, "soft")
        kick(at(bar, 2), 0.36, "soft")

    # ------------------------------------------------------------ 12 to 16: how far apart?
    for i in range(8):
        pair(at(12, 2 * i), 1.0 if i < 6 else 0.75, h=74 if i < 6 else 77)
    for bar in range(12, 16):
        beat(bar, 0.42 + 0.08 * (bar - 12), "soft", (0, 1, 2, 3) if bar < 15 else (0, 1))
        for b in range(4 if bar < 15 else 2):
            hat(at(bar, b + 0.5), 0.18 + 0.1 * (bar - 12))

    # ------------------------------------------------------------ 16 to 20: the title
    perc("crash", at(16), 0.2, 0.0)
    d.put("fall", at(16), SubDrop(fall=12).voice(43, 100, 1.6), 0.3)
    for bar in range(16, 20):
        drop(bar)
    tune(16, 0.7, 2400)
    tune(18, 0.8, 2800)
    tune(20, 0.42, 1600)
    tune(22, 0.26, 1100)
    pads(
        16,
        30,
        follow([(16, 0.8), (20, 0.7), (26, 0.7), (28, 1), (30, 0.6)]),
        follow([(16, 1500), (28, 1100), (30, 700)]),
    )
    for ask in score["asked"]:  # the viewer's three marks, tuned to the chord
        t = ask["t"]
        for i, (dt, key) in enumerate(
            {
                "coin": [(0, 86), (0.07, 91)],
                "bell": [(0, 89), (0.09, 93)],
                "heart": [(0, 67), (0.12, 70)],
            }[ask["kind"]]
        ):
            hydrogen(
                t + dt,
                0.85 if ask["kind"] != "heart" else 1.1,
                key,
                {"coin": -0.4, "bell": 0.0, "heart": 0.4}[ask["kind"]],
            )

    # ------------------------------------------------------------ 20 to 30: turn the distance, watch the energy
    sway = follow([(20, 0.9), (25.4, 1), (26, 0.4), (28, 0.25), (30, 0.15)])
    d.put(
        "drone",
        at(20),
        cloud.drone(
            at(20),
            at(30),
            glide((20, 30)),
            sway,
            follow([(20, 1500), (25, 2400), (26, 1100), (30, 380)]),
        ),
        0.24,
        43,
    )
    for bar in range(20, 26):
        beat(bar, 0.95)
        bassline(bar, 0.55)
        hats(bar, 0.55, open_=bar % 2 == 1)
        for b in (0, 2):
            pair(at(bar, b), 1.0, h=chord(bar)[2][1] + 12)
    stab(at(24, 2), chord(24)[2], 1.0, 0.3)
    for bar in (26, 27):
        beat(bar)
        bassline(bar, 0.85)
        riff(bar, 0.85, 1500)
        hats(bar, 0.65)
        claps(bar, 0.24)
        pair(at(bar), 0.6)
    throw(27)
    for bar in (28, 29):  # the drums step back: something has to be known first
        riff(bar, 0.6, 900 - 350 * (bar - 28), decay=0.12)
        beat(bar, 0.5, "soft", (0, 2))
        pair(at(bar), 0.5)

    # ------------------------------------------------------------ 30 to 40: two electrons that dodge, and a cloud for every place
    hop = score["hops"][0]
    ONE, OTHER = (0, 3, 6, 10, 13), (2, 5, 8, 9, 12, 15)  # no step is in both
    d.put(
        "drone",
        at(30),
        cloud.drone(
            at(30),
            at(40),
            glide((30, 40)),
            follow([(30, 0.5), (35, 0.5), (39.6, 0.9), (40, 0.5)]),
            follow([(30, 420), (35, 500), (39.8, 1500), (40, 300)]),
        ),
        0.2,
        43,
    )
    for bar in range(30, 40):
        level = 0.9 if bar < 35 else 0.6
        for s in ONE:
            t = at(bar) + s * STEP
            side = -0.75 if t < hop or bar >= 35 and bar % 2 else 0.75
            accent = 1.0 if s in (0, 6) else 0.6
            d.put("electron-1", t, grain(1250, 0.016, side, 6), 0.15 * level * accent)
            perc("rim", t, 0.05 * level * accent, side)
        for s in OTHER:
            t = at(bar) + s * STEP
            side = 0.75 if t < hop or bar >= 35 and bar % 2 else -0.75
            buf = cloud.tone(t, chord(bar)[2][s % 4], 0.3, 0.10, 2600) * np.array(
                [np.sqrt(1 - side), np.sqrt(1 + side)], np.float32
            )
            d.put("electron-2", t, buf, 0.085 * level, chord(bar)[2][s % 4])
        beat(bar, 0.75, "full" if bar >= 35 else "soft", (0, 1, 2, 3) if bar >= 36 else (0, 2))
        if bar >= 35:
            bassline(bar, 0.4 + 0.08 * (bar - 35))
            hats(bar, 0.3 + 0.1 * (bar - 35), open_=False)
    LADDER = (50, 53, 57, 60, 62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93)
    stack = []  # one voice for each copy laid on the shelf, all held
    for n, t in enumerate(score["copies"]):
        d.put("copy", t, cloud.tone(t, LADDER[n], 1.0, 0.3, 2100, partials=18), 0.14, LADDER[n])
        stack.append((t, LADDER[n]))
    for i, t in enumerate(
        np.arange(at(38), at(40) - 0.01, STEP / 2)
    ):  # one more electron: every cell becomes a full set
        key = LADDER[(i * 5) % 18]
        d.put(
            "copy",
            t,
            cloud.tone(
                t,
                key + (12 if i % 3 == 0 and key < 84 else 0),
                0.16,
                0.05,
                2200 + 60 * i,
                partials=14,
            ),
            0.05 + 0.0014 * i,
            key,
        )
    # At bar 40 the pile stops growing. As the picture folds it into one card, the voices
    # leave from the outside in, and the ones left are the note the averaged cloud repeats.
    for t, key in stack:
        out = at(40.9) + (1.1 * BAR) * (1 - min(1, abs(key - 70) / 23))

        def held(s, a=t, o=out):
            return ramp(s, a + 0.1, a + 1.6) * np.interp(
                s, [at(39), at(40), o, o + 0.5], [0.5, 1, 0.85, 0]
            )  # noqa: E731

        d.put(
            "pile",
            t,
            cloud.drone(
                t,
                at(44),
                key,
                held,
                follow([(35, 900), (39.9, 2400), (40.2, 1500), (42, 800)]),
                partials=10,
                spread=1.4,
            ),
            0.042,
            key,
        )

    for key in (51, 63):
        d.put(
            "one",
            at(41),
            cloud.drone(
                at(41),
                at(44),
                key,
                follow([(41, 0), (42, 1), (43, 0.5), (44, 0)]),
                follow([(41, 1500), (44, 800)]),
                partials=12,
                spread=1.2,
            ),
            0.11,
            key,
        )
    throw(39)

    # ------------------------------------------------------------ 40 to 46: one averaged cloud
    # The second voice no longer answers. It repeats evenly, whatever the first electron does.
    d.put(
        "drone",
        at(42),
        cloud.drone(
            at(42),
            at(46),
            glide((42, 46)),
            follow([(42, 0), (42.1, 1), (45.5, 0.8), (46, 0.3)]),
            follow([(42, 700), (46, 900)]),
        ),
        0.2,
        39,
    )
    for bar in range(42, 46):
        for s in range(16):
            t = at(bar) + s * STEP
            d.put(
                "averaged",
                t,
                cloud.tone(t, chord(bar)[2][0] - 12, 0.2, 0.07, 1300),
                0.13,
                chord(bar)[2][0] - 12,
            )
        beat(bar, 0.5 if bar < 44 else 0.7, "soft", (0, 2) if bar < 44 else (0, 1, 2, 3))
    kick(at(42), 0.6)
    for i in (0, 1):  # the pair of electrons drops into the one card
        helium(at(40, 10 + 2 * i), 0.9, 51 + 7 * i, -0.2 + 0.4 * i)
    for t, side in zip([at(43), *score["hops"][1:4]], (0.2, 0.7, -0.6, 0.1)):
        for q in (0, 3, 6):
            if t + q * STEP < at(46):
                d.put("electron-1", t + q * STEP, grain(2600, 0.012, side, 6), 0.15)
                perc("rim", t + q * STEP, 0.12, side)

    # ------------------------------------------------------------ 46 to 61: the width, the cusp, the blocks
    def search(b0, b1, found, level=1.0, broken=False):
        """Something is turned and the bass wobbles until it is right."""
        d.put(
            "drone",
            at(b0),
            cloud.drone(
                at(b0),
                at(b1),
                glide((b0, b1)),
                follow([(b0, 0.6), (b0 + 1, 1), (b1 - 0.4, 1), (b1, 0.3)]),
                follow([(b0, 1600), (b1, 3000)]),
            ),
            0.27 * level,
            43,
        )
        for bar in range(b0, b1):
            if broken:  # the floor stays even, and the drums over it try one place after another
                beat(bar, 0.92)
                bassline(bar, 0.62)
                perc("clap", at(bar, 1), 0.2, 0.0)
                perc("clap", at(bar, 3), 0.2, 0.0)
                for i, s in enumerate((3, 6, 11, 14)):
                    perc("tom", at(bar) + s * STEP, 0.13 + 0.02 * i, 0.5 * (-1) ** i)
                for s in (2, 6, 7, 10, 14, 15):
                    hat(
                        at(bar) + s * STEP + (SWING if s % 2 else 0),
                        0.45 if s % 4 == 2 else 0.24,
                        0.3 * (-1) ** s,
                        s == 10,
                    )
                continue
            beat(bar, 0.9)
            bassline(bar, 0.5)
            hats(bar, 0.5, sixteenths=bar % 2 == 1, open_=True)
            if bar % 2:
                perc("clap", at(bar, 3), 0.2)
        stab(found, chord(found / BAR)[2], 1.05, 0.34, 3000)
        perc("clap", found, 0.26)

    search(46, 52, at(51, 2))
    pads(
        46,
        61,
        follow([(46, 0.5), (52, 0.9), (56, 0.6), (57, 0.7), (61, 0.6)]),
        follow([(46, 1100), (52, 1700), (53.5, 500), (56, 1400), (61, 1300)]),
    )
    d.put(
        "drone",
        at(52),
        cloud.drone(
            at(52),
            at(57),
            43,
            follow([(52, 1), (56.8, 0.9), (57, 0)]),
            follow([(52, 3000), (52.6, 2600), (53.4, 1300), (57, 1500)]),
        ),
        0.15,
        43,
    )
    d.put(
        "drone",
        at(52),
        cloud.drone(
            at(52),
            at(57),
            55,
            follow([(52, 0.8), (56.8, 0.8), (57, 0)]),
            follow([(52, 3400), (52.6, 2800), (53.4, 1400), (57, 1700)]),
        ),
        0.09,
        55,
    )
    for bar in range(52, 57):
        if bar < 53 or bar == 56:
            beat(bar, 0.85)
        elif bar == 53:
            for b in range(4):
                kick(at(bar, b), 0.72 - 0.10 * b, "full" if b < 2 else "soft")
            sub(at(bar, 0.5), chord(bar)[1], 1.3 * BEAT, 0.42)
        else:
            beat(bar, 0.45, "soft", (0, 2))
        for s in range(0, 16, 2):
            hat(at(bar) + s * STEP, 0.16 + 0.03 * (bar - 52), 0.3 * (-1) ** (s // 2))
    throw(52)
    for t, key in zip(score["blocks"], (55, 62, 69)):  # one Gaussian, two, three
        helium(t, 1.0, key, 0.0)
        d.put("gaussian", t, cloud.tone(t, key, 1.6, 0.5, 2400), 0.22, key)
    for bar in range(57, 61):
        beat(bar, 0.9)
        bassline(bar, 0.7)
        riff(bar, 0.75, 1500)
        hats(bar, 0.5, sixteenths=bar >= 59, open_=True)
        if bar >= 59:
            claps(bar, 0.2)
    for c, blocks in enumerate((1, 0, 5, 5, 5)):  # the set arrives a tile at a time
        for r in range(blocks):
            t = at(57) + 2.45 + 0.25 * c + 0.12 * r
            d.put("tile", t, grain(900 * 2 ** (r / 5 + c / 12), 0.018, -0.4 + 0.2 * c), 0.13)

    # ------------------------------------------------------------ 61 to 70: the mix by hand, then too many to try
    search(61, 66, at(65), broken=True)
    pads(
        61,
        70,
        follow([(61, 1.1), (65, 1.1), (66, 0.7), (70, 0.5)]),
        follow([(61, 1200), (66, 1500), (70, 700)]),
    )
    d.put(
        "drone",
        at(66),
        cloud.drone(
            at(66),
            at(70),
            38,
            follow([(66, 0.8), (69, 1), (69.8, 0.8), (70, 0.3)]),
            follow([(66, 1300), (69.5, 3000), (70, 800)]),
        ),
        0.27,
        38,
    )
    for i, (shown, moved) in enumerate(score["faders"]):
        pan = -0.8 + 1.6 * (i % 22) / 21
        d.put("fader", shown, grain(900 + 13 * i, 0.004, pan), 0.05)
        d.put(
            "fader",
            moved,
            grain(392 * 2 ** ((0, 3, 5, 7, 10, 12, 15)[i * 3 % 7] / 12), 0.014, pan),
            0.1,
        )
    for bar in range(66, 70):
        beat(bar, 0.85, "full", (0, 1, 2, 3) if bar < 69 else (0,))
        bassline(bar, 0.5, 4 if bar < 69 else 1)
        if bar < 69:
            hats(bar, 0.4, open_=False)

    throw(68)

    # ------------------------------------------------------------ 70 to 86: the loop
    passes = score["passes"]

    def off(t):
        """How far from the answer the cloud is at t, 1 for the guess and 0 once it has converged."""
        done = [p["off"] for p in passes if p["land"] <= t + 1e-3]
        return 0.0 if len(done) == len(passes) else done[-1] if done else 1.0

    KIT = [
        ("rim", (0, 3, 6, 11, 14), 0.15),
        ("hat", (2, 6, 10, 14), 0.62),
        ("hat", (1, 5, 7, 9, 13, 15), 0.30),
        ("tom", (3, 10, 13), 0.19),
        ("clap", (4, 12), 0.17),
    ]
    for bar in range(70, 86):
        for name, steps, level in KIT:
            if name == "clap" and bar < 75:
                continue
            for s in steps:
                t = at(bar) + s * STEP
                loose = 0.095 * off(t) ** 0.5
                t += rng.uniform(-loose, loose)
                level_ = (
                    level
                    * (1 - rng.uniform(0, 0.6) * off(t) ** 0.5)
                    * (0.6 + 0.4 * min(1, (bar - 70) / 6))
                )
                side = float(np.clip(rng.normal(0, 0.8) * off(t) ** 0.35, -0.8, 0.8))
                if t < at(85, 3):
                    hat(t, level_, side) if name == "hat" else perc(name, t, level_, side)
        for b in range(4):
            t = at(bar, b)
            if 75 <= bar < 84:
                loose = 0.05 * off(t) ** 0.5
                kick(t + rng.uniform(-loose, loose), 0.45 + 0.06 * (bar - 75), "thin")
            elif bar < 75 and b == 0:
                kick(t, 0.5, "soft")
        if bar >= 80:
            riff(
                bar,
                0.35 + 0.12 * (bar - 80),
                600 + 300 * (bar - 80),
                low=0.05,
                to=16 if bar < 85 else 12,
            )
    d.put(
        "drone",
        at(70),
        cloud.drone(
            at(70),
            at(84, 2),
            glide((70, 85)),
            follow([(70, 0.5), (72, 0.8), (75, 1), (80, 0.8), (84, 0.6), (84.5, 0)]),
            follow([(70, 800), (75, 1700), (84, 1800)]),
        ),
        0.25,
        43,
    )
    pads(
        70,
        86,
        follow([(70, 0.3), (76, 0.6), (84, 0.9), (85.7, 1.0), (85.76, 0)]),
        follow([(70, 700), (80, 1200), (85.7, 2300)]),
    )
    for t in score["cells"]:  # each pair of blocks goes into the tables
        stab(t, (55, 62), 0.7, 0.1, 1800)
    for i, p in enumerate(passes):  # fill, solve, land: the same figure every time, and shorter
        for q in range(4):
            t = p["fill"] + p["span"] * q / 4
            d.put(
                "fill",
                t,
                cloud.tone(t, chord(t / BAR)[2][q], 0.3, 0.09, 2400),
                0.15,
                chord(t / BAR)[2][q],
            )
        a, z = p["solve"], p["land"]
        d.put(
            "solve",
            a,
            cloud.drone(
                a,
                z,
                lambda t, a=a, z=z: 67 - 12 * ramp(t, a, z),
                lambda t, a=a, z=z: 0.4 + 0.6 * ramp(t, a, z),
                lambda t: np.full(len(t), 1900.0),
                partials=18,
            ),
            0.085,
            67,
        )
        stab(z, chord(z / BAR)[2], 0.7 + 0.12 * i, 0.22, 2000 + 250 * i)
    for i, s in enumerate(
        (0, 3, 6, 8, 9, 10, 11)
    ):  # converged: two bars on the grid with no floor, then a beat of nothing
        perc("tom", at(85) + s * STEP, 0.16 + 0.03 * i, 0.4 * (-1) ** i)
    throw(85, 2.75, 1.1)

    # ------------------------------------------------------------ 86 to 98: a point for every distance, then the whole curve comes down
    perc("crash", at(86), 0.24, 0.0)
    d.put("fall", at(86), SubDrop(fall=12).voice(43, 110, 1.8), 0.34)
    for bar in range(86, 94):
        drop(bar, motif=1.0 if bar < 92 else 0.9)
    for t, key in (
        (s["t"], note(s)) for s in stops
    ):  # each settled energy is a note, higher for a higher energy
        for k, g in ((key, 1.0), (key - 12, 0.45)):
            d.put("energy", t, cloud.tone(t, k, 1.2, 0.3, 5200, wobble=0), 0.24 * g, k)
    a, z = at(86, 17), at(86, 20)  # the line drawn through them falls and climbs again
    trace = lambda t: np.interp(t, [a, a + 0.22 * (z - a), a + 0.38 * (z - a), z], [84, 69, 67, 77])  # noqa: E731
    d.put(
        "curve",
        a,
        cloud.drone(
            a,
            z,
            trace,
            lambda t: ramp(t, a, a + 0.1) * (1 - ramp(t, z - 0.3, z)),
            lambda t: np.full(len(t), 1500.0),
            partials=6,
        ),
        0.075,
        84,
    )
    stab(at(91, 2), chord(91)[2], 1.0, 0.34, 3200)
    pads(
        86,
        98,
        follow([(86, 0.9), (94, 0.9), (96, 1.1), (98, 0.7)]),
        follow([(86, 1700), (94, 1500), (96, 2600), (98, 1800)]),
    )
    d.put(
        "drone",
        at(92),
        cloud.drone(
            at(92),
            at(96),
            lambda t: 43 + 17 * (1 - ramp(t, at(94), at(96))),
            follow([(92, 0.5), (94, 0.8), (95.8, 1), (96, 0)]),
            follow([(92, 1400), (96, 3400)]),
        ),
        0.22,
        60,
    )
    for bar in (94, 95):  # hydrogen's late hit moves up to its place
        beat(bar, 0.9, "thin" if bar == 95 else "full")
        riff(bar, 0.7, 1400, low=0.5)
        hats(bar, 0.6, open_=False)
        for b in (0, 2):
            pair(at(bar, b), 1.15, h=chord(bar)[2][1] + 12)
    perc("crash", at(96), 0.2, 0.0)
    d.put("fall", at(96), SubDrop(fall=10).voice(43, 100, 1.8), 0.32)
    sub(at(96), chord(96)[1], 1.9 * BAR, 0.8)
    stab(at(96), chord(96)[2], 1.1, 0.5, 2600)
    for b in range(8):  # the kicks walk off with it
        kick(at(96, b), 0.95 - 0.09 * b, "full" if b < 4 else "soft")
        if b < 6:
            hat(at(96, b + 0.5), 0.55 - 0.08 * b, 0.1)
    for bar, level in ((96, 1.1), (97, 0.8)):
        pair(at(bar), level, h=74)
        pair(at(bar, 2), 0.7 * level, h=70)
    tune(96, 1.0)

    # ------------------------------------------------------------ 98 to 116: something is missing, and the density brings it back
    # The averaged cloud's energy is too high by what the electrons gain from dodging. The low end stands for it.
    back = follow([(98, 0.02), (113.4, 0.02), (114.5, 0.8), (116, 1)])
    for bar in range(98, 104):
        beat(bar, 0.80, "thin")
        riff(bar, 0.45 + 0.05 * (bar - 98), 900 + 320 * (bar - 98), low=0.02)
        hats(bar, 0.25 + 0.07 * (bar - 98), open_=bar % 2 == 1)
        for s in ONE:  # the real electrons still dodge
            side = -0.75 if (bar // 1) % 2 else 0.75
            accent = 1.0 if s in (0, 6) else 0.6
            d.put("electron-1", at(bar) + s * STEP, grain(1250, 0.016, side, 6), 0.14 * accent)
            perc("rim", at(bar) + s * STEP, 0.05 * accent, side)
        for s in OTHER:
            side = 0.75 if (bar // 1) % 2 else -0.75
            t = at(bar) + s * STEP
            d.put(
                "electron-2",
                t,
                cloud.tone(t, chord(bar)[2][s % 4], 0.3, 0.1, 3200)
                * np.array([np.sqrt(1 - side), np.sqrt(1 + side)], np.float32),
                0.07,
                chord(bar)[2][s % 4],
            )
    for bar, level in ((99, 0.42), (102, 0.55)):
        tune(bar, level, 1500)
    pads(
        98,
        116,
        follow(
            [(98, 0.9), (104, 1), (106, 0.9), (109.6, 1.3), (110, 0.7), (115.7, 1.2), (115.76, 0)]
        ),
        follow([(98, 1500), (108, 2300), (110, 1000), (115.7, 3200)]),
        back,
    )
    d.put(
        "drone",
        at(104),
        cloud.drone(
            at(104),
            at(111),
            glide((104, 111)),
            follow([(104, 0), (105.5, 0.5), (108, 1), (110, 1), (111, 0)]),
            follow([(104, 900), (109, 2600), (111, 700)]),
            back,
        ),
        0.24,
        48,
    )
    for bar in range(104, 110):  # the two atoms leave each other: so do the two hits
        beat(bar, 0.7, "thin", (0, 1, 2, 3) if bar < 106 else (0, 2))
        if bar < 106:
            riff(bar, 0.5, 1500, low=0.02)
            hats(bar, 0.45, open_=False)
        apart = (cloud.distance(at(bar)) - score["equilibrium"]) / (4.3 - score["equilibrium"])
        for b in (0, 2) if bar < 107 else (0,):
            t = at(bar, b)
            helium(t, 1.05, 55, -0.30 - 0.6 * apart)
            hydrogen(
                t + 0.75 * BEAT * cloud.distance(t) / score["equilibrium"],
                1.15,
                74,
                0.34 + 0.58 * apart,
            )
    for i, r in enumerate(
        score["reads"]
    ):  # the density, column by column: louder where there is more of it
        level = 0.35 + 0.65 * (r["rho"] / 0.33)
        key = (63, 65, 67, 70, 72, 74, 77, 79)[i % 8]
        d.put("scan", r["t"], grain(1800 * 2 ** (i / 12), 0.02, -0.7 + 0.2 * i), 0.16 * level)
        d.put("read", r["t"], cloud.tone(r["t"], key, 0.6, 0.16, 3600), 0.2 * level, key)
    for bar in range(110, 116):
        if bar < 115:
            beat(bar, 0.75, "thin", (0, 1, 2, 3) if bar < 114 else (0, 2))
        hats(bar, 0.35 + 0.08 * (bar - 110), open_=bar >= 113, to=4 if bar < 115 else 3)
        riff(
            bar,
            0.5 + 0.08 * (bar - 110),
            900 + 420 * (bar - 110),
            low=float(back(at(bar + 0.5))),
            to=16 if bar < 115 else 12,
        )
        if bar >= 112:
            claps(bar, 0.2) if bar < 115 else perc("clap", at(bar, 1), 0.24)
    for i, s in enumerate((2, 5, 6, 8, 9, 10, 11)):
        perc("tom", at(115) + s * STEP, 0.16 + 0.03 * i, 0.4 * (-1) ** i)
    throw(115, 2.75, 1.1)

    # ------------------------------------------------------------ 116 to 125: DFT, the low end back and ducking
    perc("crash", at(116), 0.26, 0.0)
    d.put("fall", at(116), SubDrop(fall=12).voice(43, 115, 1.8), 0.36)
    for bar in range(116, 125):
        drop(bar, 1.12, ride=0.11 if bar < 124 else 0, motif=0.95, riffs=1.08, bright=3200)
        for b in (0.5, 1.5, 2.5, 3.5):
            stab(at(bar, b), chord(bar)[2][:3], 0.34, 0.12, 1900)
    for bar, level in ((116, 0.9), (118, 1.0), (120, 0.8), (122, 1.1)):
        tune(bar, level, 3300)
    d.put(
        "fall", at(122), SubDrop(fall=10).voice(41, 105, 4 * BEAT), 0.26
    )  # B3LYP goes a little too far down
    pads(
        116,
        132,
        follow([(116, 1.5), (124, 1.5), (125, 1.1), (129, 1.0), (130, 1.2), (132, 0.1)]),
        follow([(116, 2100), (124, 2400), (125, 1500), (130, 2300), (132, 500)]),
    )

    # ------------------------------------------------------------ 125 to 132: B3LYP/cc-pVTZ
    for bar in range(125, 129):
        beat(bar, 0.92 - 0.10 * (bar - 125))
        bassline(bar, 0.7 - 0.12 * (bar - 125))
        riff(bar, 0.66 - 0.18 * (bar - 125), 1700 - 350 * (bar - 125))
        hats(bar, 0.45 - 0.13 * (bar - 125), sixteenths=bar < 127, open_=False)
        pair(at(bar), 0.8)
    tune(125, 0.6, 2200)
    stab(at(125, 4), chord(126)[2], 1.0, 0.4, 2600)
    stab(at(125, 8), chord(127)[2], 1.0, 0.4, 2600)
    kick(at(129), 0.8)
    for i, n in enumerate((2, 10, 28, 110)):  # the four sets: as many partials as blocks
        t = at(129, 0.5 * i)
        x = clock(0.42 if i < 3 else 1.9)
        y = sum(
            np.sin(TAU * 98 * k * x + 0.3 * k) / k**0.92 * np.exp(-x * (1.6 + 0.10 * k))
            for k in range(1, n + 1)
        ) * edge(x, 0.003, 0.05)
        d.put("set", t, stereo(y, (-0.3, -0.1, 0.1, 0.3)[i]), 0.105, 43)
    pair(at(130), 1.2, h=74)
    kick(at(130), 0.8)
    sub(at(130), 31, 2.6, 0.6)
    d.put(
        "last",
        at(130),
        cloud.drone(
            at(130),
            end,
            43,
            follow([(130, 0), (130.35, 1), (130.9, 0.8), (132, 0)]),
            follow([(130, 1200), (130.4, 2300), (131.4, 500), (132, 200)]),
        ),
        0.17,
        43,
    )
    pair(at(131), 0.5, h=69)

    d.tune = TUNE
    return d
