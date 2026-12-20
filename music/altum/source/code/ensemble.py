# SPDX-License-Identifier: AGPL-3.0-only
"""Reassemble the playable session from the current individual MIDI parts."""

import mido
from session import BPM, SCORE_DIR, TOTAL_BARS, track_files


def assemble():
    ticks = 960
    extent = TOTAL_BARS * 4 * ticks
    ensemble = mido.MidiFile(type=1, ticks_per_beat=ticks)
    ensemble.tracks.append(
        mido.MidiTrack(
            [
                mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(BPM)),
                mido.MetaMessage("time_signature", numerator=4, denominator=4),
                mido.MetaMessage("key_signature", key="Gm"),
                mido.MetaMessage("end_of_track", time=extent),
            ]
        )
    )
    for i, path in track_files().items():
        source = mido.MidiFile(path)
        dest = mido.MidiTrack()
        time = last = 0
        for msg in mido.merge_tracks(source.tracks):
            time += msg.time
            if msg.type in ("time_signature", "set_tempo", "key_signature", "end_of_track"):
                continue
            at = round(time * ticks / source.ticks_per_beat)
            if at > extent:
                raise ValueError(f"{path.name} runs past bar {TOTAL_BARS}")
            dest.append(msg.copy(time=at - last))
            last = at
        dest.append(mido.MetaMessage("end_of_track", time=extent - last))
        ensemble.tracks.append(dest)
    ensemble.save(SCORE_DIR / "ensemble.mid")


if __name__ == "__main__":
    assemble()
