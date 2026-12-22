# SPDX-License-Identifier: AGPL-3.0-only
"""Render the edited MIDI through local Surge XT, skipping unchanged parts."""

import argparse
from pathlib import Path

import numpy as np
import soundfile as sf
from paths import ROOT, WORK
from performance import BAR, SR

from setloom.audio import write_audio
from setloom.midi import read_parts
from setloom.surge import load_surge_patch

HERE = ROOT / "source"
LATENCY = 20


def render(name, start, duration):
    patch = HERE / f"patches/{name}.fxp"
    midi = HERE / f"midi/{name}.mid"
    part = read_parts(midi)[name]
    synth, _ = load_surge_patch(patch, sr=SR)
    # CC1 is a continuous gesture. Keep the last wheel value going into an excerpt.
    stream = part.plugin_events()
    before = [(m, 0.0) for m, t in stream if t < start and m[0] == 176 and m[1] == 1]
    held = [(bytes([144, n.pitch, n.velocity]), 0.0) for n in part.notes if n.start < start < n.end]
    events = (
        before[-1:] + held + [(m, t - start) for m, t in stream if start <= t < start + duration]
    )
    audio = synth(events, duration=duration + 0.02, sample_rate=SR, buffer_size=128, reset=False).T
    out = np.ascontiguousarray(audio[LATENCY : LATENCY + round(duration * SR)], dtype="float32")
    assert np.isfinite(out).all() and len(out) == round(duration * SR)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("parts", nargs="*", default=["Arc", "Reed", "Prism", "Horizon"])
    ap.add_argument("--bars", nargs=2, type=int)
    args = ap.parse_args()
    if args.bars and not 0 <= args.bars[0] < args.bars[1] <= 132:
        ap.error("Choose a rising bar range within 0..132.")
    duration = sf.info(WORK / "dry/kick.wav").duration
    for name in args.parts:
        if args.bars:
            start, end = args.bars
            dest = WORK / "checks" / f"{name}.wav"
            dest.parent.mkdir(exist_ok=True)
            x = render(name, BAR * start, BAR * (end - start))
        else:
            dest = WORK / "dry" / f"{name}.wav"
            sources = [Path(__file__), HERE / f"patches/{name}.fxp", HERE / f"midi/{name}.mid"]
            if dest.is_file() and dest.stat().st_mtime > max(f.stat().st_mtime for f in sources):
                continue
            x = render(name, 0.0, duration)
        write_audio(dest, x, sample_rate=SR, subtype="FLOAT")
        print(
            name,
            "peak / RMS",
            np.round(20 * np.log10([abs(x).max(), np.mean(x * x) ** 0.5]), 2),
            flush=True,
        )
