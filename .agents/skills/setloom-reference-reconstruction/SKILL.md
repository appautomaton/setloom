---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Transcribe a recording into playable multi-track MIDI, expressive controls, and instrument performances that stand up against the original recording. The **original full mix** is the sole fidelity authority for final balance, transients, high frequencies, and stereo space, while separated estimates isolate buried notes and dry core oscillator character when voices overlap. Automation gathers evidence and executes understood steps, never excusing missing notes, collapsed tracks, or lifeless tone.

## Core gates and invariants

- **Decompose `53stem` buckets outward into one track per timbre**: separate with `53stem` first, write a per-section Sound Inventory before creating MIDI tracks, and give every distinct timbre, layer, drum piece, counter-line, and transition FX its own editable MIDI track and soloable stem. A faithful score for layered electronic music normally has **more** tracks than active separator heads, never fewer, while cross-genre acoustic heads (`organ`, `accordion`, `clarinet`, `dobro`) firing only during dense synth climaxes must be checked for spectral bleed before becoming separate instruments.
- **Pass Gate 0 (verified score) before Gate 1 (instruments and mix)**: derive every track `.mid` by cleaning raw decoded note events bar by bar instead of stamping hand-typed 1-bar loop templates across the song. Do not write synthesizer patches, sampler routing, reverb sends, or mix code until Gate 0 passes on disk.
- **Match the sense to the question**: verify exact pitches, onsets, durations, 16th/32nd retriggering vs sustained holds, inner voicings, and micro-percussion **visually** on adjustable-resolution zoomed plots (`setloom inspect` plus disposable `visual-inspect`). Reserve **listening** (`audio-inspect`) for sample realism, synth timbre, articulation, groove feel, and spatial depth.
- **Lock signature slices dry and in context before rendering the full song**: clear Gate 1 sound design on 2 to 3 signature slices (`0:00` kick-and-bass groove, signature hook or drop riff, and main climax-to-drop transition) before rendering the full arrangement through `setloom.surge.render_surge_segments` and cached stems. Match kicks directly against the **original full mix** waveform rather than low-passed `estimates/kick.mp3`, audition dense drop synths **solo against their isolated stem** (`harmonic_comb_profile` + blind listening) before judging full-mix bands, and never splice recording audio or separated stems into the replay.
- **Audit unfolded dynamics, verify served files, and keep disk MP3-only by default**: check unfolded bar-by-bar and 16th-step envelopes (`bar_step_dynamics`) alongside `micro_slice_audit` and `mid_side_balance`, verify zoomed plots and double-blind stereo clips cut directly from the **actual served audition files**, and pivot after two failed passes to fix the underlying score, track split, or instrument engine. Keep separated estimates in default `.mp3`, slice or filter stems in memory (`--start`/`--end` or `np.ndarray`), pipe full mixes and audition stems directly from RAM to `.mp3` via `encode_preview_array` with zero `.wav` or default `.flac` dumps (write `.flac` only when the user explicitly requests a lossless master), and wrap any transient file probe in `tempfile.TemporaryDirectory()`.

## Read only what your current gate needs

- [Gate 0: Score transcription, layer inventory, and visual verification](references/gate0-score-and-layers.md): long-span clock fitting, outward Sound Inventory, acoustic-head bleed screening, articulated-riff vs held-note resolution, raw decoder cleaning, and the Gate 0 checkpoint.
- [Gate 1 and delivery: Real instruments, solo calibration, and double-blind audits](references/gate1-instruments-and-audit.md): slice-first workflow, `setloom.surge` headless VST3 guardrails, full-mix kick matching, solo harmonic-comb timbre diagnosis, multi-axis climax blooms, `bar_step_dynamics`, and served-file double-blind verification.
- [Vocal reconstruction](../setloom-vocal-reconstruction/SKILL.md): sung phrasing, diction, formant fidelity, and vocal space.
- [Audition rooms](../setloom-audition/SKILL.md): verified `Reference`/`Replay` listening room opening paused on `Replay`.
- [DAW control](../../../docs/daw-control.md): current Live/Logic bridge capabilities and offline export paths.
