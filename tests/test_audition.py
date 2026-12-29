# SPDX-License-Identifier: AGPL-3.0-only
"""Direct-file assembly and resource boundaries, using real local audio fixtures."""

import base64
import json
import re
import shutil
import subprocess
import wave
from pathlib import Path

import pytest

from setloom.audition import AudioOption, Session, build_page


@pytest.fixture
def root(tmp_path):
    audio = tmp_path / "audio"
    audio.mkdir()
    with wave.open(str(audio / "one.wav"), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(8000)
        file.writeframes(b"\x00\x00" * 8000)
    return tmp_path


def session(*options, default="one"):
    return Session(
        "A local audition", tuple(options) or (AudioOption("one", "One", "audio/one.wav"),), default
    )


def payload(page):
    return json.loads(
        re.search(
            r'<script id="setloom-audition-data" type="application/json">(.*?)</script>',
            page.read_text(),
            re.S,
        ).group(1)
    )


def test_one_option_needs_no_original_midi_or_server(root):
    before = (root / "audio/one.wav").read_bytes()
    page = build_page(root, session())
    text = page.read_text()
    assert '<audio id="audition-audio" controls preload="metadata"' in text
    assert 'src="audio/one.wav"' in text
    assert 'type="module"' not in text and "fetch(" not in text
    assert payload(page)["session"]["options"][0]["duration"] == 1
    assert (root / "audio/one.wav").read_bytes() == before
    assert sorted(path.name for path in root.iterdir()) == ["audio", "index.html"]


@pytest.mark.parametrize("rate", [44100, 48000])
def test_mp3_seek_is_automatic_packet_preserving_and_reusable(root, rate):
    from setloom.audition.page import refresh_seek
    from setloom.cli import main

    source = root / "audio/quiet #1.mp3"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency=440:duration=0.04:sample_rate={rate}",
            "-af",
            "adelay=900",
            "-q:a",
            "2",
            str(source),
        ],
        check=True,
    )
    original = source.read_bytes()
    room = session(
        AudioOption("one", "Mix", "audio/quiet #1.mp3"),
        AudioOption("two", "Excerpt", "audio/quiet #1.mp3", offset=4.5, gain=0.6),
    )
    page = build_page(root, room, script="/* track-owned controls */")
    data = payload(page)
    mix, excerpt = data["session"]["options"]
    assert mix["path"] == "audio/quiet%20%231.mp3"
    assert mix["seekPath"] == excerpt["seekPath"]
    index = root / mix["seekPath"]
    assert index.parent == root / ".setloom-seek" and not source.samefile(index)
    assert "mp3Indices" not in data and 'type="application/octet-stream"' not in page.read_text()

    def packets(path):
        return subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(path),
                "-map",
                "0:a:0",
                "-c:a",
                "copy",
                "-f",
                "data",
                "pipe:1",
            ]
        )

    assert packets(source) == packets(index) != b""
    stamp = index.stat().st_mtime_ns
    # Simulate a page assembled before automatic local seeking.
    current = page.read_text()
    old = current.replace(f',"seekPath":"{mix["seekPath"]}"', "")
    old = old.replace("  class Transport {", "  class Transport { /* earlier */")
    page.write_text(old)
    assert main(["audition", "refresh-seek", str(root), str(page)]) == 0
    assert page.read_text() == current
    stamp_page = page.stat().st_mtime_ns
    assert not refresh_seek(page)
    assert page.stat().st_mtime_ns == stamp_page
    assert index.stat().st_mtime_ns == stamp
    assert source.read_bytes() == original
    index.unlink()
    assert main(["audition", "verify", str(root)]) == 1
    assert not refresh_seek(page)  # Only the missing companion needs to be written.
    assert main(["audition", "verify", str(root)]) == 0
    unrelated = index.with_name("0" * 40 + ".m4a")
    unrelated.touch()
    build_page(root, session())
    assert not index.exists() and unrelated.exists()
    assert source.read_bytes() == original


