#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Build offline (`tmp/eurydice/stage/`) and Cloudflare Pages (`tmp/eurydice/stage-web/`) VJ bundles for EURYDICE."""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any

PUBLIC_URL = "https://eurydice.setloom.pages.dev/"
SOCIAL_CARD_NAME = "eurydice-social.png"
SOCIAL_DESCRIPTION = (
    "EURYDICE by appautomaton · Continuous blown-glass light performance and 46-track studio audition (F minor · 125 BPM · 5:30)."
)
SOCIAL_ALT = (
    "EURYDICE by appautomaton — illuminated blown-glass wordmark and upturned profile sculpture on obsidian."
)
SETLOOM_CDN_JS = "https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.1.0/dist/browser/setloom.js"
PLACEHOLDERS = (
    "<!--SHARE_CARD-->",
    "<!--EURYDICE_CSS-->",
    "<!--AUDITION_DATA-->",
    "<!--SETLOOM_SCRIPT-->",
    "<!--EURYDICE_SCRIPTS-->",
)
STAGE_JS_ORDER = ("eurydice-scenes.js", "gl-stage.js", "svg-stage.js", "eurydice-stage.js")
DISALLOWED_AUDIO_SUFFIXES = {".wav", ".wv", ".flac", ".aif", ".aiff", ".caf", ".alac"}


def _repo_root(vj_stage_dir: Path) -> Path:
    for parent in vj_stage_dir.resolve().parents:
        if (parent / "pyproject.toml").is_file() and (parent / "packages/setloom/dist/browser").is_dir():
            return parent
    raise RuntimeError(f"Could not locate Setloom repository root from {vj_stage_dir}")


def _escape_inline_script(text: str) -> str:
    return re.sub(r"</(?=(script)\b)", lambda _: "<\\/", text, flags=re.IGNORECASE)


def _escape_inline_style(text: str) -> str:
    return re.sub(r"</(?=(style)\b)", lambda _: "<\\/", text, flags=re.IGNORECASE)


def _read_required(path: Path) -> str:
    if not path.is_file():
        raise FileNotFoundError(f"Missing required build input: {path}")
    return path.read_text(encoding="utf-8")


def _link_or_copy(src: Path, dst: Path) -> None:
    if not src.is_file():
        raise FileNotFoundError(f"Missing required asset: {src}")
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() or dst.is_symlink():
        try:
            s_stat = src.stat()
            d_stat = dst.stat()
            if s_stat.st_dev == d_stat.st_dev and s_stat.st_ino == d_stat.st_ino:
                return
        except OSError:
            pass
        dst.unlink()
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def _sync_assets(eurydice_dir: Path, out_dir: Path, cues: dict[str, Any]) -> int:
    """Hardlink mix.mp3, all 46 stems/*.mp3, and artwork PNGs into out_dir."""
    if out_dir.resolve() == eurydice_dir.resolve():
        raise RuntimeError(f"Refusing to write stage bundle directly into {eurydice_dir}")

    audio_src = eurydice_dir / "audio"
    artwork_src = eurydice_dir / "artwork"
    audio_dst = out_dir / "audio"
    stems_dst = audio_dst / "stems"
    artwork_dst = out_dir / "artwork"

    expected_audio_rel: set[Path] = {Path("mix.mp3")}
    _link_or_copy(audio_src / "mix.mp3", audio_dst / "mix.mp3")

    parts = cues.get("parts", [])
    if len(parts) != 46:
        raise ValueError(f"Expected 46 parts in cues-data.json, found {len(parts)}")

    for part in parts:
        rel = Path(part["path"])
        if rel.is_absolute() or ".." in rel.parts:
            raise ValueError(f"Invalid stem path: {rel}")
        src_file = eurydice_dir / rel
        if src_file.suffix.lower() != ".mp3":
            raise ValueError(f"Only MP3 stems may enter stage bundles, got: {src_file}")
        dst_file = out_dir / rel
        _link_or_copy(src_file, dst_file)
        expected_audio_rel.add(rel.relative_to("audio"))

    # Ensure every .mp3 in audio/stems/ is synced cleanly and zero lossless audio lingers.
    for stem_file in sorted((audio_src / "stems").iterdir()):
        if stem_file.suffix.lower() != ".mp3":
            continue
        rel = Path("stems") / stem_file.name
        if rel not in expected_audio_rel:
            _link_or_copy(stem_file, stems_dst / stem_file.name)
            expected_audio_rel.add(rel)

    for existing in list(audio_dst.rglob("*")) if audio_dst.exists() else []:
        if not existing.is_file():
            continue
        rel = existing.relative_to(audio_dst)
        if existing.suffix.lower() in DISALLOWED_AUDIO_SUFFIXES or rel not in expected_audio_rel:
            existing.unlink()

    artwork_names = ("cover-512.png", "eurydice-cover.png")
    for name in artwork_names:
        _link_or_copy(artwork_src / name, artwork_dst / name)

    for existing in list(artwork_dst.iterdir()) if artwork_dst.exists() else []:
        if existing.is_file() and existing.name not in artwork_names:
            existing.unlink()

    return len(expected_audio_rel)


