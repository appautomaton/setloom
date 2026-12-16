---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Transcribe a recording into playable multi-track MIDI/scores, patches and controls, and perform them to match the recording. The **original full mix** is the sole fidelity authority on every pass. Separated estimates locate parts and local timing, whereas upper harmonics (`>2 kHz`), timbre texture, pocket balance and spatial air must be calibrated against the full mix.

## 1. Lock the clock, separate cleanly, and start with a vertical slice

- **Long-span clock (`bpm` and `grid_origin_s`)**: fit tempo and beat-zero across 64–128+ bars (`setloom inspect --view rhythm` / `analyze_rhythm` `30–150 Hz` maxima from early and late sections) so sixteenth-note grids hold within `<5 ms` through the outro. Never trust a single bar or rounded integer BPM.
- **Start lean before expanding**: analyze the **full mix** alongside a clean 6-stem separation first. Run [`setloom separate --review`](../../../docs/tooling.md#review-separated-parts) (`53stem`) only when dense arrangements genuinely require isolating buried parts; when used, reconcile `triage.json` `overlaps`, rhythm grid and register so split heads are neither doubled nor turned into separator-bleed ghost tracks (always verify drum/hat hits exist as real transients in the full mix).
- **Vertical-slice-first gate**: before transcribing and rendering a full 5–7 minute arrangement, nail a **15–30 second representative slice (mandatory coverage of `0:00` opening)**—locking core voice-leading, instrument timbre, continuous modulation, stereo width and drop impact—then expand outward reusing the verified patches.
- **Clean-slate rebuild hygiene**: after a rejection, archive old scripts and never read rejected track code into the clean-slate rebuild context window; re-measure notes and sound design directly from the Reference audio.

## 2. Route transcription and sound design by acoustic behavior

| Musical behavior | Editable representation & primary tool |
| --- | --- |
| Drums, percussion & ghost hits | Distinct drum lanes via `transcribe --engine muscriptor --bpm <bpm> --grid-origin <t0>` + `analyze_rhythm` band envelopes |
| Melodic, bass, arp & chord voices | Distinct MIDI tracks via `transcribe --engine basic-pitch` (`--min-note-ms 55` or `predict_activations` when notes `<128 ms`) |
| Solo or acoustic piano | MIDI + sustain pedal via `transcribe --engine kong` (Python API retains pedal) |
| Layered oscillators / continuous filter sweeps | Single held/voiced MIDI part driving a layered patch + audio-measured 100 Hz control curves (`resynthesis.save_controls`, `sc_nrt.render_scsynth_events`) |
| Sidechain pumping, dub throws & modulated tails | Kick-driven bus compression, tempo-synced sends and real/modulated hall IRs |

- **Verify before scoring**: check 16th-step folded envelopes (`groove_grid`) before scoring fast arps (a flat `±1 dB` 16th profile means a sustained modulated pad, not 16th-note plucks); verify Basic Pitch `+12/+19 st` harmonic ghosts and resonant filter sweeps against `setloom inspect --view spectrogram --pitch-labels`; check sustained bass/pad harmonic rolloff (`12` vs `24 dB/oct`) and `1–6 kHz` spectral diffuseness (wide detuned supersaw + pitch-modulated hall vs sharp laser-line harmonics).
- **Role-driven lane count**: split parts by genuine independent musical behavior so every part can be soloed and edited cleanly—let the arrangement dictate lane count rather than forcing inflated track counts. Never splice recording samples, separated stems or spectral frames into the replay. Route vocals to [`setloom-vocal-reconstruction`](../setloom-vocal-reconstruction/SKILL.md).

## 3. Sub-second verification and zero-bloat iteration

1. **Sub-second audit + zoomed spectrograms (never macro-only)**: run [`micro_slice_audit`](../../../docs/tooling.md#compare-rhythmic-and-spectral-differences) (`0.5 s` buckets + `1–6 kHz` diffuseness) across the active span (always covering `0:00` and section seams), then visually inspect **2–4 second zoomed spectrograms** (`--hop-size 128 --pitch-labels`) and full-span diff plots on every flagged window alongside short stereo A/B clips (`setloom audition clip`). Use causal filtering or clean onset gating so zero-phase pre-ring never leaks before true attacks.
2. **Groove, harmonic coverage & full-mix balance**: verify drum/bass pocket with `groove_grid` / `compare_rhythm_grid`, missing partials with `spectral_gaps` / `spectral_residual_audit`, and Mid/Side tilt with `mid_side_balance` + `scale_window_lufs` against the original full mix. Check soloed stems and note-mutation causality so parameter automation supports real instruments rather than masking them.
3. **Single-directory incremental workspace**: work in one directory per song, hardlink unchanged previews, cache vocal phrases via `IncrementalVocalRenderer`, pipe RAM mixes straight to VBR previews (`encode_preview_array`), persist controls via `save_controls`, delete temporary scratch immediately, and deliver [`setloom-audition`](../setloom-audition/SKILL.md) opening paused on `Replay` (`default_edition="play"`).

Reference: [Detailed transcription procedure and failure modes](references/transcription-procedure.md).
