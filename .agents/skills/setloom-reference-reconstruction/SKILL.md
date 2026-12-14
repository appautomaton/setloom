---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Work out what each part plays and how the parts fit together. Write a score
that a musician or instrument can play. When the brief calls for a replay,
perform that score and aim for a close match to the recording.

The primary agent handles source comparison, musical inference, sound design
and fidelity review directly. Do not delegate these judgments.

The original recording is the sole reference for fidelity on every pass.
Use separated estimates to locate a sound and earlier renders to trace a
change. Decide whether the performance works by returning to the original mix.

## Transcribe the parts

- Start with the mix. Map the pulse, sections and entrances. Compare repeats
  to find where a quiet part comes through clearly. Name the musical question
  before choosing a tool. For instance, does the bass attack again or does
  the kick briefly duck one sustained note?
- Reuse matching work in `tmp/<track>/`. When another part masks a line or you
  need a full-arrangement pass, run
  [`setloom separate`](../../../docs/tooling.md#review-separated-parts) with
  `--review` on the default `53stem` MP3 preset. One GPU pass produces triaged
  stems, pairwise overlap data and six-second checks of every excluded head.
  Use `--stems` only for targeted re-extraction (such as `--format wav` on one
  head), and keep `6stem` for a coarse bus check rather than sole evidence on
  layered mixes. Check disputed omissions at their strongest window, because a
  two-second fill can change a whole transition.
- Treat 53-stem names as acoustic buckets rather than proven instruments. A
  synthesizer or processed lead often splits across unrelated heads such as
  `synth`, `keys`, `clarinet`, `wind`, `brass` or `strings`. Build an offline
  index with `setloom audition estimates` to inspect full tracks, short checks
  and `overlaps`, then follow each active candidate from its entrance to its
  last distinct gesture. Judge whether two active heads represent separate
  voices by their rhythm grid, pitch motion, register and harmonic function,
  and envelope or stereo role before grouping them. Leave uncertain assignments
  visible alongside the [individual solos](../setloom-audition/SKILL.md).
- Use Basic Pitch (`setloom transcribe`) for pitched candidates. Check
  attacks, octaves, voicings and held notes against the mix. A line can
  appear in several estimates. For drums, compare attacks with the bass
  and beat. Try MuScriptor when you need help distinguishing the hits.
  Check [decoder limits](../../../docs/tooling.md#separation-and-transcription)
  before concluding a note is missing.
- Write each line with its pitches or drum hits, timing, rests, durations,
  dynamics and articulation. Keep expressive detail such as slides and
  swing. Mark uncertain passages so the next edit can address them.

## Play and check the score

- Drive instruments with the score. Keep distinct melodic, harmonic, rhythmic,
  percussive, vocal and spatial-return roles on separate editable tracks and
  buses so each layer can be auditioned, revised and balanced independently
  instead of collapsing a multi-layered recording into three or four generic
  synth or vocal tracks. Use the recording to infer how to play each phrase.
  Never fill a missing part with samples from the recording, a separated stem
  or a frame-by-frame reconstruction of its sound.
- Audition [instruments](../setloom-expressive-arrangement/references/expressive-controls.md#choose-an-instrument)
  on the same phrase at comparable loudness. If a line's source is unclear,
  [edit a note or hit](../../../docs/reconstruction.md#representation-and-provenance)
  and check what follows the edit.
- For vocals, [score the melody](../setloom-vocal-reconstruction/SKILL.md)
  and use existing takes when available. A wordless synth can carry the line
  while the words are uncertain. Check the accompaniment with the voice muted.

## Compare the performances

- Play the original first, then the replay at matched loudness over the same
  time span. Include the pickup, the release and what follows it. Check the
  full arrangement for omissions beyond the passages the listener flagged.
- Always render and visually read aligned [`setloom inspect` plots](../../../docs/tooling.md#visual-audio-inspection)
  of the original, relevant estimates and replay. Use waveform and rhythm
  for attacks, spectrogram and spectrum for moving lines and partials, and
  stereo views for width and overlapping parts.
- Listen whenever audio input is available. Judge tone, phrasing, groove
  and balance in context. If a match looks convincing but sounds wrong,
  isolate the passage and test what changed. State any limits on listening.
- If the pulse feels wrong, [compare subdivisions](../../../docs/tooling.md#compare-rhythmic-patterns).
  Check the repeated accent pattern across bars, then locate individual
  attacks and tails. A single fill can disappear in the average. Listen for
  quiet percussion and room sound in the gaps when the bass or drums stop.
- Check in both directions. What in the recording supports each part you
  wrote? What can you hear or see in the recording that the score still
  [leaves out](../../../docs/reconstruction.md#when-a-layer-seems-to-be-missing)?
  Test the explanation, revise the performance and compare again. Check a
  return or transition where the same choice could behave differently.
- [Revise the affected parts](../../../docs/tooling.md#working-files-for-transcription)
  and check them in context. Keep the full requested scope for delivery.

Keep raw audio local. For auditory review in chat, use one
[short compressed clip](../../../docs/tooling.md#short-listening-clips) at a time.
Audio limits can accumulate across tool results. Never batch audio into context.

Read only the detail needed:

- [Mismatch diagnosis](../../../docs/reconstruction.md#choose-evidence-for-the-question):
  persistent pitch, groove, timbre or mix differences.
- [First audition](../../../docs/reconstruction.md#first-audition):
  what to check before presenting the original and the current replay.
- [Instrument reinterpretation](../../../docs/reconstruction.md#instrument-reinterpretation):
  preserve a gesture on a different instrument.
- [Expressive arrangement](../setloom-expressive-arrangement/SKILL.md):
  when the brief includes new composition.

Keep the editable performance with the track. Follow [Workflow](../../../docs/workflow.md)
for auditions, feedback and retention.
