# SPDX-License-Identifier: AGPL-3.0-only
"""Read the published inputs next to the code. Write only to the workspace set by rebuild.py."""

import json
import os
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1]
ROOT = Path(os.environ["POTENTIAL_WELL_OUT"])
WORK = ROOT / "work"


def read_score():
    """Expand the sampled molecular states. Each change holds until the next frame."""
    score = json.loads((SOURCE / "score.json").read_text())
    states = []
    changes = score.pop("changes")
    for i, (frame, state) in enumerate(changes):
        stop = changes[i + 1][0] if i + 1 < len(changes) else score["frames"]
        states.extend([state] * (stop - frame))
    score["states"] = states
    return score
