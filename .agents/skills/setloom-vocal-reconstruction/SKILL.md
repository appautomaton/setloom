---
name: setloom-vocal-reconstruction
description: Reconstruct a recorded vocal performance as editable phrasing, articulation and sound. Use for singing, chants, vocoder, talkbox or spoken vocals with mismatched contour, diction, tone or phrasing. Excludes lyrics-only transcription.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Vocal Reconstruction

Transcribe the sung notes, syllable rhythm, slides and breath gaps. Check
which parts have words and usable dry takes before choosing a voice.
Judge each revision against the original full mix. Source separators strip
diffuse stereo reverb air into accompaniment stems, so calibrate vocal tone,
dynamics and spatial returns to the full mix while using the isolated vocal
estimate only to locate local differences.

- With recorded or generated takes, map each line to its notes. Check the
  pickup, stressed vowels and release before regenerating any speech.
  If a good take loses its character on the score, [compare the source
  register and the tuned lead](references/vocal-performance.md#check-the-take-before-the-mix)
  before adding effects.
- When the words or takes are missing, use a [wordless guide](references/electronic-vocals.md#decide-where-the-words-come-from)
  to hear how the melody fits the band. Give it its own channel so you can
  mute it or replace it when the takes are ready.
- Keep any study that reconstructs the original singer from spectral data
  separate from the performance of the score.

The primary agent owns source interpretation, vocal design and fidelity review.
Do not delegate these judgments. Render and visually read `setloom inspect`
views (pitch-labeled spectrograms, rhythm, spectrum and stereo) alongside
available auditory perception; viewing plots or playback does not establish
hearing, and coarse auditory perception cannot substitute for visual
time-frequency inspection.

- Interpret phrase continuity, pitch motion, syllable articulation and breath
  together. A detector fragment, harmonic or released tail need not be a new
  note or another singer.
- Separate independently moving vocal lines when supported. Keep distinct vocal
  roles and spatial returns (dry lead, processed hooks, breath layers, early
  plate or hall, late ambient halo, rhythmic delay) on independent editable
  lanes rather than collapsing them into one dry-and-wet vocal track. Reconcile
  overlapping estimates and effects before adding voices, and use the original
  mix to judge prominence and space.
- Match representation to behavior: notes for discrete pitch events, continuous
  controls for inflection and tone, articulation for words, effects for returns.
  MIDI alone does not describe a complete vocal performance.
- Choose the renderer for the gesture. When pitch is supported but the voice
  still fails, investigate excitation, resonance, articulation and routing before
  adding notes or compensating layers.
- For a steady room, [check the return through a pause](references/vocal-performance.md#check-the-room).
  Keep its decay continuous. Do not pump it syllable by syllable or fake
  width with short parallel copies of the lead.
- Before presenting an audition, run
  `setloom.formants.audit_vocal_performance` across every rendered phrase
  alongside `setloom inspect` spectrograms so sonorant freezes, overstretched
  or crushed vowels, intra-vowel pitch chirps, voiced pitch staircases,
  syllable dropouts, affricate blasts and open-vowel pitch errors are fixed
  first.
- Judge phrase identity and timing in ensemble, using solos to locate differences.
  Vowel resemblance does not establish intelligible lyrics or the singer's exact
  timbre, and spectral agreement does not establish listening success.

Read only what the question needs:

- [Vocal representation and sound](references/vocal-performance.md): phrase
  inference, renderer choices and vocal mismatch diagnosis.
- [Electronic vocals](references/electronic-vocals.md) covers separating
  overlapping parts, rebuilding a processed voice and testing which controls
  still depend on the original performance.
- [Shared source evidence](../../../docs/reconstruction.md#representation-and-provenance):
  ambiguous ownership and reconstruction provenance.
- [Words and language](../../../docs/tooling.md#vocal-words-and-phrasing):
  when lyrics or syllable timing require speech recognition.

Keep interpretation, controls and renderer settings with the track. Distinguish
reference playback or retained audio from a newly generated performance.
