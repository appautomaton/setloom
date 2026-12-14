# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise real MIDI import, time warps and audio without a model or private assets."""

import json
from pathlib import Path

import mido
import numpy as np
import pytest
import soundfile as sf

from setloom.cli import main
from setloom.voicebox_alignment import align_midi, _syllables
from setloom.voicebox_score import VoiceScore

RATE = 24000


def _speech(folder, words=None):
    t = np.arange(RATE) / RATE
    x = np.sin(2 * np.pi * 145 * t) * 0.16 + np.sin(2 * np.pi * 580 * t) * 0.05
    x[:2400] = np.diff(np.random.default_rng(5).normal(size=2401)) * 0.065
    sf.write(folder / "take.wav", x, RATE)
    words = words or [("Stay", 0, 1)]
    takes = [
        dict(
            id="line",
            clip="take.wav",
            words=[dict(word=w, start_s=s, end_s=e) for w, s, e in words],
        )
    ]
    path = folder / "manifest.json"
    path.write_text(json.dumps(dict(phrases=takes)))
    return path


def _midi(folder, notes, *, end, tempo=((0, 500000),), extra=False):
    """Notes are (absolute tick, duration, pitch, velocity)."""
    midi = mido.MidiFile(ticks_per_beat=480)
    conductor = midi.add_track()
    last = 0
    for tick, us in tempo:
        conductor.append(mido.MetaMessage("set_tempo", tempo=us, time=tick - last))
        last = tick
    track = midi.add_track("Lead")
    events = []
    for tick, duration, pitch, velocity in notes:
        events.extend([(tick, velocity, pitch), (tick + duration, 0, pitch)])
    last = 0
    for tick, velocity, note in sorted(events):
        track.append(mido.Message("note_on", time=tick - last, note=note, velocity=velocity))
        last = tick
    track.append(mido.MetaMessage("end_of_track", time=end - last))
    if extra:
        other = midi.add_track("Bass")
        other.extend(
            [mido.Message("note_on", note=40), mido.Message("note_off", note=40, time=end)]
        )
    path = folder / "melody.mid"
    midi.save(path)
    return path


def test_one_attack_three_pitches_and_exact_rests(tmp_path):
    manifest = _speech(tmp_path)
    midi = _midi(tmp_path, [(120, 480, 57, 100), (600, 480, 60, 90), (1320, 480, 64, 84)], end=1920)
    saved = tmp_path / "edit/score.json"
    audio = tmp_path / "test.wav"
    assert (
        main(
            [
                "voicebox",
                str(manifest),
                "--midi",
                str(midi),
                "--save-score",
                str(saved),
                "--out",
                str(audio),
            ]
        )
        == 0
    )
    score = VoiceScore.model_validate_json(saved.read_text())
    a, b = score.phrases
    assert a.audio == Path("../take.wav")
    assert a.notes == ((57.0, 1.0), (60.0, 1.0))
    assert a.velocities == (100, 90)
    assert a.time_map[-1][1] == b.time_map[0][1]
    assert 0.6 < b.time_map[0][1] < 0.8
    assert abs(a.time_map[1][1] - a.time_map[1][0] * 0.5) < 1e-5
    y, sr = sf.read(audio)
    assert sr == 44100 and len(y) == sr * 2
    for start, end in [(0, 0.125), (1.125, 1.375), (1.875, 2)]:
        assert not np.any(y[round(sr * start) : round(sr * end)])
    for t, f in [(0.34, 220), (0.79, 261.63), (1.6, 329.63)]:
        w = y[round(t * sr) : round((t + 0.2) * sr), 0]
        assert np.std(w) > 0.01
        spec = abs(np.fft.rfft(w * np.hanning(len(w)), n=sr))
        # The second partial can be louder than the fundamental. Verify the
        # intended pitch itself survives even when a formant favours its octave.
        fundamental = np.argmax(spec[: round(f * 1.4)])
        assert fundamental == pytest.approx(f, abs=1)
        assert spec[fundamental] > 0.15 * spec.max()
    again = tmp_path / "replay.wav"
    assert main(["voicebox", str(saved), "--out", str(again)]) == 0
    np.testing.assert_array_equal(sf.read(again)[0], y)


