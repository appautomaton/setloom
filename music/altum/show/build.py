# SPDX-License-Identifier: AGPL-3.0-only
"""Assemble ALTUM from the public release assets or a fresh performance."""

from __future__ import annotations

import argparse
import base64
import html
import json
import os
import shutil
import struct
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from importlib.resources import files
from pathlib import Path

from lighting import lighting

from setloom.audition import AudioOption, Session, build_page

HERE = Path(__file__).resolve().parent
RELEASE = "https://altum.setloom.pages.dev/"
DEFAULT_OUT = HERE.parents[2] / "tmp/altum"
CARD = "altum-social.png"
KIT = files("setloom.audition")


def supply(root: Path, relative: str, media: Path | None, card: Path | None) -> None:
    """Collect only the selected performance assets into a fresh staging directory."""
    if Path(relative).is_absolute() or ".." in Path(relative).parts:
        raise ValueError(f"Unsafe media path: {relative}")
    out = root / relative
    out.parent.mkdir(parents=True, exist_ok=True)
    if relative == CARD and card is not None:
        source = card
    elif media is not None:
        source = media / relative
    else:
        subprocess.run(
            [
                "curl",
                "--fail",
                "--silent",
                "--show-error",
                "--retry",
                "2",
                "--max-time",
                "90",
                "--output",
                str(out),
                RELEASE + relative,
            ],
            check=True,
        )
        return
    if not source.is_file():
        raise FileNotFoundError(source)
    try:
        os.link(source.resolve(), out)
    except OSError:
        shutil.copyfile(source, out)


def index_mp3(path: Path) -> list[int | float]:
    """Locate the first audio packet after the VBR header and its encoder delay."""
    probe = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "a:0",
                "-read_intervals",
                "%+#1",
                "-show_entries",
                "packet=pos:stream=start_time,codec_name,sample_rate,channels",
                "-of",
                "json",
                str(path),
            ],
            timeout=20,
        )
    )
    channel = probe["streams"][0]
    if (channel["codec_name"], channel["sample_rate"], channel["channels"]) != ("mp3", "48000", 2):
        raise ValueError(f"Expected a stereo 48 kHz MP3: {path.name}")
    return [int(probe["packets"][0]["pos"]), float(channel["start_time"])]


def assemble(root: Path, media: Path | None, card: Path | None, score: Path, web: bool) -> None:
    rows = json.loads((HERE / "tracks.json").read_text())
    if sorted(r["key"] for r in rows) != list(range(1, 39)):
        raise ValueError("Expected 32 instruments and six returns")
    channels = [AudioOption("mix", "ALTUM", "audio/mix.mp3")]
    channels.extend(AudioOption(r["id"], r["name"], r["path"]) for r in rows)
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [
            pool.submit(supply, root, path, media, card)
            for path in [CARD, *(c.path for c in channels)]
        ]
        for job in jobs:
            job.result()
    with (root / CARD).open("rb") as image:
        if image.read(8) != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", image.read(16)[8:]) != (
            1200,
            630,
        ):
            raise ValueError("Expected the 1200 × 630 social PNG")
    show = lighting(root, score, rows)
    show["tracks"] = [{k: v for k, v in r.items() if k != "path"} for r in rows]
    show["indices"] = {c.id: index_mp3(root / c.path) for c in channels}
    show["artwork"] = CARD

    def read(name: str) -> str:
        return (HERE / name).read_text()

    script = "\n".join(
        [
            KIT.joinpath("indexed_mp3.js").read_text(),
            read("altum.js"),
            read("motion.js"),
            read("miami.js"),
            read("tide.js"),
            KIT.joinpath("tube_morph.js").read_text(),
            read("reels.js"),
            read("signs.js"),
            read("tracks.js"),
            read("brand.js"),
            read("app.js"),
        ]
    )
    template = read("index.html.in").replace("<!-- WORDMARK -->", read("altum-sign.svg.in"))
    page = build_page(
        root,
        Session("ALTUM", tuple(channels), "mix"),
        template=template,
        styles="\n".join(map(read, ("style.css", "tracks.css", "glass.css"))),
        script=script,
        presentation=show,
    )
    markup = page.read_text().replace('controls preload="metadata"', 'controls preload="none"', 1)
    if web:
        page.write_text(markup)
        return

    # A local file cannot fetch other files. Embed the original compressed bytes
    # as inert blocks and decode only the selected track. Keep the native fallback.
    before, after = markup.split('<div id="fallback">', 1)
    with page.open("w") as out:
        out.write(before)
        for c in channels:
            out.write(
                f'<script id="file-{html.escape(c.id, quote=True)}" type="application/octet-stream">'
            )
            out.write(base64.b64encode((root / c.path).read_bytes()).decode("ascii"))
            out.write("</script>")
        out.write('<div id="fallback">' + after)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument(
        "--from-release", action="store_true", help="Fetch the published MP3s and card (117 MB)"
    )
    inputs.add_argument(
        "--media", type=Path, help="Existing folder with audio/mix.mp3 and audio/stems/"
    )
    parser.add_argument("--card", type=Path, help="Local 1200 × 630 share PNG")
    parser.add_argument("--score", type=Path, default=HERE.parent / "source/score")
    parser.add_argument("--web", action="store_true", help="Load audio on demand over HTTP")
    parser.add_argument("--out", type=Path, help="New output directory")
    args = parser.parse_args()
    out = args.out or DEFAULT_OUT / ("neon-web" if args.web else "neon")
    if out.exists() or out.is_symlink():
        parser.error(f"Choose a new output directory. Already present: {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as work:
        root = Path(work) / "show"
        root.mkdir()
        assemble(root, args.media, args.card, args.score, args.web)
        root.rename(out)
    print((out / "index.html").resolve())


if __name__ == "__main__":
    main()
