# SPDX-License-Identifier: AGPL-3.0-only
"""Record the electronic instruments before the shared mix bus."""

import json

from paths import WORK, read_score
from performance import SR, compose

from setloom.audio import write_audio


def main():
    take = compose(read_score())
    for name, audio in take.dry.items():
        write_audio(WORK / "dry" / f"{name}.wav", audio, sample_rate=SR, subtype="FLOAT")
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
    print(f"Recorded {len(take.notes)} events on {len(take.dry)} tracks.")


if __name__ == "__main__":
    main()
