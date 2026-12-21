# SPDX-License-Identifier: AGPL-3.0-only
"""Assemble ALTUM's deterministic 16:9 cinema-mode page for offline MP4 rendering."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
from importlib.resources import files
from pathlib import Path

from lighting import lighting

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
KIT = files("setloom.audition")
DEFAULT_MEDIA = ROOT / "tmp/altum/neon-web"
DEFAULT_SCORE = HERE.parent / "source/score"
DEFAULT_OUT = ROOT / "local/releases/altum"


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
        timeout=20,
    )
    return float(out.strip())


def link_or_copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() or dst.is_symlink():
        dst.unlink()
    try:
        os.link(src.resolve(), dst)
    except OSError:
        shutil.copyfile(src, dst)


def assemble(
    out_dir: Path,
    media: Path,
    score: Path,
    audio: Path | None,
    *,
    theme: str,
    fps: int,
    scale: int,
    cuts: str,
    silent: bool,
) -> Path:
    rows = json.loads((HERE / "tracks.json").read_text())
    if sorted(r["key"] for r in rows) != list(range(1, 39)):
        raise ValueError("Expected 32 instruments and six returns")

    audio_src = (audio or (media / "audio/mix.mp3")).resolve()
    if not audio_src.is_file():
        raise FileNotFoundError(f"Audio master not found: {audio_src}")

    show = lighting(media, score, rows)
    duration = probe_duration(audio_src)

    out_dir.mkdir(parents=True, exist_ok=True)
    audio_rel = ""
    if not silent:
        audio_dst = out_dir / "audio" / audio_src.name
        link_or_copy(audio_src, audio_dst)
        audio_rel = f"audio/{audio_src.name}"

    def read(name: str) -> str:
        return (HERE / name).read_text()

    script = "\n".join(
        [
            read("altum.js"),
            read("motion.js"),
            read("miami.js"),
            read("tide.js"),
            KIT.joinpath("tube_morph.js").read_text(),
            read("reels.js"),
            read("signs.js"),
            read("cinema.js"),
        ]
    )
    data = {
        "presentation": show,
        "cinema": {
            "theme": theme,
            "fps": fps,
            "cuts": cuts,
            "duration": round(duration, 6),
            "audioSrc": audio_rel,
        },
    }
    safe_json = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
    page_html = (
        read("cinema.html.in")
        .replace("__RENDER_SCALE__", str(scale))
        .replace("/* CINEMA_STYLE */", read("cinema.css"))
        .replace("<!-- WORDMARK -->", read("altum-sign.svg.in"))
        .replace("<!-- CINEMA_DATA -->", safe_json)
        .replace("/* CINEMA_SCRIPT */", script)
    )
    out_html = out_dir / "cinema.html"
    out_html.write_text(page_html)
    return out_html


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--media",
        type=Path,
        default=DEFAULT_MEDIA,
        help="Folder containing audio/mix.mp3 and audio/stems/ (default: tmp/altum/neon-web)",
    )
    parser.add_argument(
        "--audio",
        type=Path,
        help="Optional custom audio file (WAV/FLAC/MP3) to use instead of <media>/audio/mix.mp3",
    )
    parser.add_argument(
        "--score",
        type=Path,
        default=DEFAULT_SCORE,
        help="MIDI score folder (default: music/altum/source/score)",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=DEFAULT_OUT,
        help="Output folder for cinema.html and linked audio (default: local/releases/altum)",
    )
    parser.add_argument("--theme", choices=("miami", "altum"), default="miami")
    parser.add_argument("--fps", type=int, default=60)
    parser.add_argument("--scale", type=int, choices=(1, 2), default=1)
    parser.add_argument("--cuts", choices=("on", "decks", "pads"), default="on")
    parser.add_argument(
        "--silent",
        action="store_true",
        help="Leave TIMELINE.audio empty so render.mjs renders video only for custom ffmpeg muxing",
    )
    args = parser.parse_args()
    out_html = assemble(
        args.out,
        args.media,
        args.score,
        args.audio,
        theme=args.theme,
        fps=args.fps,
        scale=args.scale,
        cuts=args.cuts,
        silent=args.silent,
    )
    print(out_html.resolve())


if __name__ == "__main__":
    main()
