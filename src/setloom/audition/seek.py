# SPDX-License-Identifier: AGPL-3.0-only
"""Frame-accurate local playback for VBR previews without decoding or re-encoding.

The browser cannot fetch a file:// sibling into MediaSource. Give its native
demuxer the existing MPEG Layer III frames in a sample-indexed MP4 container.
On APFS a clone shares the data blocks. Only the header and sample table change.
"""

from __future__ import annotations

import ctypes
import os
import subprocess
import sys
from pathlib import Path
from struct import pack

import numpy as np

from setloom.audio import file_digest, replacing


def _box(kind: bytes, *parts: bytes) -> bytes:
    data = b"".join(parts)
    return pack(">I4s", len(data) + 8, kind) + data


def _movie(
    rate: int, channels: int, skip: int, length: int, first: int, sizes: np.ndarray
) -> bytes:
    """One MP3 track, one contiguous chunk. All times are in PCM samples."""
    samples = 1152 if rate >= 32000 else 576
    count = len(sizes)
    matrix = pack(">9I", 65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30)
    mvhd = _box(
        b"mvhd",
        pack(">6IH", 0, 0, 0, rate, length, 65536, 256),
        bytes(10),
        matrix,
        bytes(24),
        pack(">I", 2),
    )
    tkhd = _box(
        b"tkhd",
        pack(">6I", 3, 0, 0, 1, 0, length),
        bytes(12),
        pack(">HH", 256, 0),
        matrix,
        bytes(8),
    )
    # Trim encoder priming and end padding exactly once.
    edit = _box(b"edts", _box(b"elst", pack(">5I", 0, 1, length, skip, 65536)))
    mdhd = _box(b"mdhd", pack(">5IHH", 0, 0, 0, rate, count * samples, 0x55C4, 0))
    handler = _box(b"hdlr", bytes(8), b"soun", bytes(12), b"SoundHandler\0")
    sound = _box(b"smhd", bytes(8))
    dinf = _box(b"dinf", _box(b"dref", pack(">II", 0, 1), _box(b"url ", pack(">I", 1))))

    # ISO/IEC 14496-1 elementary stream descriptor for MPEG-1/2 Layer III.
    bitrate = int(sizes.sum() * 8 * rate / (count * samples))
    object_type = 0x6B if rate >= 32000 else 0x69
    decoder = bytes([object_type, 0x15, 0, 0, 0]) + pack(">II", bitrate, bitrate)
    esds = _box(b"esds", bytes(4), b"\x03\x15\x00\x01\x00\x04\x0d", decoder, b"\x06\x01\x02")
    entry = _box(
        b"mp4a",
        bytes(6),
        pack(">H", 1),
        bytes(8),
        pack(">HHII", channels, 16, 0, rate << 16),
        esds,
    )
    table = _box(
        b"stbl",
        _box(b"stsd", pack(">II", 0, 1), entry),
        _box(b"stts", pack(">4I", 0, 1, count, samples)),
        _box(b"stsc", pack(">5I", 0, 1, 1, count, 1)),
        _box(b"stsz", pack(">3I", 0, 0, count), sizes.astype(">u4").tobytes()),
        _box(b"stco", pack(">3I", 0, 1, first)),
    )
    mdia = _box(b"mdia", mdhd, handler, _box(b"minf", sound, dinf, table))
    return _box(b"moov", mvhd, _box(b"trak", tkhd, edit, mdia))


def _clone(source: Path, target: Path) -> bool:
    """Never patch a hard link. A clone has a private inode and copy-on-write blocks."""
    if sys.platform != "darwin":
        return False
    clone = ctypes.CDLL(None).clonefile
    clone.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint]
    clone.restype = ctypes.c_int
    return clone(os.fsencode(source), os.fsencode(target), 0) == 0


def _wrap(source: Path, target: Path) -> None:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "packet=size,pos:packet_side_data=:stream=codec_name,sample_rate,channels,start_time,duration",
            "-of",
            "csv=p=0",
            str(source),
        ],
        capture_output=True,
        check=True,
        timeout=45,
    )
    packets, stream = result.stdout.strip().rsplit(b"\n", 1)
    codec, hz, channels, delay, duration = stream.split(b",")
    if codec != b"mp3":
        raise ValueError(f"Expected MP3 audio in {source}")
    rate = int(hz)
    samples = 1152 if rate >= 32000 else 576
    skip = round(float(delay) * rate) if delay != b"N/A" else 0
    length = round(float(duration) * rate) if duration != b"N/A" else 0
    table = np.fromstring(packets.replace(b"\n", b","), dtype=np.int64, sep=",").reshape(-1, 2)
    sizes, offsets = table.T
    first = int(offsets[0])
    size = source.stat().st_size
    ftyp = _box(b"ftyp", b"isom", pack(">I", 512), b"isomiso2mp41")
    if (
        36 <= first < size < 2**32
        and rate in (32000, 44100, 48000)
        and int(channels) in (1, 2)
        and 0 <= skip < 2**32
        and 0 < length <= len(sizes) * samples - skip < 2**32
        and np.all(sizes > 0)
        and np.all(np.diff(offsets) == sizes[:-1])
        and offsets[-1] + sizes[-1] <= size
        and _clone(source, target)
    ):
        target.chmod(0o600)
        with target.open("r+b") as handle:
            # Leave every packet at its original offset, including after a large ID3 tag.
            handle.write(ftyp + pack(">I4s", size - len(ftyp), b"mdat"))
            handle.seek(size)
            handle.write(_movie(rate, int(channels), skip, length, first, sizes))
        return
    # Untagged streams, noncontiguous packets and filesystems without clonefile.
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(source),
            "-map",
            "0:a:0",
            "-map_metadata",
            "-1",
            "-c:a",
            "copy",
            "-f",
            "mp4",
            "-n",
            str(target),
        ],
        check=True,
        capture_output=True,
        timeout=60,
    )


def local_seek_path(root: Path, source: Path) -> str:
    """Reuse identical previews in a room and never modify a reviewed MP3."""
    directory = root / ".setloom-seek"
    if directory.is_symlink():
        raise ValueError(f"Seek directory must be local to {root}")
    target = directory / (file_digest(source) + ".m4a")
    if target.is_symlink():
        raise ValueError(f"Unexpected symlink in seek cache: {target}")
    if not target.is_file() or not target.stat().st_size:
        with replacing(target) as pending:
            _wrap(source, pending)
    return target.relative_to(root).as_posix()
