# SPDX-License-Identifier: AGPL-3.0-only
"""Declarative Edition × Stem × Passage × MIDI studio compiler.

Compiles a concise track-owned studio specification (Python dataclasses or a
JSON/dict spec) into ``Session``, projected 3-band chromatograms, MIDI velocity
capsules, size-guarded Base64 exports, compatibility redirects, and the final
offline ``index.html``. Musical framing, loudness policy, and color tokens
remain strictly owned by each track.
"""

from __future__ import annotations

import html
import json
from dataclasses import dataclass, field
from pathlib import Path

from .page import AudioOption, Session, _duration, _local_file, build_page
from .projections import (
    midi_lane_summary,
    midi_notes_projection,
    spectral_lane_summary,
    waveform_summary,
)

MAX_INLINE_EXPORT_BYTES = 65_536


@dataclass(frozen=True)
class EditionSpec:
    """One full-mix version in an audition room."""

    id: str
    label: str
    mix_path: str
    option_id: str | None = None
    option_label: str | None = None
    gain: float = 1.0
    offset: float = 0.0
    note: str | None = None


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


@dataclass(frozen=True)
class PassageSpec:
    """One named time span on the shared session timeline."""

    id: str
    name: str
    start: float
    end: float
    focus: str = ""
    part: str | None = None


def write_redirect_page(target: Path, *, href: str = "../index.html", title: str = "Listening Room") -> Path:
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
    target.write_text(doc, encoding="utf-8")
    return target


def _format_tokens_css(tokens: dict[str, str] | str) -> str:
    if isinstance(tokens, str):
        return tokens
    if not tokens:
        return ""
    lines = [":root {"]
    for key, val in tokens.items():
        prop = key if key.startswith("--") else f"--audition-{key}"
        lines.append(f"  {prop}: {val};")
    lines.append("}")
    return "\n".join(lines)


