# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for audition media preparation, FLAC compaction, and Pages staging security."""

from __future__ import annotations

import base64
import importlib.util
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import mido
import numpy as np
import pytest
import soundfile as sf

from setloom.audio import measure_loudness
from setloom.audition import (
    AudioOption,
    EditionSpec,
    GroupSpec,
    PartSpec,
    PassageSpec,
    Session,
    build_page,
    build_studio_from_spec,
    build_studio_page,
    compact_wav_to_flac,
    encode_aac_preview,
    encode_listening_clip,
    encode_mp3_preview,
    encode_preview,
    encode_preview_array,
    matched_preview_gains,
    midi_lane_summary,
    midi_notes_projection,
    prune_estimate_audio,
    spectral_lane_summary,
    sum_recordings,
    waveform_summary,
)
from setloom.cli import main as cli_main


def _load_publish_module():
    script = Path(__file__).resolve().parents[1] / "scripts/publish_audition_pages.py"
    spec = importlib.util.spec_from_file_location("publish_audition_pages", script)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _sine_stereo(amplitude: float, freq_hz: float = 220.0, duration_s: float = 2.0) -> np.ndarray:
    sr = 44_100
    t = np.arange(int(sr * duration_s), dtype=np.float32) / sr
    wave = (amplitude * np.sin(2.0 * np.pi * freq_hz * t)).astype(np.float32)
    return np.column_stack([wave, wave])


def test_reconstruction_verifies_the_intended_pair_without_restricting_other_rooms(tmp_path):
    audio = tmp_path / "audio"
    audio.mkdir()
    paths = ["audio/source take.flac", "audio/replay.flac", "audio/solo.flac"]
    for i, path in enumerate(paths):
        sf.write(tmp_path / path, _sine_stereo(0.2, 220.0 * (1 + i), 0.2), 44_100)
    options = tuple(AudioOption(str(i), path, path) for i, path in enumerate(paths))
    verify = ["audition", "verify", str(tmp_path)]
    pair = [*verify, "--reconstruction", *paths[:2]]

    def assemble(mixes, default="1"):
        editions = [
            {"id": f"ed{i}", "label": f"Mix {i}", "mixOption": key}
            for i, key in enumerate(mixes)
        ]
        build_page(
            tmp_path,
            Session("Comparison", options, default),
            presentation={"editions": editions},
        )

    assemble(["0", "1"])
    assert cli_main(pair) == 0
    assert cli_main([*verify, "--reconstruction", paths[1], paths[0]]) == 1
    assemble(["0", "1"], default="0")
    assert cli_main(pair) == 1
    assemble(["0", "1", "2"])
    assert cli_main(verify) == 0
    assert cli_main(pair) == 1
    assemble(["0", "2"])
    assert cli_main(pair) == 1
    assemble(["0", "0"])
    assert cli_main([*verify, "--reconstruction", paths[0], paths[0]]) == 1


def test_matched_preview_gains_and_aac_encode(tmp_path: Path) -> None:
    loud_wav = tmp_path / "loud.wav"
    quiet_wav = tmp_path / "quiet.wav"
    sf.write(loud_wav, _sine_stereo(0.5), 44_100, subtype="FLOAT")
    sf.write(quiet_wav, _sine_stereo(0.125), 44_100, subtype="FLOAT")

    target_lufs, gains = matched_preview_gains(
        {"loud": loud_wav, "quiet": quiet_wav}, ceiling_lufs=-16.0, peak_headroom_db=1.5
    )
    assert target_lufs <= -16.0
    assert gains["quiet"] > gains["loud"]

    loud_m4a = encode_aac_preview(loud_wav, tmp_path / "audition/loud.m4a", gain_db=gains["loud"])
    quiet_m4a = encode_aac_preview(
        quiet_wav, tmp_path / "audition/quiet.m4a", gain_db=gains["quiet"]
    )
    m_loud = measure_loudness(loud_m4a)
    m_quiet = measure_loudness(quiet_m4a)
    assert m_loud["integrated_lufs"] is not None and m_quiet["integrated_lufs"] is not None
    assert abs(m_loud["integrated_lufs"] - m_quiet["integrated_lufs"]) < 0.35


def test_compact_wav_to_flac_and_prune_estimates(tmp_path: Path) -> None:
    sub_zero = tmp_path / "stem.wav"
    sf.write(sub_zero, _sine_stereo(0.4, duration_s=0.25), 44_100, subtype="FLOAT")
    flac_path, err = compact_wav_to_flac(sub_zero, remove_source=True)
    assert flac_path.is_file() and not sub_zero.is_file()
    assert err <= 1.3e-7

    hot = tmp_path / "hot.wav"
    sf.write(hot, _sine_stereo(1.15, duration_s=0.1), 44_100, subtype="FLOAT")
    with pytest.raises(ValueError, match="Float headroom"):
        compact_wav_to_flac(hot, remove_source=True)
    assert hot.is_file()

    est = tmp_path / "reference-estimates/53stem"
    est.mkdir(parents=True)
    (est / "manifest.json").write_text('{"stems": []}\n', encoding="utf-8")
    sf.write(est / "kick.wav", _sine_stereo(0.1, duration_s=0.05), 44_100)
    removed = prune_estimate_audio(est.parent)
    assert [p.name for p in removed] == ["kick.wav"]
    assert (est / "manifest.json").is_file()


