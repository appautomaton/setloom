# SPDX-License-Identifier: AGPL-3.0-only
"""Verify that MIDI files are read in seconds with their controllers, texts and repeated notes intact."""

from __future__ import annotations

import mido
import pytest

from setloom.midi import read_parts

Meta, Msg = mido.MetaMessage, mido.Message


def _save(path, *tracks):
    midi = mido.MidiFile(ticks_per_beat=480)
    midi.tracks += [mido.MidiTrack(t) for t in tracks]
    midi.save(path)
    return path


def test_tempo_changes_in_the_conductor_track_move_notes_in_every_other_track(tmp_path):
    conductor = [Meta("set_tempo", tempo=500_000), Meta("set_tempo", tempo=1_000_000, time=480)]
    lead = [
        Meta("track_name", name="Lead"),
        Msg("note_on", note=60, time=240),
        Msg("note_off", note=60, time=480),
    ]
    parts = read_parts(_save(tmp_path / "a.mid", conductor, lead))
    assert list(parts) == ["Lead"]
    assert parts["Lead"].notes[0][:2] == pytest.approx((0.25, 1.0))


def test_controllers_bend_texts_and_channel_survive(tmp_path):
    track = [
        Meta("track_name", name="Hero"),
        Msg("control_change", control=74, value=9, channel=5),
        Msg("pitchwheel", pitch=-4096, channel=5, time=240),
        Meta("text", text="low"),
        Meta("lyrics", text="high"),
        Msg("note_on", note=50, velocity=90, channel=5),
        Msg("note_on", note=57, velocity=80, channel=5),
        Msg("note_on", note=50, velocity=0, channel=5, time=240),
        Msg("note_off", note=57, channel=5),
        Msg("note_on", note=50, channel=5),
        Msg("note_off", note=50, channel=5, time=240),
    ]
    hero = read_parts(_save(tmp_path / "a.mid", track))["Hero"]
    assert [(n.pitch, n.velocity, n.channel, n.text) for n in hero.notes] == [
        (50, 90, 5, "low"),
        (57, 80, 5, "high"),
        (50, 64, 5, ""),
    ]
    assert hero.control(74) == [(0.0, 9)] and hero.control(1) == []
    assert hero.bend(12) == [(pytest.approx(0.25), -6.0)]
    assert hero.plugin_events()[0] == (bytes([0xB0, 74, 9]), 0.0)


def test_overlapping_repeats_close_in_order_and_a_stuck_note_raises(tmp_path):
    on, off = Msg("note_on", note=40, time=240), Msg("note_off", note=40, time=240)
    notes = read_parts(_save(tmp_path / "a.mid", [on, on, off, off]))["track 0"].notes
    assert [n[:2] for n in notes] == [pytest.approx((0.25, 0.75)), pytest.approx((0.5, 1.0))]
    with pytest.raises(ValueError, match="never end"):
        read_parts(_save(tmp_path / "b.mid", [on]))
