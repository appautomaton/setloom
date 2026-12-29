# SPDX-License-Identifier: AGPL-3.0-only
"""Offline page assembly with indexed local MP3 playback."""

from __future__ import annotations

import base64
import html
import json
import re
import math
import subprocess
from dataclasses import dataclass
from html.parser import HTMLParser
from importlib.resources import files
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

from setloom.audio import replacing

from .seek import local_seek_path

CONTROLLER_VERSION = 2
_PAYLOAD = re.compile(
    r'<script id="setloom-audition-data" type="application/json">(.*?)</script>', re.S
)
_TRANSPORT = re.compile(r"^  class Transport \{.*?^  \}", re.M | re.S)


@dataclass(frozen=True)
class AudioOption:
    """One prepared listening view, positioned in session seconds.

    ``offset`` is the session time at the start of the file. ``gain`` is a
    playback attenuation, not a loudness target; use 1 for baked preview gain.
    A view may be a mix, solo, excerpt, or diagnostic combination.
    ``indexed_mp3`` explicitly embeds compressed audio for MediaSource instead
    of using the default local companion.
    """

    id: str
    label: str
    path: str
    offset: float = 0
    gain: float = 1
    indexed_mp3: bool = False


@dataclass(frozen=True)
class Session:
    """An explicit set of available choices; no assumed version/part matrix."""

    title: str
    options: tuple[AudioOption, ...]
    default: str


def local_file(root: Path, relative: str) -> Path:
    """Resolve a relative asset path confined to ``root`` and verify it exists."""
    root_resolved = root.resolve()
    path = Path(relative)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError(f"Asset must be a child of the audition root: {relative}")
    resolved = (root_resolved / path).resolve()
    if not resolved.is_relative_to(root_resolved) or not resolved.is_file():
        raise ValueError(f"Missing or out-of-root asset: {relative}")
    return resolved


def probe_duration(path: Path) -> float:
    """Return the validated audio stream duration in seconds via ``ffprobe``."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=codec_type:format=duration",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=15,
    )
    info = json.loads(result.stdout)
    if not info.get("streams"):
        raise ValueError(f"No audio stream: {path.name}")
    duration = float(info["format"]["duration"])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError(f"Invalid audio duration: {path.name}")
    return duration


def _mp3_start(path: Path) -> tuple[int, float]:
    """Locate the first playable MPEG frame and the delay to discard before time zero."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-read_intervals",
            "%+#1",
            "-show_entries",
            "packet=pos:stream=codec_name,start_time",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=15,
    )
    info = json.loads(result.stdout)
    try:
        stream = info["streams"][0]
        position = int(info["packets"][0]["pos"])
        delay = float(stream.get("start_time", 0))
    except (KeyError, IndexError, TypeError, ValueError) as error:
        raise ValueError(f"Missing MP3 frame timing: {path.name}") from error
    if (
        path.suffix.lower() != ".mp3"
        or stream.get("codec_name") != "mp3"
        or not 0 <= position < path.stat().st_size
        or not math.isfinite(delay)
        or delay < 0
    ):
        raise ValueError(f"Invalid indexed MP3: {path.name}")
    return position, delay


class LocalPage(HTMLParser):
    """Check assembled references without executing the track's JavaScript."""

    def __init__(self, root: Path):
        super().__init__()
        self.root = root

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "base":
            raise ValueError("Audition resources must resolve from the page's root")
        if tag == "script" and ("src" in attrs or attrs.get("type") == "module"):
            raise ValueError("Audition scripts must be inline classic JavaScript")
        for name in ("src", "href"):
            value = attrs.get(name)
            if not value or value.startswith(("#", "data:")):
                continue
            url = urlsplit(value)
            if url.scheme or url.netloc:
                if tag == "a" and url.scheme in ("http", "https"):
                    continue  # Optional research links are not runtime dependencies.
                raise ValueError(f"External page dependency: {value}")
            local_file(self.root, unquote(url.path))