def test_pages_staging_blocks_lossless_and_secret_leaks_and_redacts_logs(tmp_path: Path) -> None:
    pub = _load_publish_module()
    root = tmp_path / "song"
    (root / "source").mkdir(parents=True)
    (root / "source/secret-notes.json").write_text("{}", encoding="utf-8")

    raw_wav = root / "render/mix.wav"
    raw_wav.parent.mkdir(parents=True)
    sf.write(raw_wav, _sine_stereo(0.2, duration_s=0.5), 44_100)
    encode_mp3_preview(raw_wav, root / "audio/mix.mp3")
    build_page(root, Session("Song", (AudioOption("mix", "Mix", "audio/mix.mp3"),), "mix"))

    fake_secret = "cf_secret_token_9876543210"
    env_file = tmp_path / "cloudflare.env"
    env_file.write_text(
        f"CLOUDFLARE_API_TOKEN={fake_secret}\nCLOUDFLARE_ACCOUNT_ID=acct_1234567890\n",
        encoding="utf-8",
    )

    out_dir = tmp_path / "publish/public"
    receipt = pub.stage_bundle(
        root, out_dir, project="setloom", branch="song-preview", env_file=env_file
    )
    assert receipt["file_count"] == 2
    assert sorted(r["path"] for r in receipt["assets"]) == ["audio/mix.mp3", "index.html"]
    assert not (out_dir / "source").exists()

    # Injecting a credential into HTML must abort staging without leaking the secret.
    leaked_root = tmp_path / "leaked"
    shutil_audio = leaked_root / "audio/mix.mp3"
    shutil_audio.parent.mkdir(parents=True)
    shutil_audio.write_bytes((root / "audio/mix.mp3").read_bytes())
    build_page(
        leaked_root,
        Session("Leaked", (AudioOption("mix", "Mix", "audio/mix.mp3"),), "mix"),
        presentation={"note": fake_secret},
    )
    with pytest.raises(ValueError, match="Credential value detected") as exc_info:
        pub.stage_bundle(
            leaked_root,
            tmp_path / "leaked-out/public",
            project="setloom",
            branch="bad",
            env_file=env_file,
        )
    assert fake_secret not in str(exc_info.value)

    # Mock Wrangler binary that echoes token in output to verify redaction.
    fake_wrangler = tmp_path / "wrangler"
    fake_wrangler.write_text(
        "#!/bin/sh\n"
        'echo "Deploying with $CLOUDFLARE_API_TOKEN to https://abc123.setloom.pages.dev"\n',
        encoding="utf-8",
    )
    fake_wrangler.chmod(0o755)
    # Staged media are hard links, so a later edit of the song reaches the staged copy too.
    staged_page = out_dir / "index.html"
    approved = staged_page.read_bytes()
    staged_page.write_bytes(approved + b"<!-- edited after staging -->")
    with pytest.raises(ValueError, match="changed since staging: index.html"):
        pub.deploy_bundle(
            out_dir, env_file=env_file, wrangler_bin=fake_wrangler, commit_message="Test deploy"
        )
    assert not (out_dir.parent / "deploy-output.txt").exists()  # Wrangler never ran
    staged_page.write_bytes(approved)

    deployed = pub.deploy_bundle(
        out_dir,
        env_file=env_file,
        wrangler_bin=fake_wrangler,
        commit_message="Test deploy",
    )
    assert deployed["public_url"] == "https://song-preview.setloom.pages.dev/"
    assert deployed["deployment_url"] == "https://abc123.setloom.pages.dev/"
    logged = (out_dir.parent / "deploy-output.txt").read_text(encoding="utf-8")
    assert fake_secret not in logged and "[redacted]" in logged


def test_pages_staging_never_deletes_the_song_or_follows_links_out_of_it(tmp_path: Path) -> None:
    pub = _load_publish_module()
    library = tmp_path / "library"  # the folder around the song may be deleted if a guard fails
    root = library / "song"
    (root / "source").mkdir(parents=True)
    (root / "source/take.json").write_text("{}", encoding="utf-8")
    (root / "index.html").write_text('<a href="source/take.json">Take</a>', encoding="utf-8")

    def files() -> dict[Path, bytes]:
        return {p: p.read_bytes() for p in library.rglob("*") if p.is_file()}

    before = files()
    for out_dir in (root, root / "source", library):
        with pytest.raises(ValueError, match="separate from the audition root"):
            pub.stage_bundle(root, out_dir, project="setloom", branch="x", overwrite=True)
        assert files() == before

    # The private page links to nothing, so only the check on the page itself can refuse it.
    private = tmp_path / "private.html"
    private.write_text("<p>Private notes</p>", encoding="utf-8")
    for name in ("source/take.json", "index.html"):
        (root / name).unlink()
        (root / name).symlink_to(private)
        with pytest.raises(ValueError, match="out-of-root|inside audition root"):
            pub.stage_bundle(root, tmp_path / "publish/public", project="setloom", branch="x")
        assert not (tmp_path / "publish").exists()


def test_waveform_summary_and_midi_notes_projection(tmp_path: Path) -> None:
    wav_path = tmp_path / "tone.wav"
    sf.write(wav_path, _sine_stereo(0.3, duration_s=1.0), 44_100)
    m4a_path = encode_aac_preview(wav_path, tmp_path / "tone.m4a")
    summary = waveform_summary(m4a_path, points=64)
    assert len(summary) == 64
    assert max(summary) == 1.0
    assert min(summary) >= 0.0

    mid_path = tmp_path / "part.mid"
    mid = mido.MidiFile(ticks_per_beat=480)
    tempo_track = mido.MidiTrack()
    tempo_track.append(mido.MetaMessage("set_tempo", tempo=500_000, time=0))  # 120 BPM
    note_track = mido.MidiTrack()
    note_track.append(mido.Message("note_on", note=60, velocity=96, time=480))  # 0.5 s
    note_track.append(mido.Message("note_off", note=60, velocity=0, time=480))  # 1.0 s
    mid.tracks.extend([tempo_track, note_track])
    mid.save(mid_path)

    projected = midi_notes_projection(mid_path, grid_origin_s=0.25)
    assert projected == [[0.75, 1.25, 60, 96]]

    # Low sine (90 Hz) vs high sine (4500 Hz) classify into low vs high spectral bands.
    low_wav = tmp_path / "sub.wav"
    high_wav = tmp_path / "air.wav"
    sf.write(low_wav, _sine_stereo(0.4, freq_hz=90.0, duration_s=0.5), 44_100)
    sf.write(high_wav, _sine_stereo(0.4, freq_hz=4500.0, duration_s=0.5), 44_100)
    low_spec = spectral_lane_summary(low_wav, points=20)
    high_spec = spectral_lane_summary(high_wav, points=20)
    assert low_spec["register"] == "low"
    assert high_spec["register"] == "high"
    assert low_spec["bins"][10][1] > 70
    assert high_spec["bins"][10][2] > 70

    midi_spec = midi_lane_summary(projected, duration_s=2.0, points=20, kind="tonal")
    assert len(midi_spec["bins"]) == 20
    assert any(row[0] > 0 for row in midi_spec["bins"])


