# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for headless SuperCollider NRT rendering and safe feedback/delay UGen teardown."""

from __future__ import annotations

import os
import tempfile
import time
import warnings
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from setloom import sc_nrt
from setloom.sc_nrt import find_scsynth, render_scsynth_events, render_scsynth_nrt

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


def test_nrt_gate_channels_trims_silent_timeline_and_caches(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    calls: list[tuple[int, int]] = []

    def _fake_run(cmd, **kwargs):
        osc_path = Path(cmd[2])
        out_wav = Path(cmd[4])
        sr = int(cmd[5])
        ctrl_info = sf.info(osc_path.parent / "ctrl.caf")
        bundles = _parse_osc_score(osc_path)
        sub_dur = (bundles[-2].timestamp - bundles[0].timestamp) - 0.04
        n_frames = round(sub_dur * sr)
        calls.append((ctrl_info.frames, n_frames))
        sf.write(out_wav, np.full((n_frames, 2), 0.25, dtype=np.float32), sr, subtype="FLOAT")

    monkeypatch.setattr("setloom.sc_nrt.find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr("setloom.sc_nrt.subprocess.run", _fake_run)

    # All-zero gate channel skips scsynth completely.
    silent_ctrl = np.zeros((4000, 2), dtype=np.float32)
    silent_out = render_scsynth_nrt(
        silent_ctrl, 400, [b"SCgf"], "dummy", [], duration_s=10.0, gate_channels=(0,)
    )
    assert silent_out.shape == (441_000, 2)
    assert not np.any(silent_out)
    assert calls == []

    # Active only during 4.0..4.5s inside a 10.0s timeline -> renders ~0.75s slice and caches it.
    sparse_ctrl = np.zeros((4000, 2), dtype=np.float32)
    sparse_ctrl[1600:1800, 0] = 0.8
    out1 = render_scsynth_nrt(
        sparse_ctrl,
        400,
        [b"SCgf"],
        "dummy",
        ["gain", 1.0],
        duration_s=10.0,
        gate_channels=(0,),
        tail_s=0.25,
        cache=True,
        dtype="float32",
    )
    assert len(calls) == 1
    assert calls[0][0] < 400  # < 10% of the 4000-frame control matrix written
    assert out1.dtype == np.float32 and out1.shape == (441_000, 2)
    assert np.all(out1[: int(3.95 * 44_100)] == 0.0)
    assert float(np.mean(out1[int(4.05 * 44_100) : int(4.45 * 44_100)])) == pytest.approx(0.25)
    assert np.all(out1[int(4.80 * 44_100) :] == 0.0)

    # Second call with identical inputs hits cache without invoking scsynth.
    out2 = render_scsynth_nrt(
        sparse_ctrl,
        400,
        [b"SCgf"],
        "dummy",
        ["gain", 1.0],
        duration_s=10.0,
        gate_channels=(0,),
        tail_s=0.25,
        cache=True,
        dtype="float32",
    )
    assert len(calls) == 1
    np.testing.assert_array_equal(out1, out2)

    # Pre-window OSC state (/n_set, /c_set) carries latest value to 0.0 while expired /s_new & /n_free are dropped.
    from supriya.osc import OscMessage

    captured_window_bundles: list = []

    def _capture_osc(cmd, **kwargs):
        osc_path = Path(cmd[2])
        out_wav = Path(cmd[4])
        sr = int(cmd[5])
        bundles = _parse_osc_score(osc_path)
        captured_window_bundles.extend(bundles)
        sub_dur = (bundles[-2].timestamp - bundles[0].timestamp) - 0.04
        sf.write(out_wav, np.zeros((round(sub_dur * sr), 2), dtype=np.float32), sr, subtype="FLOAT")

    monkeypatch.setattr("setloom.sc_nrt.subprocess.run", _capture_osc)
    render_scsynth_nrt(
        sparse_ctrl,
        400,
        [b"SCgf"],
        "dummy",
        ["gain", 1.0],
        duration_s=10.0,
        active_window_s=(4.0, 4.5),
        extra_timed_messages=[
            (0.0, OscMessage("/c_set", 2, 0.1)),
            (1.0, OscMessage("/s_new", "old_transient", 2001, 1, 0)),
            (1.5, OscMessage("/n_free", 2001)),
            (2.0, OscMessage("/n_set", 1000, "cutoff", 800.0, "res", 0.25)),
            (3.2, OscMessage("/n_set", 1000, "cutoff", 1900.0)),
            (4.2, OscMessage("/n_set", 1000, "cutoff", 2400.0)),
        ],
    )
    b0 = captured_window_bundles[0]
    zero_addrs = [(m.address, m.contents) for m in b0.contents]
    assert ("/s_new", ("old_transient", 2001, 1, 0)) not in zero_addrs
    assert ("/n_free", (2001,)) not in zero_addrs
    assert ("/n_set", (1000, "cutoff", 1900.0, "res", 0.25)) in zero_addrs
    assert len(captured_window_bundles) == 4  # init@0.0, in-window@0.2, teardown@0.54, end@0.55
    assert captured_window_bundles[1].timestamp - b0.timestamp == pytest.approx(0.2, abs=1e-4)


def test_render_scsynth_events_writes_nrt_epoch_bundles_and_buffers(monkeypatch):
    captured = []

    def _fake_run(cmd, **kwargs):
        osc_path = Path(cmd[2])
        out_path = Path(cmd[4])
        sr = int(cmd[5])
        captured.extend(_parse_osc_score(osc_path))
        sf.write(out_path, np.zeros((round(1.0 * sr), 2), dtype=np.float32), sr, format="CAF", subtype="FLOAT")

    monkeypatch.setattr("setloom.sc_nrt.find_scsynth", lambda: "/usr/bin/true")
    monkeypatch.setattr("setloom.sc_nrt.subprocess.run", _fake_run)

    y = render_scsynth_events(
        [b"SCgf"],
        [(0.2, "pad_voice", {"freq": 311.13, "buf_id": 0}), (0.6, "pad_voice", {"freq": 369.99, "buf_id": 0})],
        duration_s=1.0,
        buffers={0: (np.linspace(600.0, 1800.0, 100, dtype=np.float32), 100)},
    )
    assert y.shape == (44_100, 2)
    assert len(captured) == 5  # init@0, note@0.2, note@0.6, g_freeAll@1.04, c_set@1.05
    # Verify NRT epoch (realtime=False): timestamps near 0..1.05s, not 1970+ NTP epoch.
    assert captured[0].timestamp < 10.0
    assert captured[1].timestamp - captured[0].timestamp == pytest.approx(0.2, abs=1e-4)
    assert captured[2].timestamp - captured[0].timestamp == pytest.approx(0.6, abs=1e-4)
    init_addrs = [m.address for m in captured[0].contents]
    assert "/d_recv" in init_addrs and "/b_allocRead" in init_addrs


@pytest.fixture
def scratch_used(monkeypatch):
    """Render without scsynth and return the folder that each render worked in."""
    folders = []

    def fake_run(cmd, **kwargs):
        out, rate = Path(cmd[4]), int(cmd[5])
        folders.append(out.parent)
        sf.write(out, np.zeros((rate, 2), dtype=np.float32), rate, format=cmd[6], subtype="FLOAT")

    monkeypatch.setattr(sc_nrt, "find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr(sc_nrt.subprocess, "run", fake_run)
    monkeypatch.delenv("SETLOOM_SCRATCH_DIR", raising=False)
    sc_nrt._warn_unusable_scratch.cache_clear()
    yield folders
    sc_nrt._warn_unusable_scratch.cache_clear()


def _events(**options):
    render_scsynth_events([b"SCgf"], [(0.0, "ping", {})], 0.1, **options)


def _matrix(**options):
    render_scsynth_nrt(np.ones((40, 1), "f4"), 400, [b"SCgf"], "ping", [], 0.1, **options)


@pytest.mark.parametrize("render", [_events, _matrix])
def test_scratch_goes_where_the_caller_or_the_machine_says(
    tmp_path, monkeypatch, scratch_used, render
):
    shared, own, system = (tmp_path / name for name in ("shared", "own", "system"))
    for folder in (shared, own, system):
        folder.mkdir()
    monkeypatch.setattr(sc_nrt.tempfile, "tempdir", str(system))
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        render()
        monkeypatch.setenv("SETLOOM_SCRATCH_DIR", str(shared))
        render()
        render(scratch_dir=own)
    assert [folder.parent for folder in scratch_used] == [system, shared, own]
    assert all(folder.name.startswith("setloom-scnrt-") for folder in scratch_used)
    assert not any(any(folder.iterdir()) for folder in (shared, own, system))
    # A folder the caller named must work, even while the machine's folder does.
    with pytest.raises(FileNotFoundError):
        render(scratch_dir=tmp_path / "missing")


@pytest.mark.parametrize("problem", ["missing", "read-only"])
def test_an_unusable_machine_folder_warns_once_and_falls_back(
    tmp_path, monkeypatch, scratch_used, problem
):
    system, shared = tmp_path / "system", tmp_path / "shared"
    system.mkdir()
    if problem == "read-only":
        shared.mkdir(mode=0o500)
    monkeypatch.setattr(sc_nrt.tempfile, "tempdir", str(system))
    monkeypatch.setenv("SETLOOM_SCRATCH_DIR", str(shared))
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        _events()
        _matrix()
    assert [folder.parent for folder in scratch_used] == [system, system]
    (warning,) = caught
    assert str(shared) in str(warning.message) and warning.category is RuntimeWarning
    assert Path(warning.filename) == Path(__file__)


def test_only_old_scratch_folders_are_removed(tmp_path, monkeypatch, scratch_used):
    shared, elsewhere = tmp_path / "shared", tmp_path / "elsewhere"
    for folder in (shared, elsewhere):
        folder.mkdir()
    day = 86_400
    ages = {
        "setloom-scnrt-old": day + 60, "setloom-scnrt-recent": day - 60,
        "other-scnrt-old": 9 * day, "my-setloom-scnrt-old": 9 * day,
    }
    for name, age in ages.items():
        (shared / name).mkdir()
        (shared / name / "out.wav").write_bytes(b"audio")
        os.utime(shared / name, (time.time() - age,) * 2)
    (elsewhere / "kept.wav").write_bytes(b"audio")
    os.utime(elsewhere, (time.time() - 9 * day,) * 2)
    (shared / "setloom-scnrt-link").symlink_to(elsewhere)
    (shared / "setloom-scnrt-file").write_bytes(b"note")
    os.utime(shared / "setloom-scnrt-file", (time.time() - 9 * day,) * 2)

    _events(scratch_dir=shared)  # a folder the caller names is never tidied
    assert (shared / "setloom-scnrt-old").exists()
    monkeypatch.setenv("SETLOOM_SCRATCH_DIR", str(shared))
    _events()
    assert {p.name for p in shared.iterdir()} == (
        set(ages) - {"setloom-scnrt-old"} | {"setloom-scnrt-link", "setloom-scnrt-file"}
    )
    assert (elsewhere / "kept.wav").exists()


def test_an_interrupted_cache_write_leaves_nothing(tmp_path, monkeypatch, scratch_used):
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    save = np.savez_compressed

    def interrupted(file, **arrays):
        save(file, **arrays)
        raise KeyboardInterrupt

    monkeypatch.setattr(sc_nrt.np, "savez_compressed", interrupted)
    with pytest.raises(KeyboardInterrupt):
        _matrix(cache=True)
    assert list((tmp_path / "cache/sc_nrt").iterdir()) == []
    monkeypatch.setattr(sc_nrt.np, "savez_compressed", save)
    _matrix(cache=True)
    _matrix(cache=True)
    assert len(scratch_used) == 2 and len(list((tmp_path / "cache/sc_nrt").iterdir())) == 1


def test_system_temp_orphans_are_cleaned_when_scratch_dir_unset(tmp_path, monkeypatch):
    monkeypatch.delenv("SETLOOM_SCRATCH_DIR", raising=False)
    monkeypatch.setattr(tempfile, "gettempdir", lambda: str(tmp_path))

    day = 86_400
    old_orphan = tmp_path / "setloom-scnrt-old"
    recent_dir = tmp_path / "setloom-scnrt-recent"
    unrelated_old = tmp_path / "other-temp-old"
    for folder, age in (
        (old_orphan, day + 120),
        (recent_dir, day - 120),
        (unrelated_old, 5 * day),
    ):
        folder.mkdir()
        (folder / "out.caf").write_bytes(b"audio")
        os.utime(folder, (time.time() - age,) * 2)

    with sc_nrt._scratch_folder(None) as td:
        created = Path(td)
        assert created.parent == tmp_path
        assert created.name.startswith("setloom-scnrt-")

    assert not old_orphan.exists()
    assert recent_dir.exists()
    assert unrelated_old.exists()


def test_render_scsynth_events_empty_or_out_of_range_skips_scsynth(monkeypatch):
    def _fail(*args, **kwargs):
        raise AssertionError("scsynth should not be invoked for empty event spans")

    monkeypatch.setattr(sc_nrt, "find_scsynth", _fail)
    monkeypatch.setattr(sc_nrt.subprocess, "run", _fail)

    sr = 1_000
    for kwargs in (
        {"events": [], "duration_s": 2.0},
        {"events": [(2.0, "ping", {}), (3.5, "ping", {})], "duration_s": 2.0},
        {
            "events": [(0.2, "ping", {}), (1.5, "ping", {})],
            "duration_s": 2.0,
            "active_window_s": (0.5, 1.0),
        },
        {
            "events": [(0.5, "ping", {})],
            "duration_s": 2.0,
            "active_window_s": (1.0, 1.0),
        },
        {"events": [(1.0, "ping", {})], "duration_s": 2.0, "tail_s": 0.0},
    ):
        out = render_scsynth_events([b"SCgf"], sample_rate=sr, dtype="float32", **kwargs)
        assert out.shape == (2_000, 2)
        assert out.dtype == np.float32
        assert not np.any(out)


def test_render_scsynth_events_auto_trims_leading_silence_only_without_buffers(monkeypatch):
    sr = 1_000
    calls: list[tuple[float, list[float]]] = []

    def _fake_run(cmd, **kwargs):
        osc_path = Path(cmd[2])
        out_path = Path(cmd[4])
        rate = int(cmd[5])
        bundles = _parse_osc_score(osc_path)
        t0 = bundles[0].timestamp
        sub_dur = (bundles[-2].timestamp - t0) - 0.04
        n_frames = round(sub_dur * rate)
        audio = np.zeros((n_frames, 2), dtype=np.float32)
        note_times: list[float] = []
        for bundle in bundles[:-2]:
            rel_t = bundle.timestamp - t0
            for msg in bundle.contents:
                if msg.address == "/s_new":
                    note_times.append(rel_t)
                    kv = dict(zip(msg.contents[4::2], msg.contents[5::2], strict=True))
                    idx = round(rel_t * rate)
                    if 0 <= idx < n_frames:
                        audio[idx, :] += float(kv["amp"])
        calls.append((sub_dur, note_times))
        sf.write(out_path, audio, rate, format="CAF", subtype="FLOAT")

    monkeypatch.setattr(sc_nrt, "find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr(sc_nrt.subprocess, "run", _fake_run)

    events = [
        (2.0, "ping", {"amp": 0.4}),
        (2.35, "ping", {"amp": 0.75}),
    ]
    trimmed = render_scsynth_events([b"SCgf"], events, duration_s=4.0, sample_rate=sr)
    full_window = render_scsynth_events(
        [b"SCgf"], events, duration_s=4.0, active_window_s=(0.0, 4.0), sample_rate=sr
    )

    np.testing.assert_array_equal(trimmed, full_window)
    # The render starts on the 64-sample block boundary before the first event, here at 1.984 s.
    assert calls[0][0] == pytest.approx(2.016, abs=1e-4)
    assert calls[0][1] == pytest.approx([0.016, 0.366], abs=1e-4)
    assert calls[1][0] == pytest.approx(4.0, abs=1e-4)
    assert calls[1][1] == pytest.approx([2.0, 2.35], abs=1e-4)
    assert trimmed[2_000, 0] == pytest.approx(0.4)
    assert trimmed[2_350, 0] == pytest.approx(0.75)

    # Non-empty buffers without explicit active_window_s must preserve win_start=0.0.
    calls.clear()
    buf_audio = render_scsynth_events(
        [b"SCgf"],
        events,
        duration_s=4.0,
        buffers={0: (np.ones(100, dtype=np.float32), 100)},
        sample_rate=sr,
    )
    assert calls[0][0] == pytest.approx(4.0, abs=1e-4)
    assert calls[0][1] == pytest.approx([2.0, 2.35], abs=1e-4)
    np.testing.assert_array_equal(buf_audio, full_window)


@pytest.mark.skipif(not _has_scsynth(), reason="scsynth executable not installed")
def test_live_layers_with_a_shared_hit_stay_aligned() -> None:
    from supriya.ugens import Impulse, Out

    with supriya.SynthDefBuilder(amp=0.5) as builder:
        click = Impulse.ar(frequency=0) * builder["amp"]
        Out.ar(bus=0, source=[click, click])
    synthdefs = [builder.build(name="click").compile()]

    def onsets(times: list[float], **kwargs) -> list[int]:
        events = [(t, "click", {}) for t in times]
        audio = render_scsynth_events(synthdefs, events, 4.0, sample_rate=44_100, **kwargs)
        return np.flatnonzero(np.abs(audio[:, 0]) > 0.01).tolist()

    for shared in (2.71828, 3.0003, 3.5):
        whole = onsets([shared], active_window_s=(0.0, 4.0))
        assert len(whole) == 1
        assert onsets([shared]) == whole
        assert onsets([1.2345, shared])[-1:] == whole
        assert onsets([shared], active_window_s=(shared - 0.0123, 4.0)) == whole


def test_render_scsynth_events_window_tail_and_cache(tmp_path, monkeypatch):
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    sr = 1_000
    calls: list[tuple[float, list[float]]] = []

    def _fake_run(cmd, **kwargs):
        osc_path = Path(cmd[2])
        out_path = Path(cmd[4])
        rate = int(cmd[5])
        bundles = _parse_osc_score(osc_path)
        t0 = bundles[0].timestamp
        sub_dur = (bundles[-2].timestamp - t0) - 0.04
        n_frames = round(sub_dur * rate)
        audio = np.zeros((n_frames, 2), dtype=np.float32)
        note_times: list[float] = []
        for bundle in bundles[:-2]:
            rel_t = bundle.timestamp - t0
            for msg in bundle.contents:
                if msg.address == "/s_new":
                    note_times.append(rel_t)
                    kv = dict(zip(msg.contents[4::2], msg.contents[5::2], strict=True))
                    idx = round(rel_t * rate)
                    if 0 <= idx < n_frames:
                        audio[idx : min(n_frames, idx + 50), :] += float(kv["amp"])
        calls.append((sub_dur, note_times))
        sf.write(out_path, audio, rate, format="CAF", subtype="FLOAT")

    monkeypatch.setattr(sc_nrt, "find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr(sc_nrt.subprocess, "run", _fake_run)

    events = [
        (1.0, "ping", {"amp": 0.2, "freq": 220.0}),
        (2.0, "ping", {"amp": 0.5, "freq": 440.0}),
        (3.5, "ping", {"amp": 0.8, "freq": 880.0}),
    ]

    # tail_s trims trailing silence after the last event.
    tailed = render_scsynth_events(
        [b"SCgf"], events, duration_s=10.0, tail_s=0.5, sample_rate=sr
    )
    assert calls[-1][0] == pytest.approx(3.04, abs=1e-4)  # [0.96, 4.0), from a block boundary
    assert calls[-1][1] == pytest.approx([0.04, 1.04, 2.54], abs=1e-4)
    assert tailed[1_000, 0] == pytest.approx(0.2)
    assert tailed[2_000, 0] == pytest.approx(0.5)
    assert tailed[3_500, 0] == pytest.approx(0.8)
    assert not np.any(tailed[4_000:])

    # Explicit active_window_s keeps only in-window events and memoizes with cache=True.
    calls.clear()
    win1 = render_scsynth_events(
        [b"SCgf"],
        events,
        duration_s=10.0,
        active_window_s=(1.5, 3.0),
        buffers={0: (np.linspace(0.0, 1.0, 50, dtype=np.float32), 100)},
        cache=True,
        sample_rate=sr,
    )
    assert len(calls) == 1
    assert calls[0][0] == pytest.approx(1.528, abs=1e-4)  # [1.472, 3.0)
    assert calls[0][1] == pytest.approx([0.528], abs=1e-4)
    assert not np.any(win1[:1_500])
    assert win1[2_000, 0] == pytest.approx(0.5)
    assert not np.any(win1[3_000:])

    # Identical inputs with reordered param keys hit cache without calling subprocess.run.
    reordered_events = [
        (1.0, "ping", {"freq": 220.0, "amp": 0.2}),
        (2.0, "ping", {"freq": 440.0, "amp": 0.5}),
        (3.5, "ping", {"freq": 880.0, "amp": 0.8}),
    ]
    win2 = render_scsynth_events(
        [b"SCgf"],
        reordered_events,
        duration_s=10.0,
        active_window_s=(1.5, 3.0),
        buffers={0: (np.linspace(0.0, 1.0, 50, dtype=np.float32), 100)},
        cache=True,
        sample_rate=sr,
    )
    assert len(calls) == 1
    np.testing.assert_array_equal(win1, win2)

    # Interrupted cache write leaves no .pending file behind.
    save = np.savez_compressed

    def interrupted(file, **arrays):
        save(file, **arrays)
        raise KeyboardInterrupt

    cache_folder = tmp_path / "cache/sc_nrt"
    existing_files = set(cache_folder.iterdir())
    assert len(existing_files) == 1
    monkeypatch.setattr(sc_nrt.np, "savez_compressed", interrupted)
    with pytest.raises(KeyboardInterrupt):
        render_scsynth_events(
            [b"SCgf"],
            [(2.0, "ping", {"amp": 0.9, "freq": 660.0})],
            duration_s=5.0,
            tail_s=0.5,
            cache=True,
            sample_rate=sr,
        )
    assert set(cache_folder.iterdir()) == existing_files
    assert not any(".pending" in p.name for p in cache_folder.iterdir())


def test_render_scsynth_events_cache_invalidation_matrix_and_mtime_touch(tmp_path, monkeypatch):
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    calls = 0

    def _fake_run(cmd, **kwargs):
        nonlocal calls
        calls += 1
        osc_path = Path(cmd[2])
        out_path = Path(cmd[4])
        rate = int(cmd[5])
        bundles = _parse_osc_score(osc_path)
        sub_dur = (bundles[-2].timestamp - bundles[0].timestamp) - 0.04
        n_frames = round(sub_dur * rate) + 8
        sf.write(
            out_path,
            np.full((n_frames, 2), calls * 0.05, dtype=np.float32),
            rate,
            format="CAF",
            subtype="FLOAT",
        )

    monkeypatch.setattr(sc_nrt, "find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr(sc_nrt.subprocess, "run", _fake_run)

    base = dict(
        synthdefs_bytes=[b"SCgf-a"],
        events=[(0.0, "ping", {"amp": 0.5, "freq": 220.0})],
        duration_s=1.0000113,
        buffers={0: (np.linspace(0.0, 1.0, 32, dtype=np.float32), 100)},
        sample_rate=44_100,
        wire_bufs=1024,
        mem_size_kb=262_144,
        cache=True,
    )

    out_base = render_scsynth_events(**base)
    assert calls == 1
    assert out_base.shape == (44_100, 2)

    # Identical call hits cache without invoking scsynth.
    out_hit = render_scsynth_events(**base)
    assert calls == 1
    np.testing.assert_array_equal(out_base, out_hit)

    # Backdating cache mtime > 1 hour causes a cache hit to refresh mtime.
    cache_files = list((tmp_path / "cache/sc_nrt").glob("*.npz"))
    assert len(cache_files) == 1
    stale_mtime = time.time() - 7200
    os.utime(cache_files[0], (stale_mtime, stale_mtime))
    out_touched = render_scsynth_events(**base)
    assert calls == 1
    np.testing.assert_array_equal(out_base, out_touched)
    assert cache_files[0].stat().st_mtime > stale_mtime + 3600

    # Each axis in the invalidation matrix must miss and trigger a fresh render.
    variants = [
        {"buffers": {0: (np.linspace(0.0, 2.0, 32, dtype=np.float32), 100)}},
        {"synthdefs_bytes": [b"SCgf-b"]},
        {"events": [(0.0, "ping", {"amp": 0.6, "freq": 220.0})]},
        {"wire_bufs": 2048},
        {"mem_size_kb": 131_072},
        {"duration_s": 1.0000114},  # 1-sample difference at 44.1 kHz (44100 vs 44101)
    ]
    for idx, override in enumerate(variants, start=2):
        out_var = render_scsynth_events(**{**base, **override})
        assert calls == idx
        assert float(out_var[0, 0]) == pytest.approx(idx * 0.05)
        if "duration_s" in override:
            assert out_var.shape == (44_101, 2)


@pytest.mark.parametrize("mode", ["events", "nrt"])
def test_corrupt_cache_file_falls_back_and_repairs(tmp_path, monkeypatch, mode):
    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    calls = 0

    def _fake_run(cmd, **kwargs):
        nonlocal calls
        calls += 1
        out_path = Path(cmd[4])
        rate = int(cmd[5])
        sf.write(
            out_path,
            np.full((round(0.2 * rate), 2), 0.25 * calls, dtype=np.float32),
            rate,
            format=cmd[6],
            subtype="FLOAT",
        )

    monkeypatch.setattr(sc_nrt, "find_scsynth", lambda: "/fake/scsynth")
    monkeypatch.setattr(sc_nrt.subprocess, "run", _fake_run)

    def _render():
        if mode == "events":
            return render_scsynth_events(
                [b"SCgf"], [(0.0, "ping", {"amp": 0.5})], duration_s=0.2, sample_rate=1_000, cache=True
            )
        return render_scsynth_nrt(
            np.ones((40, 1), dtype=np.float32),
            400,
            [b"SCgf"],
            "ping",
            [],
            duration_s=0.2,
            sample_rate=1_000,
            cache=True,
        )

    first = _render()
    assert calls == 1
    (cache_file,) = list((tmp_path / "cache/sc_nrt").glob("*.npz"))
    cache_file.write_bytes(b"corrupt")

    # Corrupt cache must trigger a re-render and replace the broken file.
    repaired = _render()
    assert calls == 2
    assert float(repaired[0, 0]) == pytest.approx(0.5)
    assert not np.array_equal(first, repaired)

    # Subsequent call hits the repaired cache cleanly.
    cached = _render()
    assert calls == 2
    np.testing.assert_array_equal(repaired, cached)


@pytest.mark.parametrize("window", [(3.0, 1.0), (10.0, 12.0)])
def test_inverted_and_out_of_bounds_windows_skip_scsynth(monkeypatch, window):
    def _fail(*args, **kwargs):
        raise AssertionError("scsynth should not be invoked for empty windows")

    monkeypatch.setattr(sc_nrt, "find_scsynth", _fail)
    monkeypatch.setattr(sc_nrt.subprocess, "run", _fail)

    out_evt = render_scsynth_events(
        [b"SCgf"],
        [(0.5, "ping", {}), (2.0, "ping", {})],
        duration_s=5.0,
        active_window_s=window,
        sample_rate=1_000,
        dtype="float32",
    )
    assert out_evt.shape == (5_000, 2)
    assert not np.any(out_evt)

    out_nrt = render_scsynth_nrt(
        np.ones((500, 2), dtype=np.float32),
        100,
        [b"SCgf"],
        "ping",
        [],
        duration_s=5.0,
        active_window_s=window,
        sample_rate=1_000,
        dtype="float32",
    )
    assert out_nrt.shape == (5_000, 2)
    assert not np.any(out_nrt)


def test_remove_orphans_continues_after_concurrent_deletion(tmp_path, monkeypatch):
    old_mtime = time.time() - (sc_nrt._ORPHAN_AGE_S + 120)
    vanished = tmp_path / "setloom-scnrt-vanished"
    remaining = tmp_path / "setloom-scnrt-remaining"
    for folder in (vanished, remaining):
        folder.mkdir()
        (folder / "out.wav").write_bytes(b"audio")
        os.utime(folder, (old_mtime, old_mtime))

    real_scandir = os.scandir

    class _VanishingEntry:
        def __init__(self, entry):
            self._entry = entry
            self.name = entry.name
            self.path = entry.path

        def is_dir(self, *, follow_symlinks=True):
            return self._entry.is_dir(follow_symlinks=follow_symlinks)

        def stat(self, *, follow_symlinks=True):
            if self.name == "setloom-scnrt-vanished":
                raise FileNotFoundError(self.path)
            return self._entry.stat(follow_symlinks=follow_symlinks)

    class _ScandirWrapper:
        def __init__(self, folder):
            self._ctx = real_scandir(folder)

        def __enter__(self):
            entries = list(self._ctx.__enter__())
            entries.sort(key=lambda e: 0 if e.name == "setloom-scnrt-vanished" else 1)
            return [_VanishingEntry(e) for e in entries]

        def __exit__(self, *exc):
            return self._ctx.__exit__(*exc)

    monkeypatch.setattr(sc_nrt.os, "scandir", _ScandirWrapper)
    sc_nrt._remove_orphans(str(tmp_path))

    assert vanished.exists()
    assert not remaining.exists()
