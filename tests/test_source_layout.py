# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise the public/private file boundary without any workstation assets."""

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
        ".agents/worktrees/task/src/setloom/cli.py",
        ".agents/worktrees/task/tmp/study/index.html",
        "artwork/cover.WeBp",
        "mix.WAV",
        "preview.mp3",
        "music/song/cover.png",
        "music/song/reference.JPEG",
        "music/song/master.flac",
    }
    public = {
        ".agents/skills/setloom-audition/SKILL.md",
        "nested/.agents/worktrees/task/src/setloom/cli.py",
        "music/song/score.mid",
        "music/song/controls.npz",
        "music/song/artwork/prompt.txt",
    }
    result = subprocess.run(
        ["git", "-c", "core.excludesFile=/dev/null", "check-ignore", "--no-index", "--stdin"],
        input="\n".join(sorted(private | public)) + "\n",
        cwd=tmp_path,
        capture_output=True,
        text=True,
        check=True,
    )
    assert set(result.stdout.splitlines()) == private
