# SPDX-License-Identifier: AGPL-3.0-only
"""Place timed speech on a monophonic MIDI line and emit an editable VoiceScore."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import json
import os
from pathlib import Path
import re
from typing import NamedTuple

import mido
import numpy as np
import soundfile as sf
from scipy import ndimage, signal

from setloom.formants import (
    extract_coarticulated_formant_trajectories,
    open_vowel_stretchability,
    regularize_aligned_words,
    speech_active_bounds,
)
from setloom.voicebox_score import Phrase, VoiceScore


class _Note(NamedTuple):
    start: float
    end: float
    pitch: int
    velocity: int
    lyric: str | None = None


_MELISMA_MARKERS = frozenset({"", "_", "+", "-", "~", "*"})
_MAX_PCENTER_PREROLL_S = 0.12


def _clean_lyric(text: str) -> str | None:
    """Normalize a MIDI lyric meta text, ignoring karaoke header tags."""
    cleaned = text.strip().lstrip("/\\").strip()
    if cleaned.startswith("@"):
        return None
    return cleaned


def _event_rank(msg: mido.Message | mido.MetaMessage) -> int:
    if msg.type == "set_tempo":
        return 0
    if msg.type == "note_off" or (msg.type == "note_on" and not msg.velocity):
        return 1
    if msg.type == "lyrics":
        return 2
    return 3


def _melody(path: Path, track: int | None) -> tuple[float, float, list[_Note]]:
    """Integrate the global tempo map, including tempo changes inside notes."""
    try:
        midi = mido.MidiFile(path)
    except (EOFError, IndexError) as exc:
        raise ValueError("Incomplete MIDI file") from exc
    if midi.type == 2 or midi.ticks_per_beat <= 0:
        raise ValueError("Expected a synchronous MIDI file with ticks per beat")
    candidates = [
        i
        for i, tr in enumerate(midi.tracks)
        if any(m.type == "note_on" and m.velocity and m.channel != 9 for m in tr)
    ]
    if track is None:
        if len(candidates) != 1:
            raise ValueError(
                f"Choose a melodic track with --track (zero-based). Candidates: {candidates}"
            )
        track = candidates[0]
    if track not in candidates:
        raise ValueError(f"No melodic notes on MIDI track {track}")
    events = []
    for i, tr in enumerate(midi.tracks):
        tick = 0
        for m in tr:
            tick += m.time
            if m.type == "set_tempo" or (
                i == track
                and (
                    (m.type in ("note_on", "note_off") and m.channel != 9)
                    or m.type == "lyrics"
                )
            ):
                events.append((tick, m))
        if i == track:
            end_tick = tick
    tempo = 500_000
    origin = tempo
    now = 0.0
    last = 0
    active = None
    pending_lyric: tuple[int, str] | None = None
    notes = []
    for tick, m in sorted(events, key=lambda event: (event[0], _event_rank(event[1]))):
        if tick > end_tick:
            break
        now += mido.tick2second(tick - last, midi.ticks_per_beat, tempo)
        last = tick
        if m.type == "set_tempo":
            if m.tempo <= 0:
                raise ValueError("MIDI tempo must be positive")
            tempo = m.tempo
            if tick == 0:
                origin = tempo
        elif m.type == "lyrics":
            cleaned = _clean_lyric(m.text)
            if cleaned is not None and (
                cleaned not in _MELISMA_MARKERS
                or pending_lyric is None
                or pending_lyric[0] != tick
            ):
                pending_lyric = (tick, cleaned)
        elif m.type == "note_on" and m.velocity:
            if active is not None:
                raise ValueError(f"Overlapping notes at tick {tick}. Select one monophonic melody.")
            lyric = (
                pending_lyric[1]
                if pending_lyric is not None and pending_lyric[0] == tick
                else None
            )
            pending_lyric = None
            active = (now, m, lyric)
        elif active is not None and (m.note, m.channel) == (active[1].note, active[1].channel):
            if now <= active[0]:
                raise ValueError(f"Zero-length note at tick {tick}")
            notes.append(_Note(active[0], now, m.note, active[1].velocity, active[2]))
            active = None
    if active is not None:
        raise ValueError(f"Missing note-off for MIDI note {active[1].note}")
    return origin / 1e6, now + mido.tick2second(end_tick - last, midi.ticks_per_beat, tempo), notes


@lru_cache(maxsize=1)
def _dictionary():
    import cmudict

    return cmudict.dict()


def _syllables(word: str) -> int:
    """Use the first dictionary pronunciation, with one unit per Han character."""
    count = 0
    for token in re.findall(
        r"[a-z]+(?:'[a-z]+)*|[\u3400-\u9fff]|[0-9]", word.lower().replace("’", "'")
    ):
        if not token.isascii() or token.isdigit():
            count += 1
        elif entry := _dictionary().get(token):
            count += sum(phone[-1].isdigit() for phone in entry[0])
        else:
            count += max(1, len(re.findall("[aeiouy]+", token.removesuffix("e"))))
    return max(1, count)


@dataclass(frozen=True)
class _Syllable:
    start: float
    attack_end: float
    release_start: float
    end: float


def _analyze(path: Path, words: list[dict]) -> list[_Syllable]:
    """Use alignment for word identity, energy minima for internal syllable cuts."""
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    if not words or not len(x) or not np.isfinite(x).all() or not np.any(x):
        raise ValueError(f"Need a dry take and aligned words for {path.name}")
    a, b = speech_active_bounds(x, sr)
    start, end = a / sr, b / sr
    if end - start < 0.04:
        raise ValueError(f"Take too short for alignment: {path.name}")
    starts = np.array([w["start_s"] for w in words], float)
    ends = np.array([w["end_s"] for w in words], float)
    if (
        not np.isfinite([starts, ends]).all()
        or np.any(np.diff(starts) < 0)
        or (starts < 0).any()
        or (ends < starts).any()
        or ends.max() > len(x) / sr + 0.09
    ):
        raise ValueError(f"Invalid word times for {path.name}")
    spans = regularize_aligned_words(words, 0, len(x) / sr, min_word_s=0.062)
    boundaries = [start]
    for i in range(1, len(words)):
        cut = (spans[i - 1][1] + spans[i][0]) / 2
        # A lost boundary at the very end cannot be recovered by borrowing
        # just a few milliseconds from the preceding sustained word.
        if ends[i] - starts[i] < 0.025 and starts[i] - ends[i - 1] < 0.04:
            cut = spans[i - 1][0] + 0.53 * (spans[i][1] - spans[i - 1][0])
        boundaries.append(cut)
    boundaries.append(end)
    if np.any(np.diff(boundaries) <= 0):
        raise ValueError(f"Word times collapse outside active speech in {path.name}")
    traj = extract_coarticulated_formant_trajectories(
        x, sr, np.geomspace(120, 9000, 24), target_sr=24000
    )
    vs = open_vowel_stretchability(x, sr) if sr >= 8_000 else None
    voiced = [
        (s + traj.src_offset_s, e + traj.src_offset_s)
        for s, e in traj.voiced_nuclei_s
        if e - s > 0.015
    ]
    # Vowel-band energy dips locate transitions even in continuously voiced speech.
    filtered = signal.sosfilt(
        signal.butter(2, [240, min(3200, sr * 0.45)], fs=sr, btype="band", output="sos"), x
    )
    power = ndimage.uniform_filter1d(filtered**2, max(1, round(0.034 * sr)))
    cuts = [start]
    for i, w in enumerate(words):
        left, right = boundaries[i : i + 2]
        count = w["syllables"] if "syllables" in w else _syllables(w["word"])
        if not isinstance(count, int) or count < 1 or count > max(1, round((right - left) / 0.025)):
            raise ValueError(f"Invalid syllable count for {w['word']!r}")
        width = (right - left) / count
        for j in range(1, count):
            middle = left + width * j
            frames = np.arange(
                round((middle - 0.32 * width) * sr), round((middle + 0.32 * width) * sr)
            )
            envelope = power[frames]
            cost = envelope / (envelope.max() + 1e-12) + 3 * ((frames / sr - middle) / width) ** 2
            cuts.append(frames[cost.argmin()] / sr)
        cuts.append(right)
    units = []
    for left, right in zip(cuts, cuts[1:]):
        # A long silent pause belongs to the speaker's clock. A MIDI rest
        # belongs to the score and is restored separately after alignment.
        first, last = round(left * sr), round(right * sr)
        lo, hi = speech_active_bounds(x[first:last], sr, pre_pad_s=0.015, post_pad_s=0.018)
        if lo > 0.045 * sr:
            left = (first + lo) / sr
        if last - first - hi > 0.045 * sr:
            right = (first + hi) / sr
        spans = [
            (max(left, s), min(right, e)) for s, e in voiced if min(right, e) - max(left, s) > 0.012
        ]
        # Keep voiced stop transitions and nasal tails from stretching indefinitely.
        edge = min(0.04, 0.12 * (right - left))
        attack, release = left + edge, right - edge
        if spans:
            # A sliver of a previous vowel may fall inside the next word's
            # timestamp. Preserve a substantial unvoiced onset behind it.
            minimum = 0.25 * max(e - s for s, e in spans)
            spans = [(s, e) for s, e in spans if e - s >= minimum]
            attack = max(attack, spans[0][0])
            release = min(release, spans[-1][1])
        if attack >= release:
            attack, release = left + edge, right - edge
        if vs is not None:
            # Tighten [attack, release] onto the open-vowel core so voiced nasals,
            # liquids and glides stay in the outer margins instead of stretching.
            dur = right - left
            in_core = (vs.times_s >= attack) & (vs.times_s <= release)
            if np.any(in_core):
                w_loc = vs.vowel_weight[in_core]
                t_loc = vs.times_s[in_core]
                peak_w = float(np.max(w_loc))
                if peak_w > 0.15:
                    open_idx = np.flatnonzero(w_loc >= max(0.18, 0.28 * peak_w))
                    if open_idx.size > 0:
                        v_attack = max(attack, min(left + 0.44 * dur, float(t_loc[open_idx[0]])))
                        v_release = min(release, max(right - 0.44 * dur, float(t_loc[open_idx[-1]])))
                        if v_release - v_attack >= max(0.025, 0.18 * dur):
                            attack, release = v_attack, v_release
        units.append(_Syllable(left, attack, release, right))
    return units


def _partition(weights, durations, rests):
    """Assign one or more consecutive items to each ordered group, without skips."""
    m, n = len(weights), len(durations)
    if m == 1:
        return [0, n]
    if m == n:
        return list(range(n + 1))
    # Each boundary may move to a nearby longer rest. A running minimum keeps
    # the dynamic program linear in the number of candidate boundaries per row.
    targets = np.cumsum(weights)[:-1] / sum(weights)
    positions = np.cumsum(durations)[:-1] / sum(durations)
    costs = np.zeros(n)
    parents = []
    for i, target in enumerate(targets):
        previous = np.minimum.accumulate(costs)
        back = np.maximum.accumulate(np.where(costs <= previous, np.arange(n), 0))
        delta = (positions - target) * m
        costs = np.r_[np.inf, previous[:-1] + delta**2 - np.asarray(rests)]
        costs[: i + 1] = np.inf
        parents.append(back)
    j = int(costs.argmin())
    cuts = [n]
    for back in reversed(parents):
        cuts.append(j)
        j = back[j - 1]
    return [0, *reversed(cuts)]


def _word_lengths(take: dict, units: list[_Syllable], notes: list[_Note]) -> list[float]:
    """Project reviewed word onsets onto the clock that advances only during MIDI notes."""
    words, targets = take["words"], take["score_words"]
    if not words or len(targets) != len(words):
        raise ValueError(f"Expected one score word per source word for {take['id']}")
    starts = np.array([float(n["start_s"]) for n in targets])
    if not (np.isfinite(starts).all() and np.all(np.diff(starts) > 0)
            and take["score_start"] <= starts[0] and starts[-1] < take["score_end"]):
        raise ValueError(f"Score word onsets must increase inside {take['id']}")
    for word, target in zip(words, targets, strict=True):
        if word["word"].casefold() != target["word"].casefold():
            raise ValueError(f"Score words differ from the dry take for {take['id']}")
    # The outer edges belong to the melody. An onset inside a rest
    # resolves to the next sung frame, never to audio in the gap.
    edges = [0.0]
    for t in starts[1:]:
        edges.append(sum(max(0.0, min(t, n.end) - n.start) for n in notes))
    edges.append(sum(n.end - n.start for n in notes))
    lengths = []
    for word, span in zip(words, np.diff(edges), strict=True):
        if span < 0.005:
            raise ValueError(f"No sung time for {word['word']!r} in {take['id']}")
        count = word.get("syllables") or _syllables(word["word"])
        group = units[len(lengths):len(lengths) + count]
        weights = np.array([(u.end - u.start)**0.45 for u in group])
        lengths.extend(span * weights / weights.sum())
    return lengths


def _parse_positive_int(value: object, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValueError(f"Expected positive integer for {label}, got {value!r}")
    return value


def _word_syllable_slices(take: dict, units: list[_Syllable]) -> list[list[_Syllable]]:
    slices: list[list[_Syllable]] = []
    pos = 0
    for word in take["words"]:
        count = word["syllables"] if "syllables" in word else _syllables(word["word"])
        slices.append(units[pos : pos + count])
        pos += count
    if pos != len(units):
        raise ValueError(f"Syllable slice mismatch for {take['id']}")
    return slices


def _manifest_bindings(
    take: dict, units: list[_Syllable]
) -> tuple[int, list[tuple[list[_Syllable], int]]] | None:
    """Parse optional word ``notes`` or per-syllable ``note_counts`` from a speech take."""
    words = take["words"]
    if not any("notes" in w or "note_counts" in w for w in words):
        return None
    if "score_words" in take:
        raise ValueError(f"Cannot combine score_words with notes/note_counts for {take['id']}")
    bindings: list[tuple[list[_Syllable], int]] = []
    for word, word_units in zip(words, _word_syllable_slices(take, units), strict=True):
        has_notes = "notes" in word
        has_counts = "note_counts" in word
        if has_notes and has_counts:
            raise ValueError(
                f"Specify either notes or note_counts for {word['word']!r} in {take['id']}"
            )
        if has_counts:
            raw = word["note_counts"]
            if not isinstance(raw, list) or len(raw) != len(word_units):
                raise ValueError(
                    f"Expected {len(word_units)} note_counts entries for {word['word']!r} "
                    f"in {take['id']}"
                )
            for unit, item in zip(word_units, raw, strict=True):
                bindings.append(([unit], _parse_positive_int(item, f"note_counts of {word['word']!r}")))
        elif has_notes:
            bindings.append((word_units, _parse_positive_int(word["notes"], f"notes of {word['word']!r}")))
        else:
            bindings.extend(([unit], 1) for unit in word_units)
    return sum(count for _, count in bindings), bindings


def _midi_lyric_groups(notes: list[_Note]) -> list[tuple[str, int]] | None:
    """Group consecutive MIDI notes by non-continuation ``lyrics`` meta events."""
    if not any(n.lyric is not None and n.lyric not in _MELISMA_MARKERS for n in notes):
        return None
    if notes[0].lyric is None or notes[0].lyric in _MELISMA_MARKERS:
        raise ValueError("MIDI lyrics must begin on the first sung note of a phrase")
    groups: list[list[object]] = []
    for note in notes:
        if note.lyric is not None and note.lyric not in _MELISMA_MARKERS:
            groups.append([note.lyric, 1])
        else:
            groups[-1][1] = int(groups[-1][1]) + 1
    return [(str(text), int(count)) for text, count in groups]


def _bindings_from_midi_lyrics(
    takes: list[dict],
    unit_lists: list[list[_Syllable]],
    notes: list[_Note],
) -> tuple[list[int], list[list[tuple[list[_Syllable], int]]]] | None:
    """Bind MIDI ``lyrics`` groups to syllables (or whole words when counts match words)."""
    lyric_groups = _midi_lyric_groups(notes)
    if lyric_groups is None:
        return None
    total_syls = sum(len(units) for units in unit_lists)
    total_words = sum(len(take["words"]) for take in takes)
    per_take_counts: list[int] = []
    per_take_bindings: list[list[tuple[list[_Syllable], int]]] = []
    cursor = 0
    if len(lyric_groups) == total_syls:
        for units in unit_lists:
            span = lyric_groups[cursor : cursor + len(units)]
            cursor += len(units)
            bindings = [([unit], count) for unit, (_, count) in zip(units, span, strict=True)]
            per_take_bindings.append(bindings)
            per_take_counts.append(sum(count for _, count in bindings))
        return per_take_counts, per_take_bindings
    hyphenated = any(text.startswith("-") or text.endswith("-") for text, _ in lyric_groups)
    if len(lyric_groups) == total_words and not hyphenated:
        for take, units in zip(takes, unit_lists, strict=True):
            word_slices = _word_syllable_slices(take, units)
            span = lyric_groups[cursor : cursor + len(word_slices)]
            cursor += len(word_slices)
            bindings = [(w_units, count) for w_units, (_, count) in zip(word_slices, span, strict=True)]
            per_take_bindings.append(bindings)
            per_take_counts.append(sum(count for _, count in bindings))
        return per_take_counts, per_take_bindings
    raise ValueError(
        f"MIDI lyrics define {len(lyric_groups)} vocal entries, but the manifest has "
        f"{total_syls} syllables across {total_words} words"
    )


def _lengths_from_bindings(
    bindings: list[tuple[list[_Syllable], int]], notes: list[_Note]
) -> list[float]:
    """Convert explicit syllable/word note-count bindings into sung-time durations."""
    lengths: list[float] = []
    pos = 0
    for group_units, count in bindings:
        sub = notes[pos : pos + count]
        if len(sub) != count:
            raise ValueError("Explicit note bindings exceed available MIDI notes")
        pos += count
        sub_durs = np.array([n.end - n.start for n in sub], dtype=float)
        if len(group_units) == 1:
            lengths.append(float(sub_durs.sum()))
            continue
        weights = np.array([(u.end - u.start) ** 0.45 for u in group_units], dtype=float)
        if len(sub) >= len(group_units):
            sub_rest = [min(0.65, 3 * (b.start - a.end)) for a, b in zip(sub, sub[1:])]
            cuts = _partition(weights, sub_durs, sub_rest)
            lengths.extend(float(sub_durs[a:b].sum()) for a, b in zip(cuts, cuts[1:]))
        else:
            cuts = _partition(sub_durs, weights, np.zeros(len(group_units) - 1))
            for dur, a, b in zip(sub_durs, cuts, cuts[1:]):
                lengths.extend(float(x) for x in dur * weights[a:b] / weights[a:b].sum())
    if pos != len(notes):
        raise ValueError(f"Explicit note bindings consumed {pos} of {len(notes)} MIDI notes")
    return lengths


def _syllable_lengths(
    units: list[_Syllable],
    notes: list[_Note],
    take: dict | None = None,
    bindings: list[tuple[list[_Syllable], int]] | None = None,
) -> list[float]:
    if bindings is not None:
        return _lengths_from_bindings(bindings, notes)
    if take is not None and "score_words" in take:
        return _word_lengths(take, units, notes)
    durations = np.array([n.end - n.start for n in notes], dtype=float)
    weights = np.array([(u.end - u.start) ** 0.45 for u in units], dtype=float)
    # A long final syllable can carry a cadential run. Keep short pickups
    # syllabic when several notes compete for the closing vowel.
    if weights[-1] >= 0.88 * np.median(weights):
        weights[-1] *= 1 + 0.5 * min(2, max(0, len(notes) - len(units)))
    rest = [min(0.65, 3 * (b.start - a.end)) for a, b in zip(notes, notes[1:])]
    if len(notes) >= len(units):
        cuts = _partition(weights, durations, rest)
        return [float(durations[a:b].sum()) for a, b in zip(cuts, cuts[1:])]
    cuts = _partition(durations, weights, np.zeros(len(units) - 1))
    lengths: list[float] = []
    for dur, a, b in zip(durations, cuts, cuts[1:]):
        lengths.extend(float(x) for x in dur * weights[a:b] / weights[a:b].sum())
    return lengths


def _knots(
    units: list[_Syllable],
    notes: list[_Note],
    take: dict | None = None,
    bindings: list[tuple[list[_Syllable], int]] | None = None,
):
    """Work in sung time. Rests split the output later without advancing speech."""
    lengths = _syllable_lengths(units, notes, take, bindings)
    knots = [(0.0, units[0].start)]
    t = 0.0
    for u, d in zip(units, lengths):
        # Cross any trimmed silence in a few milliseconds without losing
        # attack time or moving a subsequent note boundary.
        attack = min(u.attack_end - u.start, d * 0.34)
        if u.start > knots[-1][1]:
            knots.append((t + min(0.004, attack * 0.5), u.start))
        release = min(u.end - u.release_start, d * 0.28)
        knots.extend(
            [(t + attack, u.attack_end), (t + d - release, u.release_start), (t + d, u.end)]
        )
        t += d
    return np.array(knots).T


def _split_contiguous_lines(notes: list[_Note]) -> list[tuple[list[_Note], float, float]]:
    lines: list[tuple[list[_Note], float, float]] = []
    offset = 0.0
    first = 0
    for i, n in enumerate(notes):
        if i + 1 < len(notes) and notes[i + 1].start == n.end:
            continue
        line = notes[first : i + 1]
        stop = offset + n.end - line[0].start
        lines.append((line, offset, stop))
        offset = stop
        first = i + 1
    return lines


def _phrases_p_center(
    path: Path,
    units: list[_Syllable],
    notes: list[_Note],
    beat: float,
    lengths: list[float],
    prev_end: float,
) -> tuple[list[Phrase], float]:
    """Align each syllable's vowel onset to its note onset by pre-rolling consonants."""
    lines = _split_contiguous_lines(notes)
    s_starts = np.cumsum([0.0, *lengths[:-1]])
    s_ends = np.cumsum(lengths)

    phrase_start_syl: dict[int, int] = {}
    syl_is_phrase_start: dict[int, int] = {}
    for p_idx, (_, p_start, _) in enumerate(lines):
        for s_idx, s0 in enumerate(s_starts):
            if abs(float(s0) - p_start) <= 1e-9:
                phrase_start_syl[p_idx] = s_idx
                syl_is_phrase_start[s_idx] = p_idx
                break

    prerolls: list[float] = []
    cursor_end = prev_end
    for p_idx, (line, _, _) in enumerate(lines):
        avail_gap = max(0.0, line[0].start - cursor_end)
        if p_idx in phrase_start_syl:
            u = units[phrase_start_syl[p_idx]]
            raw_attack = max(0.0, u.attack_end - u.start)
            preroll = min(raw_attack, _MAX_PCENTER_PREROLL_S, avail_gap)
        else:
            preroll = 0.0
        prerolls.append(preroll)
        cursor_end = line[-1].end

    borrows = [0.0] * len(units)
    vowel_starts = [0.0] * len(units)
    rem_attacks = [0.0] * len(units)
    for i, (u, d) in enumerate(zip(units, lengths, strict=True)):
        raw_attack = max(0.0, u.attack_end - u.start)
        s0 = float(s_starts[i])
        if i in syl_is_phrase_start:
            pre = prerolls[syl_is_phrase_start[i]]
            rem = min(max(0.0, raw_attack - pre), d * 0.34)
            rem_attacks[i] = rem
            vowel_starts[i] = s0 + rem
        else:
            prev_body = max(0.0, s0 - vowel_starts[i - 1])
            borrow = min(raw_attack, _MAX_PCENTER_PREROLL_S, 0.35 * prev_body)
            rem = min(max(0.0, raw_attack - borrow), d * 0.34)
            borrows[i] = borrow
            rem_attacks[i] = rem
            vowel_starts[i] = s0 + rem

    out: list[Phrase] = []
    for p_idx, (line, offset, stop) in enumerate(lines):
        preroll = prerolls[p_idx]
        knots: list[tuple[float, float]] = []

        def _add_knot(tk: float, sk: float) -> None:
            if not knots:
                knots.append((tk, sk))
                return
            prev_t, prev_s = knots[-1]
            if tk > prev_t + 1e-9:
                knots.append((tk, max(prev_s, sk)))
            elif sk > prev_s:
                knots[-1] = (prev_t, sk)

        # Build knots only from syllables overlapping this contiguous phrase so rest
        # boundaries never mix the outgoing phrase's coda with the incoming phrase's onset.
        for i, u in enumerate(units):
            s0 = float(s_starts[i])
            t_start = s0 - borrows[i]
            t_end = float(s_ends[i]) - (borrows[i + 1] if i + 1 < len(units) else 0.0)
            if t_end <= offset + 1e-9 or t_start >= stop - 1e-9:
                continue
            v_t = vowel_starts[i]
            release = min(max(0.0, u.end - u.release_start), max(0.0, t_end - v_t) * 0.28)
            t_rel = t_end - release
            if i in syl_is_phrase_start and syl_is_phrase_start[i] == p_idx:
                total_atk = preroll + rem_attacks[i]
                if preroll > 0.0 and total_atk > 1e-9:
                    src_at_s0 = u.start + (preroll / total_atk) * (u.attack_end - u.start)
                else:
                    src_at_s0 = u.start
                _add_knot(s0, src_at_s0)
                _add_knot(v_t, u.attack_end)
            else:
                if knots and u.start > knots[-1][1] and v_t > t_start + 1e-9:
                    bridge = min(0.004, 0.5 * (v_t - t_start))
                    _add_knot(t_start + bridge, u.start)
                else:
                    _add_knot(t_start, u.start)
                _add_knot(v_t, u.attack_end)
            _add_knot(t_rel, u.release_start)
            _add_knot(t_end, u.end)

        dst, src = np.array(knots, dtype=float).T
        inner = dst[(dst > offset + 1e-8) & (dst < stop - 1e-8)]
        if preroll > 0.0:
            s_idx = phrase_start_syl[p_idx]
            u0 = units[s_idx]
            p_times = [0.0]
            p_srcs = [u0.start]
            if rem_attacks[s_idx] <= 1e-9:
                p_times.append(preroll)
                p_srcs.append(u0.attack_end)
            for tk in inner:
                p_times.append(preroll + float(tk - offset))
                p_srcs.append(float(np.interp(tk, dst, src)))
            p_times.append(preroll + (stop - offset))
            p_srcs.append(float(np.interp(stop, dst, src)))
            mapping = list(zip(np.asarray(p_times) / beat, p_srcs))
            p_notes = [
                (line[0].pitch, (line[0].end - line[0].start + preroll) / beat),
                *((item.pitch, (item.end - item.start) / beat) for item in line[1:]),
            ]
            start_beat = (line[0].start - preroll) / beat
        else:
            times = np.r_[offset, inner, stop]
            mapping = list(zip((times - offset) / beat, np.interp(times, dst, src)))
            p_notes = [(item.pitch, (item.end - item.start) / beat) for item in line]
            start_beat = line[0].start / beat
        out.append(
            Phrase(
                audio=path,
                start_beat=start_beat,
                notes=p_notes,
                velocities=[item.velocity for item in line],
                time_map=mapping,
            )
        )
    return out, cursor_end


