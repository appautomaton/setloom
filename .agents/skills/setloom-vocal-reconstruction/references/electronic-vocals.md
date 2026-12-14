<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Electronic vocals

## Decide where the words come from

- **Score-driven vocal take**: reuse or slice clean dry takes (`44.1 kHz` TD-PSOLA via `setloom.vocal_tuning` for natural vocal texture, or [`setloom voicebox`](../../../../docs/tooling.md#voice-box) for `24 kHz` harmonic-bank vocal sketches). Verify that editing MIDI notes changes pitch/timing and swapping the take changes the words.
- **Wordless guide**: while lyrics or takes are pending, play the melody on an articulated vowel-shaped synth on its own mutable audition lane.
- **Channel vocoder / talkbox**: pair a continuous-pitch stereo unison harmonic carrier (no integer-semitone rounding under pitch bends!) with `setloom.formants.extract_coarticulated_formant_trajectories` and `warp_phonetic_trajectories` in a carrier-forward balance (`~65-80%` pitched carrier), regularizing zero-duration forced-aligner words first with `regularize_aligned_words`.

## Arrange and mix electronic vocal hooks

- **Verify production physics before choosing a vocoder**: inspect harmonic spacing, consonant transients and `4-9 kHz` roll-off in the **original full mix** first. Many melodic-techno and club interlude hooks are **warm narrowband-filtered human vocals** (`~250-4600 Hz` 2nd-order bandpass preserving `2-3.5 kHz` radio/tape presence, avoiding steep 3rd-order low-pass muffling) feeding syllable-tail-weighted stereo dub throws (`1/8` or `3/16` ping-pong repeats, plus optional beat-locked `1/16` flutter strictly on the final sustained vowel tail so word onsets are never chopped). Applying a sawtooth vocoder to a filtered human dub throw introduces synthetic buzz that reverb cannot disguise.
- **Single-pass tap filtering in multi-tap dub loops**: in scripted 8- or 12-tap dub delay loops, filter each tap in a single pass from the clean saturated source grain with RMS makeup rather than mutating a buffer in place through cascaded zero-phase `sosfiltfilt` calls (which compounds passband insertion loss and collapses late tails by `10-15 dB`).
- **Calibrate against the full mix, not the vocal stem**: source separators routinely mute or strip filtered interlude dub throws. Measure hook loudness, tail-to-direct ratio (`typically -10 to -14 dB`) and `2-7 kHz` tilt directly against the original full mix, size delay buffers until repeats decay below `-35 dB`, keep shared lyrics time-map-locked to any anchor fixes on the lead vocal, and feed both hook and repeats into the song's shared stereo reverb returns so they sit in the same room as the lead.
