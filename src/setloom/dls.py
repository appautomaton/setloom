# SPDX-License-Identifier: AGPL-3.0-only
"""Zero-dependency Downloadable Sounds (DLS) RIFF sample-bank reader.

Parses uncompressed 8-bit/16-bit PCM waves, key/velocity regions, unity root
notes, and sustain loop bounds from RIFF ``DLS `` containers (such as macOS
CoreAudio's ``gs_instruments.dls``) without native synth bindings.
"""

from __future__ import annotations

import struct
from collections.abc import Collection, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

MACOS_GS_DLS_PATH = Path(
    "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls"
)


@dataclass(frozen=True)
class DlsRegion:
    key_low: int
    key_high: int
    velocity_low: int
    velocity_high: int
    wave_index: int
    root_note: int
    fine_cents: int
    attenuation_raw: int
    loop_start: int | None
    loop_length: int | None


@dataclass(frozen=True)
class DlsInstrument:
    bank: int
    program: int
    name: str
    regions: tuple[DlsRegion, ...]


@dataclass(frozen=True)
class DlsWave:
    audio: np.ndarray
    sample_rate: int
    bits_per_sample: int


@dataclass(frozen=True)
class DlsBank:
    instruments: dict[int, DlsInstrument]
    waves: tuple[DlsWave, ...]


def _riff_chunks(data: bytes, first: int, last: int) -> Iterator[tuple[bytes, int, int]]:
    pos = first
    while pos + 8 <= last:
        tag = data[pos : pos + 4]
        size = struct.unpack_from("<I", data, pos + 4)[0]
        end = pos + 8 + size
        if end > last:
            raise ValueError(f"Truncated RIFF chunk {tag!r} at offset {pos}")
        yield tag, pos + 8, end
        pos = end + (size % 2)


def read_dls_bank(
    path: str | Path = MACOS_GS_DLS_PATH,
    *,
    programs: Collection[int] | None = None,
    bank: int = 0,
) -> DlsBank:
    """Read instruments and PCM waves from a RIFF ``DLS `` soundbank file."""
    data = Path(path).read_bytes()
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"DLS ":
        raise ValueError(f"Not a valid RIFF DLS file: {path}")

    wanted = set(programs) if programs is not None else None
    instruments: dict[int, DlsInstrument] = {}
    waves: list[DlsWave] = []

    for tag, first, last in _riff_chunks(data, 12, len(data)):
        if tag != b"LIST":
            continue
        list_type = data[first : first + 4]
        if list_type == b"lins":
            for sub_tag, a, b in _riff_chunks(data, first + 4, last):
                if sub_tag != b"LIST" or data[a : a + 4] != b"ins ":
                    continue
                contents = list(_riff_chunks(data, a + 4, b))
                header = next((entry for entry in contents if entry[0] == b"insh"), None)
                if header is None:
                    continue
                _, ins_bank, program = struct.unpack_from("<III", data, header[1])
                if ins_bank != bank or (wanted is not None and program not in wanted):
                    continue
                name = ""
                regions: list[DlsRegion] = []
                for entry_tag, rfirst, rlast in contents:
                    if entry_tag != b"LIST":
                        continue
                    section = data[rfirst : rfirst + 4]
                    if section == b"INFO":
                        for itag, x, y in _riff_chunks(data, rfirst + 4, rlast):
                            if itag == b"INAM":
                                name = data[x:y].split(b"\0", 1)[0].decode("latin1")
                    elif section == b"lrgn":
                        for _, reg_first, reg_last in _riff_chunks(data, rfirst + 4, rlast):
                            if data[reg_first : reg_first + 4] not in (b"rgn ", b"rgn2"):
                                continue
                            parsed = _parse_region(data, reg_first + 4, reg_last)
                            if parsed is not None:
                                regions.append(parsed)
                instruments[program] = DlsInstrument(
                    bank=ins_bank,
                    program=program,
                    name=name,
                    regions=tuple(regions),
                )
        elif list_type == b"wvpl":
            for sub_tag, a, b in _riff_chunks(data, first + 4, last):
                if sub_tag != b"LIST" or data[a : a + 4] != b"wave":
                    continue
                waves.append(_parse_wave(data, a + 4, b))

    if wanted is not None:
        missing = sorted(wanted - set(instruments))
        if missing:
            raise KeyError(f"Requested DLS programs not found in bank {bank}: {missing}")

    return DlsBank(instruments=instruments, waves=tuple(waves))


