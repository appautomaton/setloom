# SPDX-License-Identifier: AGPL-3.0-only
"""The copper wind player. Read the note track, expression pedal, tone and wheel."""

from bisect import bisect_left

import mido
import numpy as np
from motion import controls
from session import BAR, SR

from setloom.surge import load_surge_patch, parse_physical_value


def pedals(path, start):
    t = -start
    lanes = {11: [(-10000.0, 112.0)], 74: [(-10000.0, 64.0)]}
    bends = []
    for m in mido.MidiFile(path):
        t += m.time
        if m.type == "control_change" and m.control in lanes:
            lanes[m.control].append((t, m.value))
        elif m.type == "pitchwheel":
            bends.append((round(SR * t), bytes(m.copy(channel=0).bytes())))
    return {k: np.asarray(v).T for k, v in lanes.items()}, bends


def perform(notes, path, program, n, start, voice):
    """Send bent notes to the plugin at their sample offsets within each control block."""
    lanes, bends = pedals(path, start)
    synth, meta = load_surge_patch(program, sr=SR, bypass_time_fx=False, verify_params=True)
    assert meta["scene_mode"] == "Single" and meta["f1_type"] != "Off"
    cutoff = controls(19, start, BAR)["automation"]["a_filter_1_cutoff"]
    targets = ["a_filter_1_cutoff"]
    if meta["filter_cfg"] in ("Wide", "Stereo"):
        targets.append("a_filter_2_cutoff")
    # Read the plugin's physical scales once. Both filters share the same Hz scale.
    scale = []
    for value in synth.parameters[targets[0]].valid_values:
        pair = parse_physical_value(value)
        if pair and pair[0] > 0:
            scale.append((pair[0], value))
    scale.sort()
    freqs = [v[0] for v in scale]
    assert min(freqs) < 150 and max(freqs) > 5000
    # A new entrance after silence gets a fresh attack. A bend never retriggers the note.
    events = []
    for a, b, key, v in notes:
        events.append((round(a * SR), 2, bytes([144, key, v])))
        events.append((round(b * SR), 0, bytes([128, key, 0])))
    wheel = bytes([224, 0, 64])
    for f, cmd in bends:
        if f <= 0:
            wheel = cmd
        elif f < n:
            events.append((f, 1, cmd))
    events.append((0, 1, wheel))
    events.sort()
    y = np.zeros((n, 2), "f")
    # Keep MIDI and the singer's delayed pitch scoops at full time resolution,
    # independent of the much slower two-handed filter ride.
    block = 1536
    cursor = 0
    earlier = -1
    for f in range(0, n, block):
        end = min(n, f + block)
        t = (end + f) / 2 / SR
        tone = np.interp(t, *lanes[74])
        hz = cutoff(t) * 2 ** ((tone - 64) / 61.0) * (1 + 0.013 * voice)
        k = min(len(scale) - 1, bisect_left(freqs, hz))
        if k and abs(freqs[k - 1] - hz) < abs(freqs[k] - hz):
            k -= 1
        if k != earlier:
            for name in targets:
                setattr(synth, name, scale[k][1])
            earlier = k
        out = []
        while cursor < len(events) and events[cursor][0] < end:
            frame, _, message = events[cursor]
            out.append((message, (frame - f) / SR))
            cursor += 1
        yy = synth(out, duration=(end - f) / SR, sample_rate=SR, reset=False).T
        y[f:end] = yy[: end - f]
    for f in range(0, n, SR * 4):
        chunk = y[f : f + SR * 4]
        pressure = np.interp((f + np.arange(len(chunk))) / SR, *lanes[11])
        chunk *= np.power(pressure / 112, 1.28).astype("f")[:, None]
    return y