def read_payload(page: str | Path) -> dict:
    """Return the session and presentation data that an assembled page carries."""
    match = _PAYLOAD.search(Path(page).read_text(encoding="utf-8"))
    if match is None:
        raise ValueError("missing #setloom-audition-data JSON payload")
    return json.loads(match.group(1))


def _page_data(root: Path, payload: dict) -> str:
    """Keep the original URLs for exports, HTTP and native playback fallback."""
    paths = {}
    for option in payload["session"]["options"]:
        relative = unquote(option["path"])
        if not relative.lower().endswith(".mp3") or option["id"] in payload.get("mp3Indices", {}):
            continue
        source = local_file(root, relative)
        if source not in paths:
            paths[source] = local_seek_path(root, source)
        option["seekPath"] = paths[source]
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    return data.replace("<", "\\u003c")


def _write_page(target: Path, content: str) -> None:
    checker = LocalPage(target.parent)
    checker.feed(content)
    checker.close()
    previous = target.read_text(encoding="utf-8") if target.is_file() else ""
    if previous == content:
        return
    with replacing(target) as pending:
        pending.write_text(content, encoding="utf-8")
        pending.chmod(target.stat().st_mode & 0o777 if target.is_file() else 0o644)
    # Retire only companions explicitly owned by the replaced page. Otherwise
    # an old clone would keep the previous MP3's blocks alive after each render.
    cache = target.parent / ".setloom-seek"
    if not cache.is_dir() or cache.is_symlink() or not previous:
        return
    if any(p != target for p in target.parent.glob("*.html")):
        return
    old = _PAYLOAD.search(previous)
    if old:
        for relative in set(re.findall(r'"seekPath":"(\.setloom-seek/[0-9a-f]{40}\.m4a)"', old[1])):
            path = target.parent / relative
            if relative not in content and path.is_file() and not path.is_symlink():
                path.unlink(missing_ok=True)


def refresh_seek(target: Path) -> bool:
    """Upgrade only the shared transport and MP3 paths of an assembled v2 page."""
    page = target / "index.html" if target.is_dir() else target
    if page.is_symlink():
        raise ValueError(f"Refusing to replace a linked page: {page}")
    text = page.read_text(encoding="utf-8")
    match = _PAYLOAD.search(text)
    if not match or _PAYLOAD.search(text, match.end()):
        raise ValueError("Expected one Setloom audition payload")
    payload = json.loads(match[1])
    if payload.get("controller_version") != CONTROLLER_VERSION:
        raise ValueError("Incompatible audition controller")
    if not any(o["path"].lower().endswith(".mp3") for o in payload["session"]["options"]):
        return False
    controller = files("setloom.audition").joinpath("transport.js").read_text()
    (transport,) = _TRANSPORT.findall(controller)
    tail, count = _TRANSPORT.subn(lambda _: transport, text[match.end(1) :])
    if count != 1 or "globalThis.SetloomAudition = (() => {" not in tail:
        raise ValueError("Unrecognized shared audition transport")
    updated = text[: match.start(1)] + _page_data(page.parent, payload) + tail
    if updated == text:
        return False
    _write_page(page, updated)
    return True


