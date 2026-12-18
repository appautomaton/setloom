# SPDX-License-Identifier: AGPL-3.0-only
# Native MLX reimplementation of MuScriptor inference and MT3 event decoding.
# Derived from MuScriptor (Copyright (c) 2026 Kyutai x Mirelo, MIT License),
# AudioCraft (MIT License), Julius (MIT License), and YourMT3+ (Apache-2.0);
# see LICENSES/NOTICE.
"""Multi-instrument audio-to-MIDI transcription on Apple Silicon via native MLX."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
import difflib
import json
import math
import os
from pathlib import Path
import re
from typing import Any
import warnings

from mido import Message, MetaMessage, MidiFile, MidiTrack, bpm2tempo, second2tick
import numpy as np
import soundfile as sf

from setloom import paths as _paths
from setloom.gpu import uses_gpu

SAMPLE_RATE = 16000
SEGMENT_DURATION_S = 5.0
FRAME_RATE = 100
DRUM_PROGRAM = 128
MINIMUM_NOTE_DURATION_S = 0.01
SPECIAL_TOKENS = ("PAD", "EOS", "UNK")

DEFAULT_MUSCRIPTOR_ROOT = _paths.models_dir("muscriptor", "large")


@dataclass(frozen=True)
class MuScriptorConfig:
    dim: int = 1536
    num_heads: int = 24
    num_layers: int = 48
    card: int = 1395


CONFIG_PRESETS: dict[str, MuScriptorConfig] = {
    "large": MuScriptorConfig(dim=1536, num_heads=24, num_layers=48, card=1395),
    "medium": MuScriptorConfig(dim=1024, num_heads=16, num_layers=24, card=1395),
    "small": MuScriptorConfig(dim=768, num_heads=12, num_layers=14, card=1393),
}

MT3_FULL_PLUS_GROUPS: dict[int, list[int]] = {
    0: [0, 1, 3, 6, 7],
    1: [2, 4, 5],
    2: list(range(8, 16)),
    3: list(range(16, 24)),
    4: [24, 25],
    5: [26, 27, 28],
    6: [29, 30, 31],
    7: [32, 35],
    8: [33, 34, 36, 37, 38, 39],
    9: [40],
    10: [41],
    11: [42],
    12: [43],
    13: [46],
    14: [47],
    15: [48, 49, 44, 45],
    16: [50, 51],
    17: [52, 53, 54],
    18: [55],
    19: [56, 59],
    20: [57],
    21: [58],
    22: [60],
    23: [61, 62, 63],
    24: [64, 65],
    25: [66],
    26: [67],
    27: [68],
    28: [69],
    29: [70],
    30: [71],
    31: list(range(72, 80)),
    32: list(range(80, 88)),
    33: list(range(88, 96)),
    34: [100],
    35: [101],
}

MT3_FULL_PLUS_GROUP_NAMES: dict[str, int] = {
    "acoustic_piano": 0,
    "electric_piano": 1,
    "chromatic_percussion": 2,
    "organ": 3,
    "acoustic_guitar": 4,
    "clean_electric_guitar": 5,
    "distorted_electric_guitar": 6,
    "acoustic_bass": 7,
    "electric_bass": 8,
    "violin": 9,
    "viola": 10,
    "cello": 11,
    "contrabass": 12,
    "orchestral_harp": 13,
    "timpani": 14,
    "string_ensemble": 15,
    "synth_strings": 16,
    "voice": 17,
    "orchestra_hit": 18,
    "trumpet": 19,
    "trombone": 20,
    "tuba": 21,
    "french_horn": 22,
    "brass_section": 23,
    "soprano_and_alto_sax": 24,
    "tenor_sax": 25,
    "baritone_sax": 26,
    "oboe": 27,
    "english_horn": 28,
    "bassoon": 29,
    "clarinet": 30,
    "flutes": 31,
    "synth_lead": 32,
    "synth_pad": 33,
    "drums": 36,
}

VOCAL_STEM_NAMES = frozenset({"vocal", "vocals", "lead-vocal", "back-vocal", "voice"})

ROFORMER_STEM_TO_MUSCRIPTOR_GROUPS: dict[str, tuple[str, ...]] = {
    "drums": ("drums",),
    "kick": ("drums",),
    "snare": ("drums",),
    "hh": ("drums",),
    "hats": ("drums",),
    "toms": ("drums",),
    "congas": ("drums",),
    "tambourine": ("drums",),
    "percussion": ("drums",),
    "triangle": ("drums",),
    "bass": ("electric_bass", "acoustic_bass"),
    "electric-bass": ("electric_bass",),
    "double-bass": ("acoustic_bass", "contrabass"),
    "guitar": ("clean_electric_guitar", "acoustic_guitar", "distorted_electric_guitar"),
    "electric-guitar": ("clean_electric_guitar", "distorted_electric_guitar"),
    "acoustic-guitar": ("acoustic_guitar",),
    "dobro": ("acoustic_guitar",),
    "mandolin": ("acoustic_guitar",),
    "banjo": ("acoustic_guitar",),
    "ukulele": ("acoustic_guitar",),
    "piano": ("acoustic_piano", "electric_piano"),
    "digital-piano": ("electric_piano", "acoustic_piano"),
    "keys": ("electric_piano", "acoustic_piano", "synth_lead", "synth_pad"),
    "organ": ("organ",),
    "harpsichord": ("acoustic_piano",),
    "accordion": ("organ",),
    "synth": ("synth_lead", "synth_pad"),
    "other": ("synth_lead", "synth_pad", "electric_piano", "clean_electric_guitar"),
    "saxophone": ("soprano_and_alto_sax", "tenor_sax", "baritone_sax"),
    "brass": ("brass_section", "trumpet", "trombone"),
    "trumpet": ("trumpet",),
    "trombone": ("trombone",),
    "french-horn": ("french_horn",),
    "tuba": ("tuba",),
    "strings": ("string_ensemble", "synth_strings"),
    "bowed_strings": ("string_ensemble", "violin", "viola", "cello"),
    "violin": ("violin",),
    "viola": ("viola",),
    "cello": ("cello",),
    "harp": ("orchestral_harp",),
    "flute": ("flutes",),
    "oboe": ("oboe",),
    "clarinet": ("clarinet",),
    "bassoon": ("bassoon",),
    "woodwind": ("flutes", "clarinet", "oboe", "soprano_and_alto_sax"),
    "wind": ("flutes", "clarinet", "soprano_and_alto_sax"),
    "bells": ("chromatic_percussion",),
    "glockenspiel": ("chromatic_percussion",),
    "marimba": ("chromatic_percussion",),
    "timpani": ("timpani",),
    "harmonica": ("synth_lead",),
}

_STEM_STRIP_RE = re.compile(r"^(?:\d+[-_]+)|(?:[-_]+(?:stem|estimate|reference|clean|isolated))$")


def resolve_stem_conditioning(
    audio: str | Path | np.ndarray,
    instruments: Iterable[str] | None = None,
    *,
    allow_unconditioned_mix: bool = False,
) -> list[str] | None:
    """Resolve ``MT3_FULL_PLUS`` conditioning from explicit names or a separated stem filename."""
    if instruments is not None:
        explicit = [tok.strip() for tok in instruments if str(tok).strip()]
        if explicit:
            return resolve_instrument_names(explicit)

    if isinstance(audio, (str, Path)):
        stem = Path(audio).stem.lower().strip()
        prev = None
        while stem != prev:
            prev = stem
            stem = _STEM_STRIP_RE.sub("", stem).strip("-_ ")
        if stem in VOCAL_STEM_NAMES:
            raise ValueError(
                f"MuScriptor does not transcribe sung vocal stem {Path(audio).name!r}; "
                "use FCPE / Basic Pitch F0 plus setloom.formants instead."
            )
        if stem in ROFORMER_STEM_TO_MUSCRIPTOR_GROUPS:
            return list(ROFORMER_STEM_TO_MUSCRIPTOR_GROUPS[stem])
        if not allow_unconditioned_mix:
            raise ValueError(
                f"Cannot infer isolated stem instrument from {Path(audio).name!r}. "
                "Separate with `setloom separate` first or pass `--instruments` "
                "(or `--allow-full-mix` to force unconditioned decoding)."
            )
    elif not allow_unconditioned_mix:
        raise ValueError(
            "Pass `instruments=[...]` when transcribing a waveform array (or set "
            "`allow_unconditioned_mix=True`)."
        )
    return None


def estimate_steady_grid_lag_s(
    notes: Iterable[MuScriptorNote],
    bpm: float,
    grid_origin_s: float = 0.0,
    *,
    max_lag_s: float = 0.045,
) -> float:
    """Estimate systematic onset lag (in seconds) against a steady 4/4 subdivision grid."""
    onsets = np.asarray([n.start_s for n in notes], dtype=np.float64)
    if onsets.size < 8 or bpm <= 0:
        return 0.0
    beat_s = 60.0 / float(bpm)
    best_lag = 0.0
    best_conc = 0.0
    for subdiv in (4, 2, 1):
        step_s = beat_s / subdiv
        phases = 2.0 * np.pi * (((onsets - grid_origin_s) / step_s) % 1.0)
        mean_vec = np.mean(np.exp(1j * phases))
        conc = float(np.abs(mean_vec))
        lag = float(np.angle(mean_vec) / (2.0 * np.pi) * step_s)
        if conc > best_conc and abs(lag) <= max_lag_s:
            best_conc = conc
            best_lag = lag
    return best_lag if best_conc >= 0.35 else 0.0


def recover_stem_velocities(
    notes: list[MuScriptorNote],
    mono_16k: np.ndarray,
    *,
    excerpt_start_s: float = 0.0,
    min_vel: int = 32,
    max_vel: int = 124,
) -> None:
    """Populate per-note MIDI velocities in place from local stem onset energy."""
    if not notes or mono_16k.size == 0:
        return
    n_samples = mono_16k.shape[0]
    levels_db = np.empty(len(notes), dtype=np.float64)
    for idx, n in enumerate(notes):
        rel_s = n.start_s - excerpt_start_s
        if n.is_drum:
            i0 = max(0, round((rel_s - 0.005) * SAMPLE_RATE))
            i1 = min(n_samples, round((rel_s + 0.035) * SAMPLE_RATE))
        else:
            dur = min(0.12, max(0.025, n.end_s - n.start_s))
            i0 = max(0, round(rel_s * SAMPLE_RATE))
            i1 = min(n_samples, round((rel_s + dur) * SAMPLE_RATE))
        if i1 > i0 + 4:
            seg = mono_16k[i0:i1]
            pk = float(np.max(np.abs(seg)))
            rms = float(np.sqrt(np.mean(seg * seg)))
            amp = 0.65 * pk + 0.35 * rms if n.is_drum else (0.35 * pk + 0.65 * rms)
            levels_db[idx] = 20.0 * math.log10(max(amp, 1e-6))
        else:
            levels_db[idx] = -60.0

    lo_db = float(np.percentile(levels_db, 5.0))
    hi_db = float(np.percentile(levels_db, 98.0))
    span_db = max(hi_db - lo_db, 6.0)
    # Scale velocity range narrower if all hits have nearly uniform amplitude
    actual_spread = float(np.percentile(levels_db, 95.0) - np.percentile(levels_db, 10.0))
    eff_min = 78 if actual_spread < 3.0 else min_vel
    eff_max = 108 if actual_spread < 3.0 else max_vel
    for idx, n in enumerate(notes):
        norm = float(np.clip((levels_db[idx] - lo_db) / span_db, 0.0, 1.0))
        n.velocity = int(round(eff_min + (eff_max - eff_min) * (norm**0.85)))


def _build_group_program_map() -> dict[int, list[int]]:
    ret = {k: list(v) for k, v in MT3_FULL_PLUS_GROUPS.items()}
    assigned = {p for ps in ret.values() for p in ps}
    for p in sorted(set(range(128)) - assigned):
        ret[len(ret)] = [p]
    return ret


@dataclass(frozen=True)
class TokenEvent:
    type: str
    value: int


@dataclass
class MuScriptorNote:
    pitch: int
    start_s: float
    end_s: float
    instrument: str
    program: int
    is_drum: bool
    velocity: int = 96


def resolve_instrument_names(tokens: Iterable[str]) -> list[str]:
    """Resolve canonical or unambiguous substring instrument names."""
    resolved: list[str] = []
    for token in tokens:
        t = token.strip().lower()
        if not t:
            continue
        if t in MT3_FULL_PLUS_GROUP_NAMES:
            resolved.append(t)
            continue
        hits = [n for n in MT3_FULL_PLUS_GROUP_NAMES if t in n]
        if len(hits) == 1:
            resolved.append(hits[0])
        elif hits:
            raise ValueError(f"Ambiguous instrument {token!r}; matches {', '.join(hits)}")
        else:
            ranked = sorted(
                MT3_FULL_PLUS_GROUP_NAMES,
                key=lambda name: max(
                    difflib.SequenceMatcher(None, t, part).ratio()
                    for part in (name, *name.split("_"))
                ),
                reverse=True,
            )
            hint = f" (did you mean {ranked[0]}?)" if ranked else ""
            raise ValueError(f"Unknown instrument {token!r}{hint}")
    return resolved


class MT3Vocab:
    """MT3_FULL_PLUS token table, tie prologue encoder, and chunk state machine."""

    def __init__(self, max_shift_steps: int = 1001, frame_rate: int = FRAME_RATE) -> None:
        self.frame_rate = frame_rate
        self.group_program_map = _build_group_program_map()
        vocab: list[TokenEvent] = [TokenEvent(tok, 0) for tok in SPECIAL_TOKENS]
        vocab.extend(TokenEvent("shift", v) for v in range(max_shift_steps))
        vocab.extend(TokenEvent("pitch", v) for v in range(128))
        vocab.extend(TokenEvent("velocity", v) for v in range(2))
        vocab.append(TokenEvent("tie", 0))
        vocab.extend(TokenEvent("program", v) for v in range(130))
        vocab.extend(TokenEvent("drum", v) for v in range(128))
        self.vocab = vocab
        self.token_index = {(e.type, e.value): i for i, e in enumerate(vocab)}
        self.eos_id = SPECIAL_TOKENS.index("EOS")

        self.program_to_name: dict[int, str] = {}
        self.name_to_program: dict[str, int] = {}
        for name, gid in MT3_FULL_PLUS_GROUP_NAMES.items():
            if gid in self.group_program_map and self.group_program_map[gid]:
                rep = self.group_program_map[gid][0]
                self.program_to_name[rep] = name
                self.name_to_program[name] = rep

    def instrument_for_program(self, program: int) -> str:
        if program == DRUM_PROGRAM:
            return "drums"
        return self.program_to_name.get(program, f"program_{program}")

    def tie_section_token_ids(self, open_keys: Iterable[tuple[int, int]]) -> list[int]:
        tokens: list[int] = []
        prog_state: int | None = None
        for program, pitch in sorted(open_keys):
            if program != prog_state:
                tokens.append(self.token_index[("program", program)])
                prog_state = program
            tokens.append(self.token_index[("pitch", pitch)])
        tokens.append(self.token_index[("tie", 0)])
        return tokens

    def group_ids_for_names(self, instruments: Iterable[str]) -> list[int]:
        out: list[int] = []
        for name in instruments:
            if name not in MT3_FULL_PLUS_GROUP_NAMES:
                raise ValueError(f"Unknown MT3_FULL_PLUS instrument: {name!r}")
            out.append(MT3_FULL_PLUS_GROUP_NAMES[name])
        return out

    def forbidden_token_ids(self, instruments: Iterable[str]) -> list[int]:
        names = list(instruments)
        allow_drums = "drums" in names
        allowed_programs = {
            self.name_to_program[n] for n in names if n != "drums" and n in self.name_to_program
        }
        forbidden: list[int] = []
        for tid, ev in enumerate(self.vocab):
            if ev.type == "program" and ev.value not in allowed_programs:
                forbidden.append(tid)
            elif ev.type == "drum" and not allow_drums:
                forbidden.append(tid)
        return forbidden


class _ChunkStateTracker:
    """Streaming state machine matching MuScriptor's OpenNoteTracker."""

    def __init__(self, vocab: MT3Vocab) -> None:
        self._vocab = vocab.vocab
        self._instrument_for_program = vocab.instrument_for_program
        self._frame_rate = vocab.frame_rate
        self._open: dict[tuple[int, int], float] = {}
        self._seek_time = 0.0
        self._next_seek_time: float | None = None
        self._start_tick = 0
        self._tick_state = 0
        self._program: int | None = None
        self._velocity: int | None = None
        self._in_prologue = True
        self._skip_rest = False
        self._tie_set: set[tuple[int, int]] = set()
        self._chunk_started = False
        self.notes: list[MuScriptorNote] = []

    def open_keys(self) -> list[tuple[int, int]]:
        return sorted(self._open)

    def start_chunk(self, seek_time: float, next_seek_time: float | None) -> None:
        if self._chunk_started and self._in_prologue:
            self._close_all(self._seek_time)
        self._seek_time = seek_time
        self._next_seek_time = next_seek_time
        self._start_tick = round(seek_time * self._frame_rate)
        self._tick_state = self._start_tick
        self._program = None
        self._velocity = None
        self._in_prologue = True
        self._skip_rest = False
        self._tie_set = set()
        self._chunk_started = True

    def feed_token(self, token_id: int) -> None:
        ev = self._vocab[token_id]
        etype = ev.type

        if self._in_prologue:
            if etype == "tie":
                self._in_prologue = False
                self._velocity = None
                ended = [k for k in self._open if k not in self._tie_set]
                for key in ended:
                    onset = self._open.pop(key)
                    self._emit_pitched(key[0], key[1], onset, self._seek_time)
                return
            if etype == "shift":
                self._in_prologue = False
                self._skip_rest = True
                self._close_all(self._seek_time)
                return
            if etype == "program":
                self._program = ev.value
            elif etype == "pitch" and self._program is not None:
                self._tie_set.add((self._program, ev.value))
            return

        if self._skip_rest:
            return

        if etype == "shift":
            if ev.value > 0:
                self._tick_state = self._start_tick + ev.value
        elif etype == "program":
            self._program = ev.value
        elif etype == "velocity":
            self._velocity = ev.value
        elif etype == "drum":
            t = self._tick_state / self._frame_rate
            if self._next_seek_time is None or t < self._next_seek_time:
                self.notes.append(
                    MuScriptorNote(
                        pitch=ev.value,
                        start_s=t,
                        end_s=t + MINIMUM_NOTE_DURATION_S,
                        instrument="drums",
                        program=DRUM_PROGRAM,
                        is_drum=True,
                    )
                )
        elif etype == "pitch":
            if self._program is None or self._velocity is None:
                return
            t = self._tick_state / self._frame_rate
            if self._next_seek_time is not None and t >= self._next_seek_time:
                return
            key = (self._program, ev.value)
            if key in self._open:
                onset = self._open.pop(key)
                self._emit_pitched(key[0], key[1], onset, t)
            if self._velocity > 0:
                self._open[key] = t

    def finish(self) -> list[MuScriptorNote]:
        if self._chunk_started and self._in_prologue:
            self._close_all(self._seek_time)
        else:
            for (prog, pitch), onset in list(self._open.items()):
                self._emit_pitched(prog, pitch, onset, onset + MINIMUM_NOTE_DURATION_S)
            self._open.clear()
        return _clean_notes(self.notes)

    def _close_all(self, end_time: float) -> None:
        for (prog, pitch), onset in list(self._open.items()):
            self._emit_pitched(prog, pitch, onset, end_time)
        self._open.clear()

    def _emit_pitched(self, program: int, pitch: int, onset: float, offset: float) -> None:
        end = max(offset, onset + MINIMUM_NOTE_DURATION_S)
        self.notes.append(
            MuScriptorNote(
                pitch=pitch,
                start_s=onset,
                end_s=end,
                instrument=self._instrument_for_program(program),
                program=program,
                is_drum=False,
            )
        )


