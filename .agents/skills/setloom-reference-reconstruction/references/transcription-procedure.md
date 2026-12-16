<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Transcription procedure and decoder failure modes

## 1. Sub-millisecond tempo and `grid_origin_s` fitting

Rounded BPM estimates (`124` vs `124.02`, or a `25 ms` MP3 encoder-delay offset on `grid_origin_s`) accumulate `30-80 ms` of sixteenth-note drift across a 6-minute arrangement.

1. Measure low-band (`30-150 Hz`) attack peaks in an early drum passage and a late drum passage with `setloom.rhythm.analyze_rhythm(ref_path, start=..., end=..., bands=(FrequencyBand("low", 30, 150),))`.
2. Pair kick peaks to integer beat indices `k` across at least `64-128` bars and fit `t_k = grid_origin_s + k * (60.0 / bpm)` by ordinary least squares.
3. Overlay `setloom inspect ref_path --view rhythm --bpm <bpm> --grid-origin <t0> --grid subdivisions --subdivisions 4` on both bar 16 and bar 120 to confirm attacks lock to grid lines at both ends of the song before quantizing or scoring MIDI.

## 2. Reconciling 53-stem buckets without double-voicing

After `setloom separate ref.mp3 --review --out tmp/<track>/stems`:

- Inspect `triage.json` ordered by `max(p99_dbfs, strongest_dbfs)`. Check every excluded head's 6-second MP3 in `excerpts/` around `strongest_window_s` to rescue one-bar risers, crashes, reverse breaths or transitional ear-candy.
- Use `overlaps` (`waveform cosine >= 0.86` over `-52 dBFS` active half-second windows) plus aligned spectrograms to merge split heads:
  - **Composite drums**: `drums` overlaps `kick`, `snare`, `hh`, `toms` and `percussion`. Score individual kit pieces from their dedicated heads and use `drums` minus the sum check only to spot unseparated room/shaker glue.
  - **Split synthesizers**: a single wide supersaw, pluck or lead routinely lights up `synth`, `keys`, `strings`, `guitar`, `wind` or `brass` simultaneously across different formants. When onsets, pitch contour and filter motion move together, write **one** MIDI part driving a layered stereo patch rather than stacking duplicate MIDI tracks that phase-smear transients.
  - **Band-split or delayed layers**: low waveform cosine does not prove two players when one stem holds the `60-180 Hz` sub fundamental and another holds the `300-4000 Hz` saw top or a `3/16` ping-pong echo. Check pitch co-movement and rhythmic lag (`1/8`, `3/16`, `1/4` beat multiples) before assigning a second melody vs a delay bus.

## 3. Bypassing transcription decoder blind spots

- **Fast 16th-note arps and ostinatos (`basic-pitch`)**: CLI `basic-pitch` defaults to `--min-note-ms 127.7`, while a 16th note is `125 ms` at `120 BPM` and `121 ms` at `124 BPM`. When fast plucks or ostinatos drop notes or merge pairs into 8th notes, lower `--min-note-ms 55` (or call `setloom.transcription.basic_pitch.predict_activations` and `transcribe_audio(..., minimum_note_length_ms=55)` in Python to inspect raw `note` and `onset` matrices), and verify attacks against `analyze_rhythm` mid-band (`700-6000 Hz`) peaks.
- **Harmonic ghost notes (`+12 st`, `+19 st`)**: bright saw/square leads and nasal basses produce strong 2nd and 3rd harmonics that pitch decoders emit as parallel octave or twelfth MIDI notes. Cross-check whether the upper partial moves identically in dB and pitch bend with the fundamental on `spectrogram --pitch-labels`. If it has no independent entrance or voice-leading, realize it in the synth patch's oscillator/filter spectrum rather than scoring an extra octave MIDI note.
- **Filter sweeps misread as stepped melodies**: resonant low-pass sweeps across a held bass or pad chord sweep emphasis across harmonics 2, 3, 4, 5, causing note trackers to output an arpeggiated bugle-call melody. Check whether the fundamental ridge at the bottom of the spectrogram stays flat. When it does, score the held root or chord and automate filter cutoff and resonance.
- **Percussion velocity & micro-timing**: `muscriptor --bpm <bpm> --grid-origin <t0>` recovers multi-drum classes and stem-calibrated velocities, while quiet ghost shakers, off-beat open-hat barks and rim ticks should be verified against `analyze_rhythm` `attack_rms_dbfs` and `tail_rms_dbfs` across a 16- or 32-step cycle so decay lengths match the pocket.

## 4. Calibrating against the full mix

- **High-frequency restoration**: mask-based separators roll off `2-14 kHz` transients and stereo air on synth, drum and vocal stems to suppress bleed. Matching a synth or vocal patch solely to its isolated stem produces a dull, muffled mix. Always A/B `2-14 kHz` spectrum and `mid_side_balance` against exposed bars of the **original full mix**.
- **Window-matched stem pockets**: sparse stems (crash, vocal hook, brass answer) have low whole-song integrated LUFS even when loud at entrance. Use `setloom.audio.scale_window_lufs(stem, start_s, end_s, target_lufs)` over the specific bars where that part plays in ensemble.

## 5. Sub-second texture, bleed and onset checks

Long-window LUFS averages hide acute local errors (`±10 dB` half-second dips, separator-bleed drum tracks, slow attack ramps, and synthetic comb/laser harmonics).

- **Separator-bleed guard**: before converting a quiet `hh` or `percussion` estimate into drum MIDI, cross-check the same timestamps on the original full mix (`spectrogram --pitch-labels` and `analyze_rhythm`). Bright synth harmonics often bleed into drum heads at `-55..-45 dBFS`; if the full mix has no matching transient impulse, drop the phantom drum lane.
- **16th-step flatness vs real arpeggios**: fold `250–2000 Hz` energy across 16 steps per bar (`groove_grid`). If every step sits within `~±1 dB`, the movement comes from unison beating, chorus LFOs or reverb diffusion rather than discrete 16th-note re-attacks.
- **Harmonic diffuseness & filter slope**: inspect `micro_slice_audit` `texture_diffuseness` (`1–6 kHz` `p95 - p10` spread) and 2-second zoomed spectrograms. Razor-sharp horizontal partial lines separated by dark valleys (`spread` `>8–12 dB` higher than Reference) indicate narrow detune or overly dry oscillators; widen unison spread, add subtle pre-filter analog breath and modulate the wet reverb tail. For sustained resonant basses, measure `H1–H6` amplitudes every `0.5 s` to distinguish a `12 dB/oct` 2-pole filter from a `24 dB/oct` brickwall ladder.
- **Causal onset hygiene**: avoid zero-phase `sosfiltfilt` across exposed silence-to-attack entrances (such as track start `t0` or a drop); use causal `sosfilt` or clean onset gating so filter pre-ring does not smear silent pockets.
