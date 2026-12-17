---
name: setloom-reference-reconstruction
description: Transcribe a recording (扒谱) into an editable score and perform it with instruments. Use for audio-to-MIDI work, full arrangements, missing parts, instrument changes and differences between a recording and a replay.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Reference Reconstruction

Transcribe a recording into playable multi-track MIDI, expressive controls, and instrument performances that stand up against the original recording. The **original full mix** is the sole fidelity authority on every pass. Separated estimates locate buried voices and local timing, while upper harmonics (`>2 kHz`), transient bite, inner-voice detail, groove feel, and spatial depth must be judged against the full mix.

Use automation to gather evidence and execute understood operations, never to excuse sacrificing sound quality, complete notes, or real instruments for offline script convenience. Override automated separation, note decoders, or spectral metrics whenever they drop real notes, flatten multi-layer depth, or pull a mix toward lifeless dB-averaging.

## 1. Lock the clock, separate cleanly, and map every distinct sound

- **Long-span clock (`bpm` and `grid_origin_s`)**: fit tempo and beat-zero across 64–128+ bars (`setloom inspect --view rhythm` and `analyze_rhythm` `30–150 Hz` peaks from early and late sections) so sixteenth-note grids hold within `<5 ms` through the outro. Never trust a single bar or a rounded integer BPM.
- **Decompose `53stem` buckets outward rather than compressing them downward**: run `setloom separate <ref> --review` (`53stem`) as the default first pass on every full-arrangement reconstruction. Even a 53-stem separator packs many electronic instruments into broad buckets: `synth` alone often contains 10–20 distinct synth parts across a track, `hh` mixes closed hats, open hats, and rides, and `percussion` mixes shakers, tambourines, rims, clicks, and fills. A faithful score for layered electronic music normally has **more** editable MIDI tracks than active separator heads, never fewer. Merge only identical separator-split copies of one single instrument (high waveform cosine with matching onsets, pitches, and filter sweeps). Give every distinct sound, counter-line, octave layer, bass layer, percussion voice, and transition FX its own editable MIDI track and soloable audio stem, even when drum hits draw from a shared kit or Drum Rack.
- **Vertical-slice-first workflow**: clear Gate 0 and Gate 1 on two representative 20–45 second slices first (always covering the `0:00` opening groove and the densest breakdown or climax transition). Expanding from verified slices to the full arrangement reuses the validated instrument engines, never the slice MIDI as a song-long loop. Transcribe and clean every remaining bar from full-timeline decoded events and clear Gate 0 across all newly added sections before full-song Gate 1 rendering.
- **Clean-slate rebuild hygiene**: after a rejection, archive old scripts and never read rejected track code into a clean-slate rebuild context. Re-measure notes, rhythm, and timbre directly from the Reference recording.

## 2. Gate 0: Finish and visually verify the complete score before performing it

Finish and verify the real score first, and perform it with instruments second. **Do not write synthesizer patches, sampler routing, reverb sends, or mix scripts until Gate 0 passes.** Subagents must stop at the Gate 0 disk checkpoint (`tmp/<track>/raw/`, `tmp/<track>/midi/*.mid`, dry probe audio, `spectral_gaps`/`groove_grid` JSON, and `3+` zoomed `<= 4 s` PNGs) rather than jumping ahead into synthesis or mixing.

Match each sense to what it measures accurately. **Read the score visually from zoomed time-frequency plots** (exact pitch, onset timing, note duration, rhythmic subdivisions, inner chord voicings, octave sparkles, and micro-percussion), and **judge sample realism, synth timbre, articulation, groove feel, and spatial depth by ear** in Gate 1. Spectrogram resolution is adjustable to any bar and register: use narrow `<= 16`-semitone spans (`max_freq / min_freq <= 2.5x`, `--fft-size 4096` or `8192`) so `--pitch-labels` marks every semitone for exact chords and bass notes, and short windows (`--fft-size 512` or `1024`, `--hop-size 64`) to resolve crisp 16th-note drum and pluck attacks.

| Musical behavior | Editable representation and primary tool |
| --- | --- |
| Drums, micro-percussion and ghost hits | Separate per-piece MIDI lanes via `transcribe --engine muscriptor --bpm <bpm> --grid-origin <t0>` plus `analyze_rhythm` and short-window `2–14 kHz` zoomed spectrograms (`--fft-size 512 --hop-size 64`) |
| Melodic, bass, arp, chord and inner voices | Separate per-timbre MIDI tracks via `transcribe --engine basic-pitch` (`--min-note-ms 55` or `predict_activations` when notes `<128 ms`), cleaned bar by bar against `<= 16`-semitone `--pitch-labels` spectrograms |
| Solo or acoustic piano | MIDI and sustain pedal via `transcribe --engine kong` (Python API retains pedal) |
| Continuous filter sweeps and swells | Held or voiced MIDI driving continuous audio-measured 100 Hz control curves (`resynthesis.save_controls`), paired with real bar-by-bar note changes |