def _clean_notes(notes: list[MuScriptorNote]) -> list[MuScriptorNote]:
    if len(notes) <= 1:
        return list(notes)
    by_chan: dict[tuple[int, int, bool], list[MuScriptorNote]] = defaultdict(list)
    for n in notes:
        by_chan[(n.program, n.pitch, n.is_drum)].append(n)
    trimmed: list[MuScriptorNote] = []
    for (_, _, is_drum), group in by_chan.items():
        group.sort(key=lambda x: x.start_s)
        if is_drum:
            trimmed.extend(group)
            continue
        for i in range(1, len(group)):
            if group[i - 1].end_s > group[i].start_s:
                group[i - 1].end_s = group[i].start_s
        trimmed.extend(n for n in group if n.start_s < n.end_s)
    trimmed.sort(key=lambda n: (n.start_s, n.is_drum, n.program, n.pitch, n.end_s))
    return trimmed


def _sinc_resample_16k(mono: np.ndarray, orig_sr: int, mx: Any) -> np.ndarray:
    """Exact port of Julius ResampleFrac(orig_sr, 16000, zeros=24, rolloff=0.945) on MLX GPU."""
    if orig_sr == SAMPLE_RATE:
        return np.ascontiguousarray(mono, dtype=np.float32)
    gcd = math.gcd(orig_sr, SAMPLE_RATE)
    old_s = orig_sr // gcd
    new_s = SAMPLE_RATE // gcd
    zeros = 24
    sr = min(new_s, old_s) * 0.945
    width = math.ceil(zeros * old_s / sr)
    idx = np.arange(-width, width + old_s, dtype=np.float32)
    kernels = []
    for i in range(new_s):
        t = np.clip((-i / new_s + idx / old_s) * sr, -zeros, zeros) * np.pi
        sinc_t = np.where(t == 0.0, 1.0, np.sin(t) / np.where(t == 0.0, 1.0, t))
        win = np.cos(t / zeros / 2.0) ** 2
        k = (sinc_t * win).astype(np.float32)
        k /= k.sum()
        kernels.append(k)
    # MLX conv1d weight layout: (C_out, K_w, C_in)
    weight = mx.array(np.stack(kernels, axis=0)[:, :, None])
    length = mono.shape[0]
    padded = np.pad(mono.astype(np.float32), (width, width + old_s), mode="edge")
    with mx.stream(mx.gpu):
        x_mx = mx.array(padded[None, :, None])
        y_mx = mx.conv1d(x_mx, weight, stride=old_s)
        mx.eval(y_mx)
        y_np = np.array(y_mx[0]).reshape(-1)
    out_len = int(math.floor(new_s * length / old_s))
    return y_np[:out_len]


