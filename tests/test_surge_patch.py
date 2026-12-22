# SPDX-License-Identifier: AGPL-3.0-only
"""Verify that authored Surge presets keep their modulation and that each modulator is the one named."""

from __future__ import annotations

import numpy as np
import pytest

from setloom.surge import load_surge_patch, surge_data_dir, surge_vst3_path
from setloom.surge_patch import INIT_SAW, MODULATORS, SurgePatch

SR = 48_000
needs_surge = pytest.mark.skipif(
    not (surge_vst3_path().exists() and (surge_data_dir() / INIT_SAW).exists()),
    reason="Local Surge XT VST3 asset not installed in models/plugins/surge-xt",
)
SINE = {
    "a_osc_1_type": "Sine",
    "a_filter_1_type": "Off",
    "a_amp_eg_sustain": 100.0,
    "a_filter_eg_attack": "0.0 ms",
    "a_filter_eg_sustain": 100.0,
}


def _pitch(preset, note=60, velocity=127, before=()) -> float:
    """Semitones above MIDI note 60 that one held note settles on."""
    synth, _ = load_surge_patch(preset, bypass_time_fx=False)
    events = [(bytes(m), 0.0) for m in before]
    events += [(bytes([0x90, note, velocity]), 0.1), (bytes([0x80, note, 0]), 1.1)]
    x = synth(events, duration=1.2, sample_rate=SR, buffer_size=64, reset=False).mean(0)
    x = x[int(0.5 * SR) : SR] * np.hanning(SR - int(0.5 * SR))
    hz = np.argmax(np.abs(np.fft.rfft(x, 1 << 19))) * SR / (1 << 19)
    return 12 * np.log2(hz / 261.6256)


@needs_surge
def test_every_modulator_moves_what_it_is_named_for(tmp_path):
    moved = {
        "velocity": dict(velocity=127),
        "keytrack": dict(note=72),
        "bend": dict(before=[(0xE0, 0x7F, 0x7F)]),
        "modwheel": dict(before=[(0xB0, 1, 127)]),
        "expression": dict(before=[(0xB0, 11, 127)]),
        "amp_eg": {},
        "filter_eg": {},
    }
    for source in MODULATORS:
        patch = SurgePatch.from_params(SINE)
        patch.modulate("a_osc1_pitch", source, 5.0)
        if source.startswith("lfo"):
            patch.draw_lfo(int(source[3]), [(0.0, 1.0), (0.2, 1.0)])
        preset = patch.save(tmp_path / f"{source}.fxp", category="Test")
        if source == "random":
            pitches = [_pitch(preset) for _ in range(6)]
            assert np.ptp(pitches) > 0.5 and np.max(np.abs(pitches)) < 5.1
            continue
        play = moved.get(source, {})
        own = {"keytrack": 12.0, "bend": 2.0}.get(source, 0.0)  # what the key or wheel does anyway
        assert _pitch(preset, **play) == pytest.approx(own + 5.0, abs=0.15), source
        if source == "velocity":
            assert _pitch(preset, velocity=1) == pytest.approx(0.0, abs=0.15)


@needs_surge
def test_drawn_curve_lasts_as_long_as_written_and_extended_range_multiplies(tmp_path):
    patch = SurgePatch.from_params(SINE)
    patch.extend_range("a_osc1_pitch")
    patch.modulate("a_osc1_pitch", "lfo1", 1.0)  # one semitone, times 12
    patch.draw_lfo(1, [(0.0, 1.0), (0.4, 1.0), (0.401, 0.0)])
    preset = patch.save(tmp_path / "Drop.fxp", category="Test")
    assert _pitch(preset) == pytest.approx(0.0, abs=0.15)  # read 0.4 to 0.9 s after the note starts
    patch.draw_lfo(1, [(0.0, 1.0), (2.0, 1.0)])
    patch.save(preset, category="Test")
    assert _pitch(preset) == pytest.approx(12.0, abs=0.15)
    assert len(SurgePatch.read(preset).xml.findall("msegs/mseg")) == 1


