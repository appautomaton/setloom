# SPDX-License-Identifier: AGPL-3.0-only
"""Mix the independent performance. Bar numbers start at zero."""

import argparse

import numpy as np
import synth
from instruments import SR, convolve
from paths import ROOT, WORK, read_score
from pedalboard import Compressor, PeakFilter, Pedalboard
from performance import BAR, BEAT, HALL, ROOM, compose
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, sosfilt

from setloom.audio import integrated_lufs, limit_peak_lookahead, write_audio
from setloom.audition.media import encode_preview_array

FRONT = "Convolution Reverb/IRs/02 Ambience and Small Rooms/BM7 Front Room.aif"
PLATE = "Convolution Reverb/IRs/07 Plates Real/Swede Plate 2.0s.aif"
# Trim before shared returns, in dB. The original cloud still supplies both octaves.
TRIMS = {
    "Arc": 20.3,
    "Reed": 17.65,
    "Horizon": -2.2,
    "Prism": 6.3,
    "tune": 2.5,
    "energy": 0.2,
    "riff": -4.65,
    "pad": -7.5,
    "stab": 3.0,
    "drone": -2.6,
    "kick": -4.0,
    "sub": 0.9,
    "fall": -4.0,
    "clap": 5.7,
    "open": 2.8,
    "closed": 7.2,
    "hat-dust": 5.0,
    "crash": 4.2,
    "rim": 3.0,
    "tom": 1.0,
    "ride": 2.5,
    "helium": 0.5,
    "hydrogen": -0.1,
    "found": -8.0,
    "blade": 2.0,
    "scan": 3.0,
    "tile": 2.0,
    "copy": 1.0,
    "lift": 0.0,
    "averaged": 5.0,
    "line": 4.0,
    "pull": 4.0,
    "pile": -2.0,
    "electron-1": 4.0,
    "electron-2": 4.0,
    "one": 1.0,
    "curve": 6.0,
    "gaussian": 4.0,
    "set": -1.0,
    "fader": 0.5,
    "fill": 3.0,
    "solve": 3.0,
    "last": -1.0,
    "read": 2.0,
}


def gain(db):
    return 10 ** (db / 20)


def filt(x, cut, kind="highpass", order=2):
    sos = butter(order, cut, kind, fs=SR, output="sos").astype("f4")
    return sosfilt(sos, x, axis=0)


def fx(x, *effects):
    return Pedalboard(list(effects))(np.ascontiguousarray(x.T), SR).T.copy()


def delay(x, seconds):
    lag = round(seconds * SR)
    y = np.zeros_like(x)
    y[lag:] = x[:-lag]
    return y


def width(x, scale):
    mid = x.mean(axis=1, keepdims=True)
    return mid + (x - mid) * scale


def echo(x):
    """Let the bright repeats cross the stage, leaving the original attack in the middle."""
    y = np.zeros_like(x)
    for i, pan in enumerate((0.79, -0.81, 0.54, -0.41), 1):
        x = filt(x[:, ::-1], (310 + 22 * i, 5650 - 770 * i), "bandpass")
        tap = delay(x, 0.75 * BEAT * i)
        y += tap * np.sqrt(np.array([1 - pan, 1 + pan], "f4")) * (0.51**i)
    return y


def gesture(notes, part, n, origin, attack, release):
    """A local time envelope, anchored to the dry note even when a window starts mid-phrase."""
    y = np.zeros(n, "f4")
    t = np.arange(round(release * SR)) / SR
    shape = np.interp(t, [0, 0.004, attack, release], [0, 1, 1, 0])
    for e in notes:
        if e["part"] != part:
            continue
        a = round(e["t"] * SR) - origin
        lo, hi = max(0, a), min(n, a + len(t))
        if hi > lo:
            y[lo:hi] = np.maximum(y[lo:hi], shape[lo - a : hi - a])
    return y[:, None]


def place(x, pan):
    """Constant-power balance. Keep any stereo source's own interchannel timing."""
    pos = np.asarray(pan, dtype="f4")
    x[:, 0] *= np.sqrt(1 - pos)
    x[:, 1] *= np.sqrt(1 + pos)
    return x


def record():
    """Play all 44 parts in memory: 40 from the performance code and four from their MIDI."""
    take = compose(read_score())
    for name in synth.PARTS:
        take.dry[name] = synth.render(name, 0.0, take.n / SR)
    return take


