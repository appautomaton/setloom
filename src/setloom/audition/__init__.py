# SPDX-License-Identifier: AGPL-3.0-only
"""Build local HTML auditions from prepared music and track-owned presentation."""

from .media import (
    compact_wav_to_flac,
    encode_aac_preview,
    matched_preview_gains,
    prune_estimate_audio,
)
from .page import AudioOption, Session, build_page
from .projections import (
    midi_lane_summary,
    midi_notes_projection,
    spectral_lane_summary,
    waveform_summary,
)

__all__ = [
    "AudioOption",
    "Session",
    "build_page",
    "compact_wav_to_flac",
    "encode_aac_preview",
    "matched_preview_gains",
    "midi_lane_summary",
    "midi_notes_projection",
    "prune_estimate_audio",
    "spectral_lane_summary",
    "waveform_summary",
]