def test_local_seek_cache_cannot_escape_room(root, tmp_path_factory):
    from setloom.audition.seek import local_seek_path

    outside = tmp_path_factory.mktemp("outside")
    (root / ".setloom-seek").symlink_to(outside, target_is_directory=True)
    with pytest.raises(ValueError, match="Seek directory"):
        local_seek_path(root, root / "audio/one.wav")
    assert not list(outside.iterdir())


def test_indexed_part_embeds_both_sides_but_not_the_mixes(root):
    from setloom.audition import EditionSpec, PartSpec, build_studio_page

    paths = {}
    for key, tone in (("a", 600), ("b", 900)):
        paths[key] = f"audio/{key}.mp3"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                f"sine=frequency={tone}:duration=0.04:sample_rate=44100",
                "-af",
                "adelay=900",
                "-q:a",
                "2",
                str(root / paths[key]),
            ],
            check=True,
        )
    page = build_studio_page(
        root,
        title="Sparse percussion",
        editions=[EditionSpec(k, k, v) for k, v in paths.items()],
        parts=[PartSpec("hit", "Hit", stems=paths, indexed_mp3=True)],
        default_edition="b",
    )
    text = page.read_text()
    index = payload(page)["mp3Indices"]
    assert set(index) == {"a:hit", "b:hit"}
    assert text.count('type="application/octet-stream"') == 2
    assert "function makePlayer(" in text and "makePlayer($('audition-audio')" in text
    for key, path in paths.items():
        pos, delay = index[f"{key}:hit"]
        audio = (root / path).read_bytes()
        assert 0 < pos < len(audio) and audio[pos] == 0xFF
        assert delay == pytest.approx(1105 / 44100, abs=1e-6)
        block = re.search(f'id="file-{key}:hit">([^<]+)</script>', text)
        assert base64.b64decode(block[1]) == audio


def test_indexed_mp3_rejects_non_mp3_before_replacing_page(root):
    page = build_page(root, session())
    before = page.read_bytes()
    with pytest.raises(ValueError, match="indexed MP3"):
        build_page(root, session(AudioOption("one", "One", "audio/one.wav", indexed_mp3=True)))
    assert page.read_bytes() == before


def test_safe_data_and_paths_preserve_actual_filenames(root):
    special = root / "audio" / "L'été #1.wav"
    (root / "audio/one.wav").rename(special)
    title = "A </script> & an <opening>"
    page = build_page(
        root,
        Session(title, (AudioOption("one", title, "audio/L'été #1.wav"),), "one"),
        presentation={"question": title},
    )
    assert payload(page)["presentation"]["question"] == title
    assert payload(page)["session"]["options"][0]["path"] == "audio/L%27%C3%A9t%C3%A9%20%231.wav"
    assert (
        "<title>A &lt;/script&gt; &amp; an &lt;opening&gt; · Setloom Booth</title>"
        in page.read_text()
    )


@pytest.mark.parametrize("path", ["../outside.wav", "/absolute.wav", "audio/missing.wav"])
def test_missing_or_escaping_audio_does_not_replace_page(root, path):
    target = root / "index.html"
    target.write_text("Existing audition")
    with pytest.raises(ValueError):
        build_page(root, session(AudioOption("one", "One", path)))
    assert target.read_text() == "Existing audition"


def test_symlink_cannot_escape_root(root, tmp_path_factory):
    outside = tmp_path_factory.mktemp("outside") / "track.wav"
    outside.write_bytes((root / "audio/one.wav").read_bytes())
    (root / "audio/link.wav").symlink_to(outside)
    with pytest.raises(ValueError, match="out-of-root"):
        build_page(root, session(AudioOption("one", "One", "audio/link.wav")))


@pytest.mark.parametrize(
    "options,default",
    [
        (
            (
                AudioOption("one", "One", "audio/one.wav"),
                AudioOption("one", "Again", "audio/one.wav"),
            ),
            "one",
        ),
        ((AudioOption("one", "One", "audio/one.wav", offset=float("nan")),), "one"),
        ((AudioOption("one", "One", "audio/one.wav", gain=1.1),), "one"),
        ((AudioOption("one", "One", "audio/one.wav"),), "missing"),
    ],
)
def test_invalid_selection_contract_is_rejected(root, options, default):
    with pytest.raises(ValueError):
        build_page(root, session(*options, default=default))


