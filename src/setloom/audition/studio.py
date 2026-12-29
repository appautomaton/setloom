# SPDX-License-Identifier: AGPL-3.0-only
"""Setloom Booth: the declarative Edition × Stem × Passage × MIDI compiler.

Compiles a concise track-owned studio specification (Python dataclasses or a
JSON/dict spec) into ``Session``, projected 3-band chromatograms, MIDI velocity
capsules, size-guarded Base64 exports, compatibility redirects, and the final
offline ``index.html``. Musical framing, loudness policy, and color tokens
remain strictly owned by each track.
"""

from __future__ import annotations

import base64
import hashlib
import html
import json
import os
import re
import time
from collections.abc import Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import numpy as np

from setloom.audio import cache_dir, replacing

from .media import sum_recordings
from .page import AudioOption, Session, build_page, local_file, probe_duration, read_payload
from .projections import (
    band_peaks,
    level_peaks,
    midi_lane_summary,
    midi_notes_projection,
    spectral_lane_summary,
)

MAX_INLINE_EXPORT_BYTES = 65_536
BAND_RATE = 150
PART_RATE = 75
LOSSLESS_AUDIO_SUFFIXES = frozenset({".flac", ".wav", ".aif", ".aiff", ".alac", ".caf"})

STUDIO_PRESETS: dict[str, dict[str, Any]] = {
    "obsidian-club": {
        "default_theme": "dark",
        "dark": {
            "paper": "#0b0c10",
            "well": "#12141b",
            "surface": "#101218",
            "surface-solid": "#101218",
            "ink": "#f4f5f8",
            "muted": "#8b909e",
            "line": "rgba(255, 255, 255, 0.08)",
            "accent": "#9fb8ff",
            "accent-ink": "#0b0f1d",
            "ed-a": "#e6e8ef",
            "ed-a-ink": "#0b0c10",
            "ed-b": "#9fb8ff",
            "ed-b-ink": "#0b0f1d",
            "glow": "rgba(159, 184, 255, 0.08)",
            "glow-alt": "rgba(230, 232, 239, 0.04)",
            "spec-low": "#d4a8ff",
            "spec-mid": "#9fb8ff",
            "spec-high": "#a2dff5",
            "wave-played": "#eef0f6",
            "wave-rest": "rgba(238, 240, 246, 0.22)",
            "loop-fill": "rgba(159, 184, 255, 0.13)",
            "roll-bg": "#0e1016",
            "roll-black-key": "rgba(255, 255, 255, 0.028)",
            "roll-grid": "rgba(255, 255, 255, 0.08)",
            "roll-bar": "rgba(255, 255, 255, 0.22)",
        },
        "light": {
            "paper": "#fafaf8",
            "well": "#f2f2ef",
            "surface": "#ffffff",
            "surface-solid": "#ffffff",
            "ink": "#15161a",
            "muted": "#676b75",
            "line": "rgba(21, 22, 26, 0.09)",
            "accent": "#4e65c2",
            "accent-ink": "#ffffff",
            "ed-a": "#1c1e26",
            "ed-a-ink": "#ffffff",
            "ed-b": "#4e65c2",
            "ed-b-ink": "#ffffff",
            "glow": "rgba(78, 101, 194, 0.06)",
            "glow-alt": "rgba(28, 30, 38, 0.03)",
            "spec-low": "#8d62b8",
            "spec-mid": "#4e65c2",
            "spec-high": "#4284a3",
            "wave-played": "#1c1e26",
            "wave-rest": "rgba(21, 22, 26, 0.16)",
            "loop-fill": "rgba(78, 101, 194, 0.10)",
            "roll-bg": "#f4f4f1",
            "roll-black-key": "rgba(21, 22, 26, 0.035)",
            "roll-grid": "rgba(21, 22, 26, 0.10)",
            "roll-bar": "rgba(21, 22, 26, 0.26)",
        },
    },
    "midnight-slate": {
        "default_theme": "dark",
        "dark": {
            "paper": "#0a0c12",
            "well": "#121520",
            "surface": "#10131d",
            "surface-solid": "#10131d",
            "ink": "#f4f4f8",
            "muted": "#8c90a1",
            "line": "rgba(255, 255, 255, 0.08)",
            "accent": "#c4b0ff",
            "accent-ink": "#100c1e",
            "ed-a": "#e6e8f0",
            "ed-a-ink": "#0a0c12",
            "ed-b": "#c4b0ff",
            "ed-b-ink": "#100c1e",
            "glow": "rgba(196, 176, 255, 0.08)",
            "glow-alt": "rgba(230, 232, 240, 0.04)",
            "spec-low": "#ebb0e8",
            "spec-mid": "#c4b0ff",
            "spec-high": "#9ec8ff",
            "wave-played": "#eef0f7",
            "wave-rest": "rgba(238, 240, 247, 0.22)",
            "loop-fill": "rgba(196, 176, 255, 0.13)",
            "roll-bg": "#0e111a",
            "roll-black-key": "rgba(255, 255, 255, 0.028)",
            "roll-grid": "rgba(255, 255, 255, 0.08)",
            "roll-bar": "rgba(255, 255, 255, 0.22)",
        },
        "light": {
            "paper": "#f9f9fc",
            "well": "#f0f0f6",
            "surface": "#ffffff",
            "surface-solid": "#ffffff",
            "ink": "#171820",
            "muted": "#676a78",
            "line": "rgba(23, 24, 32, 0.09)",
            "accent": "#6654b5",
            "accent-ink": "#ffffff",
            "ed-a": "#1b1d26",
            "ed-a-ink": "#ffffff",
            "ed-b": "#6654b5",
            "ed-b-ink": "#ffffff",
            "glow": "rgba(102, 84, 181, 0.06)",
            "glow-alt": "rgba(27, 29, 38, 0.03)",
            "spec-low": "#9d5c9a",
            "spec-mid": "#6654b5",
            "spec-high": "#4a76b5",
            "wave-played": "#1b1d26",
            "wave-rest": "rgba(23, 24, 32, 0.16)",
            "loop-fill": "rgba(102, 84, 181, 0.10)",
            "roll-bg": "#f3f3f8",
            "roll-black-key": "rgba(23, 24, 32, 0.035)",
            "roll-grid": "rgba(23, 24, 32, 0.10)",
            "roll-bar": "rgba(23, 24, 32, 0.26)",
        },
    },
    "warm-studio": {
        "default_theme": "dark",
        "dark": {
            "paper": "#0e0d0c",
            "well": "#171513",
            "surface": "#141311",
            "surface-solid": "#141311",
            "ink": "#f6f4f0",
            "muted": "#959089",
            "line": "rgba(255, 255, 255, 0.08)",
            "accent": "#f5b89d",
            "accent-ink": "#1c100a",
            "ed-a": "#ece8e1",
            "ed-a-ink": "#0e0d0c",
            "ed-b": "#f5b89d",
            "ed-b-ink": "#1c100a",
            "glow": "rgba(245, 184, 157, 0.08)",
            "glow-alt": "rgba(236, 232, 225, 0.04)",
            "spec-low": "#f5a6a6",
            "spec-mid": "#f5b89d",
            "spec-high": "#f0d4a8",
            "wave-played": "#f2efe9",
            "wave-rest": "rgba(242, 239, 233, 0.22)",
            "loop-fill": "rgba(245, 184, 157, 0.13)",
            "roll-bg": "#12100f",
            "roll-black-key": "rgba(255, 255, 255, 0.028)",
            "roll-grid": "rgba(255, 255, 255, 0.08)",
            "roll-bar": "rgba(255, 255, 255, 0.22)",
        },
        "light": {
            "paper": "#fbf9f6",
            "well": "#f3efe9",
            "surface": "#ffffff",
            "surface-solid": "#ffffff",
            "ink": "#1d1a18",
            "muted": "#6e6862",
            "line": "rgba(29, 26, 24, 0.09)",
            "accent": "#b05b42",
            "accent-ink": "#ffffff",
            "ed-a": "#211e1b",
            "ed-a-ink": "#ffffff",
            "ed-b": "#b05b42",
            "ed-b-ink": "#ffffff",
            "glow": "rgba(176, 91, 66, 0.06)",
            "glow-alt": "rgba(33, 30, 27, 0.03)",
            "spec-low": "#b05860",
            "spec-mid": "#b05b42",
            "spec-high": "#9c7444",
            "wave-played": "#211e1b",
            "wave-rest": "rgba(29, 26, 24, 0.16)",
            "loop-fill": "rgba(176, 91, 66, 0.10)",
            "roll-bg": "#f5f2ec",
            "roll-black-key": "rgba(29, 26, 24, 0.035)",
            "roll-grid": "rgba(29, 26, 24, 0.10)",
            "roll-bar": "rgba(29, 26, 24, 0.26)",
        },
    },
    "linen-acoustic": {
        "default_theme": "light",
        "light": {
            "paper": "#fbfaf8",
            "well": "#f3f1ed",
            "surface": "#ffffff",
            "surface-solid": "#ffffff",
            "ink": "#181716",
            "muted": "#6c6864",
            "line": "rgba(24, 23, 22, 0.09)",
            "accent": "#b55a73",
            "accent-ink": "#ffffff",
            "ed-a": "#1f1e1c",
            "ed-a-ink": "#ffffff",
            "ed-b": "#b55a73",
            "ed-b-ink": "#ffffff",
            "glow": "rgba(181, 90, 115, 0.06)",
            "glow-alt": "rgba(31, 30, 28, 0.03)",
            "spec-low": "#b55a73",
            "spec-mid": "#8567a6",
            "spec-high": "#5479a6",
            "wave-played": "#1f1e1c",
            "wave-rest": "rgba(24, 23, 22, 0.16)",
            "loop-fill": "rgba(181, 90, 115, 0.10)",
            "roll-bg": "#f5f3ef",
            "roll-black-key": "rgba(24, 23, 22, 0.035)",
            "roll-grid": "rgba(24, 23, 22, 0.10)",
            "roll-bar": "rgba(24, 23, 22, 0.26)",
        },
        "dark": {
            "paper": "#0d0c0e",
            "well": "#151317",
            "surface": "#131215",
            "surface-solid": "#131215",
            "ink": "#f6f4f5",
            "muted": "#928d94",
            "line": "rgba(255, 255, 255, 0.08)",
            "accent": "#f2a7bc",
            "accent-ink": "#1b0d12",
            "ed-a": "#ece9ec",
            "ed-a-ink": "#0d0c0e",
            "ed-b": "#f2a7bc",
            "ed-b-ink": "#1b0d12",
            "glow": "rgba(242, 167, 188, 0.08)",
            "glow-alt": "rgba(236, 233, 236, 0.04)",
            "spec-low": "#f2a7bc",
            "spec-mid": "#cbb4f2",
            "spec-high": "#a6ccf2",
            "wave-played": "#f2eff2",
            "wave-rest": "rgba(242, 239, 242, 0.22)",
            "loop-fill": "rgba(242, 167, 188, 0.13)",
            "roll-bg": "#111013",
            "roll-black-key": "rgba(255, 255, 255, 0.028)",
            "roll-grid": "rgba(255, 255, 255, 0.08)",
            "roll-bar": "rgba(255, 255, 255, 0.22)",
        },
    },
}


