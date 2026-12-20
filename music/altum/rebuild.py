# SPDX-License-Identifier: AGPL-3.0-only
"""Build ALTUM from the numbered parts in a fresh directory under tmp/."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

SONG = Path(__file__).resolve().parent
SOURCE = SONG / "source"
WORK = SONG.parents[1] / "tmp"


def build(stage: str, target: Path, parts: Path, compose: bool) -> None:
    target.mkdir(parents=True, exist_ok=False)
    for folder in ("cache", "proof", "patches"):
        (target / folder).mkdir()
    env = dict(
        os.environ,
        ALTUM_WORK=str(target),
        SETLOOM_SURGE_HOME=str(target / "cache/surge"),
        SETLOOM_CACHE_DIR=str(target / "cache/setloom"),
        PYTHONDONTWRITEBYTECODE="1",
    )

    def run(name: str) -> None:
        subprocess.run(
            [sys.executable, "-u", str(SOURCE / "code" / f"{name}.py")],
            env=env,
            cwd=target,
            check=True,
        )

    score = target / "score"
    score.mkdir()
    if compose:
        run("score")
    else:
        for midi in parts.glob("[0-9][0-9]_*.mid"):
            shutil.copyfile(midi, score / midi.name)
    run("ensemble")
    if stage == "score":
        return
    run("patches")
    # Free-running voices vary between calibration passes. Use the released trims.
    shutil.copyfile(SOURCE / "patches/levels.json", target / "patches/levels.json")
    if stage == "patches":
        return
    run("edit_test")
    if stage == "render":
        (target / "room/audio/stems").mkdir(parents=True)
        run("deliver")
        run("measure")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("score", "patches", "check", "render"))
    parser.add_argument("--work", required=True, help="Name of a new directory under tmp/")
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--parts", type=Path, default=SOURCE / "score", help="Edited MIDI folder")
    inputs.add_argument(
        "--compose", action="store_true", help="Regenerate the parts from the score code"
    )
    args = parser.parse_args()
    if not args.work or args.work in (".", "..") or Path(args.work).name != args.work:
        parser.error("Use a single directory name for --work")
    target = WORK / args.work
    if target.exists() or target.is_symlink():
        parser.error(f"Choose a new work directory. Already present: {target}")
    if not args.compose and not args.parts.is_dir():
        parser.error(f"Missing MIDI directory: {args.parts}")
    build(args.stage, target, args.parts, args.compose)
    print(f"Built {args.stage} in {target}")


if __name__ == "__main__":
    main()
