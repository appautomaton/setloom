<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Electronic vocals

Start with a phrase that exposes the musical problem. A repeated call under
a moving answer tests rhythm and independence. A held vowel that slides into
a consonant tests pitch, resonance and release. Keep the pickup and the next
entrance audible when judging the phrase.

## Decide where the words come from

**Performing a transcription.** Reuse a suitable take for repeated lyrics.
Give the score control of pitch and timing. Let the take supply consonants
and vowel colour. Check that the new performance follows note edits and
that replacing a take changes the words.

**Wordless guide.** Play the transcribed melody with a vowel-shaped synth.
Shape the attack, vowel changes, breaths and pitch bends to carry the
phrasing. Keep the guide on its own channel and label it in the audition.
Try the line against the band and leave room for the eventual words.

**Studying acoustic resynthesis.** A continuous pitch contour, the changing
strengths of individual harmonics and the energy between them can preserve
much of the singer's diction. Fresh oscillators and filtered noise can sing
recognizable words even with the speech modulator bypassed. Describe this as
reference-guided resynthesis. Fresh phase alone says little about how much
of the performance the recording still supplies.

**Writing a new line.** For a harmonic carrier, sample the dry take's evolving spectral
envelope at the new harmonic frequencies. Transferring amplitudes by harmonic
index moves the vowel's resonances with the pitch. Use that shift deliberately
when it suits the voice.

For a dry take and a new melody, [Voice Box](../../../../docs/tooling.md#voice-box)
accepts a beat score or a continuous pitch curve. Render separate parts for
independent diction. Reuse a take across parts when they share an articulation.

For a monophonic MIDI line and a timed take, [import the melody](../../../../docs/tooling.md#sing-a-midi-melody)
and audition the generated score before adjusting word boundaries. Check where
a run begins, whether speech pauses interrupt legato and whether a consonant
repeats after a rest. Move the affected anchors in the editable score.

## Arrange the gesture

- Verify how the original recording produces an electronic vocal hook before
  reaching for a harmonic oscillator vocoder. Inspect harmonic spacing,
  consonant transients and `4-9 kHz` roll-off in the original full mix first.
  Many club and melodic-electronic interlude hooks are warm narrowband-filtered
  human vocals (`~250-4600 Hz` second-order bandpass retaining `2-3.5 kHz`
  radio-tape presence rather than steep third-order low-pass muffling) feeding
  syllable-tail-weighted stereo dub throws (`1/8` or `3/16` ping-pong repeats,
  optionally layered with a beat-locked `1/16` flutter on the final sustained
  vowel). Driving a sawtooth vocoder on a line that was mixed as a filtered
  human dub throw adds synthetic buzz that no reverb return can hide.
- When a lyric comes back as a rhythmic hook, keep its source time map
  synchronized with any word-anchor fixes made to the straight lead so shared
  lyrics stay aligned. Check repeat spacing against the beat and listen for
  alternation between channels. Compare the onset, sustained vowel and decay
  with the straight lead. Give the hook its own lane when it needs a different
  carrier, gate or delay. Check the dry trigger and the returns separately, then
  judge the rhythm over the drums.
- In scripted multi-tap dub delay loops, filter each tap in a single pass from
  the clean saturated grain and apply RMS makeup rather than mutating a buffer
  in place through cascaded zero-phase bandpass filters (`sosfiltfilt`) across
  eight or twelve repeats, which compounds passband insertion loss and collapses
  late tails by `10-15 dB`. Calibrate hook loudness, tail-to-direct ratio and
  `2-7 kHz` spectral tilt directly against the original full mix, because source
  separators frequently mute or strip quiet filtered interlude vocals.
- Keep vocoder and talkbox pitch contours continuous across voiced vowels.
  Rounding pitch curves to integer semitones while layering expressive bends
  creates audible steps. Pair a stereo unison harmonic carrier with
  `extract_coarticulated_formant_trajectories` in a carrier-forward balance
  (around `65-80%` pitched carrier) so formant motion carries clear diction
  while the synth texture holds weight.
- Avoid chopping lexical syllables with a deep fixed 16th-note amplitude gate or
  cutting phrase-final tails short. Size rhythmic delay buffers long enough for
  repeats to decay cleanly below `-35 dB`, and sum the hook and its echoes into
  the track's shared stereo reverb returns (`+=`) so the hook occupies the same
  acoustic depth as the lead.
- If a low call continues beneath a higher answer, listen for the call in an
  exposed repeat. Compare its pulse and register with the overlap. Give each
  part its own syllable rhythm and contour when they move independently.
  Check the left and right channels before treating a wide chorus as one
  melody with a widening effect.
- A mechanical carrier can stay steady while the mouth moves. Try changing
  the vowel through a held note or delaying its opening against the beat.
  Carry oscillator phase through connected slides. Shape fricatives and
  inhalations separately so the pitched gate can close without cutting them off.
- A forced aligner can give a correctly transcribed word zero duration.
  Locate the vowel and adjacent consonants in the take before stretching.
  The functions
  `regularize_aligned_words` and `warp_phonetic_trajectories` in
  `setloom.formants` can propose timing. Check the result against the sound.

## Test what the instrument controls

For a reusable voice, hold the tune and patch fixed and change the spoken
words. Then keep the take and change the tune. Listen for the new words on
the first pass and the same vowels through the new intervals on the second.
If the old words survive, bypass the speech modulation and listen again.
Look for syllables encoded in reference-derived harmonic levels, noise bands
or gates before trying a different speech engine.

For an original hook, try the phrase without the reference analysis files.
Bring across a relationship such as a rising answer against a fixed call,
then write the pitches, words and timing for this groove. Compare over the
same backing at matched loudness. Solo the line to locate a fault and return
to the mix to decide whether the response lands.