def _build_payload(cues: dict[str, Any]) -> dict[str, Any]:
    duration = float(cues["duration"])
    title = cues.get("title", "EURYDICE")
    artist = cues.get("artist", "appautomaton")

    options: list[dict[str, Any]] = [
        {
            "id": "play:full",
            "label": "Full mix",
            "path": "audio/mix.mp3",
            "duration": duration,
            "offset": 0,
            "gain": 1,
        }
    ]
    for part in cues["parts"]:
        options.append(
            {
                "id": part["id"],
                "label": f"{int(part['num']):02d} · {part['name']}",
                "path": part["path"],
                "duration": duration,
                "offset": 0,
                "gain": 1,
                "group": part["group"],
            }
        )

    payload: dict[str, Any] = {
        "session": {
            "title": title,
            "default": "play:full",
            "options": options,
        },
        "presentation": {
            "title": title,
            "artist": artist,
            "artwork": SOCIAL_CARD_NAME,
            "iconArtwork": "artwork/cover-512.png",
            "fullArtwork": "artwork/eurydice-cover.png",
        },
    }
    for key in (
        "key",
        "bpm",
        "bars",
        "duration",
        "fps",
        "frames",
        "parts",
        "passages",
        "milestones",
        "indices",
        "waveforms",
        "envelopes",
        "curves",
    ):
        if key in cues:
            payload[key] = cues[key]
    return payload


def _share_card_tags(title: str, artist: str, social_png: Path) -> str:
    header = social_png.read_bytes()[:24]
    if header[:8] != b"\x89PNG\r\n\x1a\n" or header[16:24] != b"\x00\x00\x04\xb0\x00\x00\x02\x76":
        raise ValueError(f"Expected a 1200 × 630 PNG social card at {social_png}")
    img_url = PUBLIC_URL + SOCIAL_CARD_NAME
    tags = [
        ("name", "description", SOCIAL_DESCRIPTION),
        ("property", "og:site_name", "Setloom"),
        ("property", "og:type", "music.song"),
        ("property", "og:url", PUBLIC_URL),
        ("property", "og:title", f"{title} — {artist}"),
        ("property", "og:description", SOCIAL_DESCRIPTION),
        ("property", "og:image", img_url),
        ("property", "og:image:type", "image/png"),
        ("property", "og:image:width", "1200"),
        ("property", "og:image:height", "630"),
        ("property", "og:image:alt", SOCIAL_ALT),
        ("name", "twitter:card", "summary_large_image"),
        ("name", "twitter:title", f"{title} — {artist}"),
        ("name", "twitter:description", SOCIAL_DESCRIPTION),
        ("name", "twitter:image", img_url),
        ("name", "twitter:image:alt", SOCIAL_ALT),
    ]
    return "\n".join(
        f'  <meta {attr}="{key}" content="{html_lib.escape(val, quote=True)}">'
        for attr, key, val in tags
    )


def _render_html(
    *,
    mode: str,
    template: str,
    share_tags: str,
    eurydice_css: str,
    audition_json: str,
    stage_scripts: list[tuple[str, str]],
    setloom_dist: Path,
) -> str:
    for token in PLACEHOLDERS:
        if token not in template:
            raise ValueError(f"Template index.html.in missing placeholder {token}")

    if mode == "offline":
        setloom_js = _escape_inline_script(_read_required(setloom_dist / "setloom.js"))
        setloom_script = f'  <script data-source="setloom.js">\n{setloom_js}\n  </script>'
    elif mode == "web":
        setloom_script = f'  <script src="{SETLOOM_CDN_JS}"></script>'
    else:
        raise ValueError(f"Unknown build mode: {mode}")

    eurydice_css_block = f'  <style data-source="eurydice-stage.css">\n{_escape_inline_style(eurydice_css)}\n  </style>'
    audition_block = f'  <script id="setloom-audition-data" type="application/json">{audition_json}</script>'
    stage_script_blocks = "\n".join(
        f'  <script data-source="{name}">\n{_escape_inline_script(src)}\n  </script>'
        for name, src in stage_scripts
    )

    html = (
        template.replace("<!--SHARE_CARD-->", share_tags)
        .replace("<!--EURYDICE_CSS-->", eurydice_css_block)
        .replace("<!--AUDITION_DATA-->", audition_block)
        .replace("<!--SETLOOM_SCRIPT-->", setloom_script)
        .replace("<!--EURYDICE_SCRIPTS-->", stage_script_blocks)
    )

    for token in PLACEHOLDERS:
        if token in html:
            raise RuntimeError(f"Unreplaced template placeholder remaining in {mode} HTML: {token}")
    return html


