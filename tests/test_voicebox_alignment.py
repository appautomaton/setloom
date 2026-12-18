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


def _midi_with_lyrics(folder, notes, lyrics, *, end, name="lyrics.mid", after_note=False):
    """Notes are (tick, dur, pitch, vel); lyrics are (tick, text)."""
    midi = mido.MidiFile(ticks_per_beat=480)
    conductor = midi.add_track()
    conductor.append(mido.MetaMessage("set_tempo", tempo=500000, time=0))
    track = midi.add_track("Lead")
    events = []
    for tick, duration, pitch, velocity in notes:
        events.append((tick, 1 if after_note else 2, mido.Message("note_on", note=pitch, velocity=velocity)))
        events.append((tick + duration, 0, mido.Message("note_on", note=pitch, velocity=0)))
    for tick, text in lyrics:
        events.append((tick, 2 if after_note else 1, mido.MetaMessage("lyrics", text=text)))
    last = 0
    for tick, _, msg in sorted(events, key=lambda item: (item[0], item[1])):
        track.append(msg.copy(time=tick - last))
        last = tick
    track.append(mido.MetaMessage("end_of_track", time=max(0, end - last)))
    path = folder / name
    midi.save(path)
    return path


def _two_consonant_speech(folder):
    """Two clean words with 0.10 s unvoiced fricative onsets and 0.40 s steady vowels."""
    n = RATE
    t = np.arange(n, dtype=np.float64) / RATE
    rng = np.random.default_rng(11)
    x = 0.18 * np.sin(2 * np.pi * 150 * t) + 0.12 * np.sin(2 * np.pi * 620 * t)
    # Word 1: [0.00, 0.10] unvoiced noise, [0.10, 0.48] vowel, [0.48, 0.50] quiet
    x[: round(0.10 * RATE)] = np.diff(rng.normal(size=round(0.10 * RATE) + 1)) * 0.06
    x[round(0.48 * RATE) : round(0.50 * RATE)] = 0.0
    # Word 2: [0.50, 0.60] unvoiced noise, [0.60, 1.00] vowel
    s2 = round(0.50 * RATE)
    e2 = round(0.60 * RATE)
    x[s2:e2] = np.diff(rng.normal(size=(e2 - s2) + 1)) * 0.06
    sf.write(folder / "take.wav", x.astype(np.float32), RATE)
    manifest = folder / "manifest.json"
    manifest.write_text(
        json.dumps(
            {
                "phrases": [
                    {
                        "id": "line",
                        "clip": "take.wav",
                        "words": [
                            {"word": "Stay", "start_s": 0.0, "end_s": 0.49},
                            {"word": "still", "start_s": 0.50, "end_s": 1.0},
                        ],
                    }
                ]
            }
        )
    )
    return manifest


def test_midi_lyrics_bind_syllables_melismas_and_multiple_phrases(tmp_path):
    manifest = _speech(tmp_path, [("stay", 0.0, 0.35), ("alive", 0.35, 1.0)])
    # 2nd take reuses the same clip with 2 single-syllable words ("to", "night").
    data = json.loads(manifest.read_text())
    data["phrases"].append(
        {
            "id": "reply",
            "clip": "take.wav",
            "words": [
                {"word": "to", "start_s": 0.0, "end_s": 0.45},
                {"word": "night", "start_s": 0.45, "end_s": 1.0},
            ],
        }
    )
    manifest.write_text(json.dumps(data))

    # 7 notes: "stay" (1), "a-" (1), "live" (3-note melisma via "_" + unlabeled), rest, "to" (1), "night" (1)
    notes = [
        (0, 240, 60, 100),
        (240, 240, 62, 100),
        (480, 240, 64, 100),
        (720, 240, 67, 96),
        (960, 480, 64, 92),
        (1920, 240, 62, 95),
        (2160, 480, 60, 90),
    ]
    lyrics = [
        (0, "@TTest Song"),  # karaoke header ignored
        (0, "stay"),
        (240, "a-"),
        (480, "live"),
        (720, "_"),
        (1920, "to"),
        (2160, "night"),
    ]
    midi = _midi_with_lyrics(tmp_path, notes, lyrics, end=2640, after_note=True)
    score = align_midi(manifest, midi)
    assert len(score.phrases) == 2
    p1, p2 = score.phrases
    assert len(p1.notes) == 5
    assert len(p2.notes) == 2
    # "stay" ends at beat 0.5 (note 0), "a-" ends at beat 1.0 (note 1),
    # and "-live" spans notes 2..4 (beats 1.0..3.0 = 2.0 beats).
    assert p1.time_map[3][0] == pytest.approx(0.5)
    assert p1.time_map[6][0] == pytest.approx(1.0)
    assert p1.time_map[-1][0] == pytest.approx(3.0)
    assert p2.start_beat == pytest.approx(4.0)
    assert p2.time_map[3][0] == pytest.approx(0.5)
    assert p2.time_map[-1][0] == pytest.approx(1.5)


