# SPDX-License-Identifier: AGPL-3.0-only
"""Verify Surge XT physical-unit parameter snapping, .fxp wrapping, and sandbox isolation."""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np
import pytest

from setloom.surge import (
    ensure_surge_sandbox,
    is_time_param,
    load_surge_patch,
    parse_physical_value,
    probe_surge_patch,
    render_surge_segments,
    set_surge_param,
    surge_data_dir,
    surge_vst3_path,
    wrap_fxp_as_vstpreset,
)


class _FakeParam:
    def __init__(self, valid_values: list[str] | None, initial: str = "") -> None:
        self.valid_values = valid_values
        self.string_value = initial


class _FakeSynth:
    def __init__(self, params: dict[str, _FakeParam]) -> None:
        self.parameters = params

    def __setattr__(self, name: str, value: object) -> None:
        if name == "parameters":
            super().__setattr__(name, value)
            return
        if name in self.parameters:
            self.parameters[name].string_value = str(value)
        else:
            super().__setattr__(name, value)


def test_parse_physical_value_canonicalizes_time_and_frequency_units():
    assert parse_physical_value("2.5 ms") == pytest.approx((2.5, "ms"))
    assert parse_physical_value("2.50 s") == pytest.approx((2500.0, "ms"))
    assert parse_physical_value("1.5 kHz") == pytest.approx((1500.0, "hz"))
    assert parse_physical_value("440.0 Hz") == pytest.approx((440.0, "hz"))
    assert parse_physical_value("-12.00 semitones") == pytest.approx((-12.0, "semitones"))
    assert parse_physical_value("Off") is None


def test_is_time_param_never_confuses_semitones_with_seconds():
    semitone_vals = ["-48.00 semitones", "0.00 semitones", "48.00 semitones"]
    time_vals = ["0.0 ms", "18.0 ms", "2.50 s", "17.98 s"]
    assert not is_time_param("a_filter_1_feg_mod_amount", semitone_vals)
    assert is_time_param("a_amp_eg_attack", semitone_vals)
    assert is_time_param("custom_env_stage", time_vals)


def test_set_surge_param_prevents_ms_vs_seconds_collision_and_verifies_readback():
    time_choices = ["0.0 ms", "1.5 ms", "2.6 ms", "18.2 ms", "1.49 s", "2.50 s", "17.98 s"]
    synth = _FakeSynth(
        {
            "a_amp_eg_attack": _FakeParam(time_choices, "0.0 ms"),
            "a_filter_1_type": _FakeParam(["Off", "LP 24 dB", "LP Legacy Ladder"], "Off"),
        }
    )

    assert set_surge_param(synth, "a_amp_eg_attack", "2.5 ms", verify=True) == "2.6 ms"
    assert set_surge_param(synth, "a_amp_eg_attack", 1.5, verify=True) == "1.5 ms"
    assert set_surge_param(synth, "a_amp_eg_attack", 18.0, verify=True) == "18.2 ms"
    assert set_surge_param(synth, "a_amp_eg_attack", "2.50 s", verify=True) == "2.50 s"
    assert set_surge_param(synth, "a_filter_1_type", "LP Legacy Ladder", verify=True) == "LP Legacy Ladder"

    with pytest.raises(KeyError):
        set_surge_param(synth, "nonexistent_param", 1.0)


def test_wrap_fxp_as_vstpreset_builds_valid_container_and_rejects_bad_headers(tmp_path: Path):
    payload = b"<patch revision='16'/>"
    header = (
        b"CcnK"
        + struct.pack(">I", 52 + len(payload))
        + b"FPCh"
        + struct.pack(">I", 1)
        + b"Sub3"
        + struct.pack(">II", 1, 0)
        + b"TestPatch".ljust(28, b"\x00")
        + struct.pack(">I", len(payload))
    )
    assert len(header) == 60
    fxp = tmp_path / "test.fxp"
    fxp.write_bytes(header + payload)

    base = b"VST3" + struct.pack("<I", 1) + (b"0123456789ABCDEF" * 2) + b"tail"
    wrapped = wrap_fxp_as_vstpreset(fxp, base)
    assert wrapped[:4] == b"VST3"
    assert payload in wrapped
    assert b"List" in wrapped and b"Comp" in wrapped and b"Cont" in wrapped

    bad = tmp_path / "truncated.fxp"
    bad.write_bytes(header + payload[:4])
    with pytest.raises(ValueError, match="Truncated"):
        wrap_fxp_as_vstpreset(bad, base)


def test_ensure_surge_sandbox_isolates_environment_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    sb = tmp_path / "surge_home"
    dd = tmp_path / "surge_data"
    dd.mkdir()
    monkeypatch.setenv("SETLOOM_SURGE_HOME", str(sb))
    monkeypatch.setenv("SETLOOM_SURGE_DATA", str(dd))

    home, data = ensure_surge_sandbox()
    assert home == sb and data == dd
    assert (sb / "Library/Application Support").is_dir()
    assert (sb / "Documents").is_dir()
    assert (sb / "Music").is_dir()


