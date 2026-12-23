---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into editable parts, perform the score, or diagnose differences between a reference and its replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom reference reconstruction

For a revision, find the passage in the take the user heard. Trace the difference in both directions and check where the phrase returns. Preserve what still works.

Judge timing, balance and space against the original mix. Stems and decoded notes are estimates. The replay must run from editable MIDI, instruments and controls without reading the reference or its analysis.

Check [stereo placement](references/placement.md) as you shape each core sound. Match the position, width and depth of its attack and tail, then check what changes when the arrangement fills out.

## Read only what the task needs

- [Transcription](references/gate0-score-and-layers.md) for timing, missing notes and deciding which sounds belong together.
- [Performance](references/gate1-instruments-and-audit.md) for voicing, articulation, instrument design and checking the exported replay.
- [Vocal reconstruction](../setloom-vocal-reconstruction/SKILL.md) for sung parts.
- [The Booth](../setloom-booth/SKILL.md) for comparing the replay with its reference. While transcribing, write down which stem each part came from, because the Booth compares them by that.
- [DAW control](../../../docs/daw-control.md) when working in a workstation session.