def test_declarative_studio_compiler_and_cli_subcommands(tmp_path: Path) -> None:
    import json

    root = tmp_path / "study"
    (root / "audio").mkdir(parents=True)
    (root / "source/midi").mkdir(parents=True)

    sf.write(root / "audio/rev2.wav", _sine_stereo(0.35, freq_hz=220.0, duration_s=1.0), 44_100)
    sf.write(root / "audio/rev1.wav", _sine_stereo(0.30, freq_hz=110.0, duration_s=1.0), 44_100)
    sf.write(root / "audio/lead.wav", _sine_stereo(0.25, freq_hz=880.0, duration_s=1.0), 44_100)

    mid = mido.MidiFile(ticks_per_beat=480)
    tr = mido.MidiTrack()
    tr.append(mido.MetaMessage("set_tempo", tempo=500_000, time=0))
    tr.append(mido.Message("note_on", note=69, velocity=100, time=0))
    tr.append(mido.Message("note_off", note=69, velocity=0, time=480))
    mid.tracks.append(tr)
    mid.save(root / "source/midi/lead.mid")

    page = build_studio_page(
        root,
        title="Studio Compiler Study",
        editions=[
            EditionSpec("rev2", "Revision 02", "audio/rev2.wav"),
            EditionSpec("rev1", "Revision 01", "audio/rev1.wav"),
        ],
        parts=[
            PartSpec(
                id="lead",
                name="Lead",
                role="Upper call",
                stems={"rev2": "audio/lead.wav", "rev1": None},
                midi="source/midi/lead.mid",
                change="new",
            )
        ],
        passages=[PassageSpec("open", "Opening", 0.0, 1.0, "Lead entry", "lead")],
        bpm=120.0,
        tokens={"paper": "#0a0d12", "accent": "#d9a76a"},
        downloads=[{"label": "Lead MIDI", "path": "source/midi/lead.mid"}],
        redirects=["audition/index.html"],
    )
    assert page == root / "index.html"
    assert (root / "audition/index.html").is_file()
    assert cli_main(["audition", "verify", str(root)]) == 0

    # JSON spec compilation via CLI `setloom audition build`
    spec_path = root / "audition/studio.json"
    spec_path.write_text(
        json.dumps(
            {
                "title": "JSON Spec Study",
                "bpm": 124.0,
                "editions": [
                    {"id": "rev2", "label": "Revision 02", "mix_path": "audio/rev2.wav"},
                    {"id": "rev1", "label": "Revision 01", "mix_path": "audio/rev1.wav"},
                ],
                "tokens": {"paper": "#101418"},
            }
        ),
        encoding="utf-8",
    )
    assert cli_main(["audition", "build", str(root)]) == 0
    assert "JSON Spec Study" in (root / "index.html").read_text(encoding="utf-8")
    assert cli_main(["audition", "verify", str(root / "index.html")]) == 0
    assert build_studio_from_spec(spec_path) == root / "index.html"
    assert ((root / "index.html").stat().st_mode & 0o777) == 0o644


def test_grid_origin_vs_midi_offset_and_pages_staging_non_inlined_midi(tmp_path: Path) -> None:
    pub = _load_publish_module()
    root = tmp_path / "song-large-midi"
    (root / "audio").mkdir(parents=True)
    (root / "source/midi").mkdir(parents=True)
    wav = root / "audio/mix.wav"
    sf.write(wav, _sine_stereo(0.25, duration_s=1.0), 44_100)
    encode_aac_preview(wav, root / "audio/mix.m4a")

    # Create a > 64 KB MIDI file whose first note is already at session time 0.50 s.
    mid = mido.MidiFile(ticks_per_beat=480)
    tr = mido.MidiTrack()
    tr.append(mido.MetaMessage("set_tempo", tempo=500_000, time=0))
    tr.append(mido.Message("note_on", note=60, velocity=90, time=480))
    tr.append(mido.Message("note_off", note=60, velocity=0, time=240))
    for _ in range(9000):
        tr.append(mido.Message("control_change", control=1, value=64, time=1))
    tr.append(mido.MetaMessage("text", text="x" * 45_000, time=0))
    mid.tracks.append(tr)
    large_midi = root / "source/midi/F# lead.mid"
    mid.save(large_midi)
    assert large_midi.stat().st_size > 65_536

    #Also embed a small JSON with a misaligned secret to verify Base64 secret scanning.
    fake_secret = "cf_secret_base64_check_9999"
    (root / "source/meta.json").write_text(f'{{"x": "a{fake_secret}"}}', encoding="utf-8")

    build_studio_page(
        root,
        title="Large MIDI Song",
        editions=[EditionSpec("rev1", "Rev 1", "audio/mix.m4a")],
        parts=[PartSpec("lead", "Lead", midi="source/midi/F# lead.mid")],
        bpm=120.0,
        grid_origin_s=0.374,  # Must NOT shift the 0.50s note!
        downloads=[{"label": "Full F# MIDI", "path": "source/midi/F# lead.mid"}],
    )
    assert cli_main(["audition", "verify", str(root)]) == 0
    html_txt = (root / "index.html").read_text(encoding="utf-8")
    assert '"notes":[[0.5,0.75,60,90]]' in html_txt

    staged = tmp_path / "staged/public"
    receipt = pub.stage_bundle(root, staged, project="setloom", branch="large-midi")
    staged_paths = {r["path"] for r in receipt["assets"]}
    assert "source/midi/F# lead.mid" in staged_paths

    # Base64-encoded secret inside exports must be caught even at misaligned byte offset.
    leaked = tmp_path / "leaked-b64"
    (leaked / "audio").mkdir(parents=True)
    (leaked / "source").mkdir(parents=True)
    (leaked / "audio/mix.m4a").write_bytes((root / "audio/mix.m4a").read_bytes())
    (leaked / "source/meta.json").write_bytes((root / "source/meta.json").read_bytes())
    build_page(
        leaked,
        Session("B64", (AudioOption("mix", "Mix", "audio/mix.m4a"),), "mix"),
        exports=("source/meta.json",),
    )
    env_file = tmp_path / ".env.b64"
    env_file.write_text(f"CLOUDFLARE_API_TOKEN={fake_secret}\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Credential value detected"):
        pub.stage_bundle(leaked, tmp_path / "out-b64/public", project="setloom", branch="x", env_file=env_file)





