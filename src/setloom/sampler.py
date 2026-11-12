# SPDX-License-Identifier: AGPL-3.0-only
"""Multi-zone preset parser and deterministic Hermite sampler primitives.

Parses open gzipped XML Ableton presets (``.adg`` / ``.adv``) into melodic chains
and Drum Rack pad maps, decodes sample regions with pluggable container fallbacks,
and performs velocity-accurate, round-robin, and continuous pitch-bend playback.
"""

from __future__ import annotations

import gzip
import importlib.util
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections.abc import Callable
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

DEFAULT_SAMPLE_RATE = 44_100
MAX_CPU_WORKERS = 6
DEFAULT_CPU_WORKERS = 4
DEFAULT_ABLETON_PACKS = Path(
    os.environ.get("ABLETON_PACKS", Path.home() / "Music/Ableton/Factory Packs")
)
_RELEASE_RE = re.compile(r"\bRT\b|note ?off|\boff\b|release", re.IGNORECASE)

SampleReader = Callable[[Path, int, int | None], tuple[np.ndarray, int]]
_custom_readers: list[SampleReader] = []
_local_hook_probed = False
_region_cache: dict[tuple[str, int, int | None, int], np.ndarray] = {}


def register_sample_reader(reader: SampleReader) -> None:
    """Register a fallback sample reader ``(path, start, end) -> (frames_ch_f32, sr)``."""
    if reader not in _custom_readers:
        _custom_readers.append(reader)


def clear_region_cache() -> None:
    """Clear the in-memory resampled region cache."""
    _region_cache.clear()


def _probe_local_aifc_reader() -> None:
    """Auto-register gitignored ``local/samplers/ableton_aifc.py`` when present locally."""
    global _local_hook_probed
    if _local_hook_probed:
        return
    _local_hook_probed = True
    repo_root = Path(__file__).resolve().parents[2]
    local_mod = repo_root / "local/samplers/ableton_aifc.py"
    if not local_mod.is_file():
        return
    spec = importlib.util.spec_from_file_location("_setloom_local_ableton_aifc", local_mod)
    if spec is None or spec.loader is None:
        return
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    reader = getattr(module, "read_aifc", None)
    if callable(reader):
        register_sample_reader(reader)


def _decode_via_ffmpeg(path: Path, start: int, end: int | None) -> tuple[np.ndarray, int]:
    """Decode frames ``start..end`` via FFmpeg for containers libsndfile cannot open."""
    probe = (
        subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "a:0",
                "-show_entries",
                "stream=sample_rate,channels",
                "-of",
                "csv=p=0",
                str(path),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        .stdout.strip()
        .split(",")
    )
    sr, ch = int(probe[0]), int(probe[1])
    pre = max(0, start - sr)
    trim = f"atrim=start_sample={start - pre}" + (
        f":end_sample={end - pre}" if end is not None else ""
    )
    raw = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-ss",
            f"{pre / sr:.6f}",
            "-i",
            str(path),
            "-af",
            trim,
            "-f",
            "f32le",
            "-acodec",
            "pcm_f32le",
            "-",
        ],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype="<f4").reshape(-1, ch), sr


def read_sample_region(
    path: str | Path,
    start: int = 0,
    end: int | None = None,
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
) -> np.ndarray:
    """Read frames ``start..end`` as stereo float32 resampled to ``sample_rate``."""
    p = Path(path)
    key = (str(p), start, end, sample_rate)
    cached = _region_cache.get(key)
    if cached is not None:
        return cached

    data: np.ndarray | None = None
    sr = sample_rate
    try:
        data, sr = sf.read(p, start=start, stop=end, dtype="float32", always_2d=True)
    except sf.LibsndfileError:
        _probe_local_aifc_reader()
        for reader in _custom_readers:
            try:
                data, sr = reader(p, start, end)
                break
            except Exception:
                continue
        if data is None:
            data, sr = _decode_via_ffmpeg(p, start, end)

    stereo = data[:, :2] if data.shape[1] > 1 else np.repeat(data, 2, axis=1)
    if sr != sample_rate and len(stereo) > 0:
        ratio = Fraction(sample_rate, sr).limit_denominator(1000)
        stereo = resample_poly(stereo, ratio.numerator, ratio.denominator, axis=0).astype(
            np.float32
        )
    out = np.ascontiguousarray(stereo, dtype=np.float32)
    _region_cache[key] = out
    return out