def load_mono_16k(
    audio: str | Path | np.ndarray,
    sample_rate: int | None,
    mx: Any,
    *,
    start_s: float = 0.0,
    end_s: float | None = None,
) -> tuple[np.ndarray, float]:
    """Load audio path or array (optionally bounded to ``[start_s, end_s]``) as 16 kHz mono."""
    if not math.isfinite(start_s) or start_s < 0.0:
        raise ValueError(f"start_s must be finite and >= 0, got {start_s!r}")
    if end_s is not None and (not math.isfinite(end_s) or end_s <= start_s):
        raise ValueError(f"end_s must be finite and > start_s ({start_s}), got {end_s!r}")
    actual_start_s = 0.0
    if isinstance(audio, (str, Path)):
        info = sf.info(str(audio))
        sr = info.samplerate
        f0 = max(0, round(start_s * sr))
        frames = -1 if end_s is None else max(0, round(end_s * sr) - f0)
        data, _ = sf.read(str(audio), start=f0, frames=frames, dtype="float32", always_2d=True)
        if data.size == 0:
            raise ValueError(f"Empty audio window [{start_s}, {end_s}] in {audio}")
        actual_start_s = f0 / sr
        mono = data.mean(axis=1)
    else:
        if sample_rate is None or sample_rate <= 0:
            raise ValueError("sample_rate > 0 is required when passing a raw waveform array")
        arr = np.asarray(audio, dtype=np.float32)
        if arr.ndim == 1:
            mono = arr
        elif arr.ndim == 2:
            # Accept either (frames, channels) or (channels, frames)
            mono = arr.mean(axis=1) if arr.shape[0] > arr.shape[1] else arr.mean(axis=0)
        else:
            raise ValueError(f"Unsupported waveform ndim={arr.ndim}")
        sr = int(sample_rate)
        if start_s > 0.0 or end_s is not None:
            f0 = max(0, round(start_s * sr))
            f1 = len(mono) if end_s is None else min(len(mono), max(f0, round(end_s * sr)))
            mono = mono[f0:f1]
            actual_start_s = f0 / sr
        if mono.size == 0:
            raise ValueError(f"Empty audio window [{start_s}, {end_s}] in waveform array")
    return _sinc_resample_16k(mono, sr, mx), actual_start_s


