# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import mido
import numpy as np
from drums import PADS, render_drums
from session import BAR, DURATION_S, PATCH_DIR, SR

from setloom.surge import render_surge_segments


def load_midi(path: Path) -> list[tuple[float, float, int, int]]:
    mf = mido.MidiFile(path)
    t = 0.0
    active: dict[tuple[int, int], list[tuple[float, int]]] = {}
    out: list[tuple[float, float, int, int]] = []
    for msg in mf:
        t += msg.time
        if msg.type not in ("note_on", "note_off"):
            continue
        key = (msg.channel, msg.note)
        if msg.type == "note_on" and msg.velocity > 0:
            active.setdefault(key, []).append((t, msg.velocity))
        elif active.get(key):
            a, v = active[key].pop(0)
            out.append((a, max(a + 0.012, t), msg.note, v))
    return sorted(out)


@lru_cache
def patch_gains() -> dict[int, float]:
    data = json.loads((PATCH_DIR / "levels.json").read_text())
    return {int(k): float(v["gain"]) for k, v in data.items()}


def perform_instrument(
    tid: int,
    midi_path: Path,
    start_s: float = 0.0,
    duration_s: float = DURATION_S,
) -> np.ndarray:
    n = round(duration_s * SR)
    raw_notes = load_midi(midi_path)
    notes = [
        (max(0.0, a - start_s), min(duration_s, b - start_s), p, v)
        for a, b, p, v in raw_notes
        if a < start_s + duration_s and b > start_s
    ]
    if not notes:
        return np.zeros((n, 2), dtype=np.float32)

    if tid in PADS:
        return render_drums(tid, notes, n)

    if tid in (28, 29, 30, 31, 32):
        from players import play

        return play(tid, notes, n)
    from motion import controls

    patch = PATCH_DIR / f"{midi_path.stem}.fxp"

    def run_surge(evs: list[tuple[float, float, int, int]]) -> np.ndarray:
        x, info = render_surge_segments(
            evs,
            patch,
            n,
            sr=SR,
            verify_params=True,
            tail_s=3.1,
            gap_split_s=4.1,
            bypass_time_fx=False,
            **controls(tid, start_s, BAR),
        )
        assert info["scene_mode"] == "Single" and info["f1_type"] != "Off", info
        return x

    if tid == 19:
        # Alternate the leading player on the copper melody.
        left_evs, right_evs = [], []
        for idx_n, (a, b, p, v) in enumerate(notes):
            lean = 1 if idx_n % 2 == 0 else -1
            for side, dst in [(-1, left_evs), (1, right_evs)]:
                strong = side == lean
                dt = 0.0 if strong else min(0.011, (b - a) * 0.08)
                vs = int(np.clip(v + (3 if strong else -6), 1, 127))
                if a + dt < duration_s:
                    dst.append((a + dt, min(duration_s, b + dt), p, vs))
        from copper import perform as play_copper

        xa = play_copper(left_evs, midi_path, patch, n, start_s, -1)
        xb = play_copper(right_evs, midi_path, patch, n, start_s, 1)
        outer = np.column_stack((xa[:, 0], xb[:, 1]))
        x = (0.78 * outer + 0.14 * (xa + xb)).astype(np.float32)
    else:
        x = run_surge(notes)

    return (x * patch_gains()[tid]).astype(np.float32)
