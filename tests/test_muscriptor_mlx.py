# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for native MLX MuScriptor transcription and CLI integration."""

from __future__ import annotations

import json
from pathlib import Path

import mido
import numpy as np
import pytest
import soundfile as sf
from gpu_probe import needs_gpu

from setloom.cli import main as cli_main
from setloom.transcription.muscriptor_mlx import (
    DRUM_PROGRAM,
    MT3Vocab,
    MuScriptorNote,
    _ChunkStateTracker,
    estimate_steady_grid_lag_s,
    recover_stem_velocities,
    resolve_instrument_names,
    resolve_stem_conditioning,
    write_muscriptor_events_json,
    write_muscriptor_midi,
)


def test_stem_guardrail_lag_and_velocity_recovery() -> None:
    assert resolve_stem_conditioning("stems/drums.wav") == ["drums"]
    assert resolve_stem_conditioning("02_bass-estimate.wav") == ["electric_bass", "acoustic_bass"]
    with pytest.raises(ValueError, match="Separate with"):
        resolve_stem_conditioning("full_mix_song.mp3")
    with pytest.raises(ValueError, match="does not transcribe sung"):
        resolve_stem_conditioning("vocals.wav")

    # Steady 120 BPM (0.5s beat, 0.125s 16th) with +18 ms systematic model lag
    notes = [
        MuScriptorNote(
            pitch=36,
            start_s=i * 0.25 + 0.018,
            end_s=i * 0.25 + 0.028,
            instrument="drums",
            program=DRUM_PROGRAM,
            is_drum=True,
        )
        for i in range(12)
    ]
    lag = estimate_steady_grid_lag_s(notes, bpm=120.0, grid_origin_s=0.0)
    assert lag == pytest.approx(0.018, abs=1e-3)

    # Dynamic velocity recovery from soft ghost note vs loud accent
    mono = np.zeros(16000 * 4, dtype=np.float32)
    for idx, n in enumerate(notes):
        s0 = round(n.start_s * 16000)
        amp = 0.05 if idx % 2 == 1 else 0.85
        mono[s0 : s0 + 200] = amp
    recover_stem_velocities(notes, mono)
    assert notes[0].velocity > notes[1].velocity + 30


def test_resolve_instrument_names_and_vocab_masking() -> None:
    resolved = resolve_instrument_names(["electric_bass", "synth_lead", "drums"])
    assert resolved == ["electric_bass", "synth_lead", "drums"]
    assert resolve_instrument_names(["timp"]) == ["timpani"]

    with pytest.raises(ValueError, match="Ambiguous"):
        resolve_instrument_names(["guitar"])

    vocab = MT3Vocab()
    forbidden = set(vocab.forbidden_token_ids(["electric_bass", "drums"]))
    bass_prog = vocab.name_to_program["electric_bass"]
    piano_prog = vocab.name_to_program["acoustic_piano"]
    assert vocab.token_index[("program", bass_prog)] not in forbidden
    assert vocab.token_index[("program", piano_prog)] in forbidden
    assert vocab.token_index[("drum", 36)] not in forbidden

    forbidden_no_drums = set(vocab.forbidden_token_ids(["electric_bass"]))
    assert vocab.token_index[("drum", 36)] in forbidden_no_drums


def test_chunk_state_tracker_tie_prologue_and_drums() -> None:
    vocab = MT3Vocab()
    tracker = _ChunkStateTracker(vocab)
    bass_prog = vocab.name_to_program["electric_bass"]

    # Chunk 0: open bass C2 (pitch 36) at 1.0s and emit kick drum at 2.0s; leave bass open across boundary.
    tracker.start_chunk(0.0, 5.0)
    tracker.feed_token(vocab.token_index[("tie", 0)])
    tracker.feed_token(vocab.token_index[("shift", 100)])
    tracker.feed_token(vocab.token_index[("program", bass_prog)])
    tracker.feed_token(vocab.token_index[("velocity", 1)])
    tracker.feed_token(vocab.token_index[("pitch", 36)])
    tracker.feed_token(vocab.token_index[("shift", 200)])
    tracker.feed_token(vocab.token_index[("drum", 36)])

    assert tracker.open_keys() == [(bass_prog, 36)]
    tie_tokens = vocab.tie_section_token_ids(tracker.open_keys())

    # Chunk 1: teacher-force tie prologue, then close bass C2 at 6.5s (shift 150).
    tracker.start_chunk(5.0, None)
    for tok in tie_tokens:
        tracker.feed_token(tok)
    tracker.feed_token(vocab.token_index[("shift", 150)])
    tracker.feed_token(vocab.token_index[("program", bass_prog)])
    tracker.feed_token(vocab.token_index[("velocity", 0)])
    tracker.feed_token(vocab.token_index[("pitch", 36)])

    notes = tracker.finish()
    assert len(notes) == 2
    bass_note = next(n for n in notes if not n.is_drum)
    drum_note = next(n for n in notes if n.is_drum)
    assert bass_note.instrument == "electric_bass"
    assert bass_note.pitch == 36
    assert bass_note.start_s == pytest.approx(1.0)
    assert bass_note.end_s == pytest.approx(6.5)
    assert drum_note.program == DRUM_PROGRAM
    assert drum_note.start_s == pytest.approx(2.0)