def test_previews_and_loudness_are_reused_only_for_identical_inputs(tmp_path: Path, monkeypatch) -> None:
    from setloom import audio

    sr = 44_100
    t = np.arange(sr * 2, dtype=np.float32) / sr
    wav = tmp_path / "tone.wav"
    sf.write(wav, np.column_stack([0.3 * np.sin(2 * np.pi * 440 * t)] * 2), sr, subtype="FLOAT")

    calls = {"meter": 0}
    real_meter = audio._measure_loudness_ffmpeg

    def counting_meter(path):
        calls["meter"] += 1
        return real_meter(path)

    monkeypatch.setattr(audio, "_measure_loudness_ffmpeg", counting_meter)
    first = measure_loudness(wav)
    audio._LOUDNESS_MEMO.clear()  # force the on-disk cache path
    assert measure_loudness(wav) == first
    assert calls["meter"] == 1

    target = tmp_path / "audio/tone.m4a"
    encode_aac_preview(wav, target, gain_db=-3.0)
    stamp = target.stat().st_mtime_ns
    encode_aac_preview(wav, target, gain_db=-3.0)
    assert target.stat().st_mtime_ns == stamp  # identical source, gain and settings: kept
    encode_aac_preview(wav, target, gain_db=-4.0)
    assert target.stat().st_mtime_ns != stamp  # gain changed: re-encoded