def _resolve_model_files(model_path: str | Path) -> tuple[Path, MuScriptorConfig]:
    p = Path(model_path)
    weights_file = p / "model.safetensors" if p.is_dir() else p
    if not weights_file.is_file():
        raise FileNotFoundError(
            f"MuScriptor weights not found at {weights_file}. "
            "Place model.safetensors and config.json under models/muscriptor/large/."
        )
    cfg_file = weights_file.parent / "config.json"
    if cfg_file.is_file():
        raw = json.loads(cfg_file.read_text())
        cfg = MuScriptorConfig(
            dim=int(raw["dim"]),
            num_heads=int(raw["num_heads"]),
            num_layers=int(raw["num_layers"]),
            card=int(raw["card"]),
        )
        return weights_file, cfg
    for name, preset in CONFIG_PRESETS.items():
        if name in str(weights_file):
            return weights_file, preset
    return weights_file, CONFIG_PRESETS["large"]


class MLXMuScriptorModel:
    """Native MLX causal Transformer runner for MuScriptor checkpoints."""

    @uses_gpu("muscriptor load")
    def __init__(
        self,
        model_path: str | Path = DEFAULT_MUSCRIPTOR_ROOT,
        dtype: str = "float16",
    ) -> None:
        os.environ.setdefault("MLX_ENABLE_TF32", "0")
        import mlx.core as mx
        import mlx.nn as nn

        if not mx.metal.is_available():
            raise RuntimeError("MLXMuScriptorModel requires an available Apple Silicon Metal GPU")

        # Hard unified-memory guardrails: cap cached Metal slabs to 256 MB and enforce an
        # 8 GB hard memory fuse so no pathological input can ever pressure macOS RAM.
        mx.set_cache_limit(256 * 1024 * 1024)
        mx.set_memory_limit(8 * 1024 * 1024 * 1024)

        self.mx = mx
        self.nn = nn
        self._kv_pool: tuple[int, int, list[Any], list[Any]] | None = None
        self.weights_file, self.cfg = _resolve_model_files(model_path)
        self.vocab = MT3Vocab()
        if dtype not in ("float16", "bfloat16", "float32"):
            raise ValueError(f"Unsupported dtype {dtype!r}")
        self.compute_dtype = getattr(mx, dtype)

        np_dtype = {"float16": np.float16, "float32": np.float32}.get(dtype)

        with mx.stream(mx.gpu):
            from safetensors import safe_open

            with safe_open(str(self.weights_file), framework="numpy") as sf_reader:
                keys = set(sf_reader.keys())

                def _t_fp32(k: str) -> Any:
                    return mx.array(sf_reader.get_tensor(k).astype(np.float32, copy=False))

                def _t_cast(k: str) -> Any:
                    arr = sf_reader.get_tensor(k)
                    if np_dtype is not None:
                        return mx.array(arr.astype(np_dtype, copy=False))
                    return mx.array(arr).astype(self.compute_dtype)

                # Conditioners stay in FP32 to prevent log-mel underflow on quiet passages.
                self.mel_window = _t_fp32(
                    "condition_provider.conditioners.self_wav.mel_spec_transform.spectrogram.window"
                )
                self.mel_fb = _t_fp32(
                    "condition_provider.conditioners.self_wav.mel_spec_transform.mel_scale.fb"
                )
                self.mel_proj_w = _t_fp32(
                    "condition_provider.conditioners.self_wav.output_proj.weight"
                )
                self.mel_proj_b = _t_fp32(
                    "condition_provider.conditioners.self_wav.output_proj.bias"
                )
                self.inst_embed = _t_fp32(
                    "condition_provider.conditioners.instrument_group.embed.weight"
                )
                self.ds_embed = _t_fp32(
                    "condition_provider.conditioners.dataset_name.embed.weight"
                )

                emb_key = "emb.0.weight" if "emb.0.weight" in keys else "emb.weight"
                lin_key = "linears.0.weight" if "linears.0.weight" in keys else "linear.weight"
                self.tok_embed = _t_cast(emb_key)
                self.out_norm_w = _t_cast("out_norm.weight")
                self.out_norm_b = _t_cast("out_norm.bias")
                self.lm_head_w = _t_cast(lin_key)

                self.layers: list[dict[str, Any]] = []
                for idx in range(self.cfg.num_layers):
                    p = f"transformer.layers.{idx}"
                    layer_d = {
                        "n1_w": _t_cast(f"{p}.norm1.weight"),
                        "n1_b": _t_cast(f"{p}.norm1.bias"),
                        "qkv_w": _t_cast(f"{p}.self_attn.in_proj_weight"),
                        "out_w": _t_cast(f"{p}.self_attn.out_proj.weight"),
                        "n2_w": _t_cast(f"{p}.norm2.weight"),
                        "n2_b": _t_cast(f"{p}.norm2.bias"),
                        "fc1_w": _t_cast(f"{p}.linear1.weight"),
                        "fc2_w": _t_cast(f"{p}.linear2.weight"),
                    }
                    mx.eval(layer_d)
                    self.layers.append(layer_d)

            half_dim = self.cfg.dim // 2
            adim = mx.arange(half_dim, dtype=mx.float32)
            inv_freq = (1.0 / (10000.0 ** (adim / float(half_dim - 1))))[None, None, :]
            pos_idx = mx.arange(3072, dtype=mx.float32)[None, :, None]
            phase = pos_idx * inv_freq
            # Precompute sinusoidal embeddings in FP32 before casting so odd positions >2048 stay exact.
            self._pos_table = mx.contiguous(
                mx.concatenate([mx.cos(phase), mx.sin(phase)], axis=-1).astype(self.compute_dtype)
            )
            self._inv_freq = inv_freq

            mx.eval(
                self.mel_window,
                self.mel_fb,
                self.mel_proj_w,
                self.mel_proj_b,
                self.inst_embed,
                self.ds_embed,
                self.tok_embed,
                self.out_norm_w,
                self.out_norm_b,
                self.lm_head_w,
                self._pos_table,
                self.layers,
            )

    def _sin_pos_embedding(self, start_pos: int, length: int) -> Any:
        end_pos = start_pos + length
        if end_pos <= self._pos_table.shape[1]:
            return self._pos_table[:, start_pos:end_pos, :]
        mx = self.mx
        pos = mx.arange(start_pos, end_pos, dtype=mx.float32)[None, :, None]
        phase = pos * self._inv_freq
        return mx.concatenate([mx.cos(phase), mx.sin(phase)], axis=-1).astype(self.compute_dtype)

    def encode_batch_prefix(
        self,
        chunks_16k: list[np.ndarray],
        group_ids: list[int] | None,
    ) -> Any:
        """Compute batched FP32 log-mel + class embeddings `[B, T_prefix, C]` (`cfg_coef=1.0`)."""
        mx = self.mx
        n_fft = 2048
        hop = 160
        pad = n_fft // 2
        B = len(chunks_16k)

        arr = np.stack([np.asarray(c, dtype=np.float32) for c in chunks_16k], axis=0)
        wav = mx.array(arr)
        reflected = mx.concatenate(
            [wav[:, 1 : pad + 1][:, ::-1], wav, wav[:, -pad - 1 : -1][:, ::-1]],
            axis=1,
        )
        L = reflected.shape[1]
        n_frames = (L - n_fft) // hop + 1
        frames = mx.as_strided(
            reflected,
            shape=(B, n_frames, n_fft),
            strides=(L, hop, 1),
        )
        spec = mx.fft.rfft(frames * self.mel_window, n=n_fft, axis=-1)
        mel = mx.matmul(mx.abs(spec), self.mel_fb)
        mel_proj = mx.matmul(mx.log(mel + 1e-6), self.mel_proj_w.T) + self.mel_proj_b

        valid_f = mx.array([c.shape[0] / float(hop) for c in chunks_16k], dtype=mx.float32)[:, None]
        frame_mask = (mx.arange(n_frames, dtype=mx.float32)[None, :] < valid_f)[..., None]
        mel_cond = mel_proj * frame_mask

        ds_cond = self.ds_embed[mx.full((B, 1), 1, dtype=mx.int32)]
        if group_ids:
            inst_row = mx.array([[gid + 2 for gid in group_ids]] * B, dtype=mx.int32)
        else:
            inst_row = mx.full((B, 1), 1, dtype=mx.int32)
        inst_cond = self.inst_embed[inst_row]
        return mx.concatenate([mel_cond, ds_cond, inst_cond], axis=1).astype(self.compute_dtype)

    def decode_chunks_batched(
        self,
        chunks_16k: list[np.ndarray],
        prompt_tokens: list[int],
        group_ids: list[int] | None,
        forbidden_mask: Any,
        max_gen_len: int = 1024,
    ) -> list[tuple[list[int], bool]]:
        """Decode `1..4` independent 5-second chunks in parallel (`cfg_coef=1.0`, constant VRAM)."""
        mx = self.mx
        B = len(chunks_16k)
        if B == 1:
            return [
                self.decode_chunk(
                    chunks_16k[0],
                    prompt_tokens=prompt_tokens,
                    group_ids=group_ids,
                    forbidden_mask=forbidden_mask,
                    cfg_coef=1.0,
                    max_gen_len=max_gen_len,
                )
            ]

        eos_id = self.vocab.eos_id
        initial_id = self.cfg.card
        vocab_list = self.vocab.vocab
        emitted: list[list[int]] = [list(prompt_tokens) for _ in range(B)]
        done = [False] * B
        stagnant = [0] * B
        start_step = len(prompt_tokens)

        with mx.stream(mx.gpu):
            prefix = self.encode_batch_prefix(chunks_16k, group_ids)
            seq_init = [initial_id] + list(prompt_tokens)
            init_arr = mx.array([seq_init] * B, dtype=mx.int32)
            first_in = mx.concatenate([prefix, self._embed_tokens(init_arr)], axis=1)

            max_total_seq = prefix.shape[1] + 1 + max_gen_len + 16
            ks, vs = self._ensure_kv_pool(B, max_total_seq)

            logits = self.forward_prefill(first_in, ks, vs)
            cache_offset = first_in.shape[1]
            cur_tok = mx.argmax(logits + forbidden_mask[None, :], axis=-1)
            mx.eval(cur_tok, ks, vs)

            for _ in range(start_step + 1, max_gen_len):
                tok_vals = cur_tok.tolist()
                for b in range(B):
                    if done[b]:
                        continue
                    t_int = int(tok_vals[b])
                    if t_int == eos_id:
                        done[b] = True
                        continue
                    emitted[b].append(t_int)
                    if 0 <= t_int < len(vocab_list) and vocab_list[t_int].type == "shift":
                        stagnant[b] = 0
                    else:
                        stagnant[b] += 1
                        if stagnant[b] >= 64:
                            done[b] = True
                if all(done):
                    break

                logits = self._decode_step_inplace(cur_tok[:, None], cache_offset, ks, vs)
                cache_offset += 1
                cur_tok = mx.argmax(logits + forbidden_mask[None, :], axis=-1)
                mx.eval(cur_tok, ks, vs)
            else:
                tok_np = np.array(cur_tok)
                for b in range(B):
                    if done[b]:
                        continue
                    t_int = int(tok_np[b])
                    if t_int == eos_id:
                        done[b] = True
                    else:
                        emitted[b].append(t_int)

        return [(emitted[b], done[b] and stagnant[b] < 64) for b in range(B)]

    def encode_chunk_prefix(
        self,
        chunk_16k: np.ndarray,
        group_ids: list[int] | None,
        use_cfg: bool,
    ) -> Any:
        """Compute FP32 log-mel + class embeddings and assemble `[mel, ds, inst]` prefix."""
        mx = self.mx
        n_fft = 2048
        hop = 160
        pad = n_fft // 2

        wav = mx.array(np.asarray(chunk_16k, dtype=np.float32))[None, :]
        # Mirror-reflect pad matching torch.stft(..., center=True, pad_mode="reflect")
        reflected = mx.concatenate(
            [wav[:, 1 : pad + 1][:, ::-1], wav, wav[:, -pad - 1 : -1][:, ::-1]],
            axis=1,
        )
        n_frames = (reflected.shape[1] - n_fft) // hop + 1
        frames = mx.as_strided(
            reflected,
            shape=(1, n_frames, n_fft),
            strides=(reflected.shape[1], hop, 1),
        )
        spec = mx.fft.rfft(frames * self.mel_window, n=n_fft, axis=-1)
        mag = mx.abs(spec)
        mel = mx.matmul(mag, self.mel_fb)
        log_mel = mx.log(mel + 1e-6)
        mel_proj = mx.matmul(log_mel, self.mel_proj_w.T) + self.mel_proj_b

        valid_frames = chunk_16k.shape[0] / float(hop)
        frame_mask = (mx.arange(n_frames, dtype=mx.float32)[None, :] < valid_frames)[..., None]
        mel_cond = mel_proj * frame_mask

        if use_cfg:
            mel_cond = mx.concatenate([mel_cond, mx.zeros_like(mel_cond)], axis=0)
            ds_idx = mx.array([[1], [1]], dtype=mx.int32)
            if group_ids:
                cond_row = [gid + 2 for gid in group_ids]
                null_row = [1] * len(cond_row)
                inst_idx = mx.array([cond_row, null_row], dtype=mx.int32)
            else:
                inst_idx = mx.array([[1], [1]], dtype=mx.int32)
        else:
            ds_idx = mx.array([[1]], dtype=mx.int32)
            if group_ids:
                inst_idx = mx.array([[gid + 2 for gid in group_ids]], dtype=mx.int32)
            else:
                inst_idx = mx.array([[1]], dtype=mx.int32)

        ds_cond = self.ds_embed[ds_idx]
        inst_cond = self.inst_embed[inst_idx]
        # Exact prepend order from LMModel.forward: [self_wav, dataset_name, instrument_group]
        prefix = mx.concatenate([mel_cond, ds_cond, inst_cond], axis=1)
        return prefix.astype(self.compute_dtype)

    def _embed_tokens(self, tokens: Any) -> Any:
        mx = self.mx
        is_zero = tokens == -1
        safe = mx.maximum(tokens, 0)
        y = self.tok_embed[safe]
        return mx.where(is_zero[..., None], mx.zeros_like(y), y)

    def _ensure_kv_pool(self, batch_size: int, max_seq_len: int) -> tuple[list[Any], list[Any]]:
        """Return reusable fixed-capacity `(B, H, max_seq_len, D_h)` KV buffers (zero shape churn)."""
        mx = self.mx
        if (
            self._kv_pool is not None
            and self._kv_pool[0] == batch_size
            and self._kv_pool[1] >= max_seq_len
        ):
            return self._kv_pool[2], self._kv_pool[3]
        self._kv_pool = None
        mx.clear_cache()
        cap = max(2048, ((max_seq_len + 255) // 256) * 256)
        H = self.cfg.num_heads
        D_h = self.cfg.dim // H
        ks = [mx.zeros((batch_size, H, cap, D_h), dtype=self.compute_dtype) for _ in range(self.cfg.num_layers)]
        vs = [mx.zeros((batch_size, H, cap, D_h), dtype=self.compute_dtype) for _ in range(self.cfg.num_layers)]
        mx.eval(ks, vs)
        self._kv_pool = (batch_size, cap, ks, vs)
        return ks, vs

    def forward_prefill(
        self,
        x: Any,
        ks: list[Any],
        vs: list[Any],
    ) -> Any:
        """Prefill `[B, T, C]` in place into fixed-capacity KV buffers."""
        mx = self.mx
        nn = self.nn
        B, T, C = x.shape
        H = self.cfg.num_heads
        D_h = C // H
        scale = D_h**-0.5
        mask_mode = "causal" if T > 1 else None

        h = x + self._sin_pos_embedding(0, T)

        for idx, layer in enumerate(self.layers):
            norm1 = mx.fast.layer_norm(h, layer["n1_w"], layer["n1_b"], eps=1e-5)
            qkv = mx.matmul(norm1, layer["qkv_w"].T).reshape(B, T, 3, H, D_h)
            q = qkv[:, :, 0, :, :].transpose(0, 2, 1, 3)
            k = qkv[:, :, 1, :, :].transpose(0, 2, 1, 3)
            v = qkv[:, :, 2, :, :].transpose(0, 2, 1, 3)
            ks[idx][:, :, :T, :] = k
            vs[idx][:, :, :T, :] = v

            attn = mx.fast.scaled_dot_product_attention(
                q, ks[idx][:, :, :T, :], vs[idx][:, :, :T, :], scale=scale, mask=mask_mode
            )
            attn_out = mx.matmul(attn.transpose(0, 2, 1, 3).reshape(B, T, C), layer["out_w"].T)
            h = h + attn_out

            norm2 = mx.fast.layer_norm(h, layer["n2_w"], layer["n2_b"], eps=1e-5)
            ffn = mx.matmul(nn.gelu(mx.matmul(norm2, layer["fc1_w"].T)), layer["fc2_w"].T)
            h = h + ffn

        out = mx.fast.layer_norm(h[:, -1:, :], self.out_norm_w, self.out_norm_b, eps=1e-5)
        return mx.matmul(out[:, 0, :], self.lm_head_w.T).astype(mx.float32)

    def _decode_step_inplace(
        self,
        tok_2d: Any,
        offset: int,
        ks: list[Any],
        vs: list[Any],
    ) -> Any:
        """In-place KV-cache step (`B=1` or `B=2` CFG) with zero dynamic tensor allocations."""
        mx = self.mx
        nn = self.nn
        B = tok_2d.shape[0]
        C = self.cfg.dim
        H = self.cfg.num_heads
        D_h = C // H
        scale = D_h**-0.5
        end = offset + 1

        h = self.tok_embed[tok_2d] + self._sin_pos_embedding(offset, 1)

        for idx, layer in enumerate(self.layers):
            n1 = mx.fast.layer_norm(h, layer["n1_w"], layer["n1_b"], eps=1e-5)
            qkv = mx.matmul(n1, layer["qkv_w"].T).reshape(B, 1, 3, H, D_h)
            q = qkv[:, :, 0, :, :].transpose(0, 2, 1, 3)
            ks[idx][:, :, offset:end, :] = qkv[:, :, 1, :, :].transpose(0, 2, 1, 3)
            vs[idx][:, :, offset:end, :] = qkv[:, :, 2, :, :].transpose(0, 2, 1, 3)

            attn = mx.fast.scaled_dot_product_attention(
                q, ks[idx][:, :, :end, :], vs[idx][:, :, :end, :], scale=scale
            )
            h = h + mx.matmul(attn.transpose(0, 2, 1, 3).reshape(B, 1, C), layer["out_w"].T)
            n2 = mx.fast.layer_norm(h, layer["n2_w"], layer["n2_b"], eps=1e-5)
            h = h + mx.matmul(nn.gelu(mx.matmul(n2, layer["fc1_w"].T)), layer["fc2_w"].T)

        out = mx.fast.layer_norm(h, self.out_norm_w, self.out_norm_b, eps=1e-5)
        return mx.matmul(out[:, 0, :], self.lm_head_w.T).astype(mx.float32)

    def decode_chunk(
        self,
        chunk_16k: np.ndarray,
        prompt_tokens: list[int] | None = None,
        group_ids: list[int] | None = None,
        forbidden_mask: Any | None = None,
        cfg_coef: float = 1.0,
        max_gen_len: int = 1024,
    ) -> tuple[list[int], bool]:
        """Autoregressively decode one 5-second chunk in constant bounded VRAM."""
        mx = self.mx
        use_cfg = cfg_coef != 1.0
        eff_b = 2 if use_cfg else 1
        eos_id = self.vocab.eos_id
        initial_id = self.cfg.card

        emitted: list[int] = list(prompt_tokens) if prompt_tokens else []
        start_step = len(emitted)
        if start_step >= max_gen_len:
            return emitted[:max_gen_len], False

        vocab_list = self.vocab.vocab
        stagnant_steps = 0

        with mx.stream(mx.gpu):
            prefix = self.encode_chunk_prefix(chunk_16k, group_ids, use_cfg=use_cfg)
            seq_init = [initial_id] + emitted
            init_arr = mx.array([seq_init] * eff_b, dtype=mx.int32)
            first_in = mx.concatenate([prefix, self._embed_tokens(init_arr)], axis=1)

            max_total_seq = prefix.shape[1] + 1 + max_gen_len + 16
            ks, vs = self._ensure_kv_pool(eff_b, max_total_seq)

            logits = self.forward_prefill(first_in, ks, vs)
            cache_offset = first_in.shape[1]
            cur_tok = self._pick_greedy(logits, cfg_coef=cfg_coef, forbidden_mask=forbidden_mask)
            mx.eval(cur_tok, ks, vs)

            for _ in range(start_step + 1, max_gen_len):
                tok_int = int(cur_tok.item())
                if tok_int == eos_id:
                    return emitted, True
                emitted.append(tok_int)
                if 0 <= tok_int < len(vocab_list) and vocab_list[tok_int].type == "shift":
                    stagnant_steps = 0
                else:
                    stagnant_steps += 1
                    if stagnant_steps >= 64:
                        # Break degenerate same-tick repetition loops early
                        return emitted, False

                step_in = (
                    mx.stack([cur_tok, cur_tok], axis=0)[:, None]
                    if use_cfg
                    else cur_tok[None, None]
                )
                logits = self._decode_step_inplace(step_in, cache_offset, ks, vs)
                cache_offset += 1
                cur_tok = self._pick_greedy(
                    logits, cfg_coef=cfg_coef, forbidden_mask=forbidden_mask
                )
                mx.eval(cur_tok, ks, vs)

            tok_int = int(cur_tok.item())
            if tok_int == eos_id:
                return emitted, True
            emitted.append(tok_int)

        return emitted, False

    def _pick_greedy(self, logits: Any, cfg_coef: float, forbidden_mask: Any | None) -> Any:
        mx = self.mx
        if cfg_coef != 1.0:
            cond_l = logits[0]
            uncond_l = logits[1]
            combined = uncond_l + (cond_l - uncond_l) * float(cfg_coef)
        else:
            combined = logits[0]
        if forbidden_mask is not None:
            combined = combined + forbidden_mask
        elif combined.shape[0] > 1393:
            reserve = mx.concatenate(
                [
                    mx.zeros((1393,), dtype=mx.float32),
                    mx.full((combined.shape[0] - 1393,), -math.inf, dtype=mx.float32),
                ]
            )
            combined = combined + reserve
        return mx.argmax(combined, axis=-1)

    @uses_gpu("muscriptor transcription")
    def transcribe(
        self,
        audio: str | Path | np.ndarray,
        sample_rate: int | None = None,
        instruments: Iterable[str] | None = None,
        cfg_coef: float | None = None,
        prelude_forcing: bool = True,
        max_gen_len: int = 1024,
        *,
        batch_size: int | None = None,
        start_s: float = 0.0,
        end_s: float | None = None,
        bpm: float | None = None,
        grid_origin_s: float | None = None,
        apply_lag_correction: bool = True,
        recover_velocities: bool = True,
        allow_unconditioned_mix: bool = False,
    ) -> list[MuScriptorNote]:
        """Transcribe an isolated stem (or bounded window) into validated `MuScriptorNote`s."""
        mx = self.mx
        resolved_inst = resolve_stem_conditioning(
            audio, instruments, allow_unconditioned_mix=allow_unconditioned_mix
        )
        group_ids: list[int] | None = None
        forbidden_ids: list[int] = []
        if resolved_inst:
            group_ids = self.vocab.group_ids_for_names(resolved_inst)
            forbidden_ids = self.vocab.forbidden_token_ids(resolved_inst)

        # Upstream RL-calibrated checkpoints use cfg_coef=1.0 even with instrument conditioning
        # (hard forbidden_mask + prefix embeddings already constrain the instrument set).
        if cfg_coef is None:
            cfg_coef = 1.0

        mask_np = np.zeros((self.cfg.card,), dtype=np.float32)
        if self.cfg.card > 1393:
            mask_np[1393:] = -np.inf
        if forbidden_ids:
            mask_np[forbidden_ids] = -np.inf
        forbidden_mask = mx.array(mask_np)

        wav_16k, actual_start_s = load_mono_16k(
            audio, sample_rate, mx, start_s=start_s, end_s=end_s
        )
        seg_samples = int(SEGMENT_DURATION_S * SAMPLE_RATE)
        num_chunks = max(1, math.ceil(wav_16k.shape[0] / seg_samples))

        # Drums never tie notes across 5s boundaries, so B=4 parallel chunk decoding is exact!
        is_pure_drums = bool(resolved_inst == ["drums"])
        if batch_size is None:
            eff_batch = 4 if (is_pure_drums and cfg_coef == 1.0) else (4 if (not prelude_forcing and cfg_coef == 1.0) else 1)
        else:
            eff_batch = max(1, min(int(batch_size), 4))
            if eff_batch > 1 and prelude_forcing and not is_pure_drums:
                raise ValueError("batch_size > 1 requires prelude_forcing=False (except on pure 'drums' stems)")
            if eff_batch > 1 and cfg_coef != 1.0:
                eff_batch = 1

        tracker = _ChunkStateTracker(self.vocab)
        if eff_batch > 1:
            empty_tie = self.vocab.tie_section_token_ids(())
            # Chunk 0 has no tie prologue; chunks 1..N-1 share empty_tie when pure drums, or None when prelude_forcing=False
            active_jobs: list[tuple[int, np.ndarray, list[int]]] = []
            chunk_results: dict[int, tuple[list[int], bool]] = {}
            for chunk_idx in range(num_chunks):
                s_idx = chunk_idx * seg_samples
                ch = wav_16k[s_idx : s_idx + seg_samples]
                if ch.shape[0] < seg_samples:
                    ch = np.pad(ch, (0, seg_samples - ch.shape[0]))
                if float(np.max(np.abs(ch))) < 1e-3 and float(np.sqrt(np.mean(ch * ch))) < 3.16e-4:
                    chunk_results[chunk_idx] = (empty_tie if (prelude_forcing and chunk_idx > 0) else [], True)
                else:
                    pr = empty_tie if (prelude_forcing and chunk_idx > 0) else []
                    active_jobs.append((chunk_idx, ch, pr))

            # Group by identical prompt length (chunk 0 vs chunks >= 1) and run in batches of <= 4
            idx_cursor = 0
            while idx_cursor < len(active_jobs):
                pr_ref = active_jobs[idx_cursor][2]
                sub = [active_jobs[idx_cursor]]
                idx_cursor += 1
                while idx_cursor < len(active_jobs) and len(sub) < eff_batch and active_jobs[idx_cursor][2] == pr_ref:
                    sub.append(active_jobs[idx_cursor])
                    idx_cursor += 1
                outs = self.decode_chunks_batched(
                    [item[1] for item in sub],
                    prompt_tokens=pr_ref,
                    group_ids=group_ids,
                    forbidden_mask=forbidden_mask,
                    max_gen_len=max_gen_len,
                )
                mx.clear_cache()
                for (c_i, _, _), res in zip(sub, outs):
                    chunk_results[c_i] = res

            for chunk_idx in range(num_chunks):
                seek_time = chunk_idx * SEGMENT_DURATION_S
                next_seek = (chunk_idx + 1) * SEGMENT_DURATION_S if chunk_idx + 1 < num_chunks else None
                tracker.start_chunk(seek_time, next_seek)
                tokens, hit_eos = chunk_results[chunk_idx]
                if not hit_eos:
                    warnings.warn(
                        f"MuScriptor chunk {chunk_idx} (seek={seek_time:.1f}s) hit {max_gen_len} tokens without EOS",
                        RuntimeWarning,
                        stacklevel=2,
                    )
                for tok in tokens:
                    tracker.feed_token(tok)
        else:
            for chunk_idx in range(num_chunks):
                start_sample = chunk_idx * seg_samples
                chunk = wav_16k[start_sample : start_sample + seg_samples]
                if chunk.shape[0] < seg_samples:
                    chunk = np.pad(chunk, (0, seg_samples - chunk.shape[0]))

                seek_time = chunk_idx * SEGMENT_DURATION_S
                next_seek = (chunk_idx + 1) * SEGMENT_DURATION_S if chunk_idx + 1 < num_chunks else None
                tracker.start_chunk(seek_time, next_seek)

                # Fast-skip near-silent separated-stem windows (< -60 dBFS peak & < -70 dBFS RMS)
                # so silent intros/bridges never trigger degenerate token loops.
                c_peak = float(np.max(np.abs(chunk)))
                c_rms = float(np.sqrt(np.mean(chunk * chunk)))
                if c_peak < 1e-3 and c_rms < 3.16e-4:
                    for tok in self.vocab.tie_section_token_ids(()):
                        tracker.feed_token(tok)
                    continue

                prompt: list[int] | None = None
                if prelude_forcing and chunk_idx > 0:
                    prompt = self.vocab.tie_section_token_ids(tracker.open_keys())

                tokens, hit_eos = self.decode_chunk(
                    chunk_16k=chunk,
                    prompt_tokens=prompt,
                    group_ids=group_ids,
                    forbidden_mask=forbidden_mask,
                    cfg_coef=cfg_coef,
                    max_gen_len=max_gen_len,
                )
                mx.clear_cache()
                if not hit_eos:
                    warnings.warn(
                        f"MuScriptor chunk {chunk_idx} (seek={seek_time:.1f}s) hit {max_gen_len} tokens without EOS",
                        RuntimeWarning,
                        stacklevel=2,
                    )
                for tok in tokens:
                    tracker.feed_token(tok)

        notes = tracker.finish()
        if actual_start_s > 0.0:
            for n in notes:
                n.start_s += actual_start_s
                n.end_s += actual_start_s
        if recover_velocities and notes:
            recover_stem_velocities(notes, wav_16k, excerpt_start_s=actual_start_s)
        if apply_lag_correction and notes and bpm is not None and grid_origin_s is not None:
            lag_s = estimate_steady_grid_lag_s(notes, bpm, grid_origin_s)
            if abs(lag_s) > 1e-4:
                for n in notes:
                    dur = max(MINIMUM_NOTE_DURATION_S, n.end_s - n.start_s)
                    n.start_s = max(actual_start_s, n.start_s - lag_s)
                    n.end_s = n.start_s + dur
                notes = _clean_notes(notes)
        return notes


def write_muscriptor_midi(
    notes: Iterable[MuScriptorNote],
    out_path: str | Path,
    bpm: float = 120.0,
    ticks_per_beat: int = 480,
) -> Path:
    """Write a Type-1 multi-track MIDI aligned to file second 0.0 (one track per instrument)."""
    dest = Path(out_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tempo_us = bpm2tempo(bpm)

    midi = MidiFile(ticks_per_beat=ticks_per_beat, type=1)
    meta = MidiTrack()
    meta.append(MetaMessage("time_signature", numerator=4, denominator=4, time=0))
    meta.append(MetaMessage("set_tempo", tempo=tempo_us, time=0))
    midi.tracks.append(meta)

    by_program: dict[int, list[MuScriptorNote]] = defaultdict(list)
    inst_names: dict[int, str] = {}
    for n in notes:
        by_program[n.program].append(n)
        inst_names[n.program] = n.instrument

    non_drum_channels = [c for c in range(16) if c != 9]
    chan_cursor = 0

    for program in sorted(by_program):
        part_notes = by_program[program]
        is_drum = program == DRUM_PROGRAM
        channel = 9 if is_drum else non_drum_channels[min(chan_cursor, len(non_drum_channels) - 1)]
        if not is_drum:
            chan_cursor += 1

        track = MidiTrack()
        track.append(MetaMessage("track_name", name=inst_names[program], time=0))
        if not is_drum:
            track.append(Message("program_change", channel=channel, program=program, time=0))

        raw_msgs: list[tuple[int, int, Message]] = []
        for n in part_notes:
            on_tick = max(0, round(second2tick(n.start_s, ticks_per_beat, tempo_us)))
            dur_s = MINIMUM_NOTE_DURATION_S if is_drum else max(MINIMUM_NOTE_DURATION_S, n.end_s - n.start_s)
            off_tick = max(on_tick + 1, round(second2tick(n.start_s + dur_s, ticks_per_beat, tempo_us)))
            raw_msgs.append(
                (on_tick, 1, Message("note_on", channel=channel, note=n.pitch, velocity=n.velocity, time=0))
            )
            raw_msgs.append(
                (off_tick, 0, Message("note_off", channel=channel, note=n.pitch, velocity=0, time=0))
            )

        raw_msgs.sort(key=lambda item: (item[0], item[1], item[2].note))
        last_tick = 0
        for tick, _, msg in raw_msgs:
            track.append(msg.copy(time=tick - last_tick))
            last_tick = tick
        track.append(MetaMessage("end_of_track", time=0))
        midi.tracks.append(track)

    midi.save(str(dest))
    return dest


def write_muscriptor_events_json(notes: Iterable[MuScriptorNote], out_path: str | Path) -> Path:
    """Serialize `MuScriptorNote`s as JSON with instrument metadata."""
    dest = Path(out_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    payload = [
        {
            "pitch": n.pitch,
            "start_s": round(n.start_s, 4),
            "end_s": round(n.end_s, 4),
            "velocity": n.velocity,
            "instrument": n.instrument,
            "program": n.program,
            "is_drum": n.is_drum,
        }
        for n in notes
    ]
    dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return dest


@uses_gpu("muscriptor transcription")
def transcribe_muscriptor(
    audio: str | Path | np.ndarray,
    model_path: str | Path = DEFAULT_MUSCRIPTOR_ROOT,
    instruments: Iterable[str] | None = None,
    cfg_coef: float | None = None,
    dtype: str = "float16",
    *,
    sample_rate: int | None = None,
    start_s: float = 0.0,
    end_s: float | None = None,
    bpm: float | None = None,
    grid_origin_s: float | None = None,
    apply_lag_correction: bool = True,
    recover_velocities: bool = True,
    allow_unconditioned_mix: bool = False,
) -> list[MuScriptorNote]:
    """Convenience one-shot native MLX stem transcription."""
    runner = MLXMuScriptorModel(model_path=model_path, dtype=dtype)
    return runner.transcribe(
        audio=audio,
        sample_rate=sample_rate,
        instruments=instruments,
        cfg_coef=cfg_coef,
        start_s=start_s,
        end_s=end_s,
        bpm=bpm,
        grid_origin_s=grid_origin_s,
        apply_lag_correction=apply_lag_correction,
        recover_velocities=recover_velocities,
        allow_unconditioned_mix=allow_unconditioned_mix,
    )