def repitch(
    src: np.ndarray,
    ratio: float,
    n_frames: int,
    loop: tuple[int, int] | None = None,
) -> np.ndarray:
    """Resample ``src`` at constant speed ``ratio`` using 4-point Hermite interpolation."""
    if n_frames <= 0 or len(src) < 4:
        return np.zeros((max(0, n_frames), 2), dtype=np.float32)
    pos = np.arange(n_frames, dtype=np.float64) * float(ratio)
    return _hermite_lookup(src, pos, loop)


def repitch_curve(
    src: np.ndarray,
    ratio_curve: np.ndarray,
    loop: tuple[int, int] | None = None,
    *,
    offset_frames: float = 0.0,
) -> np.ndarray:
    """Resample ``src`` along a time-varying ``ratio_curve`` with 4-point Hermite interpolation."""
    rc = np.asarray(ratio_curve, dtype=np.float64)
    if rc.size == 0 or len(src) < 4:
        return np.zeros((rc.size, 2), dtype=np.float32)
    pos = float(offset_frames) + np.cumsum(rc) - rc[0]
    return _hermite_lookup(src, pos, loop)


def _hermite_lookup(
    src: np.ndarray,
    pos: np.ndarray,
    loop: tuple[int, int] | None,
) -> np.ndarray:
    if loop is not None and loop[1] - loop[0] > 64:
        a, b = loop
        over = pos >= b
        pos = pos.copy()
        pos[over] = a + (pos[over] - a) % (b - a)
    valid = (pos >= 0.0) & (pos < len(src) - 2)
    idx = np.floor(pos).astype(np.int64)
    frac = (pos - idx)[:, None].astype(np.float32)
    idx = np.clip(idx, 1, len(src) - 3)
    y0, y1, y2, y3 = src[idx - 1], src[idx], src[idx + 1], src[idx + 2]
    c1 = 0.5 * (y2 - y0)
    c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3
    c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2)
    out = (((c3 * frac + c2) * frac + c1) * frac + y1).astype(np.float32)
    out[~valid] = 0.0
    return out


def note_envelope(
    n_frames: int,
    held_frames: int,
    attack_s: float,
    release_s: float,
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
) -> np.ndarray:
    """Linear attack, unity sustain for ``held_frames``, and -60 dB exponential release."""
    env = np.ones(n_frames, dtype=np.float32)
    atk = max(1, int(attack_s * sample_rate))
    m = min(atk, n_frames)
    env[:m] = np.linspace(0.0, 1.0, atk, dtype=np.float32)[:m]
    if held_frames < n_frames:
        denom = max(1.0, release_s * sample_rate)
        t = np.arange(n_frames - held_frames, dtype=np.float32) / denom
        env[held_frames:] *= np.exp(-6.9 * t)
    return env


def constant_power_pan(buf: np.ndarray, pan_pos: float) -> np.ndarray:
    """Apply constant-power stereo pan for ``pan_pos`` in ``[-1.0, 1.0]``."""
    if abs(pan_pos) < 1e-7:
        return buf
    angle = (float(np.clip(pan_pos, -1.0, 1.0)) + 1.0) * np.pi * 0.25
    gains = np.array([np.cos(angle), np.sin(angle)], dtype=np.float32) * np.float32(np.sqrt(2.0))
    return (buf * gains).astype(np.float32)


@dataclass(frozen=True)
class Zone:
    """One multisample key/velocity/round-robin region."""

    path: Path
    keys: tuple[int, int]
    vels: tuple[int, int]
    sel: tuple[int, int]
    root: int
    detune: float
    start: int
    end: int
    volume: float
    pan: float
    loop: tuple[int, int] | None = None

    def covers(self, key: int, vel: int) -> bool:
        return self.keys[0] <= key <= self.keys[1] and self.vels[0] <= vel <= self.vels[1]


@dataclass(frozen=True)
class Chain:
    """One melodic instrument branch holding multisample zones."""

    name: str
    keys: tuple[int, int]
    vels: tuple[int, int]
    release: bool
    zones: tuple[Zone, ...]

    def covers(self, key: int, vel: int) -> bool:
        return self.keys[0] <= key <= self.keys[1] and self.vels[0] <= vel <= self.vels[1]


@dataclass(frozen=True)
class Preset:
    """Parsed melodic or Drum Rack preset."""

    name: str
    chains: tuple[Chain, ...] = ()
    pads: dict[int, tuple[Zone, ...]] = field(default_factory=dict)
    pad_names: dict[int, str] = field(default_factory=dict)
    chokes: dict[int, int] = field(default_factory=dict)


def _xml_val(el: ET.Element | None, path: str, cast: Callable[[str], object], default: object):
    node = el.find(path) if el is not None else None
    raw = node.get("Value") if node is not None else None
    return cast(raw) if raw is not None else default


