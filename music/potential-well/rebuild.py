# SPDX-License-Identifier: AGPL-3.0-only
"""Build Potential Well in a fresh folder under tmp/. The retained master stays untouched."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

import mido

SONG = Path(__file__).resolve().parent
SOURCE = SONG / "source"
CODE = SOURCE / "code"
WORK = SONG.parents[1] / "tmp"
TITLE = "Potential Well.mid"


def assemble(out: Path) -> None:
    """Import the editable MIDI parts in the original track order, keeping all controllers."""
    parts = SOURCE / "score"
    song = mido.MidiFile(parts / TITLE)
    out.mkdir(parents=True)
    for index, track in enumerate(song.tracks[1:], 1):
        part = parts / f"{track.name}.mid"
        midi = mido.MidiFile(part)
        if midi.ticks_per_beat != song.ticks_per_beat or len(midi.tracks) != 2:
            raise ValueError(f"{part.name} needs the original clock and one instrument track")
        if midi.tracks[1].name != track.name or midi.tracks[0] != song.tracks[0]:
            raise ValueError(f"Keep the original track name and conductor in {part.name}")
        song.tracks[index] = midi.tracks[1]
        shutil.copyfile(part, out / part.name)
    song.save(out / TITLE)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["score", "patches", "render"])
    parser.add_argument("--work", required=True, help="New directory name under tmp/")
    parser.add_argument(
        "--compose", action="store_true", help="Recreate the MIDI and presets from code"
    )
    parser.add_argument("--master", action="store_true", help="Also write a 24-bit FLAC master")
    parser.add_argument("--plate", type=Path, help="Textless PNG for the optional cover on macOS")
    args = parser.parse_args()
    if not args.work or Path(args.work).name != args.work or args.work in {".", ".."}:
        parser.error("Choose one directory name under tmp/")
    if args.plate and (args.stage != "render" or not args.plate.is_file()):
        parser.error("--plate needs a readable PNG and the render stage")
    if args.master and args.stage != "render":
        parser.error("--master needs the render stage")
    out = WORK / args.work
    if out.exists() or out.is_symlink():
        parser.error(f"Choose a fresh directory. Already present: {out}")
    out.mkdir(parents=True)
    env = dict(os.environ, POTENTIAL_WELL_OUT=str(out), PYTHONDONTWRITEBYTECODE="1")

    def run(name: str, *options: str) -> None:
        subprocess.run(
            [sys.executable, "-u", str(CODE / f"{name}.py"), *options], check=True, env=env
        )

    if args.stage == "patches":
        run("patches")
    else:
        if args.compose:
            run("track")
            run("score")
        else:
            assemble(out / "source/midi")
        if args.stage == "render":
            if args.compose:
                run("patches")
            else:
                shutil.copytree(SOURCE / "patches", out / "source/patches")
            run("mix", "--stems", *(["--master"] if args.master else []))
            if args.plate:
                subprocess.run(
                    ["node", SONG / "artwork/cover.cjs", args.plate, out / "artwork"], check=True
                )
    print(out)


if __name__ == "__main__":
    main()
