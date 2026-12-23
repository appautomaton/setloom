# SPDX-License-Identifier: AGPL-3.0-only
"""Read any MIDI file as named parts with times in seconds.

``read_parts`` opens any ``.mid`` file, follows its tempo changes, and returns
the notes and controller moves of each track in seconds, ready for a player.
"""

from bisect import bisect_right
from collections import defaultdict, deque
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

import mido

PPQ = 480

DRUM_CHANNEL = 9


class Note(NamedTuple):
    """One note in seconds. ``text`` is the text or lyric event written at its onset."""

    start: float
    end: float
    pitch: int
    velocity: int
    channel: int = 0
    text: str = ""


@dataclass(frozen=True)
class Part:
    """One MIDI track as a player needs it."""

    name: str
    notes: list[Note]
    messages: list[tuple[float, mido.Message]]  # every channel message, notes included

    def control(self, number: int) -> list[tuple[float, int]]:
        """``(seconds, 0..127)`` for one controller number."""
        return [
            (t, m.value)
            for t, m in self.messages
            if m.type == "control_change" and m.control == number
        ]

    def bend(self, semitones: float) -> list[tuple[float, float]]:
        """``(seconds, semitones)`` for an instrument whose wheel spans ``semitones`` each way."""
        return [(t, m.pitch / 8192 * semitones) for t, m in self.messages if m.type == "pitchwheel"]

    def plugin_events(self) -> list[tuple[bytes, float]]:
        """``(message bytes, seconds)`` on the first MIDI channel, the form Pedalboard plays."""
        return [(bytes([m.bytes()[0] & 0xF0, *m.bytes()[1:]]), t) for t, m in self.messages]


def _tempo_map(midi: mido.MidiFile) -> tuple[list[int], list[float], list[int]]:
    """Ticks where the tempo changes, the time of each change, and the tempo from there on."""
    changes = {0: 500_000}
    for track in midi.tracks:
        tick = 0
        for message in track:
            tick += message.time
            if message.type == "set_tempo":
                changes[tick] = message.tempo
    ticks = sorted(changes)
    tempos = [changes[t] for t in ticks]
    seconds = [0.0]
    for i in range(1, len(ticks)):
        step = mido.tick2second(ticks[i] - ticks[i - 1], midi.ticks_per_beat, tempos[i - 1])
        seconds.append(seconds[-1] + step)
    return ticks, seconds, tempos


def read_parts(path: str | Path) -> dict[str, Part]:
    """Read a ``.mid`` file into ``{track name: Part}``.

    A named track stays in the result when it is empty. A repeated pitch closes the oldest open note first. A note that never ends
    raises, because a player would otherwise drop it without a word.
    """
    midi = mido.MidiFile(path)
    ticks, seconds, tempos = _tempo_map(midi)

    def at(tick: int) -> float:
        i = bisect_right(ticks, tick) - 1
        return seconds[i] + mido.tick2second(tick - ticks[i], midi.ticks_per_beat, tempos[i])

    parts: dict[str, Part] = {}
    for index, track in enumerate(midi.tracks):
        tick = 0
        notes: list[Note] = []
        messages: list[tuple[float, mido.Message]] = []
        held: dict[tuple[int, int], deque[tuple[float, int, str]]] = defaultdict(deque)
        texts: deque[tuple[int, str]] = deque()
        for message in track:
            tick += message.time
            if message.type in ("text", "lyrics"):
                texts.append((tick, message.text))
            if message.is_meta or not hasattr(message, "channel"):
                continue
            now = at(tick)
            messages.append((now, message))
            if message.type not in ("note_on", "note_off"):
                continue
            key = (message.channel, message.note)
            if message.type == "note_on" and message.velocity:
                while texts and texts[0][0] < tick:
                    texts.popleft()
                held[key].append((now, message.velocity, texts.popleft()[1] if texts else ""))
            elif held[key]:
                start, velocity, text = held[key].popleft()
                notes.append(Note(start, now, message.note, velocity, message.channel, text))
        if not track.name and not messages:
            continue
        name = track.name or f"track {index}"
        still_open = sum(map(len, held.values()))
        if still_open:
            raise ValueError(f"{path}: {still_open} note(s) in {name!r} never end")
        if name in parts:
            raise ValueError(f"{path}: two tracks are named {name!r}")
        parts[name] = Part(name, sorted(notes), messages)
    return parts