def _parse_region(data: bytes, first: int, last: int) -> DlsRegion | None:
    key_low = key_high = vel_low = vel_high = 0
    wave_index: int | None = None
    root_note = 60
    fine_cents = 0
    attenuation_raw = 0
    loop_start: int | None = None
    loop_length: int | None = None

    for rtag, x, y in _riff_chunks(data, first, last):
        if rtag == b"rgnh":
            key_low, key_high, vel_low, vel_high = struct.unpack_from("<HHHH", data, x)
        elif rtag == b"wlnk":
            wave_index = struct.unpack_from("<HHII", data, x)[3]
        elif rtag == b"wsmp":
            cb_size, root_note, fine_cents, attenuation_raw, _, loops = struct.unpack_from(
                "<IHhiII", data, x
            )
            if loops >= 1 and x + cb_size + 16 <= y:
                _, _, loop_start, loop_length = struct.unpack_from("<IIII", data, x + cb_size)

    if wave_index is None:
        return None
    return DlsRegion(
        key_low=key_low,
        key_high=key_high,
        velocity_low=vel_low,
        velocity_high=vel_high,
        wave_index=wave_index,
        root_note=root_note,
        fine_cents=fine_cents,
        attenuation_raw=attenuation_raw,
        loop_start=loop_start,
        loop_length=loop_length,
    )


def _parse_wave(data: bytes, first: int, last: int) -> DlsWave:
    fmt_tuple: tuple[int, ...] | None = None
    pcm: bytes | None = None
    for wtag, x, y in _riff_chunks(data, first, last):
        if wtag == b"fmt ":
            fmt_tuple = struct.unpack_from("<HHIIHH", data, x)
        elif wtag == b"data":
            pcm = data[x:y]
    if fmt_tuple is None or pcm is None:
        raise ValueError("DLS wave entry missing fmt or data chunk")
    fmt_code, channels, sample_rate, _, _, bits = fmt_tuple
    if fmt_code != 1:
        raise ValueError(f"Unsupported non-PCM DLS wave format: {fmt_code}")
    if bits == 16:
        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    elif bits == 8:
        samples = (np.frombuffer(pcm, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        raise ValueError(f"Unsupported DLS PCM bit depth: {bits}")
    return DlsWave(
        audio=samples.reshape(-1, channels),
        sample_rate=sample_rate,
        bits_per_sample=bits,
    )


def harmonic_loop_profile(
    region: DlsRegion,
    wave: DlsWave,
    *,
    max_harmonics: int = 48,
) -> dict[str, Any]:
    """Extract phase-aligned loop harmonics and prefix attack colour from a looped region."""
    if region.loop_start is None or region.loop_length is None or region.loop_length <= 0:
        raise ValueError("harmonic_loop_profile requires a looped DLS region")
    mono = wave.audio[:, 0].astype(np.float64)
    first, length = region.loop_start, region.loop_length
    cycle = mono[first : first + length]
    if len(cycle) != length:
        raise ValueError("DLS region loop extends past wave end")

    spectrum = np.fft.rfft(cycle - cycle.mean()) / length
    coefficients = np.zeros(max_harmonics, dtype=np.complex128)
    count = min(max_harmonics, max(0, len(spectrum) - 1))
    if count:
        coefficients[:count] = 2.0 * spectrum[1 : count + 1]
        coefficients *= np.exp(-1j * np.arange(1, max_harmonics + 1) * np.angle(coefficients[0]))

    ages = np.linspace(0.0, first / wave.sample_rate, 17)
    magnitudes: list[np.ndarray] = []
    for age in ages:
        center = round(age * wave.sample_rate)
        indexes = np.arange(center - 2 * length, center + 2 * length)
        samples = np.zeros(len(indexes), dtype=np.float64)
        available = (indexes >= 0) & (indexes < len(mono))
        samples[available] = mono[indexes[available]]
        beyond = indexes >= first + length
        samples[beyond] = cycle[(indexes[beyond] - first) % length]
        window = np.hanning(len(indexes))
        phase = 2.0 * np.pi * indexes / length
        amps = np.array(
            [
                2.0 * abs(np.sum(samples * window * np.exp(-1j * h * phase))) / window.sum()
                for h in range(1, count + 1)
            ],
            dtype=np.float64,
        )
        magnitudes.append(np.pad(amps, (0, max_harmonics - count)))

    return {
        "coefficients": coefficients,
        "ages": ages,
        "attack_magnitudes": np.asarray(magnitudes, dtype=np.float64),
        "harmonic_count": count,
        "measured_loop_hz": float(wave.sample_rate / length),
    }
