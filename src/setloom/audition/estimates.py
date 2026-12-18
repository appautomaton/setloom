# SPDX-License-Identifier: AGPL-3.0-only
"""Build a local listening index for a separation run, including rejected candidates."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from importlib.resources import files
from pathlib import Path

from setloom.anatomy.comparison import unmapped_estimates
from setloom.anatomy.triage import COMPOSITE_PARENTS

from .page import AudioOption, Session, build_page


def build_estimate_page(
    root: Path,
    *,
    title: str,
    mix: str,
    report: Mapping,
    audio: Mapping[str, str] | None = None,
    overlaps: Mapping[str, Sequence[dict]] | None = None,
    routes: Mapping[str, Sequence[str]] | None = None,
    performance_parts: Mapping[str, str] | None = None,
    offsets: Mapping[str, float] | None = None,
    notes: Mapping[str, str] | None = None,
    mix_gain: float | None = None,
) -> Path:
    """Expose every reported estimate, even if only a short excerpt is available.

    By default use the layout of a separation run with --review. Paths must
    be local to the page. Offsets place excerpts on the song clock. When
    ``mix_gain`` is omitted for an MP3 separation run, Reference is attenuated
    by ``report["output_gain_db"]`` so it plays on the same scale as the stems.
    Assign routes by musical interpretation. Overlap data is descriptive only.
    """
    checks = report.get("excerpts", {})
    if audio is None:
        audio = {k: f"{k}.{report['format']}" for k in report["written_stems"]}
        audio.update({k: v["path"] for k, v in checks.items()})
    if offsets is None:
        offsets = {k: v["offset_s"] for k, v in checks.items()}
    if overlaps is None:
        overlaps = report.get("overlaps", {})
    if mix_gain is None:
        gain_db = float(report.get("output_gain_db", 0.0))
        mix_gain = (
            min(1.0, 10.0 ** (gain_db / 20.0))
            if report.get("format") in ("mp3", "flac") and gain_db < 0.0
            else 1.0
        )
    routes = routes or {}
    performance_parts = performance_parts or {}
    notes = notes or {}
    missing = unmapped_estimates(report, routes, list(performance_parts))
    options = [AudioOption("mix", "Reference", mix, gain=mix_gain)]
    rows = []
    for name, e in report["stems"].items():
        if name in audio:
            options.append(AudioOption(name, name, audio[name], offset=offsets.get(name, 0)))
        peers = [
            dict(
                peer,
                related=peer["other"] in COMPOSITE_PARENTS.get(name, ())
                or name in COMPOSITE_PARENTS.get(peer["other"], ()),
            )
            for peer in overlaps.get(name, ())
            if peer["other"] in report["stems"]
        ]
        rows.append(
            dict(
                name=name,
                status=e["status"],
                peak=e["strongest_window_s"][0],
                db=e["strongest_dbfs"],
                available=name in audio,
                excerpt=name in offsets,
                duplicate=e.get("duplicate_of"),
                bleed=e.get("bleed_source"),
                peers=peers,
                active=e["active_windows_s"],
                voices=[
                    performance_parts[k] for k in routes.get(name, ()) if k in performance_parts
                ],
                pending=name in missing,
                note=notes.get(name, ""),
            )
        )
    resources = files("setloom.audition")
    return build_page(
        root,
        Session(title, tuple(options), "mix"),
        template=resources.joinpath("estimates.html").read_text(),
        styles=resources.joinpath("estimates.css").read_text(),
        script=resources.joinpath("estimates.js").read_text(),
        presentation={"heads": rows},
    )