- **Clean decoded note events bar by bar**: watching for harmonic ghosts and delay echoes exists to recover the real notes more accurately, never to excuse discarding `basic-pitch` or `muscriptor` output and stamping a hand-typed 1-bar Python array across 100 bars. Save raw decoder outputs under `tmp/<track>/raw/` (`*.mid` and `--events *.json`) and derive every per-track `.mid` file by cleaning those decoded events so chord inversions, octave sparkles, syncopated pickups, fills, micro-percussion lifts, and velocity/timing contours survive intact.
- **Verify dry probes visually before touching effects**: render the complete per-timbre MIDI through dry, transparent probe instruments (clean piano or clear pluck plus dry individual drum hits, zero reverb or bus EQ). Loudness-match probes per window (`scale_window_lufs`), pair stem-grouped dry probes against separated stems for clean inner-voice reading, and stack the full dry sum against the original full mix (`--compare-layout stack` and `diff`, `--grid subdivisions`). Have a fresh disposable `visual-inspect` subagent (`Model: "inherit"`) audit `3+` zoomed `<= 4 s` plots alongside `spectral_gaps` and `groove_grid`, then fix every dropped note, missing inner voice, missing percussion subdivision, and timing shift before leaving Gate 0.

## 3. Gate 1: Real instrument engines, dry solo calibration, and spatial depth

Once Gate 0 locks every note, rhythm, and individual track, use **auditory inspection** to pick real samples and instruments and shape living tone and three-dimensional space.

- **Start with installed DAW instruments and verified multi-samplers**: check what runs on the workstation before defaulting to bare hand-coded SuperCollider oscillators, including **Ableton Live** native synths (`Wavetable`, `Analog`, `Drift`, `Operator`) and **Logic Pro** (see [DAW control](../../../docs/daw-control.md)), headless AU/VST3 MIDI plug-ins via `pedalboard.load_plugin`, and real multi-sampled libraries (`setloom.sampler.MultiSampler` with explicit `use=` chain selection so multi-articulation `.adg` racks never fire all chains simultaneously). When programming SuperCollider NRT (`setloom.sc_nrt`), build nonlinear saturation, intentional even/odd harmonic balance, velocity-coupled filter motion, subtle analog detuning, and expressive phrasing.
- **Calibrate each main voice dry and solo before mixing**: compare solo lead, bass, brass, arp, pad, and drum voices against exposed Reference bars using both `--view spectrum --compare-layout overlay` (`H1–H8` balance) and a double-blind stereo `audio-inspect` check before adding reverb or bus mixing. Never hide a thin, nasal, or dull patch behind heavy reverb or bus EQ.
- **Keep foreground attacks dry and let pre-delayed space bloom into rests**: protect sharp dry onsets and clean silence between hits, and place large halls behind `50–90 ms` pre-delays with kick and dry-lead ducking. Never soften transients, crush filter cutoffs flat, or flood rests with constant reverb haze to shrink dB residuals in `micro_slice_audit`.
- **Keep every sound performed from editable source**: never splice recording audio or separated stems into the replay. Route vocal performances to [`setloom-vocal-reconstruction`](../setloom-vocal-reconstruction/SKILL.md).

## 4. Verification, double-blind audits, and iteration hygiene

1. **Use metrics to locate defects, never to pass a mix**: run `micro_slice_audit` (`0.5 s` 6-band buckets plus `1–6 kHz` `p95 - p10` diffuseness), `mid_side_balance`, `spectral_gaps`, and `groove_grid` across the active span (always covering `0:00` and section seams). Matching band dB averages never certifies complete notes or living tone.
2. **Run double-blind stereo listening checks**: isolate multi-clip listening (`audio-inspect`) and multi-image spectrogram review (`visual-inspect`) in disposable read-only subagents (`Model: "inherit"`), then kill them and delete temp files. For timbre and mix audits, transcode loudness-matched **48 kHz / 128 kbps stereo** clips under neutral filenames (`clip_a.mp3`, `clip_b.mp3`), never tell the auditor which clip is original or which edits you just made, and forbid numeric scores or PASS/FAIL labels. Require it to identify which clip sounds like a studio master and list every concrete defect.
3. **Pivot to root causes instead of looping EQ**: if two passes fail to fix an audible note, groove, or timbre flaw, stop tweaking EQ and gain scalars. Fix the underlying MIDI score, track split, or instrument engine, and hand off cleanly to a fresh session before long-context tunnel vision sets in.
4. **Single-directory workspace and audition delivery**: keep one working directory per song under `tmp/<track>/`, hardlink unchanged previews, pipe RAM mixes straight to VBR previews (`encode_preview_array`), persist controls with `save_controls`, clean up scratch immediately, and deliver a verified [`setloom-audition`](../setloom-audition/SKILL.md) room opening paused on `Replay` (`default_edition="play"`).

Reference: [Detailed transcription procedure and failure modes](references/transcription-procedure.md).
