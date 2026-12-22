# SPDX-License-Identifier: AGPL-3.0-only
"""Write playable Surge XT ``.fxp`` presets, modulation included.

The plug-in exposes its parameters to a host but not its modulation, so a patch
is authored in two passes. ``SurgePatch.from_params`` sets the parameters by
their host names and physical units through the plug-in. The patch then opens as
XML, where velocity, envelopes, LFOs and the wheel are routed to any parameter.
``save`` loads the file back into Surge and compares what Surge kept.

    patch = SurgePatch.from_params({"a_filter_1_cutoff": 400.0}, filter_cfg="Wide")
    patch.modulate("a_filter1_cutoff", "velocity", 5.0)
    patch.set("a_lfo0_rate", math.log2(0.5))
    patch.save(folder / "Pluck.fxp", category="My Song")

XML names differ from host names: ``a_filter1_cutoff`` here is
``a_filter_1_cutoff`` in the host, and the host's LFO 1 is ``a_lfo0``. Values are
in Surge's internal units: semitones for pitch and cutoff (cutoff is counted from
440 Hz), ``log2(seconds)`` for envelope times, ``log2(Hz)`` for LFO rates.
"""

from __future__ import annotations

import difflib
import struct
import xml.etree.ElementTree as ET
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import numpy as np

from setloom.surge import load_surge_patch

INIT_SAW = "patches_factory/Templates/Init Saw.fxp"  # CC0, by the Surge Synth Team

# Surge's own source numbers, as stored in a preset.
MODULATORS = {
    "velocity": 1,
    "keytrack": 2,
    "bend": 5,
    "modwheel": 6,
    "amp_eg": 15,
    "filter_eg": 16,
    "lfo1": 17,
    "lfo2": 18,
    "lfo3": 19,
    "lfo4": 20,
    "lfo5": 21,
    "lfo6": 22,
    "random": 31,
    "expression": 36,
}
_FXP_HEADER = 60
_CHUNK_HEADER = 32  # b"sub3", the XML size, and one wavetable size per oscillator
_WAVETABLE = 2
_WT_INT16 = 4  # Surge stores signed 15-bit samples in 16-bit words.
_MODERN = 8
_MSEG_SHAPE = 8


def _split_chunk(data: bytes) -> tuple[bytes, ET.Element, bytes]:
    """Split Surge patch data into its chunk header, its XML, and any embedded wavetables."""
    start = data.find(b"sub3")
    if start < 0:
        raise ValueError("no Surge patch data (sub3 chunk) found")
    head = data[start : start + _CHUNK_HEADER]
    size, *tables = struct.unpack("<7I", head[4:])
    body = start + _CHUNK_HEADER
    end = body + size + sum(tables)
    if end > len(data):
        raise ValueError("incomplete Surge patch data")
    return head, ET.fromstring(data[body : body + size]), data[body + size : end]


