# SPDX-License-Identifier: AGPL-3.0-only
"""Headless SuperCollider non-real-time (scsynth -N) control-buffer rendering bridge."""

from __future__ import annotations

import functools
import hashlib
import math
import os
import shutil
import subprocess
import tempfile
import time
import warnings
import zipfile
from collections.abc import Mapping, Sequence
from pathlib import Path

import numpy as np
import soundfile as sf

from setloom.audio import cache_dir, replacing

MACOS_SCSYNTH_PATH = Path("/Applications/SuperCollider.app/Contents/Resources/scsynth")
_BLOCK_SIZE = 64  # scsynth default, which these renders do not override.
_SCRATCH_PREFIX = "setloom-scnrt-"
_ORPHAN_AGE_S = 86_400


def find_scsynth() -> str:
    """Return path to scsynth executable, checking PATH and standard macOS bundle."""
    which_sc = shutil.which("scsynth")
    if which_sc:
        return which_sc
    if MACOS_SCSYNTH_PATH.is_file():
        return str(MACOS_SCSYNTH_PATH)
    raise FileNotFoundError(
        "scsynth executable not found on PATH or at /Applications/SuperCollider.app/Contents/Resources/scsynth"
    )


def write_binary_osc_score(bundles_datagrams: Sequence[bytes], out_osc_path: Path) -> None:
    """Write big-endian length-prefixed binary OSC score file for scsynth -N."""
    with open(out_osc_path, "wb") as handle:
        for dg in bundles_datagrams:
            handle.write(len(dg).to_bytes(4, "big") + dg)


@functools.cache
def _warn_unusable_scratch(folder: str) -> None:
    warnings.warn(
        f"SETLOOM_SCRATCH_DIR={folder} cannot be used. "
        "SuperCollider writes its scratch audio to the system temporary folder instead.",
        RuntimeWarning,
        stacklevel=4,
    )


def _remove_orphans(folder: str) -> None:
    """Remove scratch folders that an interrupted render left here more than a day ago."""
    oldest = time.time() - _ORPHAN_AGE_S
    try:
        with os.scandir(folder) as entries:
            for entry in entries:
                try:
                    if (
                        entry.name.startswith(_SCRATCH_PREFIX)
                        and entry.is_dir(follow_symlinks=False)
                        and entry.stat(follow_symlinks=False).st_mtime < oldest
                    ):
                        shutil.rmtree(entry.path, ignore_errors=True)
                except OSError:
                    continue
    except OSError:
        pass  # Another process may be cleaning up too. An unusable folder is reported next.


def _scratch_folder(explicit: str | Path | None) -> tempfile.TemporaryDirectory:
    """Open a folder for scsynth's files, which it can only exchange through a file system.

    An ``explicit`` folder must work. ``SETLOOM_SCRATCH_DIR`` belongs to the machine and can be
    missing, for instance when a RAM disk is not mounted yet, so it falls back with one warning.
    """
    if explicit:
        return tempfile.TemporaryDirectory(dir=explicit, prefix=_SCRATCH_PREFIX)
    shared = os.environ.get("SETLOOM_SCRATCH_DIR")
    if shared:
        _remove_orphans(shared)
        try:
            # Creating the folder is the test. A sandbox can refuse what os.access allows.
            return tempfile.TemporaryDirectory(dir=shared, prefix=_SCRATCH_PREFIX)
        except OSError:
            _warn_unusable_scratch(shared)
    _remove_orphans(tempfile.gettempdir())
    return tempfile.TemporaryDirectory(prefix=_SCRATCH_PREFIX)


