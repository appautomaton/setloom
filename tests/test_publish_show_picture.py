# SPDX-License-Identifier: AGPL-3.0-only
"""A Show from the VJ library goes online with its picture and its typeface."""

from __future__ import annotations

import importlib.util
from pathlib import Path


def _publisher():
    script = Path(__file__).resolve().parents[1] / "scripts/publish_audition_pages.py"
    spec = importlib.util.spec_from_file_location("publish_audition_pages", script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_a_show_is_staged_with_its_picture_and_typeface(tmp_path):
    show = tmp_path / "show"
    files = {
        "index.html": '<!doctype html><script src="song.js"></script>',
        "song.js": 'globalThis.SONG = {stage: "picture/stage.html?creation=night"};',
        "night.woff2": "typeface",
        "picture/stage.html": '<script src="stage.js"></script>',
        "picture/stage.js": "",
        "picture/lib/three.LICENSE": "MIT",
        "picture/creations/night/plan.js": "",
    }
    for name, text in files.items():
        (show / name).parent.mkdir(parents=True, exist_ok=True)
        (show / name).write_text(text, encoding="utf-8")
    (show / "picture/.DS_Store").write_text("", encoding="utf-8")

    out = tmp_path / "stage/public"
    receipt = _publisher().stage_bundle(show, out_dir=out, branch="night", project="setloom")

    staged = {path.relative_to(out).as_posix() for path in out.rglob("*") if path.is_file()}
    assert staged == set(files)
    assert receipt["file_count"] == len(files)