def mix(take, start=0.0, end=None):
    # Mix only the requested region. A short pre-roll lets convolution and envelopes settle.
    length = take.n
    origin = max(0, round((start - 5) * SR))
    stop = min(length, round(end * SR)) if end else length
    n = stop - origin
    bars = (origin + np.arange(n)) / (SR * BAR)

    def move(*points):
        return np.interp(bars, *zip(*points)).astype("f4")[:, None]

    parts = {name: take.dry[name][origin:stop] * gain(level) for name, level in TRIMS.items()}
    # Shorten the end of the kick before the first offbeat note. Preserve the thin kicks in the break.
    release = np.zeros(n, "f4")
    tail = np.ones(n, "f4")
    t = np.arange(round(0.365 * SR)) / SR
    dip = np.minimum(1, t / 0.002) * np.exp(-np.maximum(0, t - 0.036) / 0.088)
    gate = 1 - 0.97 * np.sin(0.5 * np.pi * np.clip((t - 0.136) / 0.112, 0, 1)) ** 2
    for when, strength in take.kicks:
        i = round(when * SR) - origin
        if i < 0 or i >= n:
            continue
        j = min(n, i + len(t))
        release[i:j] = np.maximum(release[i:j], strength * dip[: j - i])
        tail[i:j] = gate[: j - i]

    def duck(db):
        return gain(-db * release[:, None])

    p = parts
    p["kick"] = fx(
        p["kick"] * tail[:, None], PeakFilter(189, -1.6, 0.8), PeakFilter(2570, 1.8, 0.68)
    )
    p["sub"] = np.tanh(1.37 * p["sub"]) * 0.92 * duck(15)
    p["fall"] *= duck(12)
    p["Reed"] = filt(p["Reed"], 86) * duck(5)
    p["Reed"] *= move((0, 1), (95, 1), (98, 0.46), (108, 0.46), (115, 0.98), (124, 1), (129, 0.15))
    # Keep the harmonic crest of Arc below the narrower, glass-like cloud attacks.
    p["Arc"] = fx(p["Arc"], PeakFilter(2950, -2.5, 0.78), Compressor(-17, 1.6, 18, 122)) * duck(2.4)
    p["Arc"] *= move(
        (0, 0.8),
        (16, 0.86),
        (24, 0.72),
        (46, 1.1),
        (65, 1.05),
        (86, 1),
        (96, 0.94),
        (99, 0.78),
        (104, 1.06),
        (110, 0.90),
        (116, 1),
        (124, 1),
        (129, 0.64),
    )
    # A compact image at the tongue of a note, a broader resonance as the filter opens.
    tongue = gesture(take.notes, "tune", n, origin, 0.031, 0.128)
    p["Arc"] = width(p["Arc"], 0.82 - 0.45 * tongue)
    p["Prism"] *= duck(2.4)
    # The answering keys have a seat just left of center. Their first reflection crosses right.
    place(p["Prism"], -0.51)
    place(p["open"], 0.29)
    place(p["closed"], -0.36)
    place(p["ride"], -0.42)
    place(p["rim"], 0.21)
    place(p["clap"], -0.08)
    place(p["stab"], 0.35)
    place(p["hydrogen"], 0.18)
    place(p["helium"], -0.24)
    place(p["fill"], 0.2)
    place(p["line"], -0.15)
    place(p["read"], -0.23)
    place(p["gaussian"], -0.19)
    p["drone"] *= move(
        (0, 0.57),
        (6, 0.82),
        (12, 1),
        (20, 0.8),
        (30, 0.84),
        (46, 0.78),
        (69, 0.77),
        (70, 1),
        (85, 1),
        (96, 0.87),
        (103, 0.9),
        (104, 0.62),
        (110, 0.65),
        (116, 1),
    )
    p["found"] = filt(p["found"], 6500, "lowpass")
    p["copy"] *= move((0, 1), (35, 1), (39.5, 0.78), (40, 1))
    p["riff"] = filt(filt(p["riff"], 125), 3350, "lowpass") * duck(6)
    p["tune"] = width(filt(p["tune"], 230), 0.87 - 0.25 * tongue) * duck(2)
    p["energy"] = filt(p["energy"], 200) * duck(2)
    p["drone"] = fx(p["drone"], PeakFilter(280, -2.0, 0.72)) * duck(6)
    bed = move(
        (0, 0.07),
        (0.65, 0.44),
        (3, 0.49),
        (5, 0.34),
        (10, 0.54),
        (15.6, 0.6),
        (15.95, 0.06),
        (16, 0.86),
        (25, 0.61),
        (30, 0.35),
        (35, 0.28),
        (40, 0.62),
        (41, 0.36),
        (46, 0.64),
        (55, 0.55),
        (61, 0.92),
        (70, 0.42),
        (78, 0.71),
        (85.6, 1),
        (85.83, 0.02),
        (86, 0.86),
        (94, 0.63),
        (100, 0.74),
        (108, 0.98),
        (110, 0.5),
        (115.6, 1),
        (115.84, 0.03),
        (116, 0.91),
        (123, 1.03),
        (129, 0.38),
        (130, 0.43),
        (132, 0),
    )
    stage = move(
        (0, 0.42),
        (7, 0.81),
        (14, 0.72),
        (15.75, 0.39),
        (16.38, 1.17),
        (28, 0.95),
        (40, 0.7),
        (46, 0.96),
        (69, 0.91),
        (74, 0.58),
        (82, 0.79),
        (85.78, 0.5),
        (86.38, 1.14),
        (96, 1),
        (106, 0.74),
        (114, 0.82),
        (115.76, 0.42),
        (116.38, 1.16),
        (125, 0.98),
        (132, 0.45),
    )
    p["Horizon"] = width(filt(p["Horizon"], 185), stage) * duck(5.8) * bed
    p["pad"] = filt(p["pad"], 180) * duck(6.2)
    p["stab"] *= duck(4)
    for name in ["helium", "hydrogen", "one", "pile", "set", "averaged", "solve", "fill", "last"]:
        p[name] *= duck(3)
    # Place the most insistent high notes a little farther from the ear.
    p["hydrogen"] = fx(p["hydrogen"], PeakFilter(2980, -2.6, 0.8))
    p["crash"] = filt(p["crash"], 7500, "lowpass")
    p["tom"] = filt(p["tom"], 80) * duck(2)

    # Keep the three spaces separate. Duck the long field with the foreground, even in a drumless break.
    lead = p["Arc"] + 0.7 * p["tune"] + 0.6 * p["energy"]
    env = maximum_filter1d(abs(lead).max(1), size=round(0.062 * SR))
    env = uniform_filter1d(env, size=round(0.081 * SR))
    clear = (1 / (1 + 3.4 * env))[:, None]
    # The sustained chord recedes only while the lead speaks.
    lift = move(
        *[
            (b + d, v)
            for b, span in ((16, 8), (46, 6), (57, 9), (86, 8), (116, 9))
            for d, v in [(-0.35, 1), (0.26, 1.57), (span - 0.25, 1.46), (span + 0.15, 1)]
        ]
    )
    p["Horizon"] *= lift * (0.84 + 0.16 * clear)
    p["pad"] *= 0.61 + 0.39 * clear
    p["early"] = delay(
        convolve(
            filt(0.68 * lead + 0.33 * p["helium"] + 0.21 * p["Reed"], (330, 7200), "bandpass"),
            FRONT,
            0.32,
        ),
        0.021,
    )
    p["early"] = width(p["early"], 1.27) * duck(2.3)
    # The close end of the room catches metal and wood just after the dry strike.
    splash = (
        0.63 * p["open"]
        + 0.28 * p["closed"]
        + 0.62 * p["clap"]
        + 0.24 * p["rim"]
        + 0.28 * p["hydrogen"]
    )
    reflections = convolve(filt(splash, (1600, 12200), "bandpass"), FRONT, 0.42)
    p["early"] += delay(width(reflections[:, ::-1], 1.42), 0.015)
    throws = move(
        (0, 0.78),
        (15, 0.6),
        (16, 0.38),
        (22, 0.55),
        (29, 0.7),
        (70, 0.6),
        (86, 0.39),
        (94, 0.69),
        (109, 0.66),
        (116, 0.37),
        (124, 0.5),
        (129, 0.84),
    )
    p["delay"] = (
        echo(
            lead * throws * (0.62 + 0.81 * (1 - tongue))
            + 1.08 * p["Prism"]
            + 0.29 * p["hydrogen"]
            + 0.32 * p["stab"]
            + 0.18 * p["line"]
            + 0.28 * p["copy"]
            + 0.16 * p["read"]
        )
        * duck(4)
        * clear
    )
    plate = convolve(filt(lead + 0.54 * p["Prism"], (265, 6800), "bandpass"), PLATE, 0.43)
    p["plate"] = delay(plate, 0.068) * duck(3) * clear
    room = (
        p["clap"]
        + 0.68 * p["tom"]
        + 0.56 * p["rim"]
        + 0.23 * p["closed"]
        + 0.33 * p["helium"]
        + 0.16 * p["Reed"]
    )
    p["room"] = delay(convolve(filt(room, 220), ROOM, 0.27), 0.012)
    send = (
        0.70 * p["Horizon"]
        + 0.57 * p["pad"]
        + 0.35 * p["drone"]
        + 0.52 * p["delay"]
        + 0.29 * p["Arc"]
        + 0.49 * p["found"]
    )
    send += 0.56 * sum(
        p[k]
        for k in [
            "curve",
            "copy",
            "lift",
            "one",
            "line",
            "read",
            "pull",
            "gaussian",
            "solve",
            "last",
            "stab",
            "hydrogen",
            "Prism",
            "blade",
            "set",
            "pile",
        ]
    )
    p["hall"] = (
        width(delay(convolve(filt(send, (310, 7000), "bandpass"), HALL, 0.55), 0.078), 1.18)
        * duck(5)
        * clear
    )
    # Draw the room into the three downbeats from the actual incoming chord.
    inhale = np.zeros((n, 2), "f4")
    for bar in (16, 86, 116):
        i = round(bar * BAR * SR) - origin
        if 0 < i < n:
            span = min(round(1.68 * SR), i, n - i)
            inhale[i - span : i] = (
                p["hall"][i : i + span][::-1] * np.linspace(0, 1, span)[:, None] ** 1.75
            )
    p["inhale"] = filt(inhale, 670) * 2.6
    # Clear the front edge of the three entries, then let the far field return.
    hold = move(
        *[
            (bar + d, y)
            for bar in (16, 86, 116)
            for d, y in [(-0.18, 1.0), (-0.024, 0.40), (0.023, 0.36), (0.42, 1.0)]
        ]
    )
    for name in ("hall", "delay", "plate", "inhale"):
        p[name] *= hold
    for name, x in p.items():
        p[name] = x[round(start * SR) - origin :]
    return p