class SurgePatch:
    """A Surge patch open for editing. Edits are checked against Surge when it is saved."""

    def __init__(self, data: bytes) -> None:
        self._head, self.xml, self._wavetables = _split_chunk(data)
        for state in self.xml.findall("dawExtraState"):  # the host session, not the sound
            self.xml.remove(state)
        self._params = self.xml.find("parameters")
        self._edited: set[str] = set()
        self._edited_tables: set[int] = set()

    @classmethod
    def from_params(
        cls,
        params: Mapping[str, Any],
        *,
        filter_cfg: str | None = None,
        base: str | Path = INIT_SAW,
        verify: bool = True,
        **load_options: Any,
    ) -> SurgePatch:
        """Start from ``base`` with host parameters set as in ``load_surge_patch``."""
        synth, _ = load_surge_patch(
            base,
            static_params=params,
            force_filter_cfg=filter_cfg,
            verify_params=verify,
            **{"bypass_time_fx": False, **load_options},
        )
        return cls(synth.preset_data)

    @classmethod
    def read(cls, path: str | Path) -> SurgePatch:
        """Open an existing ``.fxp``."""
        return cls(Path(path).read_bytes()[_FXP_HEADER:])

    def _node(self, name: str) -> ET.Element:
        node = self._params.find(name)
        if node is None:
            near = difflib.get_close_matches(name, [n.tag for n in self._params], n=3)
            raise KeyError(f"no Surge XML parameter {name!r}; close names: {near}")
        return node

    def _edit(self, name: str) -> ET.Element:
        node = self._node(name)
        self._edited.add(name)
        return node

    def value(self, name: str) -> float:
        """The stored value of one XML parameter."""
        return float(self._node(name).get("value"))

    def set(self, name: str, value: float) -> None:
        """Set one XML parameter in Surge's internal unit."""
        self._edit(name).set("value", str(value))

    def extend_range(self, name: str) -> None:
        """Turn on Surge's Extend Range. An oscillator pitch then spans 12 times as far."""
        self._edit(name).set("extend_range", "1")

    def modulate(self, name: str, source: str, depth: float) -> None:
        """Route a modulator to a parameter, with ``depth`` in the parameter's internal unit.

        On a parameter with an extended range, ``depth`` is multiplied like the range is.
        """
        ET.SubElement(
            self._edit(name),
            "modrouting",
            source=str(MODULATORS[source]),
            depth=str(depth),
            muted="0",
            source_index="0",
        )

    def routes(self, name: str) -> list[tuple[int, float]]:
        """``(source number, depth)`` of every modulation reaching a parameter."""
        return [
            (int(r.get("source")), float(r.get("depth")))
            for r in self._node(name).findall("modrouting")
        ]

    def clear_routes(self, name: str) -> None:
        """Remove every modulation from a parameter."""
        node = self._edit(name)
        for route in node.findall("modrouting"):
            node.remove(route)

    def modern_oscillator(
        self,
        number: int,
        *,
        saw: float = 0.0,
        pulse: float = 0.0,
        triangle: float = 0.0,
        width: float = 0.5,
        sync: float = 0.0,
        detune: float = 0.1,
        voices: int = 1,
        scene: str = "a",
    ) -> None:
        """Make an oscillator a Modern one. This also drops the routes to its old controls."""
        self.set(f"{scene}_osc{number}_type", _MODERN)
        for j, value in enumerate((saw, pulse, triangle, width, sync, detune, voices)):
            name = f"{scene}_osc{number}_param{j}"
            node = self._edit(name)
            node.clear()
            node.set("type", "0" if j == 6 else "2")
            self.set(name, value)

    def _table_span(self, slot: int) -> tuple[int, int]:
        sizes = struct.unpack_from("<6I", self._head, 8)
        start = sum(sizes[:slot])
        return start, start + sizes[slot]

    def wavetable_oscillator(
        self,
        number: int,
        frames: np.ndarray,
        *,
        position: float = 0.0,
        detune: float = 0.1,
        voices: int = 1,
        scene: str = "a",
    ) -> None:
        """Embed one cycle per row of signed 15-bit PCM in a Wavetable oscillator.

        Set up the oscillator before adding modulation. Its seven old control routes
        are cleared. The mixer, pitch settings and other five tables are preserved.
        Position and detune use Surge's internal units.
        """
        if scene not in ("a", "b") or number not in (1, 2, 3):
            raise ValueError("choose scene a or b and oscillator 1, 2 or 3")
        samples = np.asarray(frames)
        if samples.ndim != 2 or not 1 <= len(samples) <= 512:
            raise ValueError("expected 1 to 512 wavetable frames, one per row")
        count, length = samples.shape
        if not 16 <= length <= 4096 or length & (length - 1):
            raise ValueError("cycle length must be a power of two from 16 to 4096")
        if samples.dtype.kind != "i" or samples.min() < -16384 or samples.max() > 16383:
            raise ValueError("expected signed integer samples in -16384..16383")
        slot = 3 * "ab".index(scene) + number - 1
        start, end = self._table_span(slot)
        # Embedded tables reserve the first four bytes for a file tag.
        header = struct.pack("<4xIHH", length, count, _WT_INT16)
        data = header + samples.astype("<i2", copy=False).tobytes()
        head = bytearray(self._head)
        struct.pack_into("<I", head, 8 + 4 * slot, len(data))
        self._head = bytes(head)
        self._wavetables = self._wavetables[:start] + data + self._wavetables[end:]
        self._edited_tables.add(slot)
        self.set(f"{scene}_osc{number}_type", _WAVETABLE)
        for j, value in enumerate((position, 0.0, 0.0, 0.0, 0.0, detune, voices)):
            name = f"{scene}_osc{number}_param{j}"
            node = self._edit(name)
            node.clear()
            node.set("type", "0" if j == 6 else "2")
            self.set(name, value)
            if j == 5:
                node.set("extend_range", "0")

    def draw_lfo(
        self, number: int, points: Sequence[tuple[float, float]], *, scene: str = "a"
    ) -> None:
        """Draw ``(seconds, -1..1)`` points into an LFO as a curve that runs once per note.

        ``number`` counts from 1, like ``"lfo1"`` in ``modulate``. The last value holds.
        """
        if len(points) < 2 or any(b[0] <= a[0] for a, b in zip(points, points[1:])):
            raise ValueError("a curve needs at least two points in rising time order")
        index, scene_id = str(number - 1), "ab".index(scene)
        curves = self.xml.find("msegs")
        if curves is None:
            curves = ET.SubElement(self.xml, "msegs")
        for old in curves.findall("mseg"):
            if (old.get("scene"), old.get("i")) == (str(scene_id), index):
                curves.remove(old)
        curve = ET.SubElement(
            curves,
            "mseg",
            scene=str(scene_id),
            i=index,
            activeSegments=str(len(points) - 1),
            endpointMode="2",
            editMode="0",
            loopMode="1",
            loopStart="-1",
            loopEnd="-1",
            hSnapDefault="0.125",
            vSnapDefault="0.25",
            hSnap="0.0",
            vSnap="0.0",
            axisWidth=f"{points[-1][0]:.4f}",
            axisStart="0.0",
        )
        segments = ET.SubElement(curve, "segments")
        for (t0, v0), (t1, v1) in zip(points, points[1:]):
            ET.SubElement(
                segments,
                "segment",
                duration=f"{t1 - t0:.6f}",
                v0=f"{v0:.6f}",
                nv1=f"{v1:.6f}",
                cpduration="0.5",
                cpv="0.0",
                type="1",
                useDeform="0",
                invertDeform="0",
                retriggerFEG="0",
                retriggerAEG="0",
            )
        # At 1 Hz one unit of the curve lasts one second. Trigger mode 1 restarts it on each note.
        for key, value in (("shape", _MSEG_SHAPE), ("rate", 0.0), ("trigmode", 1), ("unipolar", 0)):
            self.set(f"{scene}_lfo{index}_{key}", value)

    def save(
        self,
        path: str | Path,
        *,
        category: str,
        author: str = "Setloom",
        comment: str = "",
        verify: bool = True,
    ) -> Path:
        """Write the preset, then load it into Surge and raise if any edit did not survive."""
        path = Path(path)
        meta = self.xml.find("meta")
        meta.attrib.update(name=path.stem, category=category, author=author, comment=comment)
        body = ET.tostring(self.xml, encoding="utf-8", xml_declaration=True)
        chunk = (
            self._head[:4] + struct.pack("<I", len(body)) + self._head[8:] + body + self._wavetables
        )
        title = path.stem.encode("ascii", "replace")[:27].ljust(28, b"\0")
        header = b"CcnK" + struct.pack(">I", 0) + b"FPCh" + struct.pack(">I", 1) + b"cjs3"
        header += struct.pack(">II", 1, 1) + title + struct.pack(">I", len(chunk))
        path.write_bytes(header + chunk)
        if verify:
            self._compare_with_surge(path)
        return path

    def _curves(self) -> dict[tuple[str, str], list[tuple[float, float]]]:
        """``(length, end value)`` of each segment of every drawn curve."""
        return {
            (c.get("scene"), c.get("i")): [
                (float(s.get("duration")), float(s.get("nv1"))) for s in c.iter("segment")
            ]
            for c in self.xml.iter("mseg")
        }

    def _compare_with_surge(self, path: Path) -> None:
        synth, _ = load_surge_patch(path.resolve(), bypass_time_fx=False)
        kept = SurgePatch(synth.preset_data)

        def state(patch: SurgePatch, name: str) -> list[float]:
            routes = [x for route in sorted(patch.routes(name)) for x in route]
            extended = patch._node(name).get("extend_range") == "1"
            return [patch.value(name), float(extended), *routes]

        def same(a: Sequence[float], b: Sequence[float]) -> bool:
            return len(a) == len(b) and all(abs(x - y) <= 1e-3 for x, y in zip(a, b))

        lost = [
            f"{name}: wrote {wrote}, Surge has {has}  [value, extended, source, depth, ...]"
            for name in sorted(self._edited)
            if not same(wrote := state(self, name), has := state(kept, name))
        ]
        for slot in sorted(self._edited_tables):
            left, right = self._table_span(slot)
            a, b = kept._table_span(slot)
            if self._wavetables[left + 4 : right] != kept._wavetables[a + 4 : b]:
                lost.append(f"wavetable data of {'ab'[slot // 3]}_osc{slot % 3 + 1}")
        found = kept._curves()
        for key, curve in self._curves().items():
            if not same(sum(curve, ()), sum(found.get(key, []), ())):
                lost.append(f"drawn curve of LFO {int(key[1]) + 1} did not survive")
        if lost:
            raise ValueError(f"{path.name} changed when Surge loaded it:\n  " + "\n  ".join(lost))
