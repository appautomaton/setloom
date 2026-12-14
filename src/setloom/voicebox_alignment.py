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
                i == track and m.type in ("note_on", "note_off") and m.channel != 9
            ):
                events.append((tick, m))
        if i == track:
            end_tick = tick
    tempo = 500_000
    origin = tempo
    now = 0.0
    last = 0
    active = None
    notes = []
    for tick, m in sorted(events, key=lambda event: event[0]):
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
        elif m.type == "note_on" and m.velocity:
            if active is not None:
                raise ValueError(f"Overlapping notes at tick {tick}. Select one monophonic melody.")
            active = (now, m)
        elif active is not None and (m.note, m.channel) == (active[1].note, active[1].channel):
            if now <= active[0]:
                raise ValueError(f"Zero-length note at tick {tick}")
            notes.append(_Note(active[0], now, m.note, active[1].velocity))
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


def _knots(units: list[_Syllable], notes: list[_Note], take: dict | None = None):
    """Work in sung time. Rests split the output later without advancing speech."""
    durations = np.array([n.end - n.start for n in notes])
    weights = np.array([(u.end - u.start) ** 0.45 for u in units])
    # A long final syllable can carry a cadential run. Keep short pickups
    # syllabic when several notes compete for the closing vowel.
    if weights[-1] >= 0.88 * np.median(weights):
        weights[-1] *= 1 + 0.5 * min(2, max(0, len(notes) - len(units)))
    rest = [min(0.65, 3 * (b.start - a.end)) for a, b in zip(notes, notes[1:])]
    if take is not None and "score_words" in take:
        lengths = _word_lengths(take, units, notes)
    elif len(notes) >= len(units):
        cuts = _partition(weights, durations, rest)
        lengths = [durations[a:b].sum() for a, b in zip(cuts, cuts[1:])]
    else:
        cuts = _partition(durations, weights, np.zeros(len(units) - 1))
        lengths = []
        for dur, a, b in zip(durations, cuts, cuts[1:]):
            lengths.extend(dur * weights[a:b] / sum(weights[a:b]))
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


def _phrases(path, units, notes, beat, take=None):
    dst, src = _knots(units, notes, take)
    offset = 0.0
    first = 0
    for i, n in enumerate(notes):
        if i + 1 < len(notes) and notes[i + 1].start == n.end:
            continue
        line = notes[first : i + 1]
        stop = offset + n.end - line[0].start
        times = np.r_[offset, dst[(dst > offset + 1e-8) & (dst < stop - 1e-8)], stop]
        mapping = list(zip((times - offset) / beat, np.interp(times, dst, src)))
        yield Phrase(
            audio=path,
            start_beat=line[0].start / beat,
            notes=[(item.pitch, (item.end - item.start) / beat) for item in line],
            velocities=[item.velocity for item in line],
            time_map=mapping,
        )
        offset = stop
        first = i + 1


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
            group.append(note._replace(start=max(start, note.start), end=min(end, note.end)))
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
        if use_score_times:
            groups = _score_windows([by_id[name] for name in ids], notes)
        analyzed = {}
        for name in dict.fromkeys(ids):
            take = by_id[name]
            path = (manifest.parent / take["clip"]).resolve()
            analyzed[name] = (path, _analyze(path, take["words"]))
    except (KeyError, TypeError) as exc:
        raise ValueError(f"Unknown phrase or missing speech manifest field: {exc}") from exc
    if not use_score_times:
        durations = [n.end - n.start for n in notes]
        breaks = [min(2.0, 4 * (b.start - a.end)) for a, b in zip(notes, notes[1:])]
        cuts = _partition([len(analyzed[name][1]) for name in ids], durations, breaks)
        groups = [notes[a:b] for a, b in zip(cuts, cuts[1:])]
    lines = []
    for name, group in zip(ids, groups, strict=True):
        path, units = analyzed[name]
        take = by_id[name] if use_score_times else None
        lines.extend(_phrases(path, units, group, beat, take))
    return VoiceScore(bpm=60 / beat, duration_beats=total / beat, phrases=lines)


def save_alignment(score: VoiceScore, target: Path) -> None:
    """Store a compiled score with clip paths relative to its new location."""
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = score.model_dump(mode="json", exclude_defaults=True)
    for phrase in payload["phrases"]:
        phrase["audio"] = os.path.relpath(phrase["audio"], target.parent)
    target.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