def render_scsynth_nrt(
    control_matrix: np.ndarray,
    control_sr: int,
    synthdefs_bytes: Sequence[bytes],
    main_synth_name: str,
    main_synth_params: Sequence[object],
    duration_s: float,
    *,
    extra_timed_messages: Sequence[tuple[float, object]] = (),
    active_window_s: tuple[float, float] | None = None,
    gate_channels: Sequence[int] | None = None,
    gate_threshold: float = 1e-7,
    tail_s: float = 0.25,
    scratch_dir: str | Path | None = None,
    cache: bool = False,
    dtype: str = "float64",
    sample_rate: int = 44_100,
    num_outputs: int = 2,
    wire_bufs: int = 512,
    mem_size_kb: int = 262_144,
    timeout_s: float = 120.0,
) -> np.ndarray:
    """Render sample-rate SuperCollider synthesis driven by a float32 CAF trajectory buffer.

    Pass ``active_window_s=(start_s, end_s)`` or ``gate_channels=(...)`` to trim
    leading and trailing silence so ``scsynth -N`` only writes temporary float32
    audio for the active span rather than the full song timeline. Pass ``cache=True``
    to memoize unchanged renders across mix iterations in ``.cache/setloom/sc_nrt``.
    """
    from supriya.osc import OscBundle, OscMessage

    out_dtype = np.dtype(dtype)
    n_target = round(duration_s * sample_rate)
    if n_target <= 0:
        return np.zeros((0, num_outputs), dtype=out_dtype)

    ctrl_arr = np.asarray(control_matrix, dtype=np.float32)
    windowed = False
    if active_window_s is not None:
        win_start = max(0.0, min(float(duration_s), float(active_window_s[0])))
        win_end = max(win_start, min(float(duration_s), float(active_window_s[1])))
        windowed = True
    elif gate_channels is not None and len(ctrl_arr) > 0:
        ctrl_2d = ctrl_arr[:, None] if ctrl_arr.ndim == 1 else ctrl_arr
        gate_active = np.any(np.abs(ctrl_2d[:, list(gate_channels)]) > gate_threshold, axis=1)
        non_state_ts = [
            float(ts)
            for ts, msg in extra_timed_messages
            if 0.0 < float(ts) < float(duration_s)
            and getattr(msg, "address", None) not in ("/n_set", "/c_set")
        ]
        if not np.any(gate_active) and not non_state_ts:
            return np.zeros((n_target, num_outputs), dtype=out_dtype)
        if np.any(gate_active):
            first_idx = int(np.argmax(gate_active))
            last_idx = int(len(gate_active) - 1 - np.argmax(gate_active[::-1]))
            win_start = max(0.0, (first_idx - 1) / control_sr)
            win_end = min(float(duration_s), (last_idx + 1) / control_sr + max(0.0, float(tail_s)))
        else:
            win_start, win_end = float(duration_s), 0.0
        if non_state_ts:
            win_start = min(win_start, max(0.0, min(non_state_ts)))
            win_end = max(win_end, min(float(duration_s), max(non_state_ts) + max(0.0, float(tail_s))))
        windowed = True
    else:
        win_start, win_end = 0.0, float(duration_s)

    if win_end <= win_start:
        return np.zeros((n_target, num_outputs), dtype=out_dtype)

    if windowed and (win_start > 0.0 or win_end < float(duration_s)) and len(ctrl_arr) > 0:
        c0 = min(len(ctrl_arr) - 1, max(0, int(math.floor(win_start * control_sr))))
        c1 = min(len(ctrl_arr), max(c0 + 1, int(math.ceil(win_end * control_sr)) + 1))
        sub_ctrl = np.ascontiguousarray(ctrl_arr[c0:c1], dtype=np.float32)
        actual_start_s = c0 / control_sr
        sub_dur_s = max(1.0 / sample_rate, win_end - actual_start_s)
        shifted_messages = _shift_window_messages(
            extra_timed_messages, actual_start_s, win_end, OscMessage
        )
    else:
        sub_ctrl = np.ascontiguousarray(ctrl_arr, dtype=np.float32)
        actual_start_s = 0.0
        sub_dur_s = float(duration_s)
        shifted_messages = [(float(ts), msg) for ts, msg in extra_timed_messages]

    n_sub = round(sub_dur_s * sample_rate)
    cache_file: Path | None = None
    if cache:
        h = hashlib.blake2b(digest_size=20)
        h.update(
            f"scnrt-v2|{control_sr}|{sub_ctrl.shape}|{main_synth_name}|{main_synth_params!r}|"
            f"{sub_dur_s:.8f}|{n_sub}|{sample_rate}|{num_outputs}|{wire_bufs}|{mem_size_kb}|".encode()
        )
        h.update(memoryview(sub_ctrl).cast("B"))
        for sd in synthdefs_bytes:
            h.update(len(sd).to_bytes(4, "big") + bytes(sd))
        for ts, msg in sorted(shifted_messages, key=lambda item: item[0]):
            dg = msg.to_datagram() if hasattr(msg, "to_datagram") else repr(msg).encode()
            h.update(f"{ts:.4f}:".encode() + dg)
        cache_file = cache_dir() / "sc_nrt" / f"{h.hexdigest()}.npz"
        if cache_file.is_file():
            try:
                with np.load(cache_file) as npz:
                    sub_rendered = np.asarray(npz["audio"], dtype=out_dtype)
                try:
                    if time.time() - cache_file.stat(follow_symlinks=False).st_mtime > 3600:
                        os.utime(cache_file, None)
                except OSError:
                    pass
                return _place_rendered_window(
                    sub_rendered, actual_start_s, n_target, num_outputs, sample_rate, out_dtype
                )
            except (OSError, ValueError, KeyError, zipfile.BadZipFile, EOFError):
                pass

    scsynth_bin = find_scsynth()
    with _scratch_folder(scratch_dir) as td:
        td_p = Path(td)
        ctrl_path = td_p / "ctrl.caf"
        osc_path = td_p / "score.osc"
        out_wav = td_p / "out.wav"

        sf.write(ctrl_path, sub_ctrl, control_sr, format="CAF", subtype="FLOAT")

        init_msgs: list[OscMessage] = [OscMessage("/d_recv", sd) for sd in synthdefs_bytes]
        init_msgs.append(OscMessage("/b_allocRead", 0, str(ctrl_path), 0, 0))
        init_msgs.append(OscMessage("/s_new", main_synth_name, 1000, 1, 0, "bufnum", 0, *main_synth_params))

        grouped: dict[float, list[object]] = {}
        for ts, msg in sorted(shifted_messages, key=lambda item: item[0]):
            grouped.setdefault(max(0.0, round(float(ts), 4)), []).append(msg)

        if 0.0 in grouped:
            init_msgs.extend(grouped.pop(0.0))  # type: ignore[arg-type]

        datagrams: list[bytes] = [OscBundle(timestamp=0.0, contents=init_msgs).to_datagram(realtime=False)]
        for ts in sorted(grouped):
            if 0.0 < ts < sub_dur_s:
                datagrams.append(OscBundle(timestamp=ts, contents=grouped[ts]).to_datagram(realtime=False))
        # Free active synth nodes inside World_Run before termination so delay/feedback
        # UGens (DelayC, AllpassC, LocalIn) tear down cleanly before World_Cleanup.
        datagrams.append(
            OscBundle(
                timestamp=sub_dur_s + 0.04,
                contents=[OscMessage("/n_free", 1000), OscMessage("/g_freeAll", 0)],
            ).to_datagram(realtime=False)
        )
        datagrams.append(
            OscBundle(
                timestamp=sub_dur_s + 0.05,
                contents=[OscMessage("/c_set", 0, 0)],
            ).to_datagram(realtime=False)
        )

        write_binary_osc_score(datagrams, osc_path)

        subprocess.run(
            [
                scsynth_bin,
                "-N",
                str(osc_path),
                "_",
                str(out_wav),
                str(sample_rate),
                "WAV",
                "float",
                "-o",
                str(num_outputs),
                "-w",
                str(wire_bufs),
                "-m",
                str(mem_size_kb),
            ],
            capture_output=True,
            text=True,
            check=True,
            timeout=timeout_s,
        )
        sub_rendered, sr = sf.read(out_wav, dtype=str(out_dtype), always_2d=True)
        assert sr == sample_rate

    if len(sub_rendered) >= n_sub:
        sub_rendered = sub_rendered[:n_sub]

    if cache_file is not None:
        try:
            with replacing(cache_file) as pending:
                np.savez_compressed(pending, audio=sub_rendered.astype(np.float32, copy=False))
        except OSError:
            pass

    return _place_rendered_window(
        sub_rendered, actual_start_s, n_target, num_outputs, sample_rate, out_dtype
    )


