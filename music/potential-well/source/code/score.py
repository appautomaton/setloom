# SPDX-License-Identifier: AGPL-3.0-only
"""Write the performance as independent MIDI lanes, including the moving filters."""

import json
from collections import defaultdict

import mido
import numpy as np
from paths import ROOT, WORK
from performance import BAR, BEAT, CHORDS, ROAD

PPQ = 1920
HITS = dict(
    kick=36,
    closed=42,
    open=46,
    clap=39,
    tom=45,
    rim=37,
    ride=51,
    crash=49,
    found=75,
    blade=59,
    scan=77,
    tile=70,
    fader=76,
    fall=43,
)
HITS.update({"electron-1": 68, "hat-dust": 44})
WHEEL = [
    (0, 16),
    (7, 30),
    (13, 46),
    (15.6, 61),
    (16, 76),
    (19.8, 83),
    (24, 27),
    (29, 53),
    (30, 13),
    (35, 31),
    (39.8, 79),
    (41, 22),
    (45, 64),
    (46, 42),
    (51, 63),
    (54, 21),
    (57, 73),
    (61, 49),
    (66, 82),
    (70, 17),
    (76, 32),
    (82, 65),
    (85.7, 102),
    (86, 88),
    (92, 80),
    (95, 39),
    (96, 63),
    (99, 24),
    (104, 55),
    (109, 20),
    (113, 62),
    (115.75, 110),
    (116, 89),
    (120, 82),
    (123, 103),
    (125, 57),
    (128.5, 19),
    (132, 0),
]


def music(take):
    lanes = defaultdict(list)
    theme = take["tune"]
    events = take["notes"]
    peaks = defaultdict(float)
    for e in events:
        peaks[e["part"]] = max(peaks[e["part"]], e["gain"])

    def note(part, start, key, vel, length):
        lanes[part].append((start, start + length, key, int(np.clip(round(vel), 1, 127))))

    for e in events:
        k, t, power = e["part"], e["t"], e["gain"] / peaks[e["part"]]
        key = e["key"] if e["key"] is not None else HITS[k]
        # A MIDI gate represents the held portion of the sound, leaving the release to its voice.
        gate = {"riff": 0.095, "tune": 0.265, "stab": 0.18, "energy": 0.38, "kick": 0.12}.get(
            k, e["length"]
        )
        note(k, t, key, 120 * power**0.64, gate)
        if k == "riff":
            note("Reed", t, key, 37 + 79 * power, 0.062 + 0.048 * power)
        if k == "energy" and e["gain"] > 0.2:
            note("Arc", t, key - 12, 99, 0.54)
        if k == "read":
            note("Prism", t, key, 42 + 48 * power, 0.19)

    # Keep both cloud octaves. A third performance follows the lower one and sustains the repeated G.
    for cue in [e for e in events if e["part"] == "tune" and e["key"] == theme[0]]:
        b = round(cue["t"] / BAR)
        strength = min(1, cue["gain"] / 0.17) ** 0.55
        for i, (key, v, beats) in enumerate(
            zip(theme, [111, 94, 101, 87, 97, 87, 110], [0.63, 0.58, 0.68, 0.51, 0.69, 0.49, 1.94])
        ):
            if i == 6 and b in (18, 22, 102, 122):
                beats = 2.86
            note("Arc", cue["t"] + i * 0.75 * BEAT, key - 12, v * strength, beats * BEAT)
    # State the contour quietly before the drums arrive. The cloud answers on the right.
    for i, key in enumerate(theme):
        note("Prism", (0.45 + 1.5 * i) * BEAT, key, [72, 57, 66, 47, 57, 51, 63][i], 0.30)
    for i, key in enumerate(theme):
        note(
            "Arc",
            (11.5 + 1.5 * i) * BEAT,
            key - 12,
            [67, 55, 61, 58, 67, 54, 75][i],
            BEAT * (1.15 if i < 6 else 3.6),
        )
    # These slow statements use the same fall and return. Leave a beat clear before the section turns.
    for start, spacing, weight in [(46, 1.5, 0.72), (61, 1.5, 0.77), (104, 3, 0.86)]:
        for i, key in enumerate(theme):
            note(
                "Arc",
                start * BAR + spacing * i * BEAT,
                key - 12,
                (102 - 9 * (i % 2)) * weight,
                spacing * BEAT * (0.74 if i < 6 else 1.40),
            )
    # A note can last across a change of bass. Only the voices which actually move re-attack.
    for a, z in [
        (0, 15.55),
        (16, 30),
        (30, 40),
        (40, 45.8),
        (46, 61),
        (61, 69.8),
        (70, 85.70),
        (86, 98),
        (98, 115.72),
        (116, 129.1),
        (130, 131.66),
    ]:
        for i in range(4):
            start = a
            while start < z:
                key = CHORDS[ROAD[int(start)]][2][i]
                end = int(start) + 1
                while end < z and CHORDS[ROAD[end]][2][i] == key:
                    end += 1
                end = min(z, end)
                note(
                    "Horizon",
                    start * BAR + 0.009 * i,
                    key,
                    [90, 83, 78, 75][i],
                    max(0.04, (end - start) * BAR - 0.045),
                )
                start = end
    # Isolated answers off the last G. The chords carry the tune in the spaces between statements.
    for b in (
        7,
        11,
        13,
        17,
        19,
        25,
        27,
        31,
        33,
        41,
        43,
        49,
        53,
        55,
        58,
        60,
        65,
        68,
        73,
        77,
        81,
        87,
        91,
        93,
        97,
        101,
        107,
        109,
        117,
        121,
        124,
        127,
    ):
        keys = CHORDS[ROAD[b]][2]
        for j, (beat, degree) in enumerate([(2.25, 1), (3, 0), (3.75, 2)]):
            if j == 2 and b in (13, 19, 27, 43, 60, 68, 81, 93, 109, 124):
                continue
            note(
                "Prism",
                b * BAR + beat * BEAT,
                keys[degree] + 12,
                [80, 64, 49][j] - (9 if b < 16 else 0),
                0.143,
            )
    return lanes