def build_page(
    root: Path,
    session: Session,
    *,
    template: str | None = None,
    styles: str = "",
    script: str = "",
    presentation: dict | None = None,
    exports: tuple[str, ...] = (),
) -> Path:
    """Write and return ``root/index.html``, the listener's entry point.

    Custom templates use AUDITION_STYLE, AUDITION_AUDIO, and AUDITION_PLAYER
    comment slots; keep track-owned template files as ``audition/index.html.in``.
    They are authoring inputs, not assembled listening pages. The generated entry
    contains inline code/data and child media paths.
    ``presentation`` is opaque track-owned display data. Small
    MIDI/JSON exports are embedded for reliable downloads from file URLs.
    Required files are checked before replacing the existing page.
    """
    root = Path(root).resolve()
    if not root.is_dir():
        raise ValueError(f"Audition root is not a directory: {root}")
    if not session.title.strip() or not session.options:
        raise ValueError("An audition needs a title and at least one option")
    options = []
    indices: dict[str, tuple[int, float]] = {}
    file_blocks: list[str] = []
    durations: dict[Path, float] = {}
    ids = set()
    for option in session.options:
        if not option.id or option.id in ids or not option.label.strip():
            raise ValueError(f"Empty or repeated option ID/label: {option.id}")
        ids.add(option.id)
        if not math.isfinite(option.offset) or option.offset < 0:
            raise ValueError(f"Invalid session offset: {option.id}")
        if not math.isfinite(option.gain) or not 0 < option.gain <= 1:
            raise ValueError(f"Playback gain must be in (0, 1]: {option.id}")
        path = local_file(root, option.path)
        if path not in durations:
            durations[path] = probe_duration(path)
        if not isinstance(option.indexed_mp3, bool):
            raise ValueError(f"indexed_mp3 must be a boolean: {option.id}")
        if option.indexed_mp3:
            indices[option.id] = _mp3_start(path)
            # file:// cannot fetch a sibling MP3 into MediaSource. Only embed
            # the explicitly selected previews, never the whole stem library.
            file_blocks.append(
                f'<script type="application/octet-stream" id="file-{html.escape(option.id)}">'
                + base64.b64encode(path.read_bytes()).decode("ascii")
                + "</script>"
            )
        options.append(
            dict(
                id=option.id,
                label=option.label,
                path=quote(option.path, safe="/"),
                offset=option.offset,
                gain=option.gain,
                duration=durations[path],
            )
        )
    if session.default not in ids:
        raise ValueError(f"Default option is unavailable: {session.default}")
    download_data = {}
    for relative in dict.fromkeys(exports):
        path = local_file(root, relative)
        if path.suffix not in (".mid", ".json"):
            raise ValueError(f"Only MIDI and JSON are embedded exports: {relative}")
        download_data[relative] = dict(
            mime="audio/midi" if path.suffix == ".mid" else "application/json",
            base64=base64.b64encode(path.read_bytes()).decode("ascii"),
        )
    payload = dict(
        controller_version=CONTROLLER_VERSION,
        session=dict(title=session.title, options=options, default=session.default),
        presentation=presentation or {},
        exports=download_data,
    )
    if indices:
        payload["mp3Indices"] = indices
    data = _page_data(root, payload)
    package = files("setloom.audition")
    if template is None:
        template = package.joinpath("default.html").read_text()
        styles = package.joinpath("default.css").read_text() + "\n" + styles
        script = package.joinpath("default.js").read_text() + "\n" + script
    controller = package.joinpath("transport.js").read_text()
    if indices:
        controller += "\n" + package.joinpath("indexed_mp3.js").read_text()
    if "</script" in (controller + script).lower() or "</style" in styles.lower():
        raise ValueError("Inline code must not contain a closing script/style tag")
    default = next(option for option in options if option["id"] == session.default)
    audio = (
        '<audio id="audition-audio" controls preload="metadata" '
        f'src="{html.escape(default["path"], quote=True)}"></audio>'
    )
    replacements = {
        "<!-- AUDITION_STYLE -->": f"<style>\n{styles}\n</style>",
        "<!-- AUDITION_AUDIO -->": audio,
        "<!-- AUDITION_PLAYER -->": (
            "".join(file_blocks)
            + '<script id="setloom-audition-data" type="application/json">'
            + data
            + "</script>\n<script>\n"
            + controller
            + "\n</script>\n<script>\n"
            + script
            + "\n</script>"
        ),
    }
    template = template.replace("{{TITLE}}", html.escape(session.title))
    for marker, replacement in replacements.items():
        if template.count(marker) != 1:
            raise ValueError(f"Template needs exactly one {marker}")
        template = template.replace(marker, replacement)
    target = root / "index.html"
    _write_page(target, template)
    return target
