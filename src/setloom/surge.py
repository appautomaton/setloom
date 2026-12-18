# SPDX-License-Identifier: AGPL-3.0-only
"""Sandboxed headless Surge XT VST3 synthesis engine with physical-unit safety.

Prevents the silent failure modes that break scripted VST3 rendering:
1. Redirects ``CFFIXED_USER_HOME`` and ``SURGE_DATA_HOME`` into repo-local paths
   before loading ``Surge XT.vst3`` so macOS host folders stay untouched.
2. Canonicalizes ``ms`` and ``s`` (and ``Hz`` / ``kHz``) into shared physical
   units before snapping quantized Surge parameter strings, preventing ``1.5 ms``
   from matching ``1.49 s`` or ``" s"`` from matching ``" semitones"``.
3. Self-heals Pedalboard's cached VST3 parameter map whenever switching oscillator
   models across patches (e.g. ``Modern`` or ``Wavetable`` back to ``Classic``).
4. Mirrors ``Stereo`` / ``Wide`` dual filters and ``Dual`` scenes automatically,
   and separates ``bypass_time_fx`` from ``bypass_all_fx`` (which also disables
   built-in ``Distortion`` and ``Waveshaper`` FX slots).
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
import os
import re
import struct
from pathlib import Path
from typing import Any

import numpy as np

from setloom.audio import DEFAULT_SAMPLE_RATE
from setloom.paths import REPO_ROOT, models_dir

_TIME_FX_TYPES = frozenset({"Delay", "Reverb 1", "Reverb 2", "Spring Reverb", "Nimbus"})
_PHYS_VAL_RE = re.compile(r"^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(.*)$")

_SURGE_INSTANCE: Any | None = None
_SURGE_BASE_PRESET: bytes | None = None
_SURGE_VST3_LOADED: Path | None = None


def surge_vst3_path() -> Path:
    """Return the configured local ``Surge XT.vst3`` bundle path."""
    override = os.environ.get("SETLOOM_SURGE_VST3")
    return Path(override) if override else models_dir("plugins", "surge-xt", "Surge XT.vst3")


def surge_data_dir() -> Path:
    """Return the configured local Surge XT factory/3rd-party data root."""
    override = os.environ.get("SETLOOM_SURGE_DATA")
    return Path(override) if override else models_dir("plugins", "surge-xt", "data")


def surge_sandbox_dir() -> Path:
    """Return the sandboxed user-home directory used to isolate Surge XT writes."""
    override = os.environ.get("SETLOOM_SURGE_HOME")
    return Path(override) if override else REPO_ROOT / "tmp" / "_surge_home"


def ensure_surge_sandbox(
    *,
    sandbox_dir: str | Path | None = None,
    data_dir: str | Path | None = None,
) -> tuple[Path, Path]:
    """Prepare repo-local sandbox directories and environment variables before plugin load."""
    home = Path(sandbox_dir) if sandbox_dir is not None else surge_sandbox_dir()
    data = Path(data_dir) if data_dir is not None else surge_data_dir()
    for sub in ("Documents", "Music", "Library/Application Support"):
        (home / sub).mkdir(parents=True, exist_ok=True)
    os.environ["CFFIXED_USER_HOME"] = str(home)
    os.environ["SURGE_DATA_HOME"] = str(data)
    return home, data


def _load_fresh_surge(vst3: Path | None = None) -> tuple[Any, bytes]:
    from pedalboard import load_plugin

    ensure_surge_sandbox()
    bundle = Path(vst3) if vst3 is not None else surge_vst3_path()
    if not bundle.exists():
        raise FileNotFoundError(f"Surge XT VST3 bundle not found: {bundle}")
    inst = load_plugin(str(bundle))
    return inst, inst.preset_data


def get_surge(*, fresh: bool = False, vst3: Path | None = None) -> Any:
    """Return the shared headless Surge XT instance (or replace it when ``fresh=True``)."""
    global _SURGE_INSTANCE, _SURGE_BASE_PRESET, _SURGE_VST3_LOADED
    target = Path(vst3) if vst3 is not None else surge_vst3_path()
    if fresh or _SURGE_INSTANCE is None or _SURGE_VST3_LOADED != target:
        _SURGE_INSTANCE, _SURGE_BASE_PRESET = _load_fresh_surge(target)
        _SURGE_VST3_LOADED = target
    return _SURGE_INSTANCE


def wrap_fxp_as_vstpreset(fxp_path: str | Path, base_preset: bytes) -> bytes:
    """Wrap a standard Surge ``.fxp`` preset (``CcnK`` / ``FPCh``) into a ``.vstpreset`` blob."""
    p = Path(fxp_path)
    raw = p.read_bytes()
    if len(raw) < 60 or raw[:4] != b"CcnK" or raw[8:12] != b"FPCh":
        raise ValueError(f"Unsupported .fxp header: {p}")
    if len(base_preset) < 40 or base_preset[:4] != b"VST3":
        raise ValueError("base_preset must be a valid VST3 preset header (>= 40 bytes)")
    chunk_size = struct.unpack(">I", raw[56:60])[0]
    if 60 + chunk_size > len(raw):
        raise ValueError(f"Truncated .fxp chunk in {p}: expected {chunk_size} bytes")
    chunk = raw[60 : 60 + chunk_size]
    return (
        b"VST3"
        + struct.pack("<I", 1)
        + base_preset[8:40]
        + struct.pack("<Q", 48 + len(chunk))
        + chunk
        + b"List"
        + struct.pack("<I", 2)
        + b"Comp"
        + struct.pack("<QQ", 48, len(chunk))
        + b"Cont"
        + struct.pack("<QQ", 48 + len(chunk), 0)
    )


def parse_physical_value(text: str) -> tuple[float, str] | None:
    """Parse a Surge XT formatted value string into ``(canonical_number, canonical_unit)``.

    Canonicalizes ``s`` and ``ms`` both into ``("ms")`` and ``kHz`` / ``Hz`` both
    into ``("hz")`` so cross-range snapping never confuses ``2.5 ms`` with ``2.50 s``.
    """
    m = _PHYS_VAL_RE.match(str(text).strip())
    if m is None:
        return None
    try:
        num = float(m.group(1))
    except ValueError:
        return None
    unit = " ".join(m.group(2).split()).lower()
    if unit == "s":
        return (num * 1000.0, "ms")
    if unit == "ms":
        return (num, "ms")
    if unit == "khz":
        return (num * 1000.0, "hz")
    if unit == "hz":
        return (num, "hz")
    return (num, unit)


def is_time_param(name: str, valid: Sequence[Any] | None) -> bool:
    """Return True when a Surge parameter represents a duration in ``ms`` or ``s``."""
    if any(tok in name for tok in ("_attack", "_decay", "_release", "_hold", "_delay")):
        return True
    if valid:
        s0, s1 = str(valid[0]).strip(), str(valid[-1]).strip()
        if (s0.endswith(" ms") or s0.endswith(" s")) and (
            s1.endswith(" ms") or s1.endswith(" s")
        ):
            return True
    return False


def set_surge_param(
    synth: Any,
    name: str,
    value: Any,
    *,
    verify: bool = False,
) -> str:
    """Set a Surge XT parameter with physical-unit snapping and optional readback check.

    Numeric floats passed to envelope/time parameters are interpreted in milliseconds.
    """
    param = synth.parameters.get(name)
    if param is None:
        raise KeyError(f"Surge XT parameter does not exist: {name!r}")

    valid = getattr(param, "valid_values", None)
    is_time = is_time_param(name, valid)

    if isinstance(value, str) and valid and value in valid:
        setattr(synth, name, value)
        return str(param.string_value)

    if valid and isinstance(valid[0], str):
        req_parsed: tuple[float, str] | None = None
        if isinstance(value, str):
            req_parsed = parse_physical_value(value)
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            req_parsed = (float(value), "ms" if is_time else "")

        if req_parsed is not None:
            req_num, req_unit = req_parsed
            best_cand = None
            best_dist = float("inf")
            for cand in valid:
                cp = parse_physical_value(str(cand))
                if cp is None:
                    continue
                c_num, c_unit = cp
                if req_unit and c_unit and req_unit != c_unit:
                    continue
                d = abs(c_num - req_num)
                if d < best_dist:
                    best_dist = d
                    best_cand = cand
            if best_cand is not None:
                setattr(synth, name, best_cand)
                actual = str(param.string_value)
                if verify:
                    ap = parse_physical_value(actual)
                    if ap is not None:
                        tol = (
                            max(4.5, abs(req_num) * 0.20)
                            if is_time
                            else max(2.0, abs(req_num) * 0.08)
                        )
                        if abs(ap[0] - req_num) > tol:
                            raise AssertionError(
                                f"Surge param {name!r} requested {value!r} ({req_num} {req_unit}) "
                                f"but readback was {actual!r} ({ap[0]} {ap[1]})"
                            )
                return actual

    setattr(synth, name, value)
    actual = str(param.string_value)
    if verify and isinstance(value, (int, float)) and not isinstance(value, bool):
        ap = parse_physical_value(actual)
        if ap is not None:
            tol = max(3.0, abs(float(value)) * 0.08)
            if abs(ap[0] - float(value)) > tol:
                raise AssertionError(
                    f"Surge param {name!r} requested {value!r} but readback was {actual!r}"
                )
    return actual


def _apply_preset_to_instance(synth: Any, vp: bytes, sr: int) -> None:
    reset_midi = [(bytes([0xE0, 0x00, 0x40]), 0.0), (bytes([0xB0, 123, 0]), 0.0)]
    synth.reset()
    synth.preset_data = vp
    _ = synth(reset_midi, duration=0.15, sample_rate=sr, reset=False)
    synth.preset_data = vp
    _ = synth(reset_midi, duration=0.15, sample_rate=sr, reset=False)


def _mirror_param_targets(
    key: str,
    synth: Any,
    explicit_keys: set[str] | Mapping[str, Any],
    *,
    scene_mode: str,
    a_filter_cfg: str,
    b_filter_cfg: str,
) -> list[str]:
    targets: list[str] = []
    if a_filter_cfg in ("Stereo", "Wide") and key.startswith("a_filter_1_"):
        k2 = key.replace("a_filter_1_", "a_filter_2_", 1)
        if k2 not in explicit_keys and k2 in synth.parameters:
            targets.append(k2)
    if scene_mode == "Dual" and key.startswith("a_"):
        kb = "b_" + key[2:]
        if kb not in explicit_keys and kb in synth.parameters:
            targets.append(kb)
        if b_filter_cfg in ("Stereo", "Wide") and key.startswith("a_filter_1_"):
            kb2 = key.replace("a_filter_1_", "b_filter_2_", 1)
            if kb2 not in explicit_keys and kb2 in synth.parameters:
                targets.append(kb2)
    return targets


def load_surge_patch(
    fxp_rel_path: str | Path,
    *,
    sr: int = DEFAULT_SAMPLE_RATE,
    bypass_time_fx: bool = True,
    bypass_all_fx: bool = False,
    force_single_scene: bool = False,
    force_filter_cfg: str | None = None,
    static_params: Mapping[str, Any] | None = None,
    required_params: Iterable[str] | None = None,
    verify_params: bool = True,
    fresh_instance: bool = False,
    data_dir: str | Path | None = None,
    vst3_path: str | Path | None = None,
) -> tuple[Any, dict[str, Any]]:
    """Load a Surge ``.fxp`` patch deterministically and return ``(synth, patch_info)``."""
    fxp_path = Path(fxp_rel_path)
    if not fxp_path.is_absolute():
        root = Path(data_dir) if data_dir is not None else surge_data_dir()
        fxp_path = root / fxp_path
    if not fxp_path.exists():
        raise FileNotFoundError(f"Surge .fxp not found: {fxp_path}")

    synth = get_surge(fresh=fresh_instance, vst3=Path(vst3_path) if vst3_path else None)
    assert _SURGE_BASE_PRESET is not None
    vp = wrap_fxp_as_vstpreset(fxp_path, _SURGE_BASE_PRESET)
    _apply_preset_to_instance(synth, vp, sr)

    # Self-heal Pedalboard's cached VST3 parameter dict if an earlier patch changed osc model.
    needed = set(static_params or ()) | set(required_params or ())
    if needed and not fresh_instance:
        if any(k not in synth.parameters for k in needed):
            synth = get_surge(fresh=True, vst3=Path(vst3_path) if vst3_path else None)
            assert _SURGE_BASE_PRESET is not None
            vp = wrap_fxp_as_vstpreset(fxp_path, _SURGE_BASE_PRESET)
            _apply_preset_to_instance(synth, vp, sr)

    if bypass_all_fx or bypass_time_fx:
        for slot in (
            "fx_a1", "fx_a2", "fx_a3", "fx_a4",
            "fx_b1", "fx_b2", "fx_b3", "fx_b4",
            "fx_s1", "fx_s2", "fx_s3", "fx_s4",
            "fx_g1", "fx_g2", "fx_g3", "fx_g4",
        ):
            attr = f"{slot}_fx_type"
            if attr in synth.parameters:
                cur = str(synth.parameters[attr].string_value)
                if bypass_all_fx or cur in _TIME_FX_TYPES:
                    try:
                        setattr(synth, attr, "Off")
                    except Exception:
                        pass

    if force_single_scene:
        set_surge_param(synth, "scene_mode", "Single")
    if force_filter_cfg is not None:
        set_surge_param(synth, "a_filter_configuration", force_filter_cfg)
        if "b_filter_configuration" in synth.parameters:
            set_surge_param(synth, "b_filter_configuration", force_filter_cfg)

    applied: dict[str, str] = {}
    if static_params:
        explicit = set(static_params)
        for k, v in static_params.items():
            applied[k] = set_surge_param(synth, k, v, verify=verify_params)
            scene_mode = str(synth.parameters["scene_mode"].string_value)
            a_fcfg = str(synth.parameters["a_filter_configuration"].string_value)
            b_fcfg = (
                str(synth.parameters["b_filter_configuration"].string_value)
                if "b_filter_configuration" in synth.parameters
                else a_fcfg
            )
            for mk in _mirror_param_targets(
                k,
                synth,
                explicit,
                scene_mode=scene_mode,
                a_filter_cfg=a_fcfg,
                b_filter_cfg=b_fcfg,
            ):
                applied[mk] = set_surge_param(synth, mk, v, verify=verify_params)
        _ = synth([], duration=0.02, sample_rate=sr, reset=False)

    info = {
        "patch": str(fxp_rel_path),
        "scene_mode": str(synth.parameters["scene_mode"].string_value),
        "filter_cfg": str(synth.parameters["a_filter_configuration"].string_value),
        "b_filter_cfg": (
            str(synth.parameters["b_filter_configuration"].string_value)
            if "b_filter_configuration" in synth.parameters
            else str(synth.parameters["a_filter_configuration"].string_value)
        ),
        "a_octave": str(synth.parameters["a_octave"].string_value),
        "a_osc_octaves": [
            str(synth.parameters[f"a_osc_{i}_octave"].string_value) for i in (1, 2, 3)
        ],
        "f1_type": str(synth.parameters["a_filter_1_type"].string_value),
        "f2_type": str(synth.parameters["a_filter_2_type"].string_value),
        "applied": applied,
    }
    return synth, info


def probe_surge_patch(
    synth: Any,
    midi_note: int = 58,
    *,
    sr: int = DEFAULT_SAMPLE_RATE,
    dur_s: float = 0.25,
) -> dict[str, Any]:
    """Trigger one probe note and measure actual peak frequencies, RMS, and 50% attack time."""
    if dur_s <= 0.0:
        raise ValueError("dur_s must be positive")
    ev = [
        (bytes([0xE0, 0x00, 0x40]), 0.0),
        (bytes([0x90, midi_note, 105]), 0.0),
        (bytes([0x80, midi_note, 0]), dur_s),
    ]
    raw = synth(ev, duration=dur_s + 0.15, sample_rate=sr, reset=False).T.astype(np.float32)
    mono = 0.5 * (raw[:, 0] + raw[:, 1])
    end_idx = max(1, min(len(mono), int(round(dur_s * sr))))
    pk = float(np.max(np.abs(mono)))
    rms = float(np.sqrt(np.mean(mono[:end_idx] ** 2)))
    above = np.where(np.abs(mono) >= 0.5 * pk)[0] if pk > 1e-6 else np.array([])
    atk_ms = float(above[0] / sr * 1000.0) if len(above) else -1.0
    _ = synth([(bytes([0xB0, 123, 0]), 0.0)], duration=0.25, sample_rate=sr, reset=False)

    start_idx = min(int(0.015 * sr), max(0, end_idx - 16))
    seg = mono[start_idx:end_idx]
    if len(seg) == 0:
        seg = mono[:1]
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n=65536))
    freqs = np.fft.rfftfreq(65536, 1.0 / sr)
    peaks: list[tuple[float, float]] = []
    mx = float(np.max(spec)) + 1e-12
    for idx in np.argsort(spec)[::-1]:
        f = float(freqs[idx])
        if f < 24.0:
            continue
        if all(abs(f - pf) > max(12.0, 0.05 * pf) for pf, _ in peaks):
            peaks.append((round(f, 1), round(float(20.0 * np.log10(spec[idx] / mx)), 1)))
        if len(peaks) >= 5:
            break
    target_hz = 440.0 * (2.0 ** ((midi_note - 69) / 12.0))
    return {
        "midi": midi_note,
        "target_hz": round(target_hz, 1),
        "peak_amp": round(pk, 4),
        "rms": round(rms, 4),
        "atk_50pct_ms": round(atk_ms, 1),
        "top_peaks_hz": peaks,
    }


def render_surge_window(
    notes: Sequence[tuple[float, float, int, int]],
    fxp_rel_path: str | Path,
    *,
    win_start_s: float,
    win_end_s: float,
    pre_context_s: float = 0.25,
    sr: int = DEFAULT_SAMPLE_RATE,
    transpose: int = 0,
    bypass_time_fx: bool = True,
    bypass_all_fx: bool = False,
    force_single_scene: bool = False,
    force_filter_cfg: str | None = None,
    static_params: Mapping[str, Any] | None = None,
    automation: Mapping[str, Callable[[float], Any]] | None = None,
    pitch_bend_fn: Callable[[float], float] | None = None,
    block_s: float = 0.015,
    vel_scale: float = 1.0,
    vel_offset: int = 0,
    dur_scale: float = 1.0,
    min_dur_s: float = 0.02,
    verify_params: bool = True,
    fresh_instance: bool = False,
    data_dir: str | Path | None = None,
    vst3_path: str | Path | None = None,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Render ``(start_s, end_s, pitch, vel)`` MIDI notes over ``[win_start_s, win_end_s]``."""
    if win_end_s <= win_start_s:
        raise ValueError("win_end_s must exceed win_start_s")
    if block_s <= 0:
        raise ValueError("block_s must be positive")
    synth, info = load_surge_patch(
        fxp_rel_path,
        sr=sr,
        bypass_time_fx=bypass_time_fx,
        bypass_all_fx=bypass_all_fx,
        force_single_scene=force_single_scene,
        force_filter_cfg=force_filter_cfg,
        static_params=static_params,
        required_params=tuple(automation or ()),
        verify_params=verify_params,
        fresh_instance=fresh_instance,
        data_dir=data_dir,
        vst3_path=vst3_path,
    )
    scene_mode = info["scene_mode"]
    a_fcfg = info["filter_cfg"]
    b_fcfg = info["b_filter_cfg"]

    render_start = win_start_s - pre_context_s
    render_end = win_end_s
    total_dur = render_end - render_start
    out_frames = int(round((win_end_s - win_start_s) * sr))

    events: list[tuple[float, bytes]] = []
    for st, en, pitch, vel in notes:
        dur = max(min_dur_s, (en - st) * dur_scale)
        en_adj = st + dur
        if en_adj <= render_start or st >= render_end:
            continue
        p = int(np.clip(pitch + transpose, 0, 127))
        v = int(np.clip(round(vel * vel_scale + vel_offset), 1, 127))
        t_on = max(render_start, st)
        t_off = min(render_end, en_adj)
        if t_off <= t_on + 0.002:
            t_off = min(render_end, t_on + 0.015)
        events.append((t_on, bytes([0x90, p, v])))
        events.append((t_off, bytes([0x80, p, 0])))
    events.sort(key=lambda e: (e[0], 0 if (e[1][0] & 0xF0) == 0x80 else 1))

    if not events:
        return np.zeros((out_frames, 2), dtype=np.float32), info

    if not automation and pitch_bend_fn is None:
        max_rel = max(0.0, total_dur - 0.5 / sr)
        rel_msgs = [(msg, min(max_rel, max(0.0, float(t - render_start)))) for t, msg in events]
        raw = synth(rel_msgs, duration=total_dur, sample_rate=sr, reset=False)
        audio = raw.T.astype(np.float32)
    else:
        total_frames = max(1, int(round(total_dur * sr)))
        n_blocks = max(1, int(np.ceil(total_dur / block_s)))
        chunks: list[np.ndarray] = []
        ev_idx = 0
        n_ev = len(events)
        for bi in range(n_blocks):
            f0 = int(round(bi * block_s * sr))
            f1 = (
                total_frames
                if bi == n_blocks - 1
                else min(total_frames, int(round((bi + 1) * block_s * sr)))
            )
            if f1 <= f0:
                continue
            is_last = f1 >= total_frames
            b0 = render_start + f0 / sr
            b1 = render_start + f1 / sr
            bdur = (f1 - f0) / sr
            t_mid = 0.5 * (b0 + b1)
            if automation:
                for k, fn in automation.items():
                    val = fn(t_mid)
                    set_surge_param(synth, k, val, verify=False)
                    for mk in _mirror_param_targets(
                        k,
                        synth,
                        automation,
                        scene_mode=scene_mode,
                        a_filter_cfg=a_fcfg,
                        b_filter_cfg=b_fcfg,
                    ):
                        set_surge_param(synth, mk, val, verify=False)
            b_msgs: list[tuple[bytes, float]] = []
            if pitch_bend_fn is not None:
                pb_norm = float(np.clip(pitch_bend_fn(t_mid), -1.0, 1.0))
                pb_val = int(np.clip(round((pb_norm + 1.0) * 8191.5), 0, 16383))
                b_msgs.append((bytes([0xE0, pb_val & 0x7F, (pb_val >> 7) & 0x7F]), 0.0))
            max_rel = max(0.0, bdur - 0.5 / sr)
            while ev_idx < n_ev and (
                events[ev_idx][0] < b1 or (is_last and events[ev_idx][0] <= render_end + 1e-9)
            ):
                t_e, msg = events[ev_idx]
                b_msgs.append((msg, min(max_rel, max(0.0, float(t_e - b0)))))
                ev_idx += 1
            if is_last and pitch_bend_fn is not None:
                b_msgs.append((bytes([0xE0, 0x00, 0x40]), max_rel))
            blk = synth(b_msgs, duration=bdur, sample_rate=sr, reset=False)
            chunks.append(blk.T.astype(np.float32))
        audio = np.concatenate(chunks, axis=0) if chunks else np.zeros((0, 2), dtype=np.float32)

    i0 = int(round(pre_context_s * sr))
    i1 = i0 + out_frames
    if len(audio) < i1:
        audio = np.pad(audio, ((0, i1 - len(audio)), (0, 0)))
    return audio[i0:i1].astype(np.float32), info