def build_studio_page(
    root: Path | str,
    *,
    title: str,
    editions: tuple[EditionSpec, ...] | list[EditionSpec],
    parts: tuple[PartSpec, ...] | list[PartSpec] = (),
    passages: tuple[PassageSpec, ...] | list[PassageSpec] = (),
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

    primary_mix_file = _local_file(root_path, primary_ed.mix_path)
    resolved_duration = float(duration_s) if duration_s is not None else _duration(primary_mix_file)

    options: list[AudioOption] = []
    editions_ui: list[dict] = []
    spec_waveforms: dict[str, dict] = {}
    waveforms: dict[str, list[float]] = {}
    spectral_cache: dict[tuple[Path, int], dict] = {}
    waveform_cache: dict[Path, list[float]] = {}

    def _cached_spectral(p: Path, pts: int) -> dict:
        key = (p, pts)
        if key not in spectral_cache:
            spectral_cache[key] = spectral_lane_summary(p, points=pts)
        return spectral_cache[key]

    def _cached_waveform(p: Path) -> list[float]:
        if p not in waveform_cache:
            waveform_cache[p] = waveform_summary(p)
        return waveform_cache[p]

    version_stack_only = len(parts) == 0 and len(editions_list) > 1

    for ed in editions_list:
        opt_id = ed.option_id or f"{ed.id}:full"
        opt_label = ed.option_label or ed.label
        mix_file = _local_file(root_path, ed.mix_path)
        options.append(
            AudioOption(opt_id, opt_label, ed.mix_path, offset=ed.offset, gain=ed.gain)
        )
        spec_summary = _cached_spectral(mix_file, master_points)
        spec_waveforms[opt_id] = spec_summary
        waveforms[opt_id] = _cached_waveform(mix_file)
        ed_entry: dict = {"id": ed.id, "label": ed.label, "mixOption": opt_id}
        if ed.note:
            ed_entry["note"] = ed.note
        if version_stack_only:
            ed_entry["spectral"] = _cached_spectral(mix_file, stem_points)
        editions_ui.append(ed_entry)

    default_opt_id = next(e["mixOption"] for e in editions_ui if e["id"] == primary_ed_id)

    parts_ui: list[dict] = []
    score_parts: list[dict] = []
    exports: list[str] = []

    def _maybe_export(rel_path: str) -> None:
        fp = _local_file(root_path, rel_path)
        if fp.suffix in (".mid", ".json") and fp.stat().st_size <= max_inline_bytes:
            exports.append(rel_path)

    for part in parts:
        part_opts: dict[str, str | None] = {ed.id: None for ed in editions_list}
        spec_by_ed: dict[str, dict] = {}
        for ed in editions_list:
            stem_rel = part.stems.get(ed.id)
            if not stem_rel:
                continue
            stem_file = _local_file(root_path, stem_rel)
            oid = f"{ed.id}:{part.id}"
            sgain = float(part.stem_gains.get(ed.id, 1.0))
            options.append(AudioOption(oid, f"{ed.label} · {part.name}", stem_rel, gain=sgain))
            part_opts[ed.id] = oid
            spec_by_ed[ed.id] = _cached_spectral(stem_file, stem_points)

        notes = None
        if part.midi:
            midi_file = _local_file(root_path, part.midi)
            _maybe_export(part.midi)
            notes = midi_notes_projection(midi_file, grid_origin_s=midi_offset_s)
            score_entry: dict = {
                "id": part.id,
                "name": part.name,
                "kind": part.kind,
                "color": part.color,
                "midi": part.midi,
                "notes": notes,
            }
            if part.guide:
                score_entry["guide"] = part.guide
            score_parts.append(score_entry)

        ui_entry: dict = {
            "id": part.id,
            "name": part.name,
            "role": part.role,
            "color": part.color,
            "options": part_opts if any(part_opts.values()) else {},
            "unavailableLabel": part.unavailable_label,
        }
        if part.change:
            ui_entry["change"] = part.change
        if spec_by_ed:
            ui_entry["spectralByEdition"] = spec_by_ed
        elif notes is not None:
            ui_entry["spectral"] = midi_lane_summary(notes, duration_s=resolved_duration, kind=part.kind)
        parts_ui.append(ui_entry)

    for dl in downloads:
        if dl.get("path"):
            p = _local_file(root_path, dl["path"])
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
        }
        for p in passages
    ]

    presentation: dict = {
        "duration_seconds": resolved_duration,
        "spectralWaveforms": spec_waveforms,
        "spectralWaveform": spec_waveforms[default_opt_id],
        "waveforms": waveforms,
        "waveform": waveforms[default_opt_id],
        "editions": editions_ui,
    }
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
    if passages_ui:
        presentation["passages"] = passages_ui
    if score_parts:
        presentation["score"] = {
            "bpm": float(bpm or 120.0),
            "grid_origin_seconds": float(grid_origin_s),
            "duration_seconds": resolved_duration,
            "parts": score_parts,
        }
    if downloads:
        presentation["downloads"] = [dict(d) for d in downloads]

    for rel_redirect in redirects:
        target = root_path / rel_redirect
        depth = len(Path(rel_redirect).parts) - 1
        back_href = "../" * depth + "index.html" if depth > 0 else "index.html"
        write_redirect_page(target, href=back_href, title=f"{title} — Listening Room")

    return build_page(
        root_path,
        Session(title, tuple(options), default_opt_id),
        styles=_format_tokens_css(tokens),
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
        )
        for p in raw.get("parts", ())
    ]
    passages = [
        PassageSpec(
            id=ps["id"],
            name=ps["name"],
            start=float(ps["start"]),
            end=float(ps["end"]),
            focus=ps.get("focus", ""),
            part=ps.get("part"),
        )
        for ps in raw.get("passages", ())
    ]

    return build_studio_page(
        resolved_root,
        title=raw["title"],
        editions=editions,
        parts=parts,
        passages=passages,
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
        downloads=raw.get("downloads", ()),
        extra_exports=raw.get("extra_exports", ()),
        redirects=raw.get("redirects", ()),
    )
