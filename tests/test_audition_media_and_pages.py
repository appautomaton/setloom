# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for audition media preparation, FLAC compaction, and Pages staging security."""

from __future__ import annotations

import importlib.util
import subprocess
from pathlib import Path

import mido
import numpy as np
import pytest
import soundfile as sf

from setloom.audio import measure_loudness
from setloom.audition import (
    AudioOption,
    EditionSpec,
    PartSpec,
    PassageSpec,
    Session,
    build_page,
    build_studio_from_spec,
    build_studio_page,
    compact_wav_to_flac,
    encode_aac_preview,
    encode_listening_clip,
    matched_preview_gains,
    midi_lane_summary,
    midi_notes_projection,
    prune_estimate_audio,
    spectral_lane_summary,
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

    def assemble(mixes, default="0"):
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
    assemble(["0", "1"], default="1")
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
    encode_aac_preview(raw_wav, root / "audio/mix.m4a")
    build_page(root, Session("Song", (AudioOption("mix", "Mix", "audio/mix.m4a"),), "mix"))

    fake_secret = "cf_secret_token_9876543210"
    env_file = tmp_path / ".env.test"
    env_file.write_text(
        f"CLOUDFLARE_API_TOKEN={fake_secret}\nCLOUDFLARE_ACCOUNT_ID=acct_1234567890\n",
        encoding="utf-8",
    )

    out_dir = tmp_path / "publish/public"
    receipt = pub.stage_bundle(
        root, out_dir, project="setloom", branch="song-preview", env_file=env_file
    )
    assert receipt["file_count"] == 2
    assert sorted(r["path"] for r in receipt["assets"]) == ["audio/mix.m4a", "index.html"]
    assert not (out_dir / "source").exists()

    # Injecting a credential into HTML must abort staging without leaking the secret.
    leaked_root = tmp_path / "leaked"
    shutil_audio = leaked_root / "audio/mix.m4a"
    shutil_audio.parent.mkdir(parents=True)
    shutil_audio.write_bytes((root / "audio/mix.m4a").read_bytes())
    build_page(
        leaked_root,
        Session("Leaked", (AudioOption("mix", "Mix", "audio/mix.m4a"),), "mix"),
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


def test_listening_clip_seeks_inside_aac_before_the_requested_attack(tmp_path: Path) -> None:
    src = tmp_path / "synth.flac"
    samples = _sine_stereo(0.3, duration_s=8)
    samples[: round(4.35 * 44100)] = 0
    sf.write(src, samples, 44100)
    preview = tmp_path / "synth.m4a"
    encode_aac_preview(src, preview)
    clip = encode_listening_clip(preview, tmp_path / "trial.mp3", start=4.25, duration=2.8)
    decoded, rate = sf.read(clip)
    assert len(decoded) == round(2.8 * rate)
    assert decoded[: round(0.08 * rate)].std() < 0.01
    assert decoded[round(0.11 * rate) : round(0.14 * rate)].std() > 0.1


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