@dataclass(frozen=True)
class EditionSpec:
    """One full-mix version of the song. With two, the page compares them."""

    id: str
    label: str
    mix_path: str
    option_id: str | None = None
    option_label: str | None = None
    gain: float = 1.0
    offset: float = 0.0
    note: str | None = None
    color: str | None = None


@dataclass(frozen=True)
class PartSpec:
    """One stem/voice row across editions, optionally paired with MIDI."""

    id: str
    name: str
    role: str = ""
    kind: str = "tonal"
    color: str = "#d9a76a"
    stems: dict[str, str | None] = field(default_factory=dict)
    stem_gains: dict[str, float] = field(default_factory=dict)
    midi: str | None = None
    guide: str | None = None
    change: str | None = None
    unavailable_label: str = "Unavailable"
    group: str | None = None
    indexed_mp3: bool = False


@dataclass(frozen=True)
class GroupSpec:
    """Parts that belong together, and what they are compared with.

    Separation often gives one stem for what we play as several parts. Name that stem in ``stems``
    under the reference edition and list the parts that rebuild it. They are then compared as a
    whole: the stem against our parts playing together, which the builder mixes when ``stems`` has
    no recording for an edition and every part has one. A group without parts shows a stem that
    nobody has rebuilt yet. The id becomes part of a file name.
    """

    id: str
    name: str
    parts: tuple[str, ...] | list[str] = ()
    stems: dict[str, str | None] = field(default_factory=dict)
    stem_gains: dict[str, float] = field(default_factory=dict)
    role: str = ""


