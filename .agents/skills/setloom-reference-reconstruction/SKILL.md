---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Transcribe a recording into playable multi-track MIDI, expressive controls, and instrument performances that stand up against the original recording. The **original full mix** is the sole fidelity authority on every pass, while separated estimates locate buried voices and local timing. Automation gathers evidence and executes understood steps, never excusing missing notes, collapsed tracks, or lifeless tone.

## Core gates and invariants

- **Decompose `53stem` buckets outward into one track per timbre**: separate with `53stem` first, write a per-section Sound Inventory before creating MIDI tracks, and give every distinct timbre, layer, drum piece, counter-line, and transition FX its own editable MIDI track and soloable stem. A faithful score for layered electronic music normally has **more** tracks than active separator heads, never fewer.
- **Pass Gate 0 (verified score) before Gate 1 (instruments and mix)**: derive every track `.mid` by cleaning raw decoded note events bar by bar instead of stamping hand-typed 1-bar loop templates across the song. Do not write synthesizer patches, sampler routing, reverb sends, or mix code until Gate 0 passes on disk. Clear two representative slices first (`0:00` opening groove plus the densest climax or breakdown), then expand by transcribing every remaining bar rather than tiling slice MIDI.
- **Match the sense to the question**: verify exact pitches, onsets, durations, inner voicings, octave layers, and micro-percussion **visually** on adjustable-resolution zoomed plots (`setloom inspect` plus disposable `visual-inspect`). Reserve **listening** (`audio-inspect`) for sample realism, synth timbre, articulation, groove feel, and spatial depth.
- **Perform with real instruments and contrast-driven space**: check installed DAW synths, headless plug-ins, and verified single-chain multi-samplers before hand-coding offline oscillators. Calibrate each main voice dry and solo before mixing, protect crisp dry foregrounds and clean silence, and use metrics only to locate defects rather than flatten tone. Never splice recording audio or separated stems into the replay.
- **Verify blindly and pivot early**: run double-blind stereo listening checks without spoilers or numeric scores, never read rejected scripts into a clean-slate rebuild, and stop tweaking EQ or gain after two failed passes to fix the underlying score, track split, or instrument engine. Keep one directory per song under `tmp/<track>/`.

## Read only what your current gate needs

- [Gate 0: Score transcription, layer inventory, and visual verification](references/gate0-score-and-layers.md): long-span clock fitting, per-section Sound Inventory, raw decoder cleaning, variable-resolution pitch/attack zoom, and the Gate 0 checkpoint.
- [Gate 1 and delivery: Real instruments, solo calibration, and double-blind audits](references/gate1-instruments-and-audit.md): workstation DAW and plug-in priority, `.adg` chain filtering, dry solo spectrum checks, contrast-driven spatial depth, `micro_slice_audit` guardrails, and double-blind stereo protocol.
- [Vocal reconstruction](../setloom-vocal-reconstruction/SKILL.md): sung phrasing, diction, formant fidelity, and vocal space.
- [Audition rooms](../setloom-audition/SKILL.md): verified `Reference`/`Replay` listening room opening paused on `Replay`.
- [DAW control](../../../docs/daw-control.md): current Live/Logic bridge capabilities and offline export paths.