@pytest.mark.skipif(
    not (surge_vst3_path().exists() and (surge_data_dir() / "patches_factory/Templates/Init Saw.fxp").exists()),
    reason="Local Surge XT VST3 asset not installed in models/plugins/surge-xt",
)
def test_installed_surge_xt_self_heals_osc_param_map_and_renders_segments():
    # A Modern-osc patch has no osc_1_shape; Classic Init Saw must then recover that parameter.
    modern, _ = load_surge_patch("patches_factory/Templates/Init Modern.fxp")
    assert "a_osc_1_shape" not in modern.parameters

    synth, info = load_surge_patch(
        "patches_factory/Templates/Init Saw.fxp",
        bypass_all_fx=True,
        force_filter_cfg="Serial 1",
        static_params={
            "a_osc_1_shape": 88.0,
            "a_osc_1_width_1": 14.0,
            "a_filter_1_type": "LP Legacy Ladder",
            "a_filter_1_cutoff": 620.0,
            "a_amp_eg_attack": "2.5 ms",
        },
    )
    assert info["filter_cfg"] == "Serial 1"
    probe = probe_surge_patch(synth, midi_note=46, dur_s=0.20)
    assert probe["rms"] > 1e-3 and 0.0 <= probe["atk_50pct_ms"] < 25.0

    notes = [(0.10, 0.30, 34, 115), (6.00, 6.20, 34, 115)]
    audio, seg_info = render_surge_segments(
        notes,
        "patches_factory/Templates/Init Saw.fxp",
        int(7.0 * 48_000),
        sr=48_000,
        gap_split_s=2.0,
        tail_s=0.3,
        bypass_all_fx=True,
        force_filter_cfg="Serial 1",
    )
    assert seg_info["spans"] == 2
    assert audio.shape == (7 * 48_000, 2)
    # Middle gap [2.0s .. 5.5s] stayed completely silent without rendering empty bars.
    assert float(np.max(np.abs(audio[2 * 48_000 : 5 * 48_000]))) == 0.0
    assert float(np.sqrt(np.mean(audio[: 1 * 48_000] ** 2))) > 1e-3
    second_onset = 5.0 + np.argmax(np.abs(audio[5 * 48_000 :]).max(axis=1) > 0.01) / 48_000
    assert second_onset == pytest.approx(6.0, abs=0.02)


def test_compact_units_default_sr_and_zero_drift_block_rendering(monkeypatch: pytest.MonkeyPatch):
    import setloom.surge as sg

    assert sg.DEFAULT_SAMPLE_RATE == 44_100
    assert sg.parse_physical_value("2.5ms") == (2.5, "ms")
    assert sg.parse_physical_value("1.2kHz") == (1200.0, "hz")

    recorded_msgs: list[tuple[bytes, float]] = []
    block_frames: list[int] = []

    class FakeParam:
        def __init__(self, val: str = "Serial 1"):
            self.string_value = val
            self.valid_values = None

    class FakeSynth:
        def __init__(self):
            self.parameters = {
                "scene_mode": FakeParam("Single"),
                "a_filter_configuration": FakeParam("Serial 1"),
                "b_filter_configuration": FakeParam("Serial 1"),
                "a_octave": FakeParam("0"),
                "a_osc_1_octave": FakeParam("0"),
                "a_osc_2_octave": FakeParam("0"),
                "a_osc_3_octave": FakeParam("0"),
                "a_filter_1_type": FakeParam("LP 12 dB"),
                "a_filter_2_type": FakeParam("LP 12 dB"),
                "a_filter_1_cutoff": FakeParam("440 Hz"),
            }

        def __call__(self, msgs, duration, sample_rate, reset=False):
            n = int(round(duration * sample_rate))
            block_frames.append(n)
            recorded_msgs.extend(msgs)
            return np.zeros((2, n), dtype=np.float32)

    fake = FakeSynth()
    monkeypatch.setattr(
        sg,
        "load_surge_patch",
        lambda *a, **k: (
            fake,
            {
                "scene_mode": "Single",
                "filter_cfg": "Serial 1",
                "b_filter_cfg": "Serial 1",
            },
        ),
    )

    sr = 44_100
    # Note extends right up to win_end_s=2.0s; block_s=0.015 -> 661.5 non-integer samples/block!
    audio, _ = sg.render_surge_window(
        [(0.0, 2.5, 60, 100)],
        "dummy.fxp",
        win_start_s=0.0,
        win_end_s=2.0,
        pre_context_s=0.25,
        sr=sr,
        block_s=0.015,
        automation={"a_filter_1_cutoff": lambda t: 500.0 + 100.0 * t},
        pitch_bend_fn=lambda _t: 0.5,
    )
    assert audio.shape == (2 * sr, 2)
    # Exact frame accounting: zero cumulative drift across 150 blocks at 44.1 kHz.
    assert sum(block_frames) == int(round(2.25 * sr))
    # Trailing Note-Off (0x80) at win_end_s and center pitch-wheel reset (0xE0, 0x00, 0x40) fired.
    assert any((m[0] & 0xF0) == 0x80 for m, _ in recorded_msgs)
    assert recorded_msgs[-1][0] == bytes([0xE0, 0x00, 0x40])