def _phrases(
    path: Path,
    units: list[_Syllable],
    notes: list[_Note],
    beat: float,
    take: dict | None = None,
    bindings: list[tuple[list[_Syllable], int]] | None = None,
    *,
    p_center: bool = False,
    prev_end: float = 0.0,
) -> tuple[list[Phrase], float]:
    if p_center:
        lengths = _syllable_lengths(units, notes, take, bindings)
        return _phrases_p_center(path, units, notes, beat, lengths, prev_end)
    dst, src = _knots(units, notes, take, bindings)
    out: list[Phrase] = []
    for line, offset, stop in _split_contiguous_lines(notes):
        times = np.r_[offset, dst[(dst > offset + 1e-8) & (dst < stop - 1e-8)], stop]
        mapping = list(zip((times - offset) / beat, np.interp(times, dst, src)))
        out.append(
            Phrase(
                audio=path,
                start_beat=line[0].start / beat,
                notes=[(item.pitch, (item.end - item.start) / beat) for item in line],
                velocities=[item.velocity for item in line],
                time_map=mapping,
            )
        )
    return out, notes[-1].end


def _score_windows(takes: list[dict], notes: list[_Note]) -> list[list[_Note]]:
    """Intersect the melody with explicit lyric windows on the MIDI clock."""
    groups = []
    previous_end = 0.0
    cursor = 0
    for take in takes:
        start, end = float(take["score_start"]), float(take["score_end"])
        if not (previous_end <= start < end < float("inf")):
            raise ValueError(f"Invalid or overlapping score times for {take['id']}")
        previous_end = end
        while cursor < len(notes) and notes[cursor].end <= start:
            cursor += 1
        group = []
        for i in range(cursor, len(notes)):
            note = notes[i]
            if note.start >= end:
                break
            lyric = note.lyric if start <= note.start else None
            group.append(
                note._replace(start=max(start, note.start), end=min(end, note.end), lyric=lyric)
            )
        if not group:
            raise ValueError(f"No MIDI notes in score window for {take['id']}")
        groups.append(group)
    return groups