def master(parts, drive, *, fade=True):
    x = sum(parts.values())
    x = fx(
        filt(x, 24),
        PeakFilter(330, -0.9, 0.74),
        PeakFilter(10800, 1.2, 0.76),
        Compressor(-12, 1.4, 25, 162),
    )
    x *= gain(drive)
    x = limit_peak_lookahead(x, sample_rate=SR, ceiling_dbtp=-1.15, lookahead_ms=3, release_ms=85)
    if fade:
        x[-round(0.58 * SR) :] *= np.linspace(1, 0, round(0.58 * SR))[:, None]
    return x


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--bars", nargs=2, type=int)
    parser.add_argument("--drive", type=float, default=2.0)
    parser.add_argument("--stems", action="store_true", help="also write the parts for the Booth")
    parser.add_argument("--master", action="store_true", help="also write a 24-bit FLAC master")
    args = parser.parse_args()
    if args.bars and (args.stems or args.master or not 0 <= args.bars[0] < args.bars[1] <= 132):
        parser.error("Use --bars START END within 0..132, without --stems or --master.")
    parts = mix(record(), *(b * BAR for b in args.bars or ()))
    out = WORK / "checks/mix.mp3" if args.bars else ROOT / "render/Potential Well.mp3"
    audio = master(parts, args.drive, fade=not args.bars or args.bars[1] == 132)
    lufs = integrated_lufs(audio, sample_rate=SR)
    print(out, "LUFS", lufs, "peak", abs(audio).max(), flush=True)
    encode_preview_array(audio, SR, out, vbr_quality=0)
    if args.master:
        write_audio(out.with_suffix(".flac"), audio, sample_rate=SR, subtype="PCM_24")
    if args.stems:
        audition = ROOT / "audition"
        # The Booth plays the finished mix at -16.8 LUFS.
        encode_preview_array(
            audio, SR, audition / "Potential Well.mp3", gain_db=-16.8 - lufs, vbr_quality=1
        )
        for key, x in parts.items():
            encode_preview_array(x, SR, audition / f"stems/{key}.mp3", gain_db=-4)