@pytest.mark.parametrize("suffix,mono", [(".mp3", True), (".m4a", False)])
def test_listening_clip_is_bounded_and_seeks(tmp_path: Path, capsys, suffix, mono) -> None:
    src = tmp_path / "source.flac"
    samples = _sine_stereo(0.4, duration_s=6)
    samples[:44_100] = 0
    sf.write(src, samples, 44_100)
    dst = tmp_path / "clips" / f"check{suffix}"
    args = ["audition", "clip", str(src), "--start", "1", "--out", str(dst)]
    if mono:
        args.append("--mono")
    assert cli_main(args) == 0
    output = capsys.readouterr().out
    assert "1–4 s" in output and str(dst) in output and len(output) < 512
    assert 0 < dst.stat().st_size <= 64 * 1024
    assert measure_loudness(dst)["integrated_lufs"] is not None

    details = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=sample_rate,channels",
            "-of",
            "csv=p=0",
            str(dst),
        ],
        text=True,
    )
    assert details.strip() == ("24000,1" if mono else "24000,2")
    if mono:
        audio, rate = sf.read(dst)
        assert len(audio) == 3 * rate and np.std(audio[: rate // 4]) > 0.2
    assert cli_main([*args, "--duration", "5"]) == 0
    assert 0 < dst.stat().st_size <= 64 * 1024
    before = dst.read_bytes()
    assert cli_main([*args, "--start", "5.5"]) == 1
    assert dst.read_bytes() == before and not list(dst.parent.glob(".clip-*"))


@pytest.mark.parametrize("sample_rate", [24_000, 48_000])
def test_listening_clip_seeks_inside_aac_before_the_requested_attack(
    tmp_path: Path, sample_rate: int,
) -> None:
    src = tmp_path / "synth.flac"
    samples = _sine_stereo(0.3, duration_s=8)
    samples[: round(4.35 * 44100)] = 0
    sf.write(src, samples, 44100)
    preview = tmp_path / "synth.m4a"
    encode_aac_preview(src, preview)
    clip = encode_listening_clip(
        preview, tmp_path / "trial.mp3", start=4.25, duration=2.8, sample_rate=sample_rate,
    )
    decoded, rate = sf.read(clip)
    assert rate == sample_rate
    assert len(decoded) == round(2.8 * rate)
    assert decoded[: round(0.08 * rate)].std() < 0.01
    assert decoded[round(0.11 * rate) : round(0.14 * rate)].std() > 0.1
    # Two seconds remain. At 48 kHz a fixed 24 kHz length check would accept them.
    with pytest.raises(ValueError, match="beyond"):
        encode_listening_clip(preview, clip, start=6, duration=3, sample_rate=sample_rate)


def test_listening_clip_rejects_unsafe_requests(tmp_path: Path) -> None:
    src = tmp_path / "source.mp3"
    src.write_bytes(b"unchanged")
    for start, duration in [(-1, 2), (float("nan"), 1), (0, 0), (0, 5.1), (0, float("nan"))]:
        with pytest.raises(ValueError):
            encode_listening_clip(src, tmp_path / "out.mp3", start=start, duration=duration)
    for target in [src, tmp_path / "out.wav", tmp_path / "out.flac"]:
        with pytest.raises(ValueError):
            encode_listening_clip(src, target, start=0)
    assert src.read_bytes() == b"unchanged"


def test_studio_presets_groups_lyrics_and_recursive_pages_staging(tmp_path: Path) -> None:
    import json
    import re

    pub = _load_publish_module()
    root = tmp_path / "room"
    (root / "audio").mkdir(parents=True)
    (root / "estimates/audio").mkdir(parents=True)
    (root / "source").mkdir(parents=True)

    for rel, freq in [
        ("audio/ref.wav", 220.0),
        ("audio/play.wav", 240.0),
        ("audio/vox.wav", 440.0),
        ("audio/kick.wav", 80.0),
        ("estimates/audio/mix.wav", 220.0),
        ("estimates/audio/stem.wav", 330.0),
    ]:
        wav = root / rel
        sf.write(wav, _sine_stereo(0.25, freq_hz=freq, duration_s=0.6), 44_100)
        encode_aac_preview(wav, wav.with_suffix(".m4a"))
        wav.unlink()

    # Keep a lossless raw take strictly as a download item to test skip_lossless_downloads.
    sf.write(root / "source/raw_take.flac", _sine_stereo(0.2, duration_s=0.2), 44_100)
    # Tiny 1x1 PNG artwork fixture inside root.
    png_1x1 = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"
        b"\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
        b"\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    (root / "cover.png").write_bytes(png_1x1)

    # Companion nested estimates subpage referencing its own nested audio files.
    build_page(
        root / "estimates",
        Session(
            "Estimates",
            (
                AudioOption("mix", "Mix", "audio/mix.m4a"),
                AudioOption("stem", "Stem", "audio/stem.m4a"),
            ),
            "mix",
        ),
    )

    page = build_studio_page(
        root,
        title="Preset Studio Room",
        editions=[
            EditionSpec("ref", "Reference", "audio/ref.m4a"),
            EditionSpec("play", "Replay", "audio/play.m4a"),
        ],
        default_edition="play",
        parts=[
            PartSpec("vox", "Voice", group="Vocals", color="#e87d4a", stems={"ref": "audio/vox.m4a", "play": "audio/vox.m4a"}),
            PartSpec("kick", "Kick", group="Rhythm & Bass", kind="drums", color="#6eaee8", stems={"play": "audio/kick.m4a"}),
        ],
        passages=[
            PassageSpec("p1", "Intro", 0.0, 0.3, section="Intro"),
            PassageSpec("p2", "Hook", 0.3, 0.6, section="Chorus"),
        ],
        preset="obsidian-club",
        lyrics=[
            {"start": 0.05, "end": 0.25, "words": [{"start": 0.05, "word": "Hello"}], "role": "lead"},
            {"start": 0.32, "end": 0.50, "take": "chop", "role": "echo"},
        ],
        estimates_href="estimates/index.html",
        estimates_label="Model estimates",
        initial_seek_s=0.15,
        artwork="cover.png",
        downloads=[{"label": "Raw take", "path": "source/raw_take.flac"}],
    )
    assert cli_main(["audition", "verify", str(root), "--reconstruction", "audio/ref.m4a", "audio/play.m4a"]) == 0
    txt = page.read_text(encoding="utf-8")
    assert ':root[data-theme="dark"]' in txt and ':root[data-theme="light"]' in txt
    data = json.loads(re.search(r'id="setloom-audition-data"[^>]*>(.*?)</script>', txt, re.S).group(1))
    pres = data["presentation"]
    assert pres["defaultTheme"] == "dark"
    assert pres["initialSeekSeconds"] == 0.15
    assert pres["estimatesHref"] == "estimates/index.html"
    assert pres["artwork"] == "cover.png"
    assert pres["parts"][0]["group"] == "Vocals"
    assert pres["passages"][1]["section"] == "Chorus"
    assert len(pres["lyrics"]) == 2 and pres["lyrics"][1]["words"][0][1] == "Vocal chop"
    assert "waveform" not in pres and "waveforms" not in pres  # deduplicated master waveform
    assert "raw_take.flac" not in txt  # build_studio_page strips lossless downloads automatically
    assert "score-midi-link" not in txt  # no per-stem download button in preview UI

    # Studio rooms ship storage-efficient compressed previews only, so Pages staging succeeds
    # directly while recursively pulling estimates/index.html and its nested audio assets.
    staged = tmp_path / "ok-out/public"
    receipt = pub.stage_bundle(
        root,
        staged,
        project="setloom",
        branch="ok",
    )
    staged_paths = {row["path"] for row in receipt["assets"]}
    assert "cover.png" in staged_paths
    assert "estimates/index.html" in staged_paths
    assert "estimates/audio/mix.m4a" in staged_paths
    assert "estimates/audio/stem.m4a" in staged_paths
    assert "source/raw_take.flac" not in staged_paths

    # Legacy/custom build_page rooms that still declare a lossless download are refused by
    # default and stripped cleanly (including removing the dead HTML link) with skip_lossless_downloads.
    legacy = tmp_path / "legacy-room"
    (legacy / "audio").mkdir(parents=True)
    (legacy / "source").mkdir(parents=True)
    sf.write(legacy / "source/raw_take.flac", _sine_stereo(0.2, duration_s=0.2), 44_100)
    (legacy / "audio/mix.m4a").write_bytes((root / "audio/ref.m4a").read_bytes())
    build_page(
        legacy,
        Session("Legacy", (AudioOption("mix", "Mix", "audio/mix.m4a"),), "mix"),
        presentation={"downloads": [{"label": "Raw take", "path": "source/raw_take.flac"}]},
    )
    with pytest.raises(ValueError, match="Refusing lossless"):
        pub.stage_bundle(legacy, tmp_path / "legacy-fail/public", project="setloom", branch="fail")
    legacy_staged = tmp_path / "legacy-ok/public"
    legacy_receipt = pub.stage_bundle(
        legacy,
        legacy_staged,
        project="setloom",
        branch="legacy",
        skip_lossless_downloads=True,
    )
    assert legacy_receipt["skipped_lossless_downloads"] == ["source/raw_take.flac"]
    assert "raw_take.flac" not in (legacy_staged / "index.html").read_text(encoding="utf-8")
    assert "raw_take.flac" in (legacy / "index.html").read_text(encoding="utf-8")


def test_vbr_preview_encoding_shrinks_silent_stems_and_reuses_fingerprint(tmp_path: Path) -> None:
    sr = 44_100
    sparse = np.zeros((sr * 12, 2), dtype=np.float32)
    t = np.arange(int(sr * 1.5), dtype=np.float32) / sr
    burst = (0.3 * np.sin(2.0 * np.pi * 440.0 * t)).astype(np.float32)
    sparse[sr * 5 : sr * 5 + len(burst), 0] = burst
    sparse[sr * 5 : sr * 5 + len(burst), 1] = burst
    src = tmp_path / "sparse.wav"
    sf.write(src, sparse, sr, subtype="FLOAT")

    cbr_m4a = encode_aac_preview(src, tmp_path / "cbr.m4a", bitrate="256k")
    vbr_m4a = encode_aac_preview(src, tmp_path / "vbr.m4a")
    vbr_mp3 = encode_mp3_preview(src, tmp_path / "vbr.mp3")
    auto_mp3 = encode_preview(src, tmp_path / "auto.mp3")

    cbr_bytes = cbr_m4a.stat().st_size
    assert vbr_m4a.stat().st_size < cbr_bytes * 0.55
    assert vbr_mp3.stat().st_size < cbr_bytes * 0.55
    assert auto_mp3.stat().st_size == vbr_mp3.stat().st_size

    # Second call with identical inputs reuses the tagged preview without re-encoding.
    mtime_before = vbr_mp3.stat().st_mtime_ns
    encode_mp3_preview(src, vbr_mp3)
    assert vbr_mp3.stat().st_mtime_ns == mtime_before


def test_deck_waveforms_separate_the_bands_and_share_one_scale(tmp_path):
    for name, amplitude in (("loud", 0.4), ("quiet", 0.2)):
        low = _sine_stereo(amplitude, 60.0, 1.0)
        high = _sine_stereo(amplitude, 6000.0, 1.0)
        sf.write(tmp_path / f"{name}.wav", np.concatenate([low, high]), 44_100)
    page = build_studio_page(
        tmp_path,
        title="Decks",
        editions=[EditionSpec("a", "Loud", "loud.wav"), EditionSpec("b", "Quiet", "quiet.wav")],
    )
    payload = page.read_text().split('type="application/json">')[1].split("</script>")[0]
    bands = json.loads(payload)["presentation"]["bands"]
    loud, quiet = (
        np.frombuffer(base64.b64decode(bands["peaks"][f"{key}:full"]), np.uint8).reshape(-1, 3)
        for key in "ab"
    )
    assert len(loud) == 2 * bands["rate"]
    first, second = loud[20:130].mean(axis=0), loud[170:280].mean(axis=0)
    assert first[0] > 230 and first[2] < 20
    assert second[2] > 230 and second[0] < 20
    assert quiet[20:130, 0].mean() == pytest.approx(first[0] / 2, abs=4)


def test_a_group_is_compared_with_one_stem_and_mixed_from_its_parts(tmp_path, capsys):
    for name, amplitude, pitch in (
        ("mix", 0.4, 220.0), ("stem", 0.3, 220.0), ("lead", 0.2, 220.0), ("pluck", 0.4, 1500.0), ("bass", 0.2, 60.0)
    ):
        sf.write(tmp_path / f"{name}.wav", _sine_stereo(amplitude, pitch, 1.0), 44_100)

    def build(groups, without=None, also=None):
        parts = [
            PartSpec("bass", "Bass", stems={"b": "bass.wav"}),
            PartSpec("lead", "Lead", stems={"b": "lead.wav"}),
            PartSpec("pluck", "Pluck", stems={"b": "pluck.wav"}, stem_gains={"b": 0.5}),
        ]
        parts = [part for part in parts if part.id != without]
        if also:
            parts.append(PartSpec(also, also.title(), stems={"b": "lead.wav"}))
        page = build_studio_page(
            tmp_path,
            title="Groups",
            editions=[EditionSpec("a", "Reference", "mix.wav"), EditionSpec("b", "Replay", "mix.wav")],
            parts=parts,
            groups=groups,
        )
        return json.loads(page.read_text().split('type="application/json">')[1].split("</script>")[0])

    data = build([
        GroupSpec("synth", "Synth", ["lead", "pluck"], {"a": "stem.wav"}),
        GroupSpec("low", "Low", ["bass"], {"a": "stem.wav"}),
    ])
    view = data["presentation"]
    synth, low = view["groups"]
    assert synth["options"] == {"a": "a:group:synth", "b": "b:group:synth"}
    assert [part["id"] for part in view["parts"]] == ["lead", "pluck", "bass"]
    assert [part["number"] for part in view["parts"]] == [1, 2, 3]
    # A group of one part hands its stem to that part.
    assert set(low["options"].values()) == {None}
    assert view["parts"][2]["options"] == {"a": "a:bass", "b": "b:bass"}
    # Both parts are in the mixture at the gains they play at: 0.2 and half of 0.4.
    heard = _tones(tmp_path / "audition/group-synth-b.mp3", 220, 1500)
    assert heard == pytest.approx([0.2, 0.2], abs=0.01)
    # The stem and the mixture are drawn at one scale.
    ours, theirs = (
        np.frombuffer(base64.b64decode(view["partLevels"]["peaks"][f"{ed}:group:synth"]), np.uint8)
        for ed in "ba"
    )
    assert np.median(theirs) / np.median(ours) == pytest.approx(0.75, abs=0.05)
    capsys.readouterr()
    assert cli_main(["audition", "parts", str(tmp_path), "2"]) == 0
    said = capsys.readouterr().out
    assert "2  Pluck  (pluck, Synth)" in said and "Lead" not in said
    assert "Reference: stem.wav, shared by the group" in said and "Replay: pluck.wav" in said
    assert cli_main(["audition", "parts", str(tmp_path), "9"]) == 1
    # A number stays with its part when the groups change.
    turned = build([GroupSpec("low", "Low", ["bass"]), GroupSpec("synth", "Synth", ["pluck", "lead"])])
    numbers = {part["id"]: part["number"] for part in turned["presentation"]["parts"]}
    assert numbers == {"lead": 1, "pluck": 2, "bass": 3}
    # A part that has left keeps its number, for when it comes back.
    fewer = build([GroupSpec("low", "Low", ["bass"])], without="pluck", also="flute")
    assert {p["id"]: p["number"] for p in fewer["presentation"]["parts"]} == {
        "bass": 3, "lead": 1, "flute": 4
    }
    again = build([])
    assert {p["id"]: p["number"] for p in again["presentation"]["parts"]}["pluck"] == 2
    escape = f"{tmp_path.name}-out"
    with pytest.raises(ValueError, match="file name"):
        build([GroupSpec(f"x/../../../{escape}", "Out", ["lead", "pluck"])])
    assert not list(tmp_path.parent.glob(f"{escape}*"))
    with pytest.raises(ValueError, match="id of its own"):
        build([], also="lead")
    for wrong in (["lead", "nobody"], ["lead", "lead"]):
        with pytest.raises(ValueError, match="known parts"):
            build([GroupSpec("synth", "Synth", wrong)])


def _tones(path, *pitches):
    """How loud each pitch is in the left channel of a recording, as the amplitude of its sine."""
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", "44100", "-"],
        check=True, capture_output=True,
    ).stdout
    left = np.frombuffer(raw, "<f4").reshape(-1, 2)[4_410:39_690, 0]
    time = np.arange(left.size) / 44_100
    return [2 * abs(np.mean(left * np.exp(-2j * np.pi * hz * time))) for hz in pitches]


def test_a_sum_keeps_the_level_of_mono_and_slow_recordings(tmp_path):
    slow = np.arange(22_050) / 22_050
    sf.write(tmp_path / "mono.wav", 0.2 * np.sin(2 * np.pi * 330 * slow), 22_050)
    sf.write(tmp_path / "stereo.wav", _sine_stereo(0.3, 9000.0, 1.0), 44_100)
    target = tmp_path / "sum.mp3"
    with ThreadPoolExecutor(4) as pool:
        sources = [(tmp_path / "mono.wav", 1.0), (tmp_path / "stereo.wav", 0.5)]
        assert set(pool.map(lambda _: sum_recordings(sources, target), range(4))) == {target}
    assert sf.info(target).channels == 2 and sf.info(target).samplerate == 44_100
    assert _tones(target, 330, 9000) == pytest.approx([0.2, 0.15], abs=0.01)
    assert not list(tmp_path.glob(".*"))  # nothing half-made is left behind


def test_a_part_keeps_its_own_gain_in_a_group_of_one_and_a_rare_one_stays_visible(tmp_path):
    rare = np.zeros((44_100 * 60, 2))
    rare[44_100:48_510] = 0.3
    rare[:, 0] += 1e-4
    sf.write(tmp_path / "rare.wav", rare, 44_100)
    page = build_studio_page(
        tmp_path,
        title="Rare",
        editions=[EditionSpec("a", "Reference", "rare.wav"), EditionSpec("b", "Replay", "rare.wav")],
        parts=[PartSpec("hit", "Hit", stems={"a": "rare.wav", "b": "rare.wav"})],
        groups=[GroupSpec("hits", "Hits", ["hit"], {"a": "rare.wav"}, stem_gains={"a": 0.25})],
    )
    data = json.loads(page.read_text().split('type="application/json">')[1].split("</script>")[0])
    gains = {option["id"]: option["gain"] for option in data["session"]["options"]}
    assert gains["a:hit"] == 1
    packed = data["presentation"]["partLevels"]
    drawn = np.frombuffer(base64.b64decode(packed["peaks"]["a:hit"]), np.uint8)
    assert drawn[packed["rate"] : packed["rate"] + 5].min() > 200 and np.median(drawn) < 5


def test_studio_modularity_extra_css_shader_script_and_fps(tmp_path: Path) -> None:
    import json
    import re

    root = tmp_path / "custom-room"
    (root / "audio").mkdir(parents=True)
    (root / "audition").mkdir(parents=True)
    wav = root / "audio/mix.wav"
    sf.write(wav, _sine_stereo(0.25, duration_s=0.6), 44_100)
    encode_mp3_preview(wav, root / "audio/mix.mp3")
    wav.unlink()

    (root / "audition/theme.css").write_text(".room { letter-spacing: 0.01em; }\n", encoding="utf-8")
    (root / "audition/stage.glsl").write_text(
        "precision mediump float; uniform vec3 uBg; void main(){ gl_FragColor = vec4(uBg, 1.0); }\n",
        encoding="utf-8",
    )
    (root / "audition/hook.js").write_text("globalThis.__customRoomHook = true;\n", encoding="utf-8")
    spec = root / "audition/studio.json"
    spec.write_text(
        json.dumps(
            {
                "title": "Modular Song",
                "editions": [{"id": "play", "label": "Replay", "mix_path": "audio/mix.mp3"}],
                "extra_css_path": "audition/theme.css",
                "visual_shader_path": "audition/stage.glsl",
                "extra_script_path": "audition/hook.js",
                "visual_fps": 24,
                "visual_enabled": True,
                "default_waveform_mode": "spectral",
            }
        ),
        encoding="utf-8",
    )
    page = build_studio_from_spec(spec)
    assert cli_main(["audition", "verify", str(root)]) == 0
    txt = page.read_text(encoding="utf-8")
    assert ".room { letter-spacing: 0.01em; }" in txt
    assert "globalThis.__customRoomHook = true;" in txt
    data = json.loads(re.search(r'id="setloom-audition-data"[^>]*>(.*?)</script>', txt, re.S).group(1))
    pres = data["presentation"]
    assert pres["visualFps"] == 24
    assert pres["visualEnabled"] is True
    assert pres["defaultWaveformMode"] == "spectral"
    assert "gl_FragColor" in pres["visualShader"]


def test_encode_preview_array_hardlink_cache_caf_cleanup_and_noop_html_skip(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import os

    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    pub = _load_publish_module()
    sr = 44_100
    arr_loud = _sine_stereo(0.45, duration_s=1.2)
    arr_quiet = _sine_stereo(0.15, duration_s=1.2)

    target_lufs, gains = matched_preview_gains(
        {"loud": arr_loud, "quiet": (arr_quiet, sr)}, sample_rate=sr, ceiling_lufs=-16.0
    )
    assert target_lufs <= -16.0 and gains["quiet"] > gains["loud"]

    room1 = tmp_path / "room1"
    room2 = tmp_path / "room2"
    m4a_1 = encode_preview_array(arr_loud, sr, room1 / "audio/mix.m4a", gain_db=gains["loud"])
    mp3_1 = encode_preview_array(arr_quiet, sr, room1 / "audio/stem.mp3", gain_db=gains["quiet"])
    assert m4a_1.is_file() and mp3_1.is_file()

    # Encoding the exact same buffer into a sibling room links from cache without re-encoding.
    m4a_2 = encode_preview_array(arr_loud, sr, room2 / "audio/mix.m4a", gain_db=gains["loud"])
    assert os.stat(m4a_1).st_ino == os.stat(m4a_2).st_ino

    # Rebuilding an identical page preserves index.html mtime without rewriting disk.
    page1 = build_page(room1, Session("R1", (AudioOption("m", "Mix", "audio/mix.m4a"),), "m"))
    mtime1 = page1.stat().st_mtime_ns
    build_page(room1, Session("R1", (AudioOption("m", "Mix", "audio/mix.m4a"),), "m"))
    assert page1.stat().st_mtime_ns == mtime1

    # Pages staging hardlinks same-volume media assets instead of copying bytes.
    staged = tmp_path / "staged/public"
    pub.stage_bundle(room1, staged, project="setloom", branch="hl")
    assert os.stat(m4a_1).st_ino == os.stat(staged / "audio/mix.m4a").st_ino

    # CAF float32 scratch files can be compacted to FLAC or pruned cleanly.
    caf = tmp_path / "scratch/lead-dry.caf"
    caf.parent.mkdir(parents=True)
    sf.write(caf, _sine_stereo(0.3, duration_s=0.2), sr, format="CAF", subtype="FLOAT")
    flac_out, err = compact_wav_to_flac(caf)
    assert flac_out.is_file() and err <= 1.3e-7
    removed = prune_estimate_audio(caf.parent)
    assert sorted(p.name for p in removed) == ["lead-dry.caf", "lead-dry.flac"]


def test_build_studio_page_merges_dual_polarity_token_dicts(tmp_path: Path) -> None:
    from setloom.audition.studio import EditionSpec, build_studio_page

    sr = 44_100
    encode_preview_array(_sine_stereo(0.25, duration_s=0.6), sr, tmp_path / "audio/ref.m4a")
    encode_preview_array(_sine_stereo(0.25, duration_s=0.6), sr, tmp_path / "audio/play.m4a")
    page = build_studio_page(
        tmp_path,
        title="Dual Polarity Token Test",
        editions=[
            EditionSpec("ref", "Reference", "audio/ref.m4a"),
            EditionSpec("play", "Replay", "audio/play.m4a"),
        ],
        default_edition="play",
        preset="obsidian-club",
        tokens={
            "dark": {"paper": "#080b10", "accent": "#7fd8f5"},
            "light": {"paper": "#f9fafa", "accent": "#1d6f93"},
        },
    )
    html_text = page.read_text()
    assert "--audition-dark:" not in html_text
    assert "--audition-light:" not in html_text
    assert "--audition-paper: #080b10;" in html_text
    assert "--audition-accent: #7fd8f5;" in html_text
    assert "--audition-paper: #f9fafa;" in html_text
    assert "--audition-accent: #1d6f93;" in html_text


@pytest.mark.parametrize("suffix", [".json", ".npy"])
def test_an_interrupted_projection_write_leaves_nothing(tmp_path, monkeypatch, suffix) -> None:
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    sf.write(tmp_path / "mix.wav", _sine_stereo(0.25, duration_s=0.6), 44_100)
    encode_mp3_preview(tmp_path / "mix.wav", tmp_path / "room/mix.mp3")
    replace = Path.replace

    def interrupted(self, target):
        if Path(target).suffix == suffix and Path(target).parent.name == "projections":
            assert self.stat().st_size
            raise KeyboardInterrupt
        return replace(self, target)

    monkeypatch.setattr(Path, "replace", interrupted)
    with pytest.raises(KeyboardInterrupt):
        build_studio_page(
            tmp_path / "room", title="Room", editions=[EditionSpec("a", "A", "mix.mp3")]
        )
    left = list((tmp_path / "cache/projections").iterdir())
    assert not [p for p in left if p.suffix == suffix or p.name.startswith(".")]


def test_prune_cache_counts_first_and_never_touches_a_room(tmp_path, monkeypatch, capsys) -> None:
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    assert cli_main(["audition", "prune-cache", "--delete"]) == 0  # nothing is cached yet
    tones = {name: _sine_stereo(0.25, freq_hz=hz) for name, hz in [("used", 220.0), ("old", 330.0), ("new", 440.0)]}
    rooms = {
        name: encode_preview_array(tone, 44_100, tmp_path / f"room/{name}.mp3")
        for name, tone in tones.items()
    }
    cache = tmp_path / "cache/previews"
    cached = {name: next(p for p in cache.iterdir() if p.samefile(room)) for name, room in rooms.items()}
    past = time.time() - 7200
    for name in ("used", "old"):
        os.utime(cached[name], (past, past))
    for name in ("old", "new"):
        rooms[name].unlink()
    (cache / "elsewhere.mp3").symlink_to(rooms["used"])
    heard = rooms["used"].read_bytes()
    everything = sorted(cache.iterdir())
    capsys.readouterr()

    assert cli_main(["audition", "prune-cache"]) == 0
    said = capsys.readouterr().out
    assert said.startswith("1 cached previews") and "Nothing was deleted" in said
    assert sorted(cache.iterdir()) == everything

    assert cli_main(["audition", "prune-cache", "--delete"]) == 0
    assert capsys.readouterr().out.startswith("Deleted 1 ")
    # The file from a build that may still be running stays, and so does the one a room plays.
    assert set(everything) - set(cache.iterdir()) == {cached["old"]}
    assert rooms["used"].read_bytes() == heard
    # A removed preview is simply encoded again.
    assert encode_preview_array(tones["old"], 44_100, rooms["old"]).is_file() and cached["old"].is_file()
