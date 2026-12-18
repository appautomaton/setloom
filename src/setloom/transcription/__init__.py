# SPDX-License-Identifier: AGPL-3.0-only
"""Audio-to-MIDI transcription utilities owned by Setloom."""

from setloom.transcription.basic_pitch import (
    BasicPitchActivations,
    BasicPitchModel,
    TranscribedNote,
    TranscriptionRequest,
    TranscriptionResult,
    predict_activations,
    transcribe_audio,
    transcribe_audio_to_midi,
    write_note_events_json,
    write_transcription_midi,
)

__all__ = [
    "BasicPitchActivations",
    "BasicPitchModel",
    "MLXBasicPitchModel",
    "MLXMuScriptorModel",
    "MuScriptorNote",
    "TranscribedNote",
    "TranscriptionRequest",
    "TranscriptionResult",
    "predict_activations",
    "transcribe_audio",
    "transcribe_audio_to_midi",
    "transcribe_muscriptor",
    "write_muscriptor_events_json",
    "write_muscriptor_midi",
    "write_note_events_json",
    "write_transcription_midi",
]

_MUSCRIPTOR_EXPORTS = {
    "MLXMuScriptorModel",
    "MuScriptorNote",
    "transcribe_muscriptor",
    "write_muscriptor_events_json",
    "write_muscriptor_midi",
}


def __getattr__(name: str):
    if name == "MLXBasicPitchModel":
        from setloom.transcription.basic_pitch_mlx import MLXBasicPitchModel

        return MLXBasicPitchModel
    if name in _MUSCRIPTOR_EXPORTS:
        from setloom.transcription import muscriptor_mlx

        return getattr(muscriptor_mlx, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
