# SPDX-License-Identifier: AGPL-3.0-only
"""Play the edited MIDI through local Surge XT. Run alone, it saves dry solos to work/checks."""

import argparse

import numpy as np
from paths import ROOT, WORK
from performance import BAR, SR

from setloom.audition.media import encode_preview_array
from setloom.midi import read_parts
from setloom.surge import load_surge_patch

HERE = ROOT / "source"
LATENCY = 20
PARTS = ["Arc", "Reed", "Prism", "Horizon"]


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
    ap.add_argument("parts", nargs="*", default=PARTS)
    ap.add_argument("--bars", nargs=2, type=int, default=(0, 132))
    args = ap.parse_args()
    start, end = args.bars
    if not 0 <= start < end <= 132:
        ap.error("Choose a rising bar range within 0..132.")
    for name in args.parts:
        x = render(name, BAR * start, BAR * (end - start))
        dest = WORK / "checks" / f"{name}.mp3"
        encode_preview_array(x, SR, dest, vbr_quality=0)
        print(
            name,
            "peak / RMS",
            np.round(20 * np.log10([abs(x).max(), np.mean(x * x) ** 0.5]), 2),
            flush=True,
        )
