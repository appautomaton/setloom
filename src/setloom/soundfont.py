# SPDX-License-Identifier: AGPL-3.0-only
"""Play MIDI through a SoundFont with FluidSynth. The score and the audio both stay in memory.

This calls the FluidSynth library directly. Its command-line program can only write a file, and it
reports success with no audio when a sandbox stops it from opening ``/dev/stdout``.
"""

from __future__ import annotations

import ctypes
import ctypes.util
import functools
import io
from pathlib import Path

import mido
import numpy as np

_OK, _PLAYING = 0, 1
_WARNING = 2
# The command-line renderer advances by this many frames, and a recording ends on such a step.
_STEP = 64
_BLOCK = 1024 * _STEP

_HANDLE, _INT, _TEXT = ctypes.c_void_p, ctypes.c_int, ctypes.c_char_p
_FUNCTIONS = {
    "new_fluid_settings": (_HANDLE, []),
    "fluid_settings_setnum": (_INT, [_HANDLE, _TEXT, ctypes.c_double]),
    "fluid_settings_setint": (_INT, [_HANDLE, _TEXT, _INT]),
    "fluid_settings_setstr": (_INT, [_HANDLE, _TEXT, _TEXT]),
    "new_fluid_synth": (_HANDLE, [_HANDLE]),
    "fluid_synth_sfload": (_INT, [_HANDLE, _TEXT, _INT]),
    "fluid_synth_write_float": (_INT, [_HANDLE, _INT, *[_HANDLE, _INT, _INT] * 2]),
    "new_fluid_player": (_HANDLE, [_HANDLE]),
    "fluid_player_add_mem": (_INT, [_HANDLE, _TEXT, ctypes.c_size_t]),
    "fluid_player_play": (_INT, [_HANDLE]),
    "fluid_player_get_status": (_INT, [_HANDLE]),
    "fluid_set_log_function": (_HANDLE, [_INT, _HANDLE, _HANDLE]),
    "delete_fluid_player": (None, [_HANDLE]),
    "delete_fluid_synth": (None, [_HANDLE]),
    "delete_fluid_settings": (None, [_HANDLE]),
}


@functools.cache
def _library() -> ctypes.CDLL:
    places = (
        ctypes.util.find_library("fluidsynth"),
        "/opt/homebrew/lib/libfluidsynth.dylib",
        "/usr/local/lib/libfluidsynth.dylib",
    )
    for place in filter(None, places):
        try:
            lib = ctypes.CDLL(place)
        except OSError:
            continue
        for name, (result, arguments) in _FUNCTIONS.items():
            function = getattr(lib, name)
            function.restype, function.argtypes = result, arguments
        # Most SoundFonts have no drum kit, and FluidSynth warns about it on every render.
        lib.fluid_set_log_function(_WARNING, None, None)
        return lib
    raise FileNotFoundError("The FluidSynth library is not installed (brew install fluid-synth)")


def render_soundfont(
    midi: mido.MidiFile,
    soundfont: str | Path,
    *,
    sample_rate: int = 44_100,
    gain: float = 0.2,
    reverb: bool = False,
    chorus: bool = False,
) -> np.ndarray:
    """Return the performance as float32 ``(frames, 2)``, from tick zero to the end of its tail.

    ``gain`` is FluidSynth's own master gain, from 0 to 10. The samples equal those of
    ``fluidsynth -ni -g GAIN -R no -C no -O float -r RATE -F out.wav``, with ``-R`` and ``-C``
    following ``reverb`` and ``chorus``. Nothing is written to disk.
    """
    font = str(Path(soundfont).resolve(strict=True)).encode()
    score = io.BytesIO()
    midi.save(file=score)
    data = score.getvalue()
    lib = _library()

    def made(handle: int | None, what: str) -> int:
        if not handle:
            raise RuntimeError(f"FluidSynth could not create its {what}")
        return handle

    def done(code: int, what: str) -> None:
        if code != _OK:
            raise ValueError(f"FluidSynth refused {what}")

    settings = synth = player = None
    try:
        settings = made(lib.new_fluid_settings(), "settings")
        done(lib.fluid_settings_setnum(settings, b"synth.gain", gain), f"gain {gain}")
        done(
            lib.fluid_settings_setnum(settings, b"synth.sample-rate", sample_rate),
            f"sample rate {sample_rate}",
        )
        done(lib.fluid_settings_setint(settings, b"synth.reverb.active", int(reverb)), "reverb")
        done(lib.fluid_settings_setint(settings, b"synth.chorus.active", int(chorus)), "chorus")
        # Follow the rendered samples. The default clock follows the time of day.
        done(lib.fluid_settings_setstr(settings, b"player.timing-source", b"sample"), "its clock")
        synth = made(lib.new_fluid_synth(settings), "synthesizer")
        if lib.fluid_synth_sfload(synth, font, 1) < 0:
            raise ValueError(f"FluidSynth could not read the SoundFont {soundfont}")
        player = made(lib.new_fluid_player(synth), "player")
        done(lib.fluid_player_add_mem(player, data, len(data)), "the MIDI data")
        done(lib.fluid_player_play(player), "to start")

        blocks = []
        while lib.fluid_player_get_status(player) == _PLAYING:
            block = np.zeros((_BLOCK, 2), dtype=np.float32)
            out, frames = block.ctypes.data, 0
            while frames < _BLOCK and lib.fluid_player_get_status(player) == _PLAYING:
                left = 2 * frames
                done(
                    lib.fluid_synth_write_float(synth, _STEP, out, left, 2, out, left + 1, 2),
                    "to render",
                )
                frames += _STEP
            blocks.append(block[:frames])
    finally:
        # The player holds the synthesizer, which holds the settings.
        if player:
            lib.delete_fluid_player(player)
        if synth:
            lib.delete_fluid_synth(synth)
        if settings:
            lib.delete_fluid_settings(settings)
    return np.concatenate(blocks) if blocks else np.zeros((0, 2), dtype=np.float32)