def _shift_window_messages(
    extra_timed_messages: Sequence[tuple[float, object]],
    actual_start_s: float,
    win_end: float,
    osc_message_cls,
) -> list[tuple[float, object]]:
    """Carry latest pre-window /n_set and /c_set state to 0.0 without replaying expired triggers."""
    init_at_zero: list[tuple[float, object]] = []
    n_set_latest: dict[object, dict[object, object]] = {}
    c_set_latest: dict[object, object] = {}
    in_window: list[tuple[float, object]] = []

    for raw_ts, msg in sorted(extra_timed_messages, key=lambda item: float(item[0])):
        ts = float(raw_ts)
        if ts >= win_end:
            continue
        if ts <= 0.0:
            init_at_zero.append((0.0, msg))
            continue
        if ts <= actual_start_s:
            addr = getattr(msg, "address", None)
            contents = getattr(msg, "contents", ())
            if addr == "/n_set" and len(contents) >= 3 and (len(contents) - 1) % 2 == 0:
                node_params = n_set_latest.setdefault(contents[0], {})
                for idx in range(1, len(contents), 2):
                    node_params[contents[idx]] = contents[idx + 1]
            elif addr == "/c_set" and len(contents) >= 2 and len(contents) % 2 == 0:
                for idx in range(0, len(contents), 2):
                    c_set_latest[contents[idx]] = contents[idx + 1]
            # Expired transient events (/s_new, /n_free, etc.) before actual_start_s are omitted.
            continue
        in_window.append((ts - actual_start_s, msg))

    state_at_zero: list[tuple[float, object]] = []
    for node_id, params in n_set_latest.items():
        flat: list[object] = [node_id]
        for k, v in params.items():
            flat.extend([k, v])
        state_at_zero.append((0.0, osc_message_cls("/n_set", *flat)))
    if c_set_latest:
        flat_c: list[object] = []
        for bus_idx, v in c_set_latest.items():
            flat_c.extend([bus_idx, v])
        state_at_zero.append((0.0, osc_message_cls("/c_set", *flat_c)))

    return [*init_at_zero, *state_at_zero, *in_window]


