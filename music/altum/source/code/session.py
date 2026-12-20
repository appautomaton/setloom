# SPDX-License-Identifier: AGPL-3.0-only
"""One musical clock. Generated files go into a new work directory."""

import os
from pathlib import Path

BPM = 124.0
TOTAL_BARS = 176
SR = 48_000
BAR = 240.0 / BPM
STEP = BAR / 16.0
DURATION_S = TOTAL_BARS * BAR
FRAMES = round(DURATION_S * SR)

ROOT = Path(os.environ.get("ALTUM_WORK", Path(__file__).resolve().parents[4] / "tmp/altum"))
SCORE_DIR = ROOT / "score"
PATCH_DIR = ROOT / "patches"


def track_files(folder: Path = SCORE_DIR) -> dict[int, Path]:
    parts = sorted(folder.glob("[0-9][0-9]_*.mid"))
    found = {int(p.name[:2]): p for p in parts}
    if len(parts) != 32 or set(found) != set(range(1, 33)):
        raise ValueError(f"Expected one part each for tracks 01–32 under {folder}")
    return dict(sorted(found.items()))