def test_uneven_tempo_and_track_selection(tmp_path):
    manifest = _speech(tmp_path)
    midi = _midi(
        tmp_path,
        [(0, 960, 60, 88), (1200, 480, 64, 109)],
        end=1920,
        tempo=[(0, 500000), (480, 1000000)],
        extra=True,
    )
    with pytest.raises(ValueError, match="--track"):
        align_midi(manifest, midi)
    score = align_midi(manifest, midi, track=1)
    a, b = score.phrases
    assert score.bpm == 120
    assert a.beats == pytest.approx(3)
    assert b.start_beat == pytest.approx(4)
    assert b.beats == pytest.approx(2)
    assert score.duration_beats == pytest.approx(7)
    assert align_midi(manifest, midi, track=2).phrases[0].notes[0][0] == 40


def test_multiple_takes_cadence_and_short_function_word(tmp_path):
    m = _speech(tmp_path, [("take", 0, 0.3), ("the", 0.3, 0.44), ("road", 0.44, 1)])
    notes = [
        (start + offset, 240, pitch, 100)
        for start in (0, 1680)
        for offset, pitch in [(0, 59), (240, 60), (480, 62), (720, 64), (960, 65)]
    ]
    score = align_midi(m, _midi(tmp_path, notes, end=3000), phrase_ids=["line", "line"])
    assert len(score.phrases) == 2
    for p in score.phrases:
        assert len(p.notes) == 5
        assert p.time_map[3] == pytest.approx((0.5, 0.3))
        assert p.time_map[6] == pytest.approx((1.0, 0.44))
        assert p.time_map[-1] == pytest.approx((2.5, 1.0))


def test_syllables_can_share_a_note_and_survive_collapsed_alignment(tmp_path):
    m = _speech(tmp_path, [("river", 0, 1), ("on", 1, 1)])
    midi = _midi(tmp_path, [(0, 960, 62, 70)], end=960)
    p = align_midi(m, midi).phrases[0]
    beats, seconds = np.array(p.time_map).T
    assert len(beats) == 10
    assert np.all(np.diff(beats) > 0) and np.all(np.diff(seconds) > 0)
    assert beats[-1] == 2 and seconds[-1] == 1
    assert 0.35 < seconds[6] < 0.75


def test_unambiguous_syllables():
    assert [_syllables(x) for x in ("月光", "neon", "skies", "understand", "stay")] == [
        2,
        2,
        1,
        3,
        1,
    ]


def test_reject_ambiguous_material_and_protect_inputs(tmp_path):
    m = _speech(tmp_path)
    midi = _midi(tmp_path, [(0, 480, 60, 80), (240, 480, 67, 85)], end=960)
    with pytest.raises(ValueError, match="Overlapping"):
        align_midi(m, midi)
    midi = _midi(tmp_path, [(0, 480, 60, 80)], end=960)
    with pytest.raises(ValueError, match="Unknown phrase"):
        align_midi(m, midi, phrase_ids=["missing"])
    original = m.read_bytes()
    out = tmp_path / "rejected.wav"
    assert (
        main(["voicebox", str(m), "--midi", str(midi), "--save-score", str(m), "--out", str(out)])
        == 1
    )
    assert m.read_bytes() == original and not out.exists()
    assert main(["voicebox", str(m), "--track", "1", "--out", str(out)]) == 1
    assert not out.exists()


