---
name: setloom-reference-reconstruction
description: Reconstruct a recording as editable notes, expressive controls and a new performance. Use for missing or ambiguous parts and mismatched pitch, rhythm, articulation or timbre, including instrument reinterpretation.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Recover a supported musical interpretation within the brief. The original MIDI,
preset and session architecture remain unknown unless supplied.

The primary agent owns source comparison, musical inference, sound design and
fidelity review. Do not delegate these judgments; inspect the underlying passages
directly.

- Use the original mix to judge musical identity, prominence and development
  across the commissioned form. Let musical contribution, not extraction
  strength, guide attention.
- Consolidate estimates into supported musical parts. Distinguish independent
  voices from shared content, instrument layers, modulation and returns; revise
  ownership when evidence changes.
- Choose notes, expressive controls and instruments together to realize each
  gesture, including bass and percussion. Correct notes can still sound wrong.
- Render and visually read original, relevant estimates and rebuilt phrases in
  time, frequency, rhythm and stereo (`setloom inspect`), alongside auditory
  review; neither modality substitutes for the other. Check omissions, duplicates
  and altered gestures in ensemble, including transitions and meaningful changes
  in repeats.
- Locate mismatches in source evidence, interpretation, instrument response or
  mix before choosing a correction. Revise failed explanations rather than
  accumulating compensating layers. Metrics do not establish fidelity.

Read only the detail needed:

- [Source evidence](../../../docs/reconstruction.md#representation-and-provenance):
  ambiguous parts, shared content and editable representation.
- [Mismatch diagnosis](../../../docs/reconstruction.md#choose-evidence-for-the-question):
  persistent pitch, groove, timbre or mix differences.
- [First audition](../../../docs/reconstruction.md#first-audition):
  when a baseline is useful for listening feedback.
- [Instrument reinterpretation](../../../docs/reconstruction.md#instrument-reinterpretation):
  preserve a gesture on a different instrument.
- [Sound, gesture and control](../setloom-expressive-arrangement/references/expressive-controls.md):
  perform recovered tone, movement and space.
- [Vocal reconstruction](../setloom-vocal-reconstruction/SKILL.md):
  recover singing or spoken vocal phrasing, articulation and tone.
- [Expressive arrangement](../setloom-expressive-arrangement/SKILL.md):
  when the brief includes new composition.
- [Tooling](../../../docs/tooling.md#visual-audio-inspection): `setloom inspect`
  views, analysis units, runtimes and decoder limits.

Keep musical decisions, editable performance and current listening state with
the track; use [Workflow](../../../docs/workflow.md) for retention or promotion.
