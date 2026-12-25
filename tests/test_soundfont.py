# SPDX-License-Identifier: AGPL-3.0-only
"""A SoundFont performance matches FluidSynth's own file, and its handles are always released."""

import ctypes
import shutil
import subprocess
from pathlib import Path

import mido
import numpy as np
import pytest
import soundfile as sf

import setloom.soundfont as soundfont

FONT = Path("/opt/homebrew/opt/fluid-synth/share/fluid-synth/sf2/VintageDreamsWaves-v2.sf2")


def performance():
    """A tempo change, a pedal, a bend, a drum hit and a note that rings past the last event."""
    song = mido.MidiFile(ticks_per_beat=960)
    song.tracks.append(mido.MidiTrack([
        mido.MetaMessage("set_tempo", tempo=500_000),
        mido.MetaMessage("set_tempo", tempo=400_000, time=1440),
    ]))
    song.tracks.append(mido.MidiTrack([
        mido.Message("program_change", program=4),
        mido.Message("control_change", control=64, value=127),
        mido.Message("note_on", note=57, velocity=90, time=101),
        mido.Message("pitchwheel", pitch=2100, time=333),
        mido.Message("note_on", channel=9, note=38, velocity=110, time=7),
        mido.Message("note_off", note=57, time=900),
        mido.Message("note_on", note=64, velocity=70, time=11),
        mido.Message("note_off", note=64, time=480),
    ]))
    return song


@pytest.mark.skipif(
    not (FONT.is_file() and shutil.which("fluidsynth")), reason="FluidSynth is not installed"
)
@pytest.mark.parametrize("space,rate", [(False, 44_100), (True, 48_000)])
def test_samples_equal_the_file_fluidsynth_writes(tmp_path, monkeypatch, space, rate):
    song, wav = performance(), tmp_path / "file.wav"
    song.save(tmp_path / "song.mid")
    switch = "yes" if space else "no"
    subprocess.run(
        ["fluidsynth", "-ni", "-g", "0.7", "-R", switch, "-C", switch, "-O", "float",
         "-r", str(rate), "-F", str(wav), "-T", "wav", str(FONT), str(tmp_path / "song.mid")],
        check=True, capture_output=True,
    )
    expected = sf.read(wav, dtype="float32", always_2d=True)[0]
    empty = tmp_path / "empty"
    empty.mkdir()
    monkeypatch.chdir(empty)
    monkeypatch.setenv("TMPDIR", str(empty))
    for _ in range(2):  # a second performance starts from a clean synthesizer
        audio = soundfont.render_soundfont(
            song, FONT, sample_rate=rate, gain=0.7, reverb=space, chorus=space
        )
        assert audio.dtype == np.float32 and np.max(abs(audio)) > 0.01
        np.testing.assert_array_equal(audio, expected)
    assert not list(empty.iterdir())


@pytest.mark.skipif(not FONT.is_file(), reason="FluidSynth is not installed")
def test_refuses_what_fluidsynth_cannot_play(tmp_path):
    with pytest.raises(ValueError, match="gain"):
        soundfont.render_soundfont(performance(), FONT, gain=11)
    with pytest.raises(ValueError, match="sample rate"):
        soundfont.render_soundfont(performance(), FONT, sample_rate=1000)
    broken = tmp_path / "broken.sf2"
    broken.write_bytes(b"not a font")
    with pytest.raises(ValueError, match="could not read"):
        soundfont.render_soundfont(performance(), broken)
    with pytest.raises(FileNotFoundError):
        soundfont.render_soundfont(performance(), tmp_path / "missing.sf2")


class Library:
    """Stands in for FluidSynth and fails at one call."""

    def __init__(self, failing):
        self.failing, self.released = failing, []

    def __getattr__(self, name):
        def call(*args):
            if name.startswith("delete_"):
                self.released.append(name.removeprefix("delete_fluid_"))
                return None
            if name == self.failing:
                return None if name.startswith("new_") else -1
            if name.startswith("new_"):
                return ctypes.c_void_p(1).value
            return 1 if name == "fluid_player_get_status" else 0

        return call


@pytest.mark.parametrize("failing,released", [
    ("new_fluid_settings", []),
    ("new_fluid_synth", ["settings"]),
    ("fluid_synth_sfload", ["synth", "settings"]),
    ("new_fluid_player", ["synth", "settings"]),
    ("fluid_player_add_mem", ["player", "synth", "settings"]),
    ("fluid_synth_write_float", ["player", "synth", "settings"]),
])
def test_a_failed_render_releases_every_handle_in_order(tmp_path, monkeypatch, failing, released):
    font = tmp_path / "font.sf2"
    font.touch()
    library = Library(failing)
    monkeypatch.setattr(soundfont, "_library", lambda: library)
    with pytest.raises((RuntimeError, ValueError), match="FluidSynth"):
        soundfont.render_soundfont(performance(), font)
    assert library.released == released