def _xml_range(
    el: ET.Element | None, tag: str, default: tuple[int, int] = (0, 127)
) -> tuple[int, int]:
    node = el.find(tag) if el is not None else None
    if node is None:
        return default
    lo = int(_xml_val(node, "Min", int, default[0]))  # type: ignore[arg-type]
    hi = int(_xml_val(node, "Max", int, default[1]))  # type: ignore[arg-type]
    return (lo, hi)


def _parse_zone(part: ET.Element, packs_root: Path, preset_dir: Path) -> Zone | None:
    ref = part.find("SampleRef/FileRef")
    is_active = bool(_xml_val(part, "IsActive", lambda s: s == "true", True))
    if ref is None or not is_active:
        return None
    loop: tuple[int, int] | None = None
    if int(_xml_val(part, "SustainLoop/Mode", int, 0)) != 0:  # type: ignore[arg-type]
        loop = (
            int(_xml_val(part, "SustainLoop/Start", int, 0)),  # type: ignore[arg-type]
            int(_xml_val(part, "SustainLoop/End", int, 0)),  # type: ignore[arg-type]
        )
    pack_name = str(_xml_val(ref, "LivePackName", str, ""))
    rel_path = str(_xml_val(ref, "RelativePath", str, ""))
    if not rel_path:
        rel_el = ref.find("RelativePath")
        file_name = str(_xml_val(ref, "Name", str, ""))
        if rel_el is not None:
            parts = [
                (".." if e.get("Dir", "") == "" else e.get("Dir", ""))
                for e in rel_el.findall("RelativePathElement")
            ]
            if file_name:
                parts.append(file_name)
            if parts:
                rel_path = "/".join(parts)
        elif file_name:
            rel_path = file_name
    if pack_name and rel_path:
        sample_path = packs_root / pack_name / rel_path
    elif rel_path:
        cand = (preset_dir / rel_path).resolve()
        sample_path = cand if cand.exists() else packs_root / rel_path
    else:
        raw_p = str(_xml_val(ref, "Path", str, ""))
        if not raw_p:
            return None
        sample_path = Path(raw_p)
    if sample_path.is_dir():
        return None
    return Zone(
        path=sample_path,
        keys=_xml_range(part, "KeyRange"),
        vels=_xml_range(part, "VelocityRange", (1, 127)),
        sel=_xml_range(part, "SelectorRange"),
        root=int(_xml_val(part, "RootKey", int, 60)),  # type: ignore[arg-type]
        detune=float(_xml_val(part, "Detune", float, 0.0)),  # type: ignore[arg-type]
        start=int(_xml_val(part, "SampleStart", int, 0)),  # type: ignore[arg-type]
        end=int(_xml_val(part, "SampleEnd", int, 0)),  # type: ignore[arg-type]
        volume=float(_xml_val(part, "Volume", float, 1.0)),  # type: ignore[arg-type]
        pan=float(_xml_val(part, "Panorama", float, 0.0)),  # type: ignore[arg-type]
        loop=loop,
    )


def load_ableton_preset(
    preset: str | Path,
    *,
    packs_root: Path = DEFAULT_ABLETON_PACKS,
) -> Preset:
    """Parse an Ableton ``.adg`` or ``.adv`` preset file (gzipped or plain XML)."""
    preset_path = Path(preset)
    if not preset_path.is_absolute() and not preset_path.exists():
        preset_path = packs_root / preset_path
    raw = preset_path.read_bytes()
    xml_bytes = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    root = ET.fromstring(xml_bytes)
    preset_dir = preset_path.parent

    def collect_zones(el: ET.Element) -> tuple[Zone, ...]:
        parsed = [_parse_zone(p, packs_root, preset_dir) for p in el.iter("MultiSamplePart")]
        return tuple(z for z in parsed if z is not None)

    drums = [b for tag in ("DrumBranchPreset", "DrumBranch") for b in root.iter(tag)]
    if drums:
        pads: dict[int, tuple[Zone, ...]] = {}
        pad_names: dict[int, str] = {}
        chokes: dict[int, int] = {}
        for branch in drums:
            zs = branch.find("ZoneSettings")
            if zs is None:
                zs = branch.find("BranchInfo")
            zones = collect_zones(branch)
            if zs is None or not zones:
                continue
            recv = int(_xml_val(zs, "ReceivingNote", int, 92))  # type: ignore[arg-type]
            note = 128 - recv
            pads[note] = zones
            pad_names[note] = str(_xml_val(branch, "Name", str, "")) or zones[0].path.stem
            choke = int(_xml_val(zs, "ChokeGroup", int, 0))  # type: ignore[arg-type]
            if choke:
                chokes[note] = choke
        return Preset(name=preset_path.stem, pads=pads, pad_names=pad_names, chokes=chokes)

    branches = list(root.iter("InstrumentBranchPreset"))
    leaves = [b for b in branches if sum(1 for _ in b.iter("InstrumentBranchPreset")) == 1]
    chains: list[Chain] = []
    for branch in leaves or [root]:
        zones = collect_zones(branch)
        if not zones:
            continue
        name = str(_xml_val(branch, "Name", str, "")) if branch is not root else ""
        files = {z.path.name for z in zones}
        zs = branch.find("ZoneSettings") if branch is not root else None
        is_rel = bool(_RELEASE_RE.search(name)) or all(_RELEASE_RE.search(f) for f in files)
        chains.append(
            Chain(
                name=name,
                keys=_xml_range(zs, "KeyRange"),
                vels=_xml_range(zs, "VelocityRange", (1, 127)),
                release=is_rel,
                zones=zones,
            )
        )
    return Preset(name=preset_path.stem, chains=tuple(chains))