def _place_rendered_window(
    sub_rendered: np.ndarray,
    actual_start_s: float,
    n_target: int,
    num_outputs: int,
    sample_rate: int,
    out_dtype: np.dtype,
) -> np.ndarray:
    start_frame = min(n_target, max(0, round(actual_start_s * sample_rate)))
    if start_frame == 0 and len(sub_rendered) == n_target:
        return sub_rendered.astype(out_dtype, copy=False)
    if start_frame == 0 and len(sub_rendered) > n_target:
        return sub_rendered[:n_target].astype(out_dtype, copy=False)
    out = np.zeros((n_target, num_outputs), dtype=out_dtype)
    copy_len = min(len(sub_rendered), n_target - start_frame)
    if copy_len > 0:
        out[start_frame : start_frame + copy_len] = sub_rendered[:copy_len]
    return out


def render_scsynth_events(
    synthdefs_bytes: Sequence[bytes],
    events: Sequence[tuple[float, str, Mapping[str, object]]],
    duration_s: float,
    *,
    buffers: Mapping[int, tuple[np.ndarray, int]] | None = None,
    active_window_s: tuple[float, float] | None = None,
    tail_s: float | None = None,
    scratch_dir: str | Path | None = None,
    cache: bool = False,
    dtype: str = "float32",
    sample_rate: int = 44_100,
    num_outputs: int = 2,
    wire_bufs: int = 1024,
    mem_size_kb: int = 262_144,
    timeout_s: float = 120.0,
) -> np.ndarray:
    """Render polyphonic timed ``/s_new`` events with optional control/audio buffers via ``scsynth -N``.

    Encodes every OSC bundle with ``realtime=False`` (NRT epoch) and tears down active nodes
    cleanly before termination, avoiding silent-render NTP timestamp traps in track scripts.
    Without buffers, leading silence before the first event is trimmed automatically. Pass
    ``active_window_s=(start_s, end_s)`` or ``tail_s`` to bound the rendered span. Synths that
    start before the window are left out, also when they would still sound or process in it. Pass
    ``cache=True`` to memoize unchanged renders in ``.cache/setloom/sc_nrt``.
    """
    from supriya.osc import OscBundle, OscMessage

    out_dtype = np.dtype(dtype)
    n_target = round(duration_s * sample_rate)
    if n_target <= 0:
        return np.zeros((0, num_outputs), dtype=out_dtype)

    valid_events = sorted(
        (
            (max(0.0, float(start_s)), str(synth_name), params)
            for start_s, synth_name, params in events
            if float(start_s) < duration_s
        ),
        key=lambda item: item[0],
    )

    if active_window_s is not None:
        win_start = max(0.0, min(float(duration_s), float(active_window_s[0])))
        win_end = max(win_start, min(float(duration_s), float(active_window_s[1])))
    else:
        if not valid_events:
            return np.zeros((n_target, num_outputs), dtype=out_dtype)
        win_start = 0.0 if buffers else valid_events[0][0]
        win_end = (
            min(float(duration_s), valid_events[-1][0] + max(0.0, float(tail_s)))
            if tail_s is not None
            else float(duration_s)
        )

    window_events = [ev for ev in valid_events if win_start <= ev[0] < win_end]
    if win_end <= win_start or not window_events:
        return np.zeros((n_target, num_outputs), dtype=out_dtype)

    # scsynth starts plain Out synths on control-block boundaries. Rendering from a boundary of the
    # full timeline keeps two layers with a shared hit aligned, whatever each one plays first.
    block = _BLOCK_SIZE / sample_rate
    origin_s = math.floor(round(win_start, 5) / block + 1e-6) * block
    sub_dur_s = max(1.0 / sample_rate, win_end - origin_s)
    shifted_events: list[tuple[float, str, tuple[object, ...]]] = []
    for ts, synth_name, params in window_events:
        rel_ts = max(0.0, round(round(ts, 5) - origin_s, 9))
        if rel_ts >= sub_dur_s:
            continue
        flat: list[object] = []
        for k, v in sorted(params.items(), key=lambda kv: str(kv[0])):
            flat.extend(
                [
                    str(k),
                    int(v) if isinstance(v, (int, np.integer)) and not isinstance(v, bool) else float(v),
                ]
            )
        shifted_events.append((rel_ts, synth_name, tuple(flat)))

    if not shifted_events:
        return np.zeros((n_target, num_outputs), dtype=out_dtype)

    prepared_buffers = [
        (int(bid), np.ascontiguousarray(arr, dtype=np.float32), int(buf_sr))
        for bid, (arr, buf_sr) in sorted((buffers or {}).items(), key=lambda item: int(item[0]))
    ]

    n_sub = round(sub_dur_s * sample_rate)
    cache_file: Path | None = None
    if cache:
        h = hashlib.blake2b(digest_size=20)
        h.update(
            f"scevt-v3|{sub_dur_s:.8f}|{n_sub}|{sample_rate}|{num_outputs}|"
            f"{wire_bufs}|{mem_size_kb}|{out_dtype.str}|{len(synthdefs_bytes)}|".encode()
        )
        for sd in synthdefs_bytes:
            sd_b = bytes(sd)
            h.update(len(sd_b).to_bytes(4, "big") + sd_b)
        for bid, arr32, buf_sr in prepared_buffers:
            h.update(f"buf|{bid}|{buf_sr}|{arr32.shape}|".encode())
            h.update(memoryview(arr32).cast("B"))
        for rel_ts, synth_name, flat in shifted_events:
            h.update(f"ev|{rel_ts:.9f}|{synth_name!r}|{flat!r}|".encode())
        cache_file = cache_dir() / "sc_nrt" / f"{h.hexdigest()}.npz"
        if cache_file.is_file():
            try:
                with np.load(cache_file) as npz:
                    sub_rendered = np.asarray(npz["audio"], dtype=out_dtype)
                try:
                    if time.time() - cache_file.stat(follow_symlinks=False).st_mtime > 3600:
                        os.utime(cache_file, None)
                except OSError:
                    pass
                return _place_rendered_window(
                    sub_rendered, origin_s, n_target, num_outputs, sample_rate, out_dtype
                )
            except (OSError, ValueError, KeyError, zipfile.BadZipFile, EOFError):
                pass

    scsynth_bin = find_scsynth()
    with _scratch_folder(scratch_dir) as td:
        td_p = Path(td)
        init_msgs: list[OscMessage] = [OscMessage("/d_recv", sd) for sd in synthdefs_bytes]
        for bid, arr32, buf_sr in prepared_buffers:
            bp = td_p / f"buf_{bid}.wav"
            sf.write(bp, arr32, buf_sr, subtype="FLOAT")
            init_msgs.append(OscMessage("/b_allocRead", bid, str(bp), 0, 0))

        grouped: dict[float, list[OscMessage]] = {}
        node_id = 1000
        for rel_ts, synth_name, flat in shifted_events:
            grouped.setdefault(rel_ts, []).append(
                OscMessage("/s_new", synth_name, node_id, 1, 0, *flat)
            )
            node_id += 1

        if 0.0 in grouped:
            init_msgs.extend(grouped.pop(0.0))

        datagrams: list[bytes] = []
        if init_msgs:
            datagrams.append(OscBundle(timestamp=0.0, contents=init_msgs).to_datagram(realtime=False))
        for ts in sorted(grouped):
            datagrams.append(OscBundle(timestamp=ts, contents=grouped[ts]).to_datagram(realtime=False))
        datagrams.append(
            OscBundle(timestamp=sub_dur_s + 0.04, contents=[OscMessage("/g_freeAll", 0)]).to_datagram(realtime=False)
        )
        datagrams.append(
            OscBundle(timestamp=sub_dur_s + 0.05, contents=[OscMessage("/c_set", 0, 0)]).to_datagram(realtime=False)
        )

        osc_path = td_p / "score.osc"
        out_path = td_p / "out.caf"
        write_binary_osc_score(datagrams, osc_path)
        subprocess.run(
            [
                scsynth_bin,
                "-N",
                str(osc_path),
                "_",
                str(out_path),
                str(sample_rate),
                "CAF",
                "float",
                "-o",
                str(num_outputs),
                "-i",
                "0",
                "-w",
                str(wire_bufs),
                "-m",
                str(mem_size_kb),
                "-D",
                "0",
                "-V",
                "0",
            ],
            capture_output=True,
            text=True,
            check=True,
            timeout=timeout_s,
        )
        sub_rendered, sr = sf.read(out_path, dtype=str(out_dtype), always_2d=True)
        assert sr == sample_rate

    sub_rendered = sub_rendered[:n_sub, :num_outputs]

    if cache_file is not None:
        try:
            with replacing(cache_file) as pending:
                np.savez_compressed(pending, audio=sub_rendered.astype(np.float32, copy=False))
        except OSError:
            pass

    return _place_rendered_window(
        sub_rendered, origin_s, n_target, num_outputs, sample_rate, out_dtype
    )