@needs_surge
def test_modern_oscillator_and_envelope_values_survive_the_plugin(tmp_path):
    patch = SurgePatch.from_params(
        {"a_filter_1_cutoff": 400.0, "a_osc_2_mute": False}, filter_cfg="Wide"
    )
    patch.modern_oscillator(2, saw=0.5, pulse=-0.3, width=0.27, detune=0.08, voices=3)
    patch.modulate("a_osc2_param3", "lfo1", 0.05)
    patch.modulate("a_filter1_cutoff", "velocity", 4.8)
    patch.modulate("a_filter1_cutoff", "random", 1.4)
    patch.set("a_lfo0_rate", np.log2(0.5))
    synth, _ = load_surge_patch(patch.save(tmp_path / "Two.fxp", category="Test"))
    assert str(synth.parameters["a_osc_2_type"].string_value) == "Modern"
    assert SurgePatch(synth.preset_data).routes("a_filter1_cutoff") == [
        (MODULATORS["velocity"], pytest.approx(4.8)),
        (MODULATORS["random"], pytest.approx(1.4)),
    ]


@needs_surge
def test_save_reports_an_edit_surge_did_not_keep_and_names_near_misses(tmp_path):
    patch = SurgePatch.read(surge_data_dir() / INIT_SAW)
    with pytest.raises(KeyError, match="a_filter1_cutoff"):
        patch.set("a_filter_1_cutoff", 0.0)
    patch.set("a_osc1_param6", 2.5)  # unison voices are whole
    with pytest.raises(ValueError, match="a_osc1_param6"):
        patch.save(tmp_path / "Loud.fxp", category="Test")


def _empty_bank():
    """Minimal six-oscillator chunk for tests that do not load the plug-in."""
    import struct

    params = "".join(
        f'<{scene}_osc{number}_{control} value="0"/>'
        for scene in "ab"
        for number in (1, 2, 3)
        for control in ["type", *(f"param{i}" for i in range(7))]
    )
    body = f"<patch><meta/><parameters>{params}</parameters></patch>".encode()
    return SurgePatch(b"sub3" + struct.pack("<I24x", len(body)) + body)


def test_table_edit_preserves_slots_in_both_scenes(tmp_path):
    import struct

    patch = _empty_bank()
    front = np.arange(256, dtype=">i2").reshape(2, 128)
    back = -np.arange(512, dtype="<i2").reshape(4, 128)
    patch.wavetable_oscillator(3, back, scene="b")
    patch.wavetable_oscillator(1, back)
    patch.modulate("a_osc1_param0", "velocity", 0.4)
    patch.wavetable_oscillator(1, front, position=0.35)
    saved = patch.save(tmp_path / "Two.fxp", category="Test", verify=False)
    kept = SurgePatch.read(saved)
    assert kept.routes("a_osc1_param0") == []
    assert kept.value("a_osc1_param0") == 0.35
    assert struct.unpack_from("<6I", kept._head, 8) == (524, 0, 0, 0, 0, 1036)
    assert kept._wavetables == b"".join(
        struct.pack("<4xIHH", 128, len(frames), 4) + frames.astype("<i2").tobytes()
        for frames in (front, back)
    )


@pytest.mark.parametrize(
    "samples",
    [
        np.zeros((0, 512), dtype=int),
        np.zeros((1, 500), dtype=int),
        np.zeros((1, 512), dtype=float),
        np.full((2, 128), 16384, dtype=int),
        np.full((1, 64), -16385, dtype=int),
    ],
)
def test_invalid_wavetable_does_not_change_patch(samples):
    patch = _empty_bank()
    with pytest.raises(ValueError):
        patch.wavetable_oscillator(1, samples)
    assert patch.value("a_osc1_type") == 0
    assert not patch._wavetables


@needs_surge
def test_surge_plays_both_ends_of_an_embedded_table(tmp_path):
    phase = np.arange(512) * (2 * np.pi / 512)
    frames = np.rint(13000 * np.sin(np.outer([1, 2], phase))).astype("int16")
    patch = SurgePatch.from_params(SINE)
    for position, pitch in [(0.0, 0), (1.0, 12)]:
        patch.wavetable_oscillator(1, frames, position=position)
        preset = patch.save(tmp_path / "Cycles.fxp", category="Test")
        assert _pitch(preset) == pytest.approx(pitch, abs=0.15)