def test_midi_and_json_writers(tmp_path: Path) -> None:
    notes = [
        MuScriptorNote(pitch=36, start_s=0.5, end_s=1.0, instrument="electric_bass", program=33, is_drum=False),
        MuScriptorNote(pitch=36, start_s=0.5, end_s=0.51, instrument="drums", program=DRUM_PROGRAM, is_drum=True),
    ]
    midi_path = write_muscriptor_midi(notes, tmp_path / "out.mid", bpm=120.0)
    json_path = write_muscriptor_events_json(notes, tmp_path / "out.json")

    mid = mido.MidiFile(str(midi_path))
    assert mid.type == 1
    assert len(mid.tracks) == 3  # meta + bass + drums
    now, played = 0.0, []
    for message in mid:  # iterating a MidiFile yields delta times in seconds
        now += message.time
        if message.type in ("note_on", "note_off"):
            played.append((message.type, message.channel, message.note, round(now, 2)))
    assert sorted(played) == [
        ("note_off", 0, 36, 1.0),
        ("note_off", 9, 36, 0.51),
        ("note_on", 0, 36, 0.5),
        ("note_on", 9, 36, 0.5),
    ]
    data = json.loads(json_path.read_text())
    assert len(data) == 2
    assert {d["instrument"] for d in data} == {"electric_bass", "drums"}


@needs_gpu
def test_mlx_runner_and_cli_with_synthetic_checkpoint(tmp_path: Path) -> None:
    from safetensors.numpy import save_file

    dim, heads, layers, card = 64, 4, 2, 1395
    ckpt_dir = tmp_path / "tiny-muscriptor"
    ckpt_dir.mkdir()
    (ckpt_dir / "config.json").write_text(
        json.dumps({"dim": dim, "num_heads": heads, "num_layers": layers, "card": card})
    )

    rng = np.random.default_rng(42)

    def randf(*shape: int) -> np.ndarray:
        return (rng.standard_normal(shape) * 0.02).astype(np.float32)

    tensors: dict[str, np.ndarray] = {
        "condition_provider.conditioners.dataset_name.embed.weight": randf(5, dim),
        "condition_provider.conditioners.instrument_group.embed.weight": randf(1001, dim),
        "condition_provider.conditioners.self_wav.mel_spec_transform.mel_scale.fb": np.ones((1025, 512), dtype=np.float32) * 0.001,
        "condition_provider.conditioners.self_wav.mel_spec_transform.spectrogram.window": np.hanning(2048).astype(np.float32),
        "condition_provider.conditioners.self_wav.output_proj.bias": np.zeros((dim,), dtype=np.float32),
        "condition_provider.conditioners.self_wav.output_proj.weight": randf(dim, 512),
        "emb.0.weight": randf(card + 1, dim),
        "linears.0.weight": np.zeros((card, dim), dtype=np.float32),
        "out_norm.bias": np.zeros((dim,), dtype=np.float32),
        "out_norm.weight": np.ones((dim,), dtype=np.float32),
    }
    # Bias token 1 (EOS) via out_norm.bias @ lm_head so synthetic decode terminates cleanly on step 1.
    tensors["out_norm.bias"][0] = 10.0
    tensors["linears.0.weight"][1, 0] = 10.0

    for i in range(layers):
        p = f"transformer.layers.{i}"
        tensors[f"{p}.norm1.weight"] = np.ones((dim,), dtype=np.float32)
        tensors[f"{p}.norm1.bias"] = np.zeros((dim,), dtype=np.float32)
        tensors[f"{p}.self_attn.in_proj_weight"] = randf(3 * dim, dim)
        tensors[f"{p}.self_attn.out_proj.weight"] = randf(dim, dim)
        tensors[f"{p}.norm2.weight"] = np.ones((dim,), dtype=np.float32)
        tensors[f"{p}.norm2.bias"] = np.zeros((dim,), dtype=np.float32)
        tensors[f"{p}.linear1.weight"] = randf(4 * dim, dim)
        tensors[f"{p}.linear2.weight"] = randf(dim, 4 * dim)

    save_file(tensors, str(ckpt_dir / "model.safetensors"))

    wav_path = tmp_path / "tone.wav"
    sr = 44100
    t = np.linspace(0, 1.0, sr, endpoint=False, dtype=np.float32)
    sf.write(str(wav_path), 0.1 * np.sin(2 * np.pi * 220.0 * t), sr)

    out_mid = tmp_path / "cli.mid"
    out_json = tmp_path / "cli.json"
    rc = cli_main(
        [
            "transcribe",
            str(wav_path),
            "--engine",
            "muscriptor",
            "--model-path",
            str(ckpt_dir),
            "--instruments",
            "electric_bass,drums",
            "--out",
            str(out_mid),
            "--events",
            str(out_json),
        ]
    )
    assert rc == 0
    assert out_mid.is_file()
    assert out_json.is_file()
