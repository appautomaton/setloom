# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for headless SuperCollider NRT rendering and safe feedback/delay UGen teardown."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from setloom.sc_nrt import find_scsynth, render_scsynth_nrt

supriya = pytest.importorskip("supriya")


def _parse_osc_score(path: Path) -> list:
    from supriya.osc import OscBundle

    raw = path.read_bytes()
    pos = 0
    bundles = []
    while pos < len(raw):
        size = int.from_bytes(raw[pos : pos + 4], "big")
        pos += 4
        bundles.append(OscBundle.from_datagram(raw[pos : pos + size]))
        pos += size
    return bundles


def test_nrt_score_frees_nodes_before_termination(monkeypatch, tmp_path) -> None:
    captured_bundles = []

    def _fake_run(cmd, **kwargs):
        osc_path = Path(cmd[2])
        out_wav = Path(cmd[4])
        sr = int(cmd[5])
        captured_bundles.extend(_parse_osc_score(osc_path))
        sf.write(out_wav, np.zeros((round(0.25 * sr), 2), dtype=np.float32), sr, subtype="FLOAT")

    monkeypatch.setattr("setloom.sc_nrt.find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr("setloom.sc_nrt.subprocess.run", _fake_run)

    ctrl = np.zeros((100, 2), dtype=np.float32)
    out = render_scsynth_nrt(
        ctrl,
        400,
        [b"SCgf"],
        "dummy_synth",
        ["gain", 1.0],
        duration_s=0.25,
        sample_rate=44_100,
    )
    assert out.shape == (round(0.25 * 44_100), 2)
    assert len(captured_bundles) == 3

    init_b, teardown_b, end_b = captured_bundles
    t0 = init_b.timestamp
    assert [m.address for m in init_b.contents] == ["/d_recv", "/b_allocRead", "/s_new"]

    # Explicit teardown bundle must free node 1000 and group 0 before final /c_set.
    assert teardown_b.timestamp - t0 == pytest.approx(0.29, abs=1e-4)
    assert [(m.address, m.contents) for m in teardown_b.contents] == [
        ("/n_free", (1000,)),
        ("/g_freeAll", (0,)),
    ]
    assert end_b.timestamp - t0 == pytest.approx(0.30, abs=1e-4)
    assert [(m.address, m.contents) for m in end_b.contents] == [("/c_set", (0, 0))]


def _has_scsynth() -> bool:
    try:
        find_scsynth()
        return True
    except FileNotFoundError:
        return False


@pytest.mark.skipif(not _has_scsynth(), reason="scsynth executable not installed")
def test_live_scsynth_nrt_feedback_delay_teardown() -> None:
    """DelayC, AllpassC and LocalIn must render and exit cleanly without World_Cleanup crash."""
    from supriya.ugens import AllpassC, DelayC, LocalIn, LocalOut, Out, PlayBuf, SinOsc

    with supriya.SynthDefBuilder(bufnum=0, amp=0.2) as builder:
        ctrl = PlayBuf.kr(channel_count=1, buffer_id=builder["bufnum"], rate=1.0)
        src = SinOsc.ar(frequency=220.0 + 40.0 * ctrl) * builder["amp"]
        fb = LocalIn.ar(channel_count=2)
        delayed = DelayC.ar(source=src + 0.35 * fb, maximum_delay_time=0.08, delay_time=0.03)
        diffused = AllpassC.ar(source=delayed, maximum_delay_time=0.05, delay_time=0.017, decay_time=0.12)
        LocalOut.ar(source=diffused)
        Out.ar(bus=0, source=diffused)

    synthdef = builder.build(name="test_fdn_teardown")
    ctrl_data = np.linspace(0.0, 1.0, 120, dtype=np.float32)[:, None]
    rendered = render_scsynth_nrt(
        ctrl_data,
        400,
        [synthdef.compile()],
        "test_fdn_teardown",
        ["amp", 0.25],
        duration_s=0.25,
        sample_rate=44_100,
    )
    assert rendered.shape == (round(0.25 * 44_100), 2)
    assert np.all(np.isfinite(rendered))
    assert float(np.sqrt(np.mean(rendered * rendered))) > 0.01
