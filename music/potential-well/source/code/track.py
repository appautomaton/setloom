# SPDX-License-Identifier: AGPL-3.0-only
"""Write down the notes of the original performance, from which score.py makes the MIDI."""

import json

from paths import WORK, read_score
from performance import compose


def main():
    take = compose(read_score())
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "notes.json").write_text(
        json.dumps(
            {
                "tune": take.tune,
                "kicks": take.kicks,
                "notes": sorted(take.notes, key=lambda e: e["t"]),
            },
            default=float,
        )
    )
    print(f"Wrote down {len(take.notes)} events on {len(take.dry)} tracks.")


if __name__ == "__main__":
    main()