@dataclass(frozen=True)
class PassageSpec:
    """One named time span on the shared session timeline."""

    id: str
    name: str
    start: float
    end: float
    focus: str = ""
    part: str | None = None
    section: str | None = None


def write_redirect_page(target: Path, *, href: str = "../index.html", title: str = "Setloom Booth") -> Path:
    """Write a clean local HTML redirect preserving legacy nested entry paths."""
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    esc_href = html.escape(href, quote=True)
    esc_title = html.escape(title)
    doc = (
        f'<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'
        f'<meta http-equiv="refresh" content="0;url={esc_href}">'
        f"<title>{esc_title}</title></head>"
        f'<body><p><a href="{esc_href}">Open {esc_title}</a>.</p></body></html>\n'
    )
    if target.is_file():
        try:
            if target.read_text(encoding="utf-8") == doc:
                return target
        except OSError:
            pass
    target.write_text(doc, encoding="utf-8")
    return target


def _hex_is_dark(value: str) -> bool | None:
    s = value.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) >= 6:
        try:
            r, g, b = int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
        except ValueError:
            return None
        lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0
        return lum < 0.45
    return None


def _css_block(selector: str, mapping: Mapping[str, str]) -> str:
    if not mapping:
        return ""
    lines = [f"{selector} {{"]
    for key, val in mapping.items():
        prop = key if key.startswith("--") else f"--audition-{key}"
        lines.append(f"  {prop}: {val};")
    lines.append("}")
    return "\n".join(lines)


