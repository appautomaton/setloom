# SPDX-License-Identifier: AGPL-3.0-only
"""Build local HTML auditions from prepared music and track-owned presentation."""

from .estimates import build_estimate_page
from .media import (
    compact_wav_to_flac,
    encode_aac_preview,
    encode_aac_previews_parallel,
    encode_listening_clip,
    encode_mp3_preview,
    encode_mp3_previews_parallel,
    encode_preview,
    encode_preview_array,
    encode_preview_arrays_parallel,
    encode_previews_parallel,
    matched_preview_gains,
    prune_estimate_audio,
    stale_memo_caches,
    sum_recordings,
    unused_previews,
)
from .page import AudioOption, Session, build_page
from .projections import (
    midi_lane_summary,
    midi_notes_projection,
    spectral_lane_summary,
    waveform_summary,
)
from .studio import (
    STUDIO_PRESETS,
    EditionSpec,
    GroupSpec,
    PassageSpec,
    PartSpec,
    build_studio_from_spec,
    build_studio_page,
    write_redirect_page,
)

__all__ = [
    "STUDIO_PRESETS",
    "AudioOption",
    "EditionSpec",
    "GroupSpec",
    "PartSpec",
    "PassageSpec",
    "Session",
    "build_estimate_page",
    "build_page",
    "build_studio_from_spec",
    "build_studio_page",
    "compact_wav_to_flac",
    "encode_aac_preview",
    "encode_aac_previews_parallel",
    "encode_listening_clip",
    "encode_mp3_preview",
    "encode_mp3_previews_parallel",
    "encode_preview",
    "encode_preview_array",
    "encode_preview_arrays_parallel",
    "encode_previews_parallel",
    "matched_preview_gains",
    "midi_lane_summary",
    "midi_notes_projection",
    "prune_estimate_audio",
    "spectral_lane_summary",
    "stale_memo_caches",
    "sum_recordings",
    "unused_previews",
    "waveform_summary",
    "write_redirect_page",
]