def render_surge_segments(
    notes: Sequence[tuple[float, float, int, int]],
    fxp_rel_path: str | Path,
    n_frames: int,
    *,
    sr: int = DEFAULT_SAMPLE_RATE,
    gap_split_s: float = 4.5,
    tail_s: float = 1.6,
    **kwargs: Any,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Render sparse full-song MIDI across active note spans only, skipping multi-bar rests."""
    if n_frames <= 0:
        raise ValueError("n_frames must be positive")
    out = np.zeros((n_frames, 2), dtype=np.float32)
    if not notes:
        return out, {"patch": str(fxp_rel_path), "spans": 0}
    dur_tot = n_frames / sr
    dur_scale = float(kwargs.get("dur_scale", 1.0))
    min_dur_s = float(kwargs.get("min_dur_s", 0.02))

    def _eff_end(note: tuple[float, float, int, int]) -> float:
        return note[0] + max(min_dur_s, (note[1] - note[0]) * dur_scale)

    notes_s = sorted(notes, key=lambda x: x[0])
    spans: list[list[tuple[float, float, int, int]]] = [[notes_s[0]]]
    cur_end = _eff_end(notes_s[0])
    for n in notes_s[1:]:
        if n[0] - cur_end > gap_split_s:
            spans.append([n])
            cur_end = _eff_end(n)
        else:
            spans[-1].append(n)
            cur_end = max(cur_end, _eff_end(n))

    last_info: dict[str, Any] = {"patch": str(fxp_rel_path)}
    for idx, sp in enumerate(spans):
        w0 = max(0.0, sp[0][0] - 0.10)
        w1 = min(dur_tot, max(_eff_end(n) for n in sp) + tail_s)
        if w1 <= w0 + 1e-4:
            continue
        kw = dict(kwargs)
        if idx > 0 and kw.get("fresh_instance"):
            kw["fresh_instance"] = False
        seg, last_info = render_surge_window(
            sp, fxp_rel_path, win_start_s=w0, win_end_s=w1, sr=sr, **kw
        )
        i0 = int(round(w0 * sr))
        L = min(len(seg), n_frames - i0)
        if L > 0:
            out[i0 : i0 + L] += seg[:L]
    last_info = dict(last_info, spans=len(spans))
    return out, last_info
