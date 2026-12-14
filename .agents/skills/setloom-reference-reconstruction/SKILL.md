---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Transcribe a recording into playable multi-track MIDI/scores, patches and controls, and perform them to match the recording. The **original full mix** is the sole fidelity authority on every pass. Separated estimates locate parts and local timing, whereas upper harmonics (`>2 kHz`), pocket balance and spatial air must be calibrated against the full mix.

## 1. Lock the long-span clock and separate once

- **Long-span clock (`bpm` and `grid_origin_s`)**: fit tempo and beat-zero by regressing kick or downbeat attacks across 100+ bars (`setloom inspect --view rhythm` / `analyze_rhythm` `30-150 Hz` maxima from early and late sections) so sixteenth-note grids hold within `<5 ms` through the outro. Never trust a single bar or a rounded integer BPM estimate without late-bar verification.
- **Single-pass 53-stem triage**: reuse compatible stems in `tmp/<track>/`. Otherwise run one [`setloom separate --review`](../../../docs/tooling.md#review-separated-parts) GPU pass (`53stem` VBR MP3) and build `setloom audition estimates`. Rescue short fills via `strongest_window_s` / `excerpts`, and use `--stems <head> --format flac` only when lossless phase or faint partials are required.
- **De-bucket 53-stem heads into musical voices**: treat separator heads as acoustic buckets. One synthesizer lead or pad routinely splits across `synth`, `keys`, `strings`, `wind` and `brass`, while `drums` overlaps `kick`, `snare` and `hh`. Reconcile `triage.json` `overlaps`, rhythm grid, pitch co-movement, register and stereo role into explicit part routes before transcribing so voices are neither doubled nor dropped.

## 2. Route transcription engines by part behavior

| Musical behavior | Editable representation & primary tool |
| --- | --- |
| Drums, percussion & ghost hits | Distinct drum lanes via `transcribe --engine muscriptor --bpm <bpm> --grid-origin <t0>` + `analyze_rhythm` band envelopes |
| Melodic, bass, arp & chord voices | Distinct MIDI tracks via `transcribe --engine basic-pitch` (`--min-note-ms 55` or `predict_activations` when notes `<128 ms`) |
| Solo or acoustic piano | MIDI + sustain pedal via `transcribe --engine kong` (Python API retains pedal) |
| Layered oscillators / sub-octaves moving as one | Single MIDI performance driving a layered patch |
| Filter sweeps, pitch bends & pulse dynamics | Continuous controls, envelopes or modulation curves |
| Sidechain pumping, dub throws & room tails | Kick-driven bus compression, delay throws and reverb send buses |

- **Catch decoder traps**: Basic Pitch's `127.7 ms` default minimum note drops fast 16th-note arps/ostinatos above `~118 BPM`, and strong 2nd/3rd harmonics trigger `+12 st` / `+19 st` ghost notes. Verify fast figures and octave placement against `setloom inspect --view spectrogram --pitch-labels`.
- **Sidechain vs retrigger**: when a bass or pad dips on every kick and sustains smoothly when the kick drops out, score one held note and sidechain-duck the bus from the rebuilt kick rather than writing fake eighth-note re-attacks.
- **Multi-track studio architecture**: keep independent melodic, harmonic, bass, drum, vocal and spatial-return roles on separate editable lanes and buses (`20-40` lanes on layered productions) so every part can be soloed, revised and balanced. Never splice recording samples, separated stems or spectral frames into the replay. Route vocals to [`setloom-vocal-reconstruction`](../setloom-vocal-reconstruction/SKILL.md).

## 3. Phased verification and zero-bloat iteration

1. **Groove & low-end pocket**: lock kick, sub, mid-bass and percussion subdivisions first using [`groove_grid` and `compare_rhythm_grid`](../../../docs/tooling.md#compare-rhythmic-and-spectral-differences) alongside `setloom inspect --view rhythm`.
2. **Harmonic coverage & causality**: check [`spectral_gaps` and `spectral_residual_audit`](../../../docs/tooling.md#compare-rhythmic-and-spectral-differences) for missing inner voices or fills. When a sound's source is ambiguous, mutate or mute a note in scratch and verify the attack, body and sends follow.
3. **Full-mix HF & Mid/Side calibration**: separators strip `>2 kHz` harmonics and diffuse stereo tails from isolated stems. Balance each stem's active pocket with `scale_window_lufs` over dense ensemble bars and verify tonal tilt, Mid crest factor and Side air against the original full mix with `mid_side_balance` + auditory clips (`setloom audition clip`).
4. **Single-directory incremental workspace**: work in one studio directory per song, hardlinking unchanged backing previews, caching vocal phrases via `setloom.vocal_tuning.IncrementalVocalRenderer`, piping RAM mixes straight to VBR previews (`encode_preview_array`), persisting resynthesis envelopes via `resynthesis.save_controls`, deleting any temporary float32 `.caf`/`.wav` scratch immediately, and delivering [`setloom-audition`](../setloom-audition/SKILL.md) opening on `Replay` (`default_edition="play"`).

Reference: [Detailed transcription procedure and failure modes](references/transcription-procedure.md).
