---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Recover what each part plays and perform it from editable score, patches and controls. Treat the original full mix as the sole fidelity reference on every pass. Separated estimates locate candidates and isolate local timing, while timbre, balance, groove and space are judged in the full mix.

## 1. Map and separate once

- Establish pulse, tempo, `grid_origin_s`, form and exposed repeats on the full mix before running models.
- Reuse compatible stems in `tmp/<track>/`. When separation is needed, run one [`setloom separate --review`](../../../docs/tooling.md#review-separated-parts) GPU pass (`53stem` MP3 default) and build an offline index with `setloom audition estimates`. Use `--stems` with `--format flac` or `--format wav` only when a single head needs lossless phase or weak-partial inspection.
- Treat 53-stem heads as acoustic buckets. One synthesizer or vocal hook often splits across `synth`, `keys`, `wind`, `brass`, `strings` or `back-vocal`. Check `overlaps`, attack alignment, pitch co-movement, register, harmonic function and stereo placement before grouping heads into one voice or splitting them into separate players. Inspect excluded heads at `strongest_window_s` so short transition fills are never missed.

## 2. Score and represent the parts

Choose an editable representation from how the sound behaves across the phrase:

| Source behavior | Editable representation |
| --- | --- |
| Independently moving melody, counter-line, harmony or drum role | Distinct MIDI/score track and voice |
| Detuned oscillators, sub-octaves or harmonics moving as one gesture | Layered patch sharing one performance |
| Filter sweeps, bends, pulse dynamics or continuous timbre motion | Continuous controls, envelopes or modulation |
| Sidechain ducking, rhythmic echoes and spatial tails | Bus dynamics, delay and reverb returns |

- Run `setloom transcribe` (`basic-pitch` for pitched lines and bends, `muscriptor` with `--grid-origin` for drums and multi-instrument hits). Verify octaves, fast sixteenths below Basic Pitch's `127.7 ms` default floor, and held durations against the full mix.
- Distinguish fresh attacks from bus ducking. When a sustained bass or pad dips on every kick and rings smoothly when the kick drops out, score one held note and drive sidechain compression from the rebuilt kick. Score separate attacks only when the pitch or excitation re-strikes.
- Keep melodic, harmonic, bass, percussive, vocal and spatial-return roles on separate editable lanes and buses so every layer can be soloed, revised and balanced independently. Never splice recording samples, separated stems or frame-by-frame spectral copies into the performance.
- When translating a part onto a new instrument, adapt touch, density, sustain, pedal and articulation so the target instrument realizes the musical gesture.

## 3. Verify causality, compare and iterate cleanly

- **Causality check**: when ownership is uncertain, move or mute a note in a scratch render and confirm the attack, pitched body and effect sends follow the edit.
- **Time-frequency and groove comparison**: compare the original full mix and the replay at matched loudness across complete phrases (including pickup and release tail). Visually read aligned [`setloom inspect`](../../../docs/tooling.md#visual-audio-inspection) views (`spectrogram --pitch-labels`, `rhythm`, `spectrum`, `stereo`) alongside auditory checks (`setloom audition clip`). Use [`groove_grid`, `mid_side_balance`, `compare_rhythm_grid`, `spectral_gaps` and `spectral_residual_audit`](../../../docs/tooling.md#compare-rhythmic-and-spectral-differences) to pinpoint off-beat pocket errors, missing fills, stereo width gaps and frequency holes.
- **Low-write-amplification iteration**: rebuild only the changed phrase or section and its dependent buses during inner loops. Pipe in-memory audio straight to VBR previews (`encode_preview_array`), persist resynthesis trajectories with `resynthesis.save_controls`, remove transient float32 `.caf`/`.wav` scratch stems immediately after mixdown, and clean superseded separation audio with `prune_estimate_audio`.
- Deliver the full requested scope through [`setloom-audition`](../setloom-audition/SKILL.md) with `Replay` selected by default alongside `Reference`. For vocals, follow [`setloom-vocal-reconstruction`](../setloom-vocal-reconstruction/SKILL.md).
