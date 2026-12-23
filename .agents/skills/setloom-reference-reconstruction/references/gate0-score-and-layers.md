<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Transcription

## Locate the performance

Find the pulse, then the downbeats. The pulse can survive a meter change. Use seconds where the inspection tool’s 4/4 bar count would mislead.

Fit the grid to repeated attacks, allowing for pickups and skipped beats. If the offset stays constant, check the grid origin. If it grows, check the tempo. Fit separate sections around edits or tempo changes.

[Check other bars](../../../../docs/tooling.md#rhythm-evidence) before moving notes. The waveform can start well before the envelope peaks. Preserve consistent pushes and delays against the beat.

## Identify sources

Map the sections and changes in loudness and space. Use [separation](../../../../docs/tooling.md#separation-and-transcription) to find exposed phrases. For local repairs, reuse aligned estimates.

Compare the original with the combined estimates at the same gain. Account for export trim and avoid counting a parent stem and its children twice. Check discarded excerpts for brief attacks and fading tails. A gap in the sum can come from separation itself.

When two sounds keep starting together, follow them through a fill or a change of dynamics. If one plays a different rhythm, trace it separately. If a click and a ring change together, try one instrument with several resonances. Timing alone can’t settle this. Two players can double a line.

Give independent performances editable, soloable lanes. Keep returns separate from their triggers. Record each voice’s range, articulation, movement, entrances and exits in the track source. Mark uncertain assignments there.

## Resolve notes and controls

Keep raw MIDI and events in the track’s `raw/` directory. Compare MuScriptor’s note candidates with Basic Pitch contours and the recording. If fast notes disappear, check the [decoder’s minimum duration](../../../../docs/tooling.md#separation-and-transcription). Decode just the passage from MP3 or memory.

Both decoders fold stereo to mono. If a line fades in mono, inspect left, right and Side. You can pass the clearest channel to the decoder as a one-dimensional array. Confirm the notes against the original before adding a part.

Use [pitch labels](../../../../docs/tooling.md#visual-audio-inspection) in a narrow range. Follow glides and register changes over a longer phrase.

- **Chord or overtone.** Follow the upper pitch through a chord change. Does it move or release independently, or track a multiple of the lower frequency?
- **Repeat or echo.** Compare pitch contour, attack, spacing, position and decay. Mute the return. If the original has a fresh attack that the delay cannot reproduce, score the stroke separately.
- **Held tone or retrigger.** A dip under the kick can come from ducking. Zoom in on several repeats and look for a fresh attack or filter reset as the bass returns. If you hear a new note, check whether the previous note-off cuts it short in the replay.
- **Missing event.** Inspect the gaps between decoded notes for pickups, fills and control changes. Preserve the rests too.