def test_saved_song_times_anchor_repeated_takes_across_an_instrumental(tmp_path):
    manifest = _speech(tmp_path)
    take = json.loads(manifest.read_text())["phrases"][0]
    manifest.write_text(
        json.dumps(
            {
                "phrases": [
                    dict(take, score_start=0.25, score_end=0.8),
                    dict(take, id="answer", score_start=10.0, score_end=10.5),
                ]
            }
        )
    )
    # Two extra MIDI notes inside the instrumental must not steal syllables.
    midi = _midi(
        tmp_path,
        [(0, 960, 57, 100), (1440, 480, 59, 70), (2400, 480, 61, 95), (9600, 480, 64, 94)],
        end=10560,
    )
    score = align_midi(manifest, midi, use_score_times=True)
    a, b = score.phrases
    assert a.start_beat == pytest.approx(0.5)
    assert a.notes[0][0] == 57 and a.beats == pytest.approx(1.1)
    assert b.start_beat == pytest.approx(20)
    assert b.notes == ((64.0, 1.0),)
    out = tmp_path / "anchored.wav"
    assert (
        main(
            ["voicebox", str(manifest), "--midi", str(midi), "--use-score-times", "--out", str(out)]
        )
        == 0
    )
    y, sr = sf.read(out)
    assert not np.any(y[sr : 10 * sr])
    assert np.std(y[10 * sr :]) > 0


def test_score_windows_can_split_a_sustained_note(tmp_path):
    manifest = _speech(tmp_path)
    take = json.loads(manifest.read_text())["phrases"][0]
    midi = _midi(tmp_path, [(0, 960, 57, 100)], end=960)
    with pytest.raises(ValueError, match="score_start"):
        align_midi(manifest, midi, use_score_times=True)
    for start, stop, error in [
        (0.6, 1, None),
        (0.4, 1, "overlapping"),
        (1.2, 1.5, "No MIDI notes"),
    ]:
        manifest.write_text(
            json.dumps(
                {
                    "phrases": [
                        dict(take, score_start=0, score_end=0.5),
                        dict(take, id="second", score_start=start, score_end=stop),
                    ]
                }
            )
        )
        if error:
            with pytest.raises(ValueError, match=error):
                align_midi(manifest, midi, use_score_times=True)
        else:
            a, b = align_midi(manifest, midi, use_score_times=True).phrases
            assert a.beats == 1
            assert b.start_beat == pytest.approx(1.2)
            assert b.beats == pytest.approx(0.8)


def test_alignment_anchors_protect_nasal_onset_and_murmur_coda(tmp_path):
    """Continuously voiced nasal onset and coda stay outside the stretched open-vowel interior."""
    dur = 0.80
    n = round(dur * RATE)
    t = np.arange(n, dtype=np.float64) / RATE
    # Continuous 150 Hz glottal voicing across [0, 0.80] s:
    # [0.00, 0.18] nasal /m/ murmur (only F0=150 Hz),
    # [0.18, 0.60] open vowel (strong 600 + 1050 Hz oral formants),
    # [0.60, 0.80] murmur coda (only F0=150 Hz).
    oral_env = (
        np.clip((t - 0.17) / 0.02, 0.0, 1.0) * np.clip((0.61 - t) / 0.02, 0.0, 1.0)
    )
    x = (
        0.16 * np.sin(2 * np.pi * 150 * t)
        + oral_env * (0.22 * np.sin(2 * np.pi * 600 * t) + 0.16 * np.sin(2 * np.pi * 1050 * t))
    )
    sf.write(tmp_path / "take.wav", x.astype(np.float32), RATE)
    manifest = tmp_path / "manifest.json"
    manifest.write_text(
        json.dumps(
            {
                "phrases": [
                    {
                        "id": "line",
                        "clip": "take.wav",
                        "words": [{"word": "more", "start_s": 0.0, "end_s": dur}],
                    }
                ]
            }
        )
    )
    # Stretch 0.80 s speech onto a 1.60 s note (1536 ticks at 480 ticks/beat, 120 BPM).
    midi = _midi(tmp_path, [(0, 1536, 60, 100)], end=1536)
    phrase = align_midi(manifest, midi).phrases[0]
    # Knots are (0, start), (attack, attack_end), (d - release, release_start), (d, end).
    assert len(phrase.time_map) == 4
    attack_end_src = phrase.time_map[1][1]
    release_start_src = phrase.time_map[2][1]
    assert attack_end_src >= 0.14
    assert release_start_src <= 0.65
    assert release_start_src - attack_end_src >= 0.30
