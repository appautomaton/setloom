# SPDX-License-Identifier: AGPL-3.0-only
"""Check that a part's sound comes from its MIDI file and from nowhere else.

The check edits the file and plays it again. With the notes taken out the part
has to be silent, and with the notes moved up the sound has to move up by the
same interval. A loop, a sliced recording or a note list left in the code fails.

    def play(midi):                       # any .mid path in, audio out
        return perform(read_parts(midi), "bass")

    print(check_midi_drives_sound(play, SCORE, "02 Bass", sr=SR))
"""

from __future__ import annotations

import tempfile
from collections import defaultdict
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import NamedTuple

import mido
import numpy as np

from setloom.midi import DRUM_CHANNEL, Note, read_parts

SILENCE = 1e-5  # -100 dBFS
_LAGS_PER_SEMITONE = 20


class MidiCheck(NamedTuple):
    """What the edited file did to one part."""

    peak: float
    peak_without_notes: float
    moved: float | None  # semitones, sometimes an octave off, None for a part without pitch
    match: float | None  # correlation at that interval, 1 is a perfect copy


def write_edited(
    source: str | Path, target: str | Path, *, keep_notes: int | None = None, transpose: int = 0
) -> None:
    """Copy a MIDI file with only the first ``keep_notes`` of each track, moved by ``transpose``.

    Controllers, tempo and texts stay. Notes on the drum channel are never moved.
    """
    midi = mido.MidiFile(source)
    for track in midi.tracks:
        kept, waiting, seen = [], 0, 0
        held: dict[tuple[int, int], list[bool]] = defaultdict(list)
        for message in track:
            waiting += message.time
            wanted = True
            if message.type in ("note_on", "note_off"):
                key = (message.channel, message.note)
                if message.type == "note_on" and message.velocity:
                    wanted = keep_notes is None or seen < keep_notes
                    seen += 1
                    held[key].append(wanted)
                else:
                    wanted = held[key].pop(0) if held[key] else False
                if message.channel != DRUM_CHANNEL:
                    message = message.copy(note=min(127, max(0, message.note + transpose)))
            if wanted:
                kept.append(message.copy(time=waiting))
                waiting = 0
        track[:] = kept
    midi.save(str(target))


def _periodicity(x: np.ndarray, sr: int) -> np.ndarray | None:
    """Autocorrelation on a logarithmic time axis, so a transposition slides it sideways."""
    x = x - x.mean()
    if len(x) < sr // 50 or not np.any(x):
        return None
    window = np.hanning(len(x))
    size = 2 ** int(np.ceil(np.log2(2 * len(x))))

    def correlate(v: np.ndarray) -> np.ndarray:
        return np.fft.irfft(np.abs(np.fft.rfft(v, size)) ** 2)[: len(x)]

    r = correlate(x * window) / np.maximum(correlate(window), 1e-9)
    longest = min(0.05, len(x) / sr / 2)
    lags = 0.0005 * 2 ** (np.arange(0, 12 * np.log2(longest / 0.0005), 1 / _LAGS_PER_SEMITONE) / 12)
    return np.interp(lags * sr, np.arange(len(x)), r / r[0])


def measure_transposition(
    before: np.ndarray, after: np.ndarray, notes: Sequence[Note], sr: int, *, reach: float = 9.0
) -> tuple[float, float]:
    """``(semitones, match)`` by which ``after`` sits above ``before`` over the same notes.

    Each note is read on its own, which keeps short gated notes from hiding their pitch.
    """
    steps = int(reach * _LAGS_PER_SEMITONE)
    total, count = np.zeros(2 * steps + 1), 0
    for note in notes:
        a, b = int(note.start * sr), int(min(note.end, note.start + 1.0) * sr)
        pair = [
            _periodicity(np.asarray(x[a:b], float).reshape(len(x[a:b]), -1).mean(1), sr)
            for x in (before, after)
        ]
        if pair[0] is None or pair[1] is None or len(pair[0]) < 4 * steps:
            continue
        old, new = pair
        for k in range(-steps, steps + 1):  # a sound k steps higher repeats k steps sooner
            u = old[max(0, k) : len(old) + min(0, k)]
            v = new[max(0, -k) : len(new) + min(0, -k)]
            total[k + steps] += np.corrcoef(u, v)[0, 1]
        count += 1
    if not count:
        raise ValueError("no note is long and loud enough to read a pitch from")
    best = int(np.argmax(total))
    return (best - steps) / _LAGS_PER_SEMITONE, float(total[best] / count)


def check_midi_drives_sound(
    play: Callable[[Path], np.ndarray],
    midi: str | Path,
    part: str,
    *,
    sr: int,
    pitched: bool = True,
    semitones: int = 3,
    keep_notes: int = 24,
) -> MidiCheck:
    """Play edited copies of ``midi`` and raise ``AssertionError`` if the sound ignores them.

    ``play`` renders one part from a ``.mid`` path, starting at the file's beginning.
    Only the first ``keep_notes`` notes of each track are played, to keep the check light.
    Pass ``pitched=False`` for drums and noise, which are checked for silence only.
    """
    with tempfile.TemporaryDirectory() as folder:

        def perform(**edit: int) -> np.ndarray:
            path = Path(folder) / Path(midi).name
            write_edited(midi, path, **edit)
            audio = np.asarray(play(path))
            assert np.isfinite(audio).all(), f"{part}: the audio contains NaN or infinity"
            return audio

        base = perform(keep_notes=keep_notes)
        notes = read_parts(Path(folder) / Path(midi).name)[part].notes
        silent = perform(keep_notes=0)
        moved = perform(keep_notes=keep_notes, transpose=semitones) if pitched else None

    peak, rest = float(np.abs(base).max()), float(np.abs(silent).max(initial=0.0))
    assert peak > SILENCE, f"{part}: the notes make no sound"
    assert rest <= SILENCE, f"{part}: still sounds without notes, peak {rest:.2g}"
    if moved is None:
        return MidiCheck(peak, rest, None, None)
    shift, match = measure_transposition(base, moved, notes, sr)
    # A fixed filter can hide the fundamental of one note and pass it in the other, so an octave
    # either way still counts as following the notes.
    assert abs((shift - semitones + 6) % 12 - 6) <= 0.5, (
        f"{part}: notes went up {semitones} semitones, the sound moved {shift:+.2f}"
    )
    return MidiCheck(peak, rest, shift, match)