def build_bundles(
    *,
    build_offline: bool,
    build_web: bool,
    media_dir: Path | None = None,
    cues_path: Path | None = None,
    social_png: Path | None = None,
    out_root: Path | None = None,
) -> None:
    vj_stage_dir = Path(__file__).resolve().parent
    repo_root = _repo_root(vj_stage_dir)
    eurydice_dir = (media_dir or vj_stage_dir.parent).resolve()
    output_base = (out_root or eurydice_dir).resolve()
    setloom_dist = repo_root / "packages/setloom/dist/browser"

    template = _read_required(vj_stage_dir / "index.html.in")
    eurydice_css = _read_required(vj_stage_dir / "eurydice-stage.css")
    cues_file = (cues_path or (vj_stage_dir / "cues-data.json")).resolve()
    cues = json.loads(_read_required(cues_file))
    stage_scripts = [(name, _read_required(vj_stage_dir / name)) for name in STAGE_JS_ORDER]

    payload = _build_payload(cues)
    audition_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    social_src = (
        social_png.resolve()
        if social_png
        else (
            vj_stage_dir / "artwork" / SOCIAL_CARD_NAME
            if (vj_stage_dir / "artwork" / SOCIAL_CARD_NAME).is_file()
            else eurydice_dir / "artwork" / SOCIAL_CARD_NAME
        )
    )
    if not social_src.is_file():
        raise FileNotFoundError(f"Missing social card PNG (run node social.mjs first): {social_src}")
    share_tags = _share_card_tags(cues.get("title", "EURYDICE"), cues.get("artist", "appautomaton"), social_src)

    targets: list[tuple[str, Path]] = []
    if build_offline:
        targets.append(("offline", output_base / "stage"))
    if build_web:
        targets.append(("web", output_base / "stage-web"))

    protected_index = (eurydice_dir / "index.html").resolve()
    allowed_root_files = {"index.html", SOCIAL_CARD_NAME}
    for mode, out_dir in targets:
        if out_dir.resolve() == eurydice_dir.resolve():
            raise RuntimeError(f"Refusing to touch {protected_index}")
        out_dir.mkdir(parents=True, exist_ok=True)
        # Keep only index.html, social card PNG, audio/ and artwork/ inside stage directories.
        for stray in list(out_dir.iterdir()):
            if stray.is_file() and stray.name not in allowed_root_files:
                stray.unlink()
        audio_count = _sync_assets(eurydice_dir, out_dir, cues)
        _link_or_copy(social_src, out_dir / SOCIAL_CARD_NAME)
        html = _render_html(
            mode=mode,
            template=template,
            share_tags=share_tags,
            eurydice_css=eurydice_css,
            audition_json=audition_json,
            stage_scripts=stage_scripts,
            setloom_dist=setloom_dist,
        )
        index_path = out_dir / "index.html"
        if index_path.resolve() == protected_index:
            raise RuntimeError(f"Refusing to overwrite protected {protected_index}")
        index_path.write_text(html, encoding="utf-8")
        size_kb = index_path.stat().st_size / 1024
        print(f"[{mode}] built {index_path} ({size_kb:.1f} KiB, {audio_count} MP3 assets, 3 artwork PNGs incl. social card)")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build EURYDICE offline (stage/) and web (stage-web/) bundles.")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--all", action="store_true", help="Build both offline stage/ and web stage-web/ (default)")
    group.add_argument("--offline-only", action="store_true", help="Build only offline file:// bundle")
    group.add_argument("--web-only", action="store_true", help="Build only Cloudflare Pages CDN bundle")
    parser.add_argument("--media-dir", type=Path, default=None, help="Directory holding rendered audio/ and artwork/")
    parser.add_argument("--cues", type=Path, default=None, help="Path to extracted cues-data.json")
    parser.add_argument("--social", type=Path, default=None, help="Path to 1200x630 eurydice-social.png")
    parser.add_argument("--out", type=Path, default=None, help="Output base directory (creates stage/ and stage-web/)")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    build_offline = not args.web_only
    build_web = not args.offline_only
    build_bundles(
        build_offline=build_offline,
        build_web=build_web,
        media_dir=args.media_dir,
        cues_path=args.cues,
        social_png=args.social,
        out_root=args.out,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
