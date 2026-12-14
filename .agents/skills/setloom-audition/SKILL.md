---
name: setloom-audition
description: Design, build, or revise directly openable local HTML auditions and listening rooms. Use for A/B version comparisons, stem contribution solos, passage loops, MIDI inspection, song-specific design tokens, and Pages staging.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Audition Rooms

Deliver a self-contained `index.html` at the song's root that opens directly via
`file://` with no local server, npm project, or network dependency. Playback starts
only on user action; building or styling a page never resets a listening verdict.

- For in-context listening, export one [short compressed clip](../../../docs/tooling.md#short-listening-clips)
  with `setloom audition clip`. Keep raw audio and longer A/B material local.
- Ground the layout in the actual listening question: matched-loudness A/B comparison,
  contribution-level stem solos, vocal/instrument passage trials, or MIDI inspection.
  Choose loudness policy explicitly (`matched_preview_gains` vs delivery master).
- For reconstruction, offer exactly two full mixes. Open paused on **Reference**
  (the original recording) and switch in place to **Replay** (the current
  [performance of the score](../../../docs/reconstruction.md#representation-and-provenance)).
  Keep previous renders and diagnostic trials off the page. Match loudness,
  align the playheads and verify that the MIDI drives the replay. Label
  separated estimates as reference material where the listener selects them.
- Let listeners solo each independent performance part and hear its returns.
  Keep any group mixes alongside those solos. For separation review, link a
  [source index](../../../docs/tooling.md#review-separated-parts) built with
  `setloom audition estimates` or `build_estimate_page` so listeners can
  inspect full tracks, brief checks, shared passages and unresolved assignments.
- Express each song's character through CSS design tokens (`--audition-paper`,
  `--audition-surface`, `--audition-ink`, `--audition-accent`, and 3-band spectral
  tokens `--audition-spec-low/mid/high`) rather than duplicating transport, stem
  console, or piano-roll JavaScript.
- Keep stem lists uncluttered: render each part as a single-line studio strip paired
  with a synchronized spectral timeline (`spectral_lane_summary` for stem audio or
  `midi_lane_summary` for MIDI-only parts) that shows frequency register, entrances,
  and live playback progress. Surface prose part descriptions on hover/solo in one
  contextual line rather than stacking multi-line cards.
- Start with the declarative studio compiler (`build_studio_page` / `setloom audition build`
  with `EditionSpec`, `PartSpec`, `PassageSpec`, and song tokens), or low-level
  `build_page` when custom `presentation` keys are needed. Introduce a custom
  `audition/index.html.in` template only when the musical brief calls for a bespoke
  spatial or visual form, still reusing `SetloomAudition` primitives (`Transport`,
  `EditionMatrix`, `mountStemConsole`, `mountWaveform`, `mountPianoRoll`,
  `bindDownloads`, `bindKeyboard`).
- Expose true option availability across editions. Disable missing counterparts with
  a clear explanation; never silently substitute a full mix or unrelated file.
- Project waveforms (`waveform_summary`) and compact MIDI tuples
  (`midi_notes_projection`) at build time. Keep each song's adapter reproducible at
  `<song>/audition/build_page.py` or `<song>/audition/studio.json`, and verify with
  `setloom audition verify <song>`. For reconstruction, add
  [`--reconstruction`](../../../docs/audition.md#entry-and-authoring-files)
  with the intended reference and replay preview paths relative to the page.
- Check edition buttons during muted playback as well as when paused. Verify
  that switching preserves the playhead and the selected solo, including after
  seeking to a later section.

Read only what the current task needs:

- [Studio schema, design tokens and custom widgets](references/studio-kit-and-tokens.md):
  declarative `presentation` fields, token palettes, and composable JS primitives.
- [Transport contract, time offsets and Pages staging](../../../docs/audition.md):
  media invariants, compatibility redirects, verification, and `publish_audition_pages.py`.
- [Working stages and listening verdicts](../../../docs/workflow.md#listening-and-continuity):
  retaining scoped feedback and artifact identity across revisions.
