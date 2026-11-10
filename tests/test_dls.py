# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for the pure-Python RIFF Downloadable Sounds (DLS) reader."""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np
import pytest

from setloom.dls import MACOS_GS_DLS_PATH, harmonic_loop_profile, read_dls_bank


def _chunk(tag: bytes, payload: bytes) -> bytes:
    pad = b"\x00" if len(payload) % 2 else b""
    return tag + struct.pack("<I", len(payload)) + payload + pad


def _list_chunk(list_type: bytes, *items: bytes) -> bytes:
    return _chunk(b"LIST", list_type + b"".join(items))


def _minimal_dls_bytes() -> bytes:
    sr = 22_050
    loop_len = 100
    t = np.arange(300)
    sine = np.round(12000.0 * np.sin(2.0 * np.pi * t / loop_len)).astype("<i2")
    fmt = _chunk(b"fmt ", struct.pack("<HHIIHH", 1, 1, sr, sr * 2, 2, 16))
    data = _chunk(b"data", sine.tobytes())
    wvpl = _list_chunk(b"wvpl", _list_chunk(b"wave", fmt, data))

    insh = _chunk(b"insh", struct.pack("<III", 1, 0, 69))
    info = _list_chunk(b"INFO", _chunk(b"INAM", b"English Horn\x00"))
    rgnh = _chunk(b"rgnh", struct.pack("<HHHH", 52, 84, 0, 127))
    wlnk = _chunk(b"wlnk", struct.pack("<HHII", 0, 0, 1, 0))
    wsmp_body = struct.pack("<IHhiII", 20, 69, 0, 0, 0, 1) + struct.pack(
        "<IIII", 16, 0, 50, loop_len
    )
    wsmp = _chunk(b"wsmp", wsmp_body)
    lrgn = _list_chunk(b"lrgn", _list_chunk(b"rgn ", rgnh, wlnk, wsmp))
    lins = _list_chunk(b"lins", _list_chunk(b"ins ", insh, info, lrgn))
    return _chunk(b"RIFF", b"DLS " + lins + wvpl)


def test_read_dls_bank_and_harmonic_profile_from_fixture(tmp_path: Path) -> None:
    dls_file = tmp_path / "fixture.dls"
    dls_file.write_bytes(_minimal_dls_bytes())

    bank = read_dls_bank(dls_file, programs=[69])
    assert set(bank.instruments) == {69}
    inst = bank.instruments[69]
    assert inst.name == "English Horn"
    assert len(inst.regions) == 1
    reg = inst.regions[0]
    assert (reg.key_low, reg.key_high, reg.root_note) == (52, 84, 69)
    assert (reg.loop_start, reg.loop_length) == (50, 100)

    prof = harmonic_loop_profile(reg, bank.waves[reg.wave_index], max_harmonics=16)
    assert abs(prof["measured_loop_hz"] - 220.5) < 1e-6
    assert abs(prof["coefficients"][0]) > 0.3
    assert abs(prof["coefficients"][1]) < 1e-3

    with pytest.raises(KeyError):
        read_dls_bank(dls_file, programs=[99])


@pytest.mark.skipif(not MACOS_GS_DLS_PATH.is_file(), reason="macOS gs_instruments.dls unavailable")
def test_macos_system_gs_dls_smoke() -> None:
    bank = read_dls_bank(MACOS_GS_DLS_PATH, programs=[57, 69])
    assert {57, 69} == set(bank.instruments)
    for program in (57, 69):
        assert len(bank.instruments[program].regions) >= 1
