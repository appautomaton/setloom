# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise the public/private file boundary without any workstation assets."""

import importlib.util
from pathlib import Path
import shutil
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.skipif(not shutil.which("git"), reason="git is required to evaluate ignore rules")
def test_media_and_private_projects_stay_local(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    shutil.copyfile(ROOT / ".gitignore", tmp_path / ".gitignore")
    private = {
        "tmp/study/score.mid",
        "local/productions/example/source.py",
        "local/reconstructions/example/controls.npz",
        "models/example/config.json",
        "music/song/published/credits.md",
        "artwork/cover.WeBp",
        "mix.WAV",
        "preview.mp3",
        "music/song/cover.png",
        "music/song/reference.JPEG",
        "music/song/master.flac",
    }
    public = {"music/song/score.mid", "music/song/controls.npz", "music/song/artwork/prompt.txt"}
    result = subprocess.run(
        ["git", "-c", "core.excludesFile=/dev/null", "check-ignore", "--no-index", "--stdin"],
        input="\n".join(sorted(private | public)) + "\n",
        cwd=tmp_path,
        capture_output=True,
        text=True,
        check=True,
    )
    assert set(result.stdout.splitlines()) == private


@pytest.mark.parametrize("recording_dir", ["local/corpus/audio/piano", "incoming"])
def test_piano_retained_performance_is_a_read_only_seed(tmp_path, monkeypatch, recording_dir):
    spec = importlib.util.spec_from_file_location(
        "solo_piano", ROOT / "scripts/piano/reconstruct.py"
    )
    assert spec is not None and spec.loader is not None
    piano = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(piano)
    monkeypatch.setattr(piano, "REPO", tmp_path)
    recording = tmp_path / recording_dir / "Example.wav"
    recording.parent.mkdir(parents=True)
    recording.touch()
    for attr in ["CKPT", "SF2"]:
        asset = tmp_path / attr
        asset.touch()
        monkeypatch.setattr(piano, attr, asset)

    retained = tmp_path / "local/reconstructions/t7-piano-solos/performances/example/notes.raw.mid"
    retained.parent.mkdir(parents=True)
    piano.write_midi(retained, [[0, 0.4, 60, 88]], [(0, 127), (0.6, 0)])
    original = retained.read_bytes()

    def transcribe(src, midi_out, checkpoint):
        if recording_dir == "incoming":
            assert not midi_out.exists()
            piano.write_midi(midi_out, [[0, 0.4, 67, 80]], [])
        else:
            assert midi_out.read_bytes() == original

    monkeypatch.setattr(piano, "transcribe", transcribe)
    for name in ("render", "voice", "master"):
        monkeypatch.setattr(piano, name, lambda *args, **kwargs: None)
    assert piano.main([str(recording)]) == 0
    clean = tmp_path / "tmp/t7-piano-solos/example/notes.clean.mid"
    notes, pedal = piano.load_midi(clean)
    assert notes[0][2] == (67 if recording_dir == "incoming" else 60)
    assert len(pedal) == (0 if recording_dir == "incoming" else 2)
    assert retained.read_bytes() == original
    assert list(retained.parent.iterdir()) == [retained]