class MultiSampler:
    """Deterministic multi-zone melodic sampler with round-robin and release triggers."""

    def __init__(
        self,
        preset: str | Path | Preset,
        *,
        packs_root: Path = DEFAULT_ABLETON_PACKS,
        sample_rate: int = DEFAULT_SAMPLE_RATE,
        use: str | None = None,
        xfade: tuple[str, str] | None = None,
        attack: float = 0.003,
        release: float = 0.30,
        release_gain: float = 0.35,
        release_len: float = 1.2,
        vel_curve: float = 0.70,
        transpose: float = 0.0,
    ) -> None:
        self.preset = (
            preset
            if isinstance(preset, Preset)
            else load_ableton_preset(preset, packs_root=packs_root)
        )
        self.sample_rate = sample_rate
        self.use = use
        self.xfade = xfade
        self.attack = attack
        self.release = release
        self.release_gain = release_gain
        self.release_len = release_len
        self.vel_curve = vel_curve
        self.transpose = transpose
        self._rr: dict[tuple[str, int, int], int] = {}

    def pick_zone(self, chain: Chain, key: int, vel: int) -> Zone | None:
        """Select the matching zone for ``(key, vel)``, rotating round-robins deterministically."""
        if not chain.zones:
            return None
        zones = [z for z in chain.zones if z.covers(key, vel)]
        if not zones:
            pool = [z for z in chain.zones if z.vels[0] <= vel <= z.vels[1]] or list(chain.zones)
            nearest = min(abs(z.root - key) for z in pool)
            zones = [z for z in pool if abs(z.root - key) == nearest]
        zones.sort(key=lambda z: (z.sel, z.start))
        slot = (chain.name, id(chain), key)
        idx = self._rr.get(slot, 0)
        self._rr[slot] = idx + 1
        return zones[idx % len(zones)]

    def _active_chains(self, key: int, vel: int, *, release: bool) -> list[tuple[Chain, float]]:
        out: list[tuple[Chain, float]] = []
        for chain in self.preset.chains:
            if chain.release != release or not chain.covers(key, vel):
                continue
            if self.use and not re.search(self.use, chain.name):
                continue
            gain = 1.0
            if self.xfade:
                w = float(np.clip((vel - 45.0) / 70.0, 0.0, 1.0))
                if re.search(self.xfade[0], chain.name):
                    gain = float(np.cos(w * np.pi * 0.5))
                elif re.search(self.xfade[1], chain.name):
                    gain = float(np.sin(w * np.pi * 0.5))
            if gain > 0.01:
                out.append((chain, gain))
        return out

    def _render_zone(self, z: Zone, key: float, n_frames: int, *, sustain: bool) -> np.ndarray:
        src = read_sample_region(z.path, z.start, z.end, sample_rate=self.sample_rate)
        ratio = 2.0 ** ((key - z.root + z.detune / 100.0) / 12.0)
        loop: tuple[int, int] | None = None
        if sustain and z.loop is not None and z.start <= z.loop[0] < z.loop[1] <= z.end:
            loop = (z.loop[0] - z.start, z.loop[1] - z.start)
        return constant_power_pan(repitch(src, ratio, n_frames, loop) * z.volume, z.pan)

    def voice(self, key: float, vel: int, dur_s: float) -> np.ndarray:
        """Render a single melodic note event as stereo float32."""
        pitched = float(key) + self.transpose
        k_int = int(round(pitched))
        v_int = int(np.clip(vel, 1, 127))
        held = max(1, int(dur_s * self.sample_rate))
        n = held + max(1, int(self.release * self.sample_rate))
        rel_n = max(1, int(self.release_len * self.sample_rate))
        out = np.zeros((n + rel_n, 2), dtype=np.float32)
        level = float((v_int / 127.0) ** self.vel_curve)

        for chain, gain in self._active_chains(k_int, v_int, release=False):
            z = self.pick_zone(chain, k_int, v_int)
            if z is not None:
                out[:n] += self._render_zone(z, pitched, n, sustain=True) * (gain * level)
        out[:n] *= note_envelope(
            n, held, self.attack, self.release, sample_rate=self.sample_rate
        )[:, None]

        for chain, gain in self._active_chains(k_int, v_int, release=True):
            z = self.pick_zone(chain, k_int, v_int)
            if z is not None:
                tail = self._render_zone(z, pitched, rel_n, sustain=False)
                tail *= note_envelope(
                    rel_n,
                    int(rel_n * 0.6),
                    0.004,
                    rel_n * 0.4 / self.sample_rate,
                    sample_rate=self.sample_rate,
                )[:, None]
                out[held : held + rel_n] += tail * (gain * level * self.release_gain)
        return out


