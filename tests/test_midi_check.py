# SPDX-License-Identifier: AGPL-3.0-only
"""Verify that the MIDI check passes an instrument and catches audio that does not come from the notes."""

from __future__ import annotations

import mido
import numpy as np
import pytest

from setloom.midi import read_parts
from setloom.midi_check import check_midi_drives_sound, write_edited

SR = 24_000


@pytest.fixture
def score(tmp_path):
    midi = mido.MidiFile(ticks_per_beat=480)
    bass = mido.MidiTrack(
        [mido.MetaMessage("track_name", name="Bass"), mido.MetaMessage("set_tempo", tempo=500_000)]
    )
    for pitch in (33, 33, 36, 31, 40, 28):
        bass.append(mido.Message("note_on", note=pitch, velocity=100, time=120))
        bass.append(mido.Message("note_off", note=pitch, time=120))
    chords = mido.MidiTrack(
        [
            mido.MetaMessage("track_name", name="Chords"),
            mido.Message("control_change", control=1, value=64, channel=1),
        ]
    )
    for root in (57, 60, 55):
        for i in (0, 3, 7):
            chords.append(mido.Message("note_on", note=root + i, velocity=90, channel=1))
        for i in (0, 3, 7):
            chords.append(mido.Message("note_off", note=root + i, channel=1, time=0 if i else 480))
    drums = mido.MidiTrack(
        [
            mido.MetaMessage("track_name", name="Drums"),
            mido.Message("note_on", note=36, channel=9),
            mido.Message("note_off", note=36, channel=9, time=100),
        ]
    )
    midi.tracks += [bass, chords, drums]
    path = tmp_path / "song.mid"
    midi.save(path)
    return path


def _synth(part, partials):
    def play(midi, shift=0.0):
        x = np.zeros((3 * SR, 2))
        for n in read_parts(midi)[part].notes:
            t = np.arange(int((n.end - n.start) * SR)) / SR
            f = 440 * 2 ** ((n.pitch + shift - 69) / 12)
            tone = sum(np.sin(2 * np.pi * f * k * t) / k for k in partials if f * k < SR / 2)
            a = int(n.start * SR)
            x[a : a + len(t)] += (tone * np.minimum(1, (t[-1] - t) * 200) * 0.2)[:, None]
        return x

    return play


@pytest.mark.parametrize(
    "part,partials", [("Bass", (1,)), ("Bass", range(1, 40)), ("Chords", range(1, 20))]
)
def test_an_instrument_that_plays_its_notes_passes(score, part, partials):
    result = check_midi_drives_sound(_synth(part, partials), score, part, sr=SR)
    assert result.moved == pytest.approx(3.0, abs=0.15) and result.match > 0.9
    assert result.peak_without_notes == 0.0


def test_a_fixed_filter_that_changes_the_heard_octave_passes(score):
    full, upper = _synth("Bass", (1, 2, 4, 5)), _synth("Bass", (2, 4, 5))

    def play(midi):  # the fundamental comes through only once the notes have moved up
        notes = read_parts(midi)["Bass"].notes
        return (full if notes and notes[0].pitch > 33 else upper)(midi)

    assert check_midi_drives_sound(play, score, "Bass", sr=SR).moved % 12 == pytest.approx(
        3.0, abs=0.15
    )


def test_a_recording_is_caught(score):
    play = _synth("Bass", range(1, 40))
    recording = play(score)
    with pytest.raises(AssertionError, match="without notes"):
        check_midi_drives_sound(lambda midi: recording, score, "Bass", sr=SR)

    def gated(midi):  # the recording is let through only where a note says so
        return recording if read_parts(midi)["Bass"].notes else recording * 0

    with pytest.raises(AssertionError, match="moved .0.00"):
        check_midi_drives_sound(gated, score, "Bass", sr=SR)


def test_an_instrument_that_moves_the_wrong_distance_is_caught(score):
    play = _synth("Bass", range(1, 40))

    def octave_folded(midi):
        notes = read_parts(midi)["Bass"].notes
        return play(midi, -5.0 if notes and notes[0].pitch > 33 else 0.0)

    with pytest.raises(AssertionError, match="the sound moved -2"):
        check_midi_drives_sound(octave_folded, score, "Bass", sr=SR)


def test_editing_keeps_controllers_and_drum_pitches(score, tmp_path):
    out = tmp_path / "edited.mid"
    write_edited(score, out, keep_notes=3, transpose=3)
    before, after = read_parts(score), read_parts(out)
    assert [n.pitch for n in after["Bass"].notes] == [36, 36, 39]
    assert [n[:2] for n in after["Bass"].notes] == [n[:2] for n in before["Bass"].notes[:3]]
    assert after["Drums"].notes == before["Drums"].notes
    assert after["Chords"].control(1) == before["Chords"].control(1)
    write_edited(score, out, keep_notes=0)
    assert [len(p.notes) for p in read_parts(out).values()] == [0, 0, 0]
