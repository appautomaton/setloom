# SPDX-License-Identifier: AGPL-3.0-only
"""Project the score, patch automation and audible stem levels onto the neon stage."""

import base64
import runpy
from pathlib import Path

import mido
import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent


def meter(path: Path) -> np.ndarray:
    with sf.SoundFile(path) as src:
        assert src.samplerate == 48000 and src.channels == 2
        block = 1536
        levels = []
        for batch in src.blocks(blocksize=block * 48, dtype="float32", always_2d=True):
            for i in range(0, len(batch), block):
                z = batch[i : i + block]
                levels.append(float(np.sqrt(np.mean(z * z))))
    a = np.asarray(levels)
    # A common absolute floor keeps silence empty even for sparse returns.
    shape = np.clip(
        (20 * np.log10(a + 1e-9) + 65) / (65 + 20 * np.log10(max(a.max(), 0.001))), 0, 1
    )
    return np.round(255 * shape**2.2)


def encode(values):
    return base64.b64encode(np.asarray(values, dtype=np.uint8).tobytes()).decode()


def lighting(root: Path, score: Path, rows: list[dict]) -> dict:
    events = {}
    gestures = {}
    rings = []
    bpm = 124.0
    bar = 240 / bpm
    duration = 176 * bar
    N = int(np.ceil(duration / 0.032))
    times = np.arange(N) * 0.032
    bends = np.zeros(N)
    for path in sorted(score.glob("[0-9][0-9]_*.mid")):
        onsets = np.zeros(N)
        strikes = []
        active = {}
        t = 0
        for ev in mido.MidiFile(path):
            t += ev.time
            k = min(N - 1, round(t / 0.032))
            if ev.type == "note_on" and ev.velocity:
                # Collapse chords to one visible attack. The visual score carries no pitch.
                ms = round(1000 * t)
                if not strikes or ms - strikes[-1][0] > 22:
                    strikes.append([ms, ms + 40])
                active[ev.note] = strikes[-1]
                if path.name.startswith("23") and (t < 1.5 or t > duration - 10):
                    rings.append(round(t, 4))
                # Short independent strike envelopes, not a copy of the MIDI.
                onsets[k] = max(onsets[k], min(255, ev.velocity * 2.1))
            elif ev.type in ("note_on", "note_off") and ev.note in active:
                stroke = active.pop(ev.note)
                stroke[1] = max(stroke[1], round(t * 1000))
            if ev.type == "pitchwheel" and path.name.startswith("19"):
                bends[k:] = ev.pitch / 8192
        event = np.zeros(N)
        event[0] = onsets[0]
        for k in range(1, N):
            event[k] = max(onsets[k], event[k - 1] * 0.71)
        events[int(path.name[:2])] = event
        gestures[int(path.name[:2])] = strikes
    motion = runpy.run_path(str(HERE.parent / "source/code/motion.py"))
    sweeps = {}
    for tid in (13, 19, 25, 27):
        fn = motion["controls"](tid, 0, bar)["automation"]["a_filter_1_cutoff"]
        x = np.log([fn(t) for t in times])
        sweeps[tid] = encode(np.round((x - x.min()) / (x.max() - x.min()) * 255))

    info = {}
    for row in rows:
        key = row["key"]
        if key <= 32 and key not in events:
            raise ValueError(f"Missing MIDI for track {key}")
        energy = meter(root / row["path"])
        if len(energy) != N:
            raise ValueError(f"Unexpected length for {row['path']}")
        if key in events:
            shape = np.maximum(energy, events[key] * 0.91)
        else:
            shape = energy
        # The illuminated glass retains a little energy after the sound has left.
        rate = 0.70 if 1 <= key <= 11 else (0.948 if key >= 33 else 0.85)
        for k in range(1, len(shape)):
            shape[k] = max(shape[k], rate * shape[k - 1])
        info[key] = encode(np.rint(shape))
    return dict(
        energy=info,
        sweeps=sweeps,
        bend=encode(np.rint(bends * 126 + 127)),
        defaultTheme="miami",
        bpm=bpm,
        interval=0.032,
        rings=rings,
        gestures=gestures,
    )