def _format_theme_css(
    tokens: Mapping[str, Any] | str,
    *,
    preset: str | None = None,
    default_theme: str | None = None,
) -> tuple[str, str]:
    """Assemble dual-polarity CSS custom properties and return ``(css_text, resolved_default_theme)``."""
    if preset is not None and preset not in STUDIO_PRESETS:
        raise ValueError(f"Unknown studio preset {preset!r}; choose from {sorted(STUDIO_PRESETS)}")

    raw_css = tokens if isinstance(tokens, str) else ""
    token_dict: Mapping[str, Any] = tokens if isinstance(tokens, Mapping) else {}
    dark_sub = token_dict.get("dark") if isinstance(token_dict.get("dark"), Mapping) else None
    light_sub = token_dict.get("light") if isinstance(token_dict.get("light"), Mapping) else None

    inferred_theme: str | None = default_theme
    if inferred_theme is None and isinstance(token_dict.get("default_theme"), str):
        inferred_theme = str(token_dict["default_theme"])
    if inferred_theme is None:
        paper_val = token_dict.get("paper") or token_dict.get("--audition-paper")
        if isinstance(paper_val, str) and paper_val:
            is_dark = _hex_is_dark(paper_val)
            if is_dark is not None:
                inferred_theme = "dark" if is_dark else "light"
    base_preset = STUDIO_PRESETS[preset] if preset else STUDIO_PRESETS[
        "obsidian-club" if inferred_theme == "dark" else "linen-acoustic"
    ]
    resolved_theme = inferred_theme or base_preset["default_theme"]
    if resolved_theme not in ("dark", "light"):
        raise ValueError(f"default_theme must be 'dark' or 'light', got {resolved_theme!r}")

    dark_vars = dict(base_preset["dark"])
    light_vars = dict(base_preset["light"])
    if token_dict:
        target = dark_vars if resolved_theme == "dark" else light_vars
        for key, val in token_dict.items():
            if key in ("dark", "light", "default_theme") or isinstance(val, Mapping):
                continue
            clean_key = str(key).removeprefix("--audition-")
            target[clean_key] = str(val)
        if dark_sub is not None:
            for key, val in dark_sub.items():
                dark_vars[str(key).removeprefix("--audition-")] = str(val)
        if light_sub is not None:
            for key, val in light_sub.items():
                light_vars[str(key).removeprefix("--audition-")] = str(val)

    blocks = [
        _css_block(":root", dark_vars if resolved_theme == "dark" else light_vars),
        _css_block(':root[data-theme="dark"]', dark_vars),
        _css_block(':root[data-theme="light"]', light_vars),
    ]
    if raw_css.strip():
        blocks.append(raw_css.strip())
    return "\n".join(b for b in blocks if b), resolved_theme


def _normalize_kind(kind: str) -> str:
    clean = str(kind or "tonal").strip().lower()
    if clean in ("drums", "percussion"):
        return "drum"
    return clean