class VelocityDrumKit:
    """Velocity-matched, round-robin Drum Rack player (avoids full-pad layer stacking)."""

    def __init__(
        self,
        preset: str | Path | Preset,
        *,
        packs_root: Path = DEFAULT_ABLETON_PACKS,
        sample_rate: int = DEFAULT_SAMPLE_RATE,
        vel_curve: float = 0.85,
    ) -> None:
        self.preset = (
            preset
            if isinstance(preset, Preset)
            else load_ableton_preset(preset, packs_root=packs_root)
        )
        self.sample_rate = sample_rate
        self.vel_curve = vel_curve
        self._rr: dict[tuple[int, tuple[int, int]], int] = {}

    def hit(
        self,
        pad_note: int,
        vel: int,
        *,
        max_dur_s: float | None = None,
        tune_st: float = 0.0,
    ) -> np.ndarray:
        """Render a single drum strike on ``pad_note`` at MIDI velocity ``vel``."""
        zones = self.preset.pads.get(pad_note, ())
        if not zones:
            return np.zeros((64, 2), dtype=np.float32)
        v = int(np.clip(vel, 1, 127))
        matched = [z for z in zones if z.vels[0] <= v <= z.vels[1]]
        if not matched:
            nearest = min(min(abs(v - z.vels[0]), abs(v - z.vels[1])) for z in zones)
            matched = [
                z for z in zones if min(abs(v - z.vels[0]), abs(v - z.vels[1])) == nearest
            ]
        matched.sort(key=lambda z: (z.sel, z.start))
        slot = (pad_note, matched[0].vels)
        idx = self._rr.get(slot, 0)
        self._rr[slot] = idx + 1
        z = matched[idx % len(matched)]

        src = (
            read_sample_region(z.path, z.start, z.end, sample_rate=self.sample_rate) * z.volume
        )
        ratio = 2.0 ** ((tune_st + z.detune / 100.0) / 12.0)
        n = max(1, int(len(src) / ratio))
        if max_dur_s is not None:
            n = min(n, max(64, int(max_dur_s * self.sample_rate)))
        out = constant_power_pan(repitch(src, ratio, n), z.pan)
        fade = min(n, int(0.008 * self.sample_rate))
        if fade > 1:
            out[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)[:, None]
        level = float(0.65 + 0.35 * ((v / 127.0) ** self.vel_curve))
        return (out * level).astype(np.float32)


def bounded_cpu_workers(requested: int = DEFAULT_CPU_WORKERS) -> int:
    """Clamp CPU worker concurrency to ``[1, MAX_CPU_WORKERS]`` (4-6 cores max)."""
    avail = os.cpu_count() or DEFAULT_CPU_WORKERS
    return max(1, min(int(requested), MAX_CPU_WORKERS, avail))


def render_parts_parallel(
    tasks: dict[str, Callable[[], np.ndarray]],
    *,
    max_workers: int = DEFAULT_CPU_WORKERS,
) -> dict[str, np.ndarray]:
    """Execute independent CPU stem/part render callables across 4-6 bounded threads/subprocesses."""
    from concurrent.futures import ThreadPoolExecutor

    if not tasks:
        return {}
    workers = bounded_cpu_workers(max_workers)
    if workers == 1 or len(tasks) == 1:
        return {k: fn() for k, fn in tasks.items()}
    with ThreadPoolExecutor(max_workers=min(workers, len(tasks))) as pool:
        futures = {k: pool.submit(fn) for k, fn in tasks.items()}
        return {k: fut.result() for k, fut in futures.items()}
