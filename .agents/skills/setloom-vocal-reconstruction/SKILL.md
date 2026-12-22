---
name: setloom-vocal-reconstruction
description: Reconstruct a recorded vocal performance as editable phrasing, articulation and sound. Use for singing, chants, vocoder, talkbox or spoken vocals with mismatched contour, diction, tone or phrasing. Excludes lyrics-only transcription.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Vocal Reconstruction

Transcribe sung notes, syllable timing, slides and breath gaps, then perform them from editable takes and controls. Source separators strip diffuse stereo reverb air into accompaniment stems, so calibrate vocal tone, level and spatial returns against the **original full mix** while using the vocal estimate only to locate local diction and pitch details.

- Map each dry take to its notes and verify pickup, stressed vowels and release before regenerating takes. If a clean take turns robotic or pinched on the score, check register shift, formant/window scaling and prosodic dynamics in [vocal-performance.md](references/vocal-performance.md#check-the-take-before-the-mix) before adding spatial effects.
- To sing new or transcribed words from MIDI, follow [Sing a full lead with the Voice Box](references/vocal-performance.md#3-sing-a-full-lead-with-the-voice-box).
- When lyrics or takes are unavailable, place a [wordless guide](references/electronic-vocals.md#decide-where-the-words-come-from) on its own mutable channel to verify melody against the band.
- Keep distinct vocal roles and spatial returns (dry lead, dub/electronic hooks, breath layer, early plate or micro-chamber, late cathedral/air halo, rhythmic delay) on independent editable lanes and buses.
- Match representation to acoustic behavior: notes for pitch targets, continuous curves for micro-inflection, scoops and vibrato, time-warped modulation for vowel/consonant pacing, and send buses for continuous room decay. Keep room decay smooth across rests without syllable-by-syllable pumping or mono-comb short parallel copies on the Mid channel.
- Before presenting any audition, run `setloom.formants.audit_vocal_performance` across every rendered phrase alongside pitch-labeled `setloom inspect` spectrograms and auditory checks (`setloom audition clip`), fixing all nine defect classes (sonorant freezes, overstretched or crushed vowels, intra-vowel chirps, voiced pitch staircases, syllable dropouts, affricate blasts, open-vowel pitch drift and phrase P-center timing lag).

References:

- [Vocal representation and sound](references/vocal-performance.md): register anchoring, coupled formant/window shifting, floor-only prosodic support, dual-timescale pitch curves, consonant splicing, Side-only micro-chamber and multiband RT60 space.
- [Electronic vocals](references/electronic-vocals.md): narrowband human dub throws vs synth vocoders, multi-tap delay gain stability, overlapping voice separation.
- [Reference reconstruction](../setloom-reference-reconstruction/SKILL.md): multi-track part ownership and causality checks.
- [Vocal words and phrasing](../../../docs/tooling.md#vocal-words-and-phrasing): speech-to-text and forced word alignment via `mlx-speech`.