def test_shared_resource_is_probed_once_and_gain_is_explicit(root, monkeypatch):
    from setloom.audition import page

    calls = []
    probe = page.probe_duration
    monkeypatch.setattr(page, "probe_duration", lambda path: (calls.append(path), probe(path))[1])
    data = payload(
        build_page(
            root,
            session(
                AudioOption("one", "Delivery level", "audio/one.wav"),
                AudioOption("matched", "Matched level", "audio/one.wav", gain=0.5, offset=10),
            ),
        )
    )
    assert len(calls) == 1
    assert data["session"]["options"][1]["gain"] == 0.5
    assert data["session"]["options"][1]["offset"] == 10


def test_exports_are_exact_deduplicated_and_folder_can_move(root, tmp_path):
    (root / "source").mkdir()
    midi = b"MThd\x00\x00\x00\x06"
    (root / "source/part.mid").write_bytes(midi)
    data = payload(build_page(root, session(), exports=("source/part.mid", "source/part.mid")))
    assert len(data["exports"]) == 1
    assert base64.b64decode(data["exports"]["source/part.mid"]["base64"]) == midi
    destination = tmp_path / "moved"
    destination.mkdir()
    for name in ["audio", "source", "index.html"]:
        shutil.move(str(root / name), destination / name)
    assert (
        destination / payload(destination / "index.html")["session"]["options"][0]["path"]
    ).exists()


def test_custom_template_keeps_song_presentation(root):
    template = """<!doctype html><title>{{TITLE}}</title><!-- AUDITION_STYLE -->
<h1>Track-owned presentation</h1><!-- AUDITION_AUDIO --><!-- AUDITION_PLAYER -->"""
    page = build_page(
        root,
        session(),
        template=template,
        styles="h1{color:teal}",
        script="globalThis.presentationLoaded = true;",
    )
    assert "Track-owned presentation" in page.read_text()
    assert "color:teal" in page.read_text()
    assert "presentationLoaded" in page.read_text()


def test_external_runtime_dependency_is_rejected(root):
    template = """<!-- AUDITION_STYLE --><script src="https://example.com/player.js"></script>
<!-- AUDITION_AUDIO --><!-- AUDITION_PLAYER -->"""
    with pytest.raises(ValueError, match="inline classic"):
        build_page(root, session(), template=template)


@pytest.mark.parametrize("element", ['<base href="audio/one.wav">', '<script src=""></script>'])
def test_template_cannot_rebase_resources_or_load_an_external_script(root, element):
    template = (
        "<!-- AUDITION_STYLE -->" + element + "<!-- AUDITION_AUDIO --><!-- AUDITION_PLAYER -->"
    )
    with pytest.raises(ValueError):
        build_page(root, session(), template=template)


def test_default_presentation_does_not_leak_names_into_custom_script(root):
    if not shutil.which("node"):
        pytest.skip("Node is unavailable for JavaScript syntax checks")
    page = build_page(root, session(), script="const payload = {custom: true};")
    scripts = re.findall(r"<script>(.*?)</script>", page.read_text(), re.S)
    subprocess.run(
        ["node", "--check"], input=scripts[-1], text=True, capture_output=True, check=True
    )


def test_transport_failure_sequences():
    # Existing Node is only a test runner; it creates no npm project or server.
    if not shutil.which("node"):
        pytest.skip("Node is unavailable for the offline transport tests")
    subprocess.run(
        ["node", "--test", str(Path(__file__).with_name("audition_transport.mjs"))],
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )


def test_local_file_resolves_symlinked_and_relative_roots(root, tmp_path, monkeypatch):
    from setloom.audition.page import local_file

    link = tmp_path / "root-link"
    link.symlink_to(root)
    assert local_file(link, "audio/one.wav") == (root / "audio/one.wav").resolve()
    monkeypatch.chdir(tmp_path)
    assert local_file(Path("root-link"), "audio/one.wav") == (root / "audio/one.wav").resolve()