def _normalize_lyrics(lyrics: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Normalize phrase/word-timed lyric cues into compact JSON tuples for ``default.js``."""
    out: list[dict[str, Any]] = []
    for row in lyrics:
        start = float(row.get("a", row.get("start", 0.0)))
        end = float(row.get("z", row.get("end", start)))
        raw_words = row.get("words")
        words: list[list[Any]] = []
        if row.get("take") == "chop" and not raw_words:
            words = [[round(start, 3), "Vocal chop"]]
        elif isinstance(raw_words, Sequence) and not isinstance(raw_words, (str, bytes)):
            for w in raw_words:
                if isinstance(w, Mapping):
                    ws = float(w.get("start", start))
                    wt = str(w.get("word", w.get("text", ""))).strip()
                    if wt:
                        words.append([round(ws, 3), wt])
                elif isinstance(w, Sequence) and len(w) >= 2:
                    words.append([round(float(w[0]), 3), str(w[1])])
        if not words:
            txt = str(row.get("text", "")).strip()
            if txt:
                words = [[round(start, 3), txt]]
        if not words:
            continue
        is_echo = bool(row.get("echo", row.get("role") == "echo"))
        out.append(
            {
                "a": round(start, 3),
                "z": round(max(end, start + 0.05), 3),
                "words": words,
                **({"echo": True} if is_echo else {}),
            }
        )
    out.sort(key=lambda item: (item["a"], item["z"]))
    return out


def _part_numbers(page: Path, ids: Sequence[str]) -> dict[str, int]:
    """Number the parts from 1, and keep the numbers that earlier builds of the page gave out.

    A listener says "number 12" in one round and again in the next, so a new part takes the next
    free number wherever it stands, and the number of a part that has left is not given away.
    """
    known: dict[str, int] = {}
    if page.is_file():
        try:
            before = read_payload(page)["presentation"].get("partNumbers") or {}
            known = {str(part_id): int(number) for part_id, number in before.items()}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            known = {}
    free = max(known.values(), default=0) + 1
    for part_id in ids:
        if part_id not in known:
            known[part_id] = free
            free += 1
    return known


def build_studio_page(
    root: Path | str,
    *,
    title: str,
    editions: tuple[EditionSpec, ...] | list[EditionSpec],
    parts: tuple[PartSpec, ...] | list[PartSpec] = (),
    passages: tuple[PassageSpec, ...] | list[PassageSpec] = (),
    groups: tuple[GroupSpec, ...] | list[GroupSpec] = (),
    default_edition: str | None = None,
    bpm: float | None = None,
    grid_origin_s: float = 0.0,
    midi_offset_s: float = 0.0,
    duration_s: float | None = None,
    eyebrow: str = "",
    subtitle: str = "",
    meta: tuple[str, ...] | list[str] = (),
    verdict: str = "",
    question: str = "",
    footnote: str = "",
    tokens: dict[str, str] | str = "",
    preset: str | None = None,
    default_theme: str | None = None,
    extra_css: str = "",
    extra_script: str = "",
    visual_fps: int = 24,
    visual_enabled: bool = True,
    visual_shader: str | None = None,
    default_waveform_mode: str = "mono",
    lyrics: Sequence[Mapping[str, Any]] | None = None,
    estimates_href: str | None = None,
    estimates_label: str = "Source estimates",
    initial_seek_s: float | None = None,
    artwork: str | None = None,
    downloads: tuple[dict[str, str], ...] | list[dict[str, str]] = (),
    extra_exports: tuple[str, ...] | list[str] = (),
    redirects: tuple[str, ...] | list[str] = (),
    master_points: int = 360,
    stem_points: int = 160,
    max_inline_bytes: int = MAX_INLINE_EXPORT_BYTES,
) -> Path:
    """Compile a declarative studio specification into ``root/index.html``."""
    root_path = Path(root).resolve()
    if not editions:
        raise ValueError("build_studio_page requires at least one EditionSpec")

    editions_list = list(editions)
    primary_ed_id = default_edition or editions_list[0].id
    primary_ed = next((e for e in editions_list if e.id == primary_ed_id), None)
    if primary_ed is None:
        raise ValueError(f"default_edition {primary_ed_id!r} not in editions")

    if artwork:
        local_file(root_path, artwork)
    if estimates_href:
        parsed_est = urlsplit(estimates_href)
        if not parsed_est.scheme and not parsed_est.netloc and parsed_est.path:
            local_file(root_path, parsed_est.path)

    primary_mix_file = local_file(root_path, primary_ed.mix_path)
    resolved_duration = float(duration_s) if duration_s is not None else probe_duration(primary_mix_file)

    by_id = {part.id: part for part in parts}
    grouped = [part_id for group in groups for part_id in group.parts]
    for kind, ids in (("part", [part.id for part in parts]), ("group", [g.id for g in groups])):
        if len(set(ids)) != len(ids):
            raise ValueError(f"Every {kind} needs an id of its own: {ids}")
    unknown = [part_id for part_id in grouped if part_id not in by_id]
    if unknown or len(set(grouped)) != len(grouped):
        raise ValueError(f"Every group needs known parts, each in one group only: {unknown}")
    joined: list[GroupSpec] = []
    sum_jobs: list[tuple[list[tuple[Path, float]], Path]] = []
    for group in groups:
        names = {part_id: replace(by_id[part_id], group=group.name) for part_id in group.parts}
        if len(names) == 1:
            # One stem rebuilt by one part: they are compared directly.
            (only,) = names.values()
            own = {key: path for key, path in only.stems.items() if path}
            own_gains = {key: only.stem_gains.get(key, 1.0) for key in own}
            names = {
                only.id: replace(
                    only,
                    stems={**group.stems, **own},
                    stem_gains={**group.stem_gains, **own_gains},
                )
            }
            group = replace(group, stems={})
        elif names:
            stems, gains = dict(group.stems), dict(group.stem_gains)
            for ed in editions_list:
                played = [p for p in names.values() if p.stems.get(ed.id)]
                if stems.get(ed.id) or len(played) < len(names) or not played:
                    continue
                name = f"group-{group.id}-{ed.id}"
                if not re.fullmatch(r"[\w-][\w. -]*", name):
                    raise ValueError(f"The id of a group becomes a file name: {group.id!r}")
                stems[ed.id] = f"audition/{name}.mp3"
                gains[ed.id] = 1.0
                sum_jobs.append(
                    (
                        [
                            (local_file(root_path, p.stems[ed.id]), p.stem_gains.get(ed.id, 1.0))
                            for p in played
                        ],
                        root_path / stems[ed.id],
                    )
                )
            group = replace(group, stems=stems, stem_gains=gains)
        by_id.update(names)
        joined.append(group)
    if len(sum_jobs) == 1:
        sum_recordings(*sum_jobs[0])
    elif len(sum_jobs) > 1:
        with ThreadPoolExecutor(max_workers=min(4, len(sum_jobs))) as pool:
            futs = [pool.submit(sum_recordings, sources, target) for sources, target in sum_jobs]
            for fut in futs:
                fut.result()
    rest = [part.id for part in parts if part.id not in set(grouped)]
    parts = [by_id[part_id] for part_id in [*grouped, *rest]]

    options: list[AudioOption] = []
    editions_ui: list[dict] = []
    spec_waveforms: dict[str, dict] = {}
    spectral_cache: dict[tuple[Path, int], dict] = {}

    def _cached_spectral(p: Path, pts: int) -> dict:
        key = (p, pts)
        if key in spectral_cache:
            return spectral_cache[key]
        try:
            st = p.stat()
            disk_key = hashlib.blake2b(
                f"proj-v1|{p.resolve()}|{st.st_size}|{st.st_mtime_ns}|{pts}".encode(),
                digest_size=16,
            ).hexdigest()
            stored = cache_dir() / "projections" / f"{disk_key}.json"
            if stored.is_file():
                summary = json.loads(stored.read_text(encoding="utf-8"))
                try:
                    if time.time() - stored.stat(follow_symlinks=False).st_mtime > 3600:
                        os.utime(stored, None)
                except OSError:
                    pass
                spectral_cache[key] = summary
                return summary
        except (OSError, ValueError):
            stored = None
        summary = spectral_lane_summary(p, points=pts)
        spectral_cache[key] = summary
        if stored is not None:
            try:
                with replacing(stored) as pending:
                    pending.write_text(
                        json.dumps(summary, separators=(",", ":")), encoding="utf-8"
                    )
            except OSError:
                pass
        return summary

    version_stack_only = len(parts) == 0 and len(editions_list) > 1

    for ed in editions_list:
        opt_id = ed.option_id or f"{ed.id}:full"
        opt_label = ed.option_label or ed.label
        mix_file = local_file(root_path, ed.mix_path)
        options.append(
            AudioOption(opt_id, opt_label, ed.mix_path, offset=ed.offset, gain=ed.gain)
        )
        spec_summary = _cached_spectral(mix_file, master_points)
        spec_waveforms[opt_id] = spec_summary
        ed_entry: dict[str, Any] = {"id": ed.id, "label": ed.label, "mixOption": opt_id}
        if ed.note:
            ed_entry["note"] = ed.note
        if ed.color:
            ed_entry["color"] = ed.color
        if version_stack_only:
            ed_entry["spectral"] = _cached_spectral(mix_file, stem_points)
        editions_ui.append(ed_entry)

    def _measured(measure: Any, path: Path, rate: int) -> np.ndarray:
        try:
            st = path.stat()
            key = f"{measure.__name__}-v1|{path.resolve()}|{st.st_size}|{st.st_mtime_ns}|{rate}"
            name = hashlib.blake2b(key.encode(), digest_size=16).hexdigest()
            stored = cache_dir() / "projections" / f"{name}.npy"
            if stored.is_file():
                values = np.load(stored)
                try:
                    if time.time() - stored.stat(follow_symlinks=False).st_mtime > 3600:
                        os.utime(stored, None)
                except OSError:
                    pass
                return values
            values = measure(path, rate=rate)
            with replacing(stored) as pending:
                np.save(pending, values)
            return values
        except (OSError, ValueError):
            return measure(path, rate=rate)

    def _packed(values: np.ndarray, scale: Any) -> str:
        shares = np.clip(values / np.maximum(scale, 1e-6), 0, 1)
        return base64.b64encode(np.round(255 * shares).astype(np.uint8).tobytes()).decode("ascii")

    compared = [(part.id, part.stems, part.stem_gains) for part in parts]
    compared += [(f"group:{g.id}", g.stems, g.stem_gains) for g in joined]

    measure_tasks: list[tuple[Any, Path, int]] = []
    seen_tasks: set[tuple[Any, Path, int]] = set()

    def _enqueue_measure(measure: Any, path: Path, rate: int) -> tuple[Any, Path, int]:
        task = (measure, path, rate)
        if task not in seen_tasks:
            seen_tasks.add(task)
            measure_tasks.append(task)
        return task

    edition_measure_keys = [
        (
            e.option_id or f"{e.id}:full",
            _enqueue_measure(band_peaks, local_file(root_path, e.mix_path), BAND_RATE),
            e.gain,
        )
        for e in editions_list
    ]
    compared_measure_keys = [
        (
            key,
            [
                (
                    f"{ed.id}:{key}",
                    _enqueue_measure(level_peaks, local_file(root_path, stems[ed.id]), PART_RATE),
                    float(gains.get(ed.id, 1.0)),
                )
                for ed in editions_list
                if stems.get(ed.id)
            ],
        )
        for key, stems, gains in compared
    ]

    measured_map: dict[tuple[Any, Path, int], np.ndarray] = {}
    if len(measure_tasks) == 1:
        task = measure_tasks[0]
        measured_map[task] = _measured(*task)
    elif len(measure_tasks) > 1:
        with ThreadPoolExecutor(max_workers=min(4, len(measure_tasks))) as pool:
            futs = [(task, pool.submit(_measured, *task)) for task in measure_tasks]
            for task, fut in futs:
                measured_map[task] = fut.result()

    # The versions are drawn at one scale, so a louder band in one of them also looks larger.
    peaks = {
        option_id: measured_map[task] * gain
        for option_id, task, gain in edition_measure_keys
    }
    scale = np.max([np.percentile(p, 99.5, axis=0) for p in peaks.values()], axis=0)
    bands = {option: _packed(p, scale) for option, p in peaks.items()}

    # So is every part and every group, at a scale of its own: a quiet one fills the picture when
    # it plays alone.
    part_levels: dict[str, str] = {}
    for _key, entries in compared_measure_keys:
        levels = {
            option_id: measured_map[task] * gain
            for option_id, task, gain in entries
        }
        if levels:
            # A part that plays only once in a song has a percentile of silence, so its peak counts
            # too. Below -60 dBFS there is nothing to see.
            loudest = max(
                max(float(np.percentile(v, 99.8)), 0.5 * float(v.max()), 1e-3)
                for v in levels.values()
            )
            part_levels.update({option: _packed(v, loudest) for option, v in levels.items()})

    groups_ui = []
    for group in joined:
        group_options: dict[str, str | None] = {}
        for ed in editions_list:
            path = group.stems.get(ed.id)
            group_options[ed.id] = f"{ed.id}:group:{group.id}" if path else None
            if path:
                gain = float(group.stem_gains.get(ed.id, 1.0))
                label = f"{ed.label} · {group.name}"
                options.append(AudioOption(group_options[ed.id], label, path, gain=gain))
        groups_ui.append(
            {
                "id": group.id,
                "name": group.name,
                "role": group.role,
                "parts": list(group.parts),
                "options": group_options,
            }
        )

    default_opt_id = next(e["mixOption"] for e in editions_ui if e["id"] == primary_ed_id)

    numbers = _part_numbers(root_path / "index.html", [part.id for part in parts])
    parts_ui: list[dict] = []
    score_parts: list[dict] = []
    exports: list[str] = []

    def _maybe_export(rel_path: str) -> None:
        fp = local_file(root_path, rel_path)
        if fp.suffix in (".mid", ".json") and fp.stat().st_size <= max_inline_bytes:
            exports.append(rel_path)

    for part in parts:
        part_kind = _normalize_kind(part.kind)
        part_opts: dict[str, str | None] = {ed.id: None for ed in editions_list}
        for ed in editions_list:
            stem_rel = part.stems.get(ed.id)
            if not stem_rel:
                continue
            local_file(root_path, stem_rel)
            oid = f"{ed.id}:{part.id}"
            sgain = float(part.stem_gains.get(ed.id, 1.0))
            options.append(
                AudioOption(
                    oid,
                    f"{ed.label} · {part.name}",
                    stem_rel,
                    gain=sgain,
                    indexed_mp3=part.indexed_mp3,
                )
            )
            part_opts[ed.id] = oid

        notes = None
        if part.midi:
            midi_file = local_file(root_path, part.midi)
            _maybe_export(part.midi)
            notes = midi_notes_projection(midi_file, grid_origin_s=midi_offset_s)
            score_entry: dict[str, Any] = {
                "id": part.id,
                "name": part.name,
                "kind": part_kind,
                "color": part.color,
                "midi": part.midi,
                "notes": notes,
            }
            if part.guide:
                score_entry["guide"] = part.guide
            score_parts.append(score_entry)

        ui_entry: dict[str, Any] = {
            "id": part.id,
            "number": numbers[part.id],
            "name": part.name,
            "role": part.role,
            "color": part.color,
            "options": part_opts if any(part_opts.values()) else {},
            "unavailableLabel": part.unavailable_label,
        }
        if part.group:
            ui_entry["group"] = part.group
        if part.change:
            ui_entry["change"] = part.change
        if notes is not None:
            ui_entry["spectral"] = midi_lane_summary(notes, duration_s=resolved_duration, kind=part_kind)
        parts_ui.append(ui_entry)

    filtered_downloads: list[dict[str, str]] = []
    for dl in downloads:
        raw_ref = dl.get("path") or dl.get("href") or ""
        if Path(raw_ref).suffix.lower() in LOSSLESS_AUDIO_SUFFIXES:
            continue
        filtered_downloads.append(dict(dl))
        if dl.get("path"):
            p = local_file(root_path, dl["path"])
            if p.suffix in (".mid", ".json") and p.stat().st_size <= max_inline_bytes:
                exports.append(dl["path"])
    for rel in extra_exports:
        _maybe_export(rel)

    passages_ui = [
        {
            "id": p.id,
            "name": p.name,
            "start": float(p.start),
            "end": float(p.end),
            **({"focus": p.focus} if p.focus else {}),
            **({"part": p.part} if p.part else {}),
            **({"section": p.section} if p.section else {}),
        }
        for p in passages
    ]

    if default_waveform_mode not in ("mono", "spectral"):
        raise ValueError(f"default_waveform_mode must be 'mono' or 'spectral', got {default_waveform_mode!r}")

    theme_css, resolved_theme = _format_theme_css(
        tokens, preset=preset, default_theme=default_theme
    )
    styles_css = f"{theme_css}\n{extra_css}" if extra_css else theme_css

    presentation: dict[str, Any] = {
        "duration_seconds": resolved_duration,
        "spectralWaveforms": spec_waveforms,
        "bands": {"rate": BAND_RATE, "peaks": bands},
        "partLevels": {"rate": PART_RATE, "peaks": part_levels},
        "editions": editions_ui,
        "defaultTheme": resolved_theme,
        "visualFps": max(1, min(60, int(visual_fps))),
        "visualEnabled": bool(visual_enabled),
    }
    if visual_shader:
        presentation["visualShader"] = str(visual_shader)
    if default_waveform_mode != "mono":
        presentation["defaultWaveformMode"] = default_waveform_mode
    if eyebrow:
        presentation["eyebrow"] = eyebrow
    if subtitle:
        presentation["subtitle"] = subtitle
    if meta:
        presentation["meta"] = list(meta)
    if verdict:
        presentation["verdict"] = verdict
    if question:
        presentation["question"] = question
    if footnote:
        presentation["footnote"] = footnote
    if bpm is not None:
        presentation["bpm"] = float(bpm)
        presentation["grid_origin_seconds"] = float(grid_origin_s)
    if parts_ui:
        presentation["parts"] = parts_ui
        presentation["partNumbers"] = numbers
    if groups_ui:
        presentation["groups"] = groups_ui
    if passages_ui:
        presentation["passages"] = passages_ui
    if lyrics:
        norm_lyrics = _normalize_lyrics(lyrics)
        if norm_lyrics:
            presentation["lyrics"] = norm_lyrics
    if estimates_href:
        presentation["estimatesHref"] = estimates_href
        presentation["estimatesLabel"] = estimates_label
    if initial_seek_s is not None:
        seek_val = float(initial_seek_s)
        if seek_val < 0 or seek_val > resolved_duration + 1.0:
            raise ValueError(f"initial_seek_s out of range [0, {resolved_duration}]: {seek_val}")
        presentation["initialSeekSeconds"] = round(min(seek_val, resolved_duration), 3)
    if artwork:
        presentation["artwork"] = artwork
    if score_parts:
        presentation["score"] = {
            "bpm": float(bpm or 120.0),
            "grid_origin_seconds": float(grid_origin_s),
            "duration_seconds": resolved_duration,
            "parts": score_parts,
        }
    if filtered_downloads:
        presentation["downloads"] = filtered_downloads

    for rel_redirect in redirects:
        target = root_path / rel_redirect
        depth = len(Path(rel_redirect).parts) - 1
        back_href = "../" * depth + "index.html" if depth > 0 else "index.html"
        write_redirect_page(target, href=back_href, title=f"{title} · Setloom Booth")

    return build_page(
        root_path,
        Session(title, tuple(options), default_opt_id),
        styles=styles_css,
        script=extra_script,
        presentation=presentation,
        exports=tuple(dict.fromkeys(exports)),
    )


def build_studio_from_spec(spec_path: Path | str, *, root: Path | str | None = None) -> Path:
    """Compile a JSON studio manifest into ``root/index.html``."""
    spec_file = Path(spec_path).resolve()
    raw = json.loads(spec_file.read_text(encoding="utf-8"))
    resolved_root = (
        Path(root).resolve()
        if root is not None
        else (spec_file.parent / raw.get("root", "..")).resolve()
    )

    editions = [
        EditionSpec(
            id=e["id"],
            label=e["label"],
            mix_path=e["mix_path"],
            option_id=e.get("option_id"),
            option_label=e.get("option_label"),
            gain=float(e.get("gain", 1.0)),
            offset=float(e.get("offset", 0.0)),
            note=e.get("note"),
            color=e.get("color"),
        )
        for e in raw["editions"]
    ]
    parts = [
        PartSpec(
            id=p["id"],
            name=p["name"],
            role=p.get("role", ""),
            kind=p.get("kind", "tonal"),
            color=p.get("color", "#d9a76a"),
            stems=dict(p.get("stems", {})),
            stem_gains={k: float(v) for k, v in p.get("stem_gains", {}).items()},
            midi=p.get("midi"),
            guide=p.get("guide"),
            change=p.get("change"),
            unavailable_label=p.get("unavailable_label", "Unavailable"),
            group=p.get("group"),
            indexed_mp3=p.get("indexed_mp3", False),
        )
        for p in raw.get("parts", ())
    ]
    groups = [
        GroupSpec(
            id=g["id"],
            name=g["name"],
            parts=tuple(g.get("parts", ())),
            stems=dict(g.get("stems", {})),
            stem_gains={k: float(v) for k, v in g.get("stem_gains", {}).items()},
            role=g.get("role", ""),
        )
        for g in raw.get("groups", ())
    ]
    passages = [
        PassageSpec(
            id=ps["id"],
            name=ps["name"],
            start=float(ps["start"]),
            end=float(ps["end"]),
            focus=ps.get("focus", ""),
            part=ps.get("part"),
            section=ps.get("section"),
        )
        for ps in raw.get("passages", ())
    ]

    def _load_optional_text(inline_key: str, path_key: str) -> str:
        text = str(raw.get(inline_key) or "")
        rel = raw.get(path_key)
        if rel:
            file_text = local_file(resolved_root, str(rel)).read_text(encoding="utf-8")
            text = f"{text}\n{file_text}".strip() if text else file_text
        return text

    extra_css = _load_optional_text("extra_css", "extra_css_path")
    extra_script = _load_optional_text("extra_script", "extra_script_path")
    visual_shader = _load_optional_text("visual_shader", "visual_shader_path") or None

    return build_studio_page(
        resolved_root,
        title=raw["title"],
        editions=editions,
        parts=parts,
        passages=passages,
        groups=groups,
        default_edition=raw.get("default_edition"),
        bpm=raw.get("bpm"),
        grid_origin_s=float(raw.get("grid_origin_seconds", 0.0)),
        midi_offset_s=float(raw.get("midi_offset_seconds", 0.0)),
        duration_s=raw.get("duration_seconds"),
        eyebrow=raw.get("eyebrow", ""),
        subtitle=raw.get("subtitle", ""),
        meta=raw.get("meta", ()),
        verdict=raw.get("verdict", ""),
        question=raw.get("question", ""),
        footnote=raw.get("footnote", ""),
        tokens=raw.get("tokens", ""),
        preset=raw.get("preset"),
        default_theme=raw.get("default_theme"),
        extra_css=extra_css,
        extra_script=extra_script,
        visual_fps=int(raw.get("visual_fps", 24)),
        visual_enabled=bool(raw.get("visual_enabled", True)),
        visual_shader=visual_shader,
        default_waveform_mode=str(raw.get("default_waveform_mode", "mono")),
        lyrics=raw.get("lyrics"),
        estimates_href=raw.get("estimates_href"),
        estimates_label=raw.get("estimates_label", "Source estimates"),
        initial_seek_s=raw.get("initial_seek_seconds"),
        artwork=raw.get("artwork"),
        downloads=raw.get("downloads", ()),
        extra_exports=raw.get("extra_exports", ()),
        redirects=raw.get("redirects", ()),
    )