def test_midi_word_level_lyrics_and_validation(tmp_path):
    manifest = _speech(tmp_path, [("river", 0.0, 0.55), ("on", 0.55, 1.0)])
    # 3 notes with 2 unhyphenated word lyrics: "river" (2 syls on 1 note), "on" (1 syl on 2 notes)
    notes = [(0, 480, 60, 100), (480, 240, 62, 95), (720, 240, 64, 90)]
    midi = _midi_with_lyrics(tmp_path, notes, [(0, "river"), (480, "on")], end=960)
    p = align_midi(manifest, midi).phrases[0]
    # Syllable 2 ("on") must occupy beats 1.0..2.0 (notes 1 and 2).
    on_start_beat = next(b for b, s in p.time_map if abs(s - 0.55) < 0.02)
    assert on_start_beat == pytest.approx(1.0, abs=0.02)
    assert p.time_map[-1] == pytest.approx((2.0, 1.0))

    # Mismatched lyric count fails clearly.
    notes4 = [(0, 240, 60, 100), (240, 240, 62, 100), (480, 240, 64, 100), (720, 240, 65, 100)]
    bad_count = _midi_with_lyrics(
        tmp_path,
        notes4,
        [(0, "a"), (240, "b"), (480, "c"), (720, "d")],
        end=960,
        name="bad_count.mid",
    )
    with pytest.raises(ValueError, match="MIDI lyrics define 4"):
        align_midi(manifest, bad_count)

    # Leading unlabeled note fails clearly.
    bad_lead = _midi_with_lyrics(tmp_path, notes, [(480, "on")], end=960, name="bad_lead.mid")
    with pytest.raises(ValueError, match="first sung note"):
        align_midi(manifest, bad_lead)


def test_manifest_explicit_notes_and_note_counts(tmp_path):
    manifest = _speech(tmp_path, [("stay", 0.0, 0.30), ("alive", 0.30, 0.72), ("river", 0.72, 1.0)])
    data = json.loads(manifest.read_text())
    # "stay" omitted -> defaults to 1 note; "alive" -> [1, 3]; "river" (2 syls) -> 1 shared note.
    # Total = 1 + 1 + 3 + 1 = 6 notes.
    data["phrases"][0]["words"][1]["note_counts"] = [1, 3]
    data["phrases"][0]["words"][2]["notes"] = 1
    manifest.write_text(json.dumps(data))

    notes = [(i * 240, 240, 60 + i, 100) for i in range(6)]
    midi = _midi(tmp_path, notes, end=1440)
    p = align_midi(manifest, midi).phrases[0]
    assert len(p.notes) == 6
    # "stay": beat 0..0.5, "a-": beat 0.5..1.0, "-live": beat 1.0..2.5, "river": beat 2.5..3.0
    assert p.time_map[3] == pytest.approx((0.5, 0.30))
    assert p.time_map[6][0] == pytest.approx(1.0)
    assert p.time_map[9] == pytest.approx((2.5, 0.72))
    assert p.time_map[-1] == pytest.approx((3.0, 1.0))

    # Validation checks: wrong total count, conflicting fields, bad values.
    short_midi = _midi(tmp_path, notes[:5], end=1200)
    with pytest.raises(ValueError, match="sum to 6"):
        align_midi(manifest, short_midi)

    data["phrases"][0]["words"][1]["notes"] = 4
    manifest.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="either notes or note_counts"):
        align_midi(manifest, midi)

    del data["phrases"][0]["words"][1]["notes"]
    data["phrases"][0]["words"][1]["note_counts"] = [1]
    manifest.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="Expected 2 note_counts"):
        align_midi(manifest, midi)


def test_p_center_prerolls_phrase_initial_and_internal_consonants(tmp_path):
    manifest = _two_consonant_speech(tmp_path)
    # Two contiguous 1-beat notes starting at beat 0.5 (0.25 s at 120 BPM) -> 0.25 s leading silence.
    midi = _midi(tmp_path, [(240, 480, 60, 100), (720, 480, 64, 95)], end=1440)

    baseline = align_midi(manifest, midi).phrases[0]
    aligned = align_midi(manifest, midi, p_center=True).phrases[0]

    assert baseline.start_beat == pytest.approx(0.5)
    # Phrase-initial consonant (~0.10 s = 0.20 beats) pre-rolls ahead of beat 0.5.
    assert 0.25 < aligned.start_beat < 0.42
    preroll_beats = 0.5 - aligned.start_beat
    # First note lengthens by preroll so note 0 ends at exact beat 1.5 and note 1 stays 1.0 beat.
    assert aligned.notes[0][1] == pytest.approx(1.0 + preroll_beats)
    assert aligned.notes[1] == pytest.approx((64.0, 1.0))
    # Word 1's vowel onset (~0.10 s in source) lands right at beat 0.5 (t_phrase == preroll_beats).
    w1_vowel_src = float(
        np.interp(preroll_beats, [b for b, _ in aligned.time_map], [s for _, s in aligned.time_map])
    )
    assert 0.09 <= w1_vowel_src <= 0.14
    # Word 2's vowel onset (~0.60 s in source) lands right at note 1 onset (beat 1.5 = preroll + 1.0).
    w2_vowel_src = float(
        np.interp(
            preroll_beats + 1.0,
            [b for b, _ in aligned.time_map],
            [s for _, s in aligned.time_map],
        )
    )
    assert 0.58 <= w2_vowel_src <= 0.65