def align_midi(
    manifest: Path,
    midi: Path,
    *,
    track: int | None = None,
    phrase_ids: list[str] | None = None,
    use_score_times: bool = False,
    p_center: bool = False,
) -> VoiceScore:
    """Compile ordered timed takes to a VoiceScore with absolute source paths."""
    beat, total, notes = _melody(midi, track)
    data = json.loads(manifest.read_text(encoding="utf-8"))
    try:
        takes = data["phrases"]
        by_id = {t["id"]: t for t in takes}
        if len(takes) != len(by_id):
            raise ValueError("Duplicate phrase IDs in the speech manifest")
        ids = list(by_id) if phrase_ids is None else phrase_ids
        if not ids or (not use_score_times and len(ids) > len(notes)):
            raise ValueError("Supply at least one MIDI note per take or select fewer --phrase IDs")
        selected_takes = [by_id[name] for name in ids]
        if use_score_times:
            groups = _score_windows(selected_takes, notes)
        analyzed = {}
        for name in dict.fromkeys(ids):
            take = by_id[name]
            path = (manifest.parent / take["clip"]).resolve()
            analyzed[name] = (path, _analyze(path, take["words"]))
    except (KeyError, TypeError) as exc:
        raise ValueError(f"Unknown phrase or missing speech manifest field: {exc}") from exc

    unit_lists = [analyzed[name][1] for name in ids]
    explicit_per_take = [
        _manifest_bindings(take, units)
        for take, units in zip(selected_takes, unit_lists, strict=True)
    ]
    bindings_per_take: list[list[tuple[list[_Syllable], int]] | None] = [None] * len(ids)

    if use_score_times:
        for idx, (take, units, group, explicit) in enumerate(
            zip(selected_takes, unit_lists, groups, explicit_per_take, strict=True)
        ):
            if explicit is not None:
                expected, bindings = explicit
                if expected != len(group):
                    raise ValueError(
                        f"Manifest notes/note_counts sum to {expected} for {take['id']}, "
                        f"but its score window has {len(group)} MIDI notes"
                    )
                bindings_per_take[idx] = bindings
            elif "score_words" not in take:
                midi_bound = _bindings_from_midi_lyrics([take], [units], group)
                if midi_bound is not None:
                    bindings_per_take[idx] = midi_bound[1][0]
    else:
        if any(item is not None for item in explicit_per_take):
            if not all(item is not None for item in explicit_per_take):
                raise ValueError(
                    "When using notes/note_counts without --use-score-times, annotate every "
                    "selected phrase"
                )
            counts = [item[0] for item in explicit_per_take if item is not None]
            if sum(counts) != len(notes):
                raise ValueError(
                    f"Manifest notes/note_counts sum to {sum(counts)}, "
                    f"but the MIDI track has {len(notes)} notes"
                )
            groups = []
            pos = 0
            for idx, item in enumerate(explicit_per_take):
                assert item is not None
                count, bindings = item
                groups.append(notes[pos : pos + count])
                bindings_per_take[idx] = bindings
                pos += count
        else:
            midi_bound = _bindings_from_midi_lyrics(selected_takes, unit_lists, notes)
            if midi_bound is not None:
                counts, lyric_bindings = midi_bound
                groups = []
                pos = 0
                for idx, (count, bindings) in enumerate(zip(counts, lyric_bindings, strict=True)):
                    groups.append(notes[pos : pos + count])
                    bindings_per_take[idx] = bindings
                    pos += count
            else:
                durations = [n.end - n.start for n in notes]
                breaks = [min(2.0, 4 * (b.start - a.end)) for a, b in zip(notes, notes[1:])]
                cuts = _partition([len(units) for units in unit_lists], durations, breaks)
                groups = [notes[a:b] for a, b in zip(cuts, cuts[1:])]

    lines: list[Phrase] = []
    prev_end = 0.0
    for name, group, bindings in zip(ids, groups, bindings_per_take, strict=True):
        path, units = analyzed[name]
        take = by_id[name] if use_score_times else None
        built, prev_end = _phrases(
            path,
            units,
            group,
            beat,
            take,
            bindings,
            p_center=p_center,
            prev_end=prev_end,
        )
        lines.extend(built)
    return VoiceScore(bpm=60 / beat, duration_beats=total / beat, phrases=lines)


def save_alignment(score: VoiceScore, target: Path) -> None:
    """Store a compiled score with clip paths relative to its new location."""
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = score.model_dump(mode="json", exclude_defaults=True)
    for phrase in payload["phrases"]:
        phrase["audio"] = os.path.relpath(phrase["audio"], target.parent)
    target.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
