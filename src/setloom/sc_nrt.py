# SPDX-License-Identifier: AGPL-3.0-only
"""Headless SuperCollider non-real-time (scsynth -N) control-buffer rendering bridge."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from collections.abc import Sequence
from pathlib import Path

import numpy as np
import soundfile as sf

MACOS_SCSYNTH_PATH = Path("/Applications/SuperCollider.app/Contents/Resources/scsynth")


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


def render_scsynth_nrt(
    control_matrix: np.ndarray,
    control_sr: int,
    synthdefs_bytes: Sequence[bytes],
    main_synth_name: str,
    main_synth_params: Sequence[object],
    duration_s: float,
    *,
    extra_timed_messages: Sequence[tuple[float, object]] = (),
    sample_rate: int = 44_100,
    num_outputs: int = 2,
    wire_bufs: int = 512,
    mem_size_kb: int = 262_144,
    timeout_s: float = 120.0,
) -> np.ndarray:
    """Render sample-rate SuperCollider synthesis driven by a float32 CAF trajectory buffer."""
    from supriya.osc import OscBundle, OscMessage

    scsynth_bin = find_scsynth()
    with tempfile.TemporaryDirectory() as td:
        td_p = Path(td)
        ctrl_path = td_p / "ctrl.caf"
        osc_path = td_p / "score.osc"
        out_wav = td_p / "out.wav"

        sf.write(ctrl_path, np.asarray(control_matrix, dtype=np.float32), control_sr, format="CAF", subtype="FLOAT")

        init_msgs: list[OscMessage] = [OscMessage("/d_recv", sd) for sd in synthdefs_bytes]
        init_msgs.append(OscMessage("/b_allocRead", 0, str(ctrl_path), 0, 0))
        init_msgs.append(OscMessage("/s_new", main_synth_name, 1000, 1, 0, "bufnum", 0, *main_synth_params))

        grouped: dict[float, list[object]] = {}
        for ts, msg in sorted(extra_timed_messages, key=lambda item: item[0]):
            grouped.setdefault(round(float(ts), 4), []).append(msg)

        if 0.0 in grouped:
            init_msgs.extend(grouped.pop(0.0))  # type: ignore[arg-type]

        datagrams: list[bytes] = [OscBundle(timestamp=0.0, contents=init_msgs).to_datagram(realtime=False)]
        for ts in sorted(grouped):
            if 0.0 < ts < duration_s:
                datagrams.append(OscBundle(timestamp=ts, contents=grouped[ts]).to_datagram(realtime=False))
        # Free active synth nodes inside World_Run before termination so delay/feedback
        # UGens (DelayC, AllpassC, LocalIn) tear down cleanly before World_Cleanup.
        datagrams.append(
            OscBundle(
                timestamp=duration_s + 0.04,
                contents=[OscMessage("/n_free", 1000), OscMessage("/g_freeAll", 0)],
            ).to_datagram(realtime=False)
        )
        datagrams.append(
            OscBundle(
                timestamp=duration_s + 0.05,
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
        rendered, sr = sf.read(out_wav, dtype="float64", always_2d=True)
        assert sr == sample_rate

    n_target = round(duration_s * sample_rate)
    if len(rendered) >= n_target:
        return rendered[:n_target]
    return np.vstack([rendered, np.zeros((n_target - len(rendered), num_outputs), dtype=np.float64)])