def test_p_center_clamps_to_zero_and_rest_boundaries_without_bleeding(tmp_path):
    manifest = _two_consonant_speech(tmp_path)
    # Note 0 starts at tick 0 (zero room to pre-roll); 0.04 s rest before note 1 (at 0.54 s).
    # At 120 BPM, 480 ticks = 0.50 s, so 0.04 s = 38.4 ticks -> use 48 ticks = 0.05 s rest.
    midi = _midi(tmp_path, [(0, 480, 60, 100), (528, 480, 64, 95)], end=1056)
    p1, p2 = align_midi(manifest, midi, p_center=True).phrases
    # Phrase 1 cannot start before beat 0.
    assert p1.start_beat == pytest.approx(0.0)
    assert p1.beats == pytest.approx(1.0)
    # Phrase 1 ends cleanly at word 1's end (<= 0.50 s), never leaking into word 2.
    assert p1.time_map[-1][1] <= 0.50
    # Phrase 2 pre-rolls at most the 0.05 s (0.10 beat) rest gap and never overlaps phrase 1.
    assert p2.start_beat >= p1.start_beat + p1.beats - 1e-9
    assert p2.start_beat == pytest.approx(1.0, abs=1e-6)
    assert p2.time_map[0][1] >= 0.49


def test_p_center_split_syllable_and_cli_flag(tmp_path):
    manifest = _speech(tmp_path)
    midi = _midi(tmp_path, [(120, 480, 57, 100), (600, 480, 60, 90), (1320, 480, 64, 84)], end=1920)
    saved = tmp_path / "pcenter_score.json"
    audio = tmp_path / "pcenter.wav"
    assert (
        main(
            [
                "voicebox",
                str(manifest),
                "--midi",
                str(midi),
                "--p-center",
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
    assert a.start_beat < 0.25
    # Phrase B continues mid-vowel after the rest, so it does not pre-roll and joins seamlessly.
    assert b.start_beat == pytest.approx(2.75)
    assert a.time_map[-1][1] == pytest.approx(b.time_map[0][1])
    y, sr = sf.read(audio)
    assert sr == 44100 and len(y) == sr * 2
    # Pre-rolled consonant produces real energy ahead of 0.125 s, while the saved score replays bit-identically.
    assert np.std(y[round(sr * a.start_beat * 0.5) : round(sr * 0.125)]) > 0.005
    replay = tmp_path / "replay.wav"
    assert main(["voicebox", str(saved), "--out", str(replay)]) == 0
    np.testing.assert_array_equal(sf.read(replay)[0], y)

    # --p-center without --midi is rejected cleanly.
    bad_out = tmp_path / "bad.wav"
    assert main(["voicebox", str(saved), "--p-center", "--out", str(bad_out)]) == 1
    assert not bad_out.exists()


def test_explicit_binding_with_score_times_and_p_center_together(tmp_path):
    manifest = _two_consonant_speech(tmp_path)
    data = json.loads(manifest.read_text())
    data["phrases"][0]["score_start"] = 0.25
    data["phrases"][0]["score_end"] = 1.75
    data["phrases"][0]["words"][0]["notes"] = 1
    data["phrases"][0]["words"][1]["notes"] = 2
    manifest.write_text(json.dumps(data))

    # 3 notes inside [0.25, 1.75] s at 120 BPM (0.5 s/beat): [0.25..0.75], [0.75..1.25], [1.25..1.75]
    midi = _midi(
        tmp_path,
        [(240, 480, 60, 100), (720, 480, 64, 96), (1200, 480, 67, 92)],
        end=1920,
    )
    score = align_midi(manifest, midi, use_score_times=True, p_center=True)
    p = score.phrases[0]
    assert len(p.notes) == 3
    # Phrase pre-rolls word 1's consonant ahead of beat 0.5 while word 2's vowel hits beat 1.5
    # and spans the two melisma notes [0.75..1.75].
    assert 0.25 < p.start_beat < 0.42
    preroll_beats = 0.5 - p.start_beat
    w2_vowel_src = float(
        np.interp(preroll_beats + 1.0, [b for b, _ in p.time_map], [s for _, s in p.time_map])
    )
    assert 0.58 <= w2_vowel_src <= 0.65
    assert p.start_beat + p.beats == pytest.approx(3.5)