def write_part(name, notes):
    def tick(t):
        return max(0, round(t / BEAT * PPQ))

    events = []
    channel = 9 if name in HITS else 0
    next_attack = {}
    for start, end, pitch, vel in sorted(notes, reverse=True):
        a = tick(start)
        b = max(a + 1, min(tick(end), next_attack.get(pitch, tick(end) + 1) - 1))
        next_attack[pitch] = a
        for time, kind, v in [(a, "note_on", vel), (b, "note_off", 0)]:
            events.append((time, mido.Message(kind, channel=channel, note=pitch, velocity=v)))
    if name == "Arc":
        # One continuous bend into the held note, then a shallow fall before release.
        for start, end, _, _ in notes:
            if end - start < 0.75:
                continue
            span = end - start
            times = [0, 0.045, 0.115, 0.213, span * 0.67, span * 0.88, span, span + 0.035]
            values = [-0.84, -0.36, 0.034, 0, 0.028, 0, -0.14, 0]
            for dt in np.arange(0, span + 0.035, 0.009):
                pitch = round(np.interp(dt, times, values) * 4096)
                events.append((tick(start + dt), mido.Message("pitchwheel", pitch=pitch)))
            events.append((tick(start + span + 0.036), mido.Message("pitchwheel", pitch=0)))
    if name in ("Arc", "Reed", "Prism", "Horizon"):
        last = -1
        for t, v in enumerate(np.interp(np.arange(132 * 32) / 32, *zip(*WHEEL))):
            value = round(v)
            if value != last:
                events.append(
                    (t * PPQ // 8, mido.Message("control_change", control=1, value=value))
                )
            last = value
    track = mido.MidiTrack([mido.MetaMessage("track_name", name=name)])
    prev = 0
    for time, msg in sorted(events, key=lambda item: (item[0], item[1].type)):
        track.append(msg.copy(time=time - prev))
        prev = time
    track.append(mido.MetaMessage("end_of_track", time=max(0, 132 * 4 * PPQ - prev)))
    return track


def main():
    lanes = music(json.loads((WORK / "notes.json").read_text()))
    out = ROOT / "source/midi"
    out.mkdir(exist_ok=True, parents=True)
    tempo = mido.MidiTrack(
        [
            mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(128)),
            mido.MetaMessage("key_signature", key="Gm"),
        ]
    )
    song = mido.MidiFile(ticks_per_beat=PPQ, tracks=[tempo])
    for name, notes in lanes.items():
        part = write_part(name, notes)
        song.tracks.append(part)
        mido.MidiFile(ticks_per_beat=PPQ, tracks=[tempo, part]).save(out / (name + ".mid"))
    song.save(out / "Potential Well.mid")


if __name__ == "__main__":
    main()
