# SPDX-License-Identifier: AGPL-3.0-only
"""Beat-based Voice Box scores with per-render caches for takes and repeated phrases."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated

import numpy as np
import soundfile as sf
from pydantic import BaseModel, ConfigDict, Field, PositiveFloat, model_validator

from setloom.audio import write_audio
from setloom.audition.media import encode_preview_array
from setloom.voicebox import VoiceBox

MP3_RATES = {8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000}

MidiPitch = Annotated[float, Field(ge=0, le=127)]


class Phrase(BaseModel):
    """One continuous take. Overlap phrases to write independent voices."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, frozen=True)
    audio: Path
    start_beat: float = Field(ge=0)
    notes: tuple[tuple[MidiPitch, PositiveFloat], ...] = Field(min_length=1)
    velocities: tuple[Annotated[int, Field(ge=1, le=127)], ...] | None = None
    part: str = Field(default="lead", pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
    time_map: tuple[tuple[float, float], ...] | None = None
    glide_ms: float = Field(default=28, ge=0)
    formant_ratio: PositiveFloat = 1
    tilt_db_per_octave: float = 0
    noise_gain: float = Field(default=0.7, ge=0)
    seed: int = Field(default=0, ge=0)
    gain_db: float = 0
    pan: float = Field(default=0, ge=-1, le=1)

    @model_validator(mode="after")
    def check_velocities(self) -> Phrase:
        if self.velocities is not None and len(self.velocities) != len(self.notes):
            raise ValueError("Expected one velocity per note")
        return self

    @property
    def beats(self) -> float:
        return sum(length for _, length in self.notes)

    def contour(self, beat_s: float) -> np.ndarray:
        """Fit each semitone glide inside both adjacent notes."""
        times = np.linspace(0, self.beats * beat_s, 1 + round(self.beats * beat_s * 1000))
        pitch = np.full_like(times, self.notes[0][0])
        boundary = 0.0
        for (p, length), (q, following) in zip(self.notes, self.notes[1:]):
            boundary += length * beat_s
            width = min(self.glide_ms / 1000, length * beat_s, following * beat_s)
            if width:
                t = np.clip((times - boundary) / width + 0.5, 0, 1)
                pitch += (q - p) * (0.5 - 0.5 * np.cos(np.pi * t))
            else:
                pitch[times >= boundary] = q
        return 440 * 2 ** ((pitch - 69) / 12)


class VoiceScore(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    bpm: PositiveFloat
    sample_rate: int = Field(default=44_100, ge=8000, le=192_000)
    phrases: list[Phrase] = Field(min_length=1)
    duration_beats: PositiveFloat | None = None


def render_score(score: VoiceScore, directory: Path) -> dict[str, np.ndarray]:
    """Return time-aligned, unmastered stereo parts. Takes resolve beside the score."""
    sr = score.sample_rate
    beat = 60 / score.bpm
    length = max(round((p.start_beat + p.beats) * beat * sr) for p in score.phrases)
    if score.duration_beats is not None:
        total = round(score.duration_beats * beat * sr)
        if total < length:
            raise ValueError("duration_beats would truncate a phrase")
        length = total
    parts: dict[str, np.ndarray] = {}

    @lru_cache(maxsize=64)
    def analyze(path: Path) -> VoiceBox:
        x, rate = sf.read(path, dtype="float32")
        if not x.size or not np.any(x):
            raise ValueError(f"Empty or silent take: {path}")
        return VoiceBox.from_audio(x, rate)

    @lru_cache(maxsize=64)
    def perform(p: Phrase) -> np.ndarray:
        voice = analyze(p.audio)
        mapping = None if p.time_map is None else [(b * beat, s) for b, s in p.time_map]
        y = voice.render(
            p.contour(beat),
            duration_s=p.beats * beat,
            sample_rate=sr,
            time_map=mapping,
            formant_ratio=p.formant_ratio,
            tilt_db_per_octave=p.tilt_db_per_octave,
            noise_gain=p.noise_gain,
            seed=p.seed,
        )
        if p.velocities is not None:
            # Smooth velocity transitions without re-attacking a sustained vowel.
            boundaries = np.cumsum([0, *(length for _, length in p.notes)]) * beat
            centres = (boundaries[1:] + boundaries[:-1]) * 0.5
            left = np.minimum(centres, boundaries[:-1] + 0.008)
            right = np.maximum(centres, boundaries[1:] - 0.008)
            gains = np.sqrt(np.asarray(p.velocities) / 100)
            y *= np.interp(
                np.arange(len(y)) / sr, np.column_stack((left, right)).ravel(), gains.repeat(2)
            )
        # Only taper phrase edges. Internal notes share a phase clock.
        edge = min(len(y) // 2, round(0.004 * sr))
        if edge:
            ramp = np.sin(np.linspace(0, np.pi / 2, edge)) ** 2
            y[:edge] *= ramp
            y[-edge:] *= ramp[::-1]
        if not np.isfinite(y).all() or not np.any(y):
            raise ValueError("Phrase produced no usable signal")
        return y

    for index, p in enumerate(score.phrases):
        # Gain, pan and placement are independent of the cached dry performance.
        sound = p.model_copy(
            update={
                "audio": (directory / p.audio).resolve(),
                "part": "lead",
                "start_beat": 0,
                "gain_db": 0,
                "pan": 0,
            }
        )
        try:
            y = perform(sound)
        except (ValueError, RuntimeError, OSError) as exc:
            raise ValueError(f"Phrase {index + 1} ({p.audio}): {exc}") from exc
        if p.part not in parts:
            parts[p.part] = np.zeros((length, 2), dtype=np.float32)
        angle = (p.pan + 1) * np.pi / 4
        gains = 10 ** (p.gain_db / 20) * np.array([np.cos(angle), np.sin(angle)])
        start = round(p.start_beat * beat * sr)
        dest = parts[p.part][start : start + len(y)]
        dest += y[: len(dest), None] * gains
    return parts


def render_file(score_path: Path, out: Path, stems: Path | None = None) -> tuple[int, int, float]:
    """Write a mix and optional additive stems under one common peak ceiling.

    An ``.mp3`` target is encoded at a variable bitrate straight from memory. ``.flac`` and
    ``.wav`` keep 24-bit samples. The stems use the same format as the mix.
    """
    score = VoiceScore.model_validate_json(score_path.read_text(encoding="utf-8"))
    return write_score(score, score_path.parent, out, stems)


def write_score(
    score: VoiceScore, directory: Path, out: Path, stems: Path | None = None
) -> tuple[int, int, float]:
    """Render an in-memory score with the same output protection as a JSON score."""
    out_suffix = out.suffix.lower()
    if out_suffix not in {".mp3", ".flac", ".wav"}:
        raise ValueError("--out must be an .mp3, .flac or .wav path")
    if out_suffix == ".mp3" and score.sample_rate not in MP3_RATES:
        raise ValueError(f"MP3 has no {score.sample_rate} Hz rate. Use .flac or another sample_rate")
    paths = {p.part: stems / f"{p.part}{out_suffix}" for p in score.phrases} if stems else {}
    outputs = [out, *paths.values()]
    inputs = {(directory / p.audio).resolve() for p in score.phrases}
    names = [str(p.resolve()).casefold() for p in outputs]
    if len(set(names)) != len(names) or set(names) & {str(p).casefold() for p in inputs}:
        raise ValueError("Mix, stems and input takes must have distinct paths")
    parts = render_score(score, directory)
    mix = np.zeros_like(next(iter(parts.values())))
    for part in parts.values():
        mix += part
    peak = max(float(np.max(np.abs(x))) for x in [mix, *parts.values()])
    if not np.isfinite(peak) or not np.any(mix):
        raise ValueError("Invalid or silent output")
    gain = min(1.0, 0.89 / peak)
    for path in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
    sounds = [(out, mix, 0), *((path, parts[name], 2) for name, path in paths.items())]
    for path, sound, quality in sounds:
        if out_suffix == ".mp3":
            encode_preview_array(sound * gain, score.sample_rate, path, vbr_quality=quality)
        else:
            write_audio(path, sound * gain, sample_rate=score.sample_rate, subtype="PCM_24")
    return len(score.phrases), len(inputs), 20 * np.log10(gain)
