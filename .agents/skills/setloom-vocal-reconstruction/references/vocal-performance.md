<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Vocal performance

## Interpret a phrase

Inspect the original phrase, its entrance and released ending, with relevant
estimates as supporting evidence. Establish which components move independently:
lead, response, double, harmony or effect return. A separator's back-vocal label
does not identify another singer; harmonic peaks do not establish more notes.

Follow the fundamental through ornaments, register changes and weak passages.
The strongest partial may change while the sung pitch continues. Check octave
alternatives against harmonic motion and exposed passages. Preserve meaningful
slides, vibrato, re-attacks and breath gaps; do not quantize away an ornament or
connect unrelated syllables merely to smooth a tracker.

For intelligible words, establish language and review uncertain text against the
recording before phonetic alignment. Speech recognition supplies candidates, not
verified lyrics, phonemes or musical timing. Preserve uncertainty where it could
change pronunciation; do not replace unknown syllables with invented words.

## Choose an editable representation

| Vocal behavior | Representation |
| --- | --- |
| A distinct pitched attack or intentional repeated note | Note event with timing and expression. |
| Sliding, vibrato or inflection within a syllable | Continuous pitch control where voiced; retain unvoiced intervals separately. |
| Changing vowel colour, effort or spectral tilt | Resonance and excitation controls; their motion may continue at one pitch. |
| Consonant, aspiration or breath | Timed articulation and suitable voiced or unvoiced excitation. |
| A continuing response, harmony or double | Independently controlled voice when source behavior supports it. |
| A delayed repeat or spatial tail | Effect response and its decay, without inventing fresh sung notes. |

These are representational choices, not required tracks. Pitch, articulation and
resonance can share one instrument while retaining different control clocks.
Distinguish phoneme boundaries from note boundaries: one vowel can span several
notes, and several syllables can share one pitch.

## Choose a voice model

Harmonic synthesis with stochastic excitation can play a sung contour with
vowel colour and breath. Coordinate partial phases for a
shared voiced excitation rather than independently restarting every fragment.
Changing harmonic magnitudes can approximate formant motion; broad noise alone
cannot reproduce the identity and timing of consonants.

Dry speech can drive a channel vocoder or a talkbox model. It can also colour a
reconstruction whose words still come from the recording. Use the
[word and melody tests](electronic-vocals.md#test-what-the-instrument-controls)
to distinguish those cases. For speech-driven synthesis, useful options include
the following techniques.

- **Segment phonetic states before smoothing (`setloom.formants`):** use
  autocorrelation harmonicity with Schmitt-trigger hysteresis to separate voiced
  syllable nuclei from unvoiced consonants instead of per-frame thresholds that
  chatter across Voice Onset Time (`VOT`) transitions.
- **Separate open vowels from voiced sonorants (`open_vowel_stretchability`, `warp_open_vowels`):**
  voiced regions still include nasals (`/m, n, ng/`), liquids (`/l, r/`), glides
  (`/j, w/`) and voiced fricatives (`/z, v/`) that turn metallic when stretched.
  Concentrate time stretching onto steady oral-formant open vowels, preserve a
  closed-vowel floor (around `0.22`) so isolated `/u/` words stretch evenly
  rather than pinning onto a thin slice, excise dead stop-closure silences
  first, and keep open vowels above a `~0.48x` duration floor (at most `~2.1x`
  speedup). Enable `strict_stretch_cap=True` with a `~2.4-2.8x` ceiling so
  water-filling distributes duration across broader voiced margins instead of
  freezing a `150 ms` spoken vowel at `5x` single-period repetition. When a note
  holds longer than `~2.8x` the spoken vowel, record or generate a genuinely
  sung sustained take.
- **Snap discrete pitch leaps onto articulation boundaries and use dual-timescale pitch motion (`snap_pitch_to_articulation`):**
  keep word-timing edits and MIDI note steps on the same clock. Route large note
  jumps through preceding unvoiced closures (`~12 ms` cosine ramp) or voiced
  sonorant dips (`~26 ms`), and reserve wider portamento (`~56 ms`) for genuine
  intra-vowel melismas. Across wide leaps (`>= 2.8 st`), suppress pre-pivot
  bend leaks tightly (`pre_leap_bend_scale ~ 0.15`) while retaining post-attack
  expressive scoops (`post_leap_bend_scale ~ 0.55-0.65`), and add a brief
  exponential vocal-fold damping tail (`unvoiced_settle_ratio ~ 0.14-0.18`,
  `~20-25 ms` time constant) as phonation resumes after unvoiced consonants.
  Pair continuous laryngeal arches (`voiced_arch_max_note_s ~ 0.25 s`) across
  short `< 250 ms` continuously voiced passing notes with `16-230 ms` syllabic
  pitch micro-arcs (`+-25-35 cents` extracted from the take's band-passed F0
  fluctuations) on conversational syllables, while reserving zero-mean
  `5-5.5 Hz` vibrato for holds lasting `300 ms` or longer.
- **Protect glottal stability and couple downward formant shifts with grain windows:**
  repair raw F0 octave errors with a wide median window (`~150 ms`) before
  shifting, cap downward-shifted grain windows to one native period
  (`T_native / rate`) so adjacent glottal pulses cannot leak into an octave-up
  shimmer, normalize overlap-add amplitude with smoothed gain instead of raw
  pulse-rate weight division, and copy unvoiced consonants at native `1:1` speed
  without varispeeding fricative noise. When shifting a bright or high-effort
  take downward beyond `~1.5 st`, lower the formant warp factor `rate` smoothly
  toward `~0.86-0.93`. Lowering `rate` drops high-larynx formants by `~2-3 st`
  into chest-mix warmth and simultaneously widens `T_native / rate` by
  `12-16%`, closing inter-pulse duty-cycle gaps that buzz on `3-6 st`
  downshifts, especially when paired with zero-phase glottal tilt softening
  (`+1.5 to +2.5 dB` across `135-340 Hz` and `-1.5 to -2.5 dB` across
  `1.8-4.8 kHz`).
- **Replace high-mid harmonic boosts with formant-coupled aspiration air:**
  speech-derived takes carry pressed periodic harmonics across `3-6 kHz`, where
  presence EQ amplifies synthetic buzz instead of breath. Soften `3-6 kHz`
  periodic glare on intimate lines and add `2.8-12 kHz` open-glottis aspiration
  noise modulated by the vocal's smoothed `2.5-5.5 kHz` and `5.5-11.5 kHz`
  formant envelopes on voiced frames, so breath air follows mouth opening
  without hissing across pauses.
- **Coarticulate vocal-tract shapes across consonants:** interpolate formant
  trajectories across unvoiced intervals before low-pass smoothing (`~24 Hz`),
  and lock unvoiced consonant onsets and codas near `1:1` duration.
- **Keep time-domain resonator paths linear (`setloom.sc_nrt`):** avoid fast
  upstream sawtooth ducking before high-$Q$ bandpass filters, avoid broadband
  clipping that creates intermodulation burrs across formants, and rely on
  `render_scsynth_nrt` to free delay and feedback UGens (`DelayC`, `AllpassC`,
  `LocalIn`) before server teardown.

Choose among available renderers by their response to pitch, phoneme duration,
transitions and expression; an attractive isolated vowel does not prove
that the renderer can perform the phrase. No particular model or partial count
is a default requirement.

Trace the notes to the score and the words to the take. If the words still
sound when the take is muted, inspect any stored harmonic or noise levels
that might carry the original singer's diction. New oscillator phases alone
cannot establish what the instrument learned to play.

Use the recording to inform dynamics and timbre without treating separated
amplitudes as original faders. Check the combined path through note gates,
velocity, envelopes and effects: plausible controls can suppress the same event
twice. Preserve voiced continuity without forcing breath, diction and spatial
decay through the same note-off envelope.

## Check the take before the mix

Compare a short exposed line and a sustained vowel in four places. Listen
to the unprocessed take, the tuned lead, the vocal with its returns and the
whole mix. Match listening levels and use the same note and word boundaries.

- Choose a lead by listening through a complete thought and into the next
  line. Include a repeated hook and a pickup after a rest. Even with the
  same speaker and seed, separate prompts can change register, accent and
  breath. If the singer seems to change, try one continuous take through
  those lines. Let the score add rests. Keep connected syllables on one
  time map and let the room decay across the next entrance.
- Follow fundamental frequency through corresponding voiced regions. Measure
  the pitch shift in semitones and the duration change separately. Check for
  octave errors and exclude unvoiced consonants. A single register limit
  cannot predict which vowels will survive a particular renderer.
- If the take needs a large shift, try a different delivery in the same
  voice. Recheck its words and vowel timing. Compare resonance, effort and
  articulation as well as pitch distance. Never pick candidate takes from an F0
  median summary alone, because speech-cloned generators prompted for low notes
  without a sung audio continuation prefix often drop out of singing into flat
  spoken narration. Blind-listen to every candidate take before wiring it into
  the score, and maintain dual-register sung continuation anchors (a high
  lyrical anchor and a low chest-mix whisper-croon anchor) when a song spans
  low conversational verses and high sustained hooks. Keep the speaker
  reference and generation settings with the selected take.
- If the tuned lead loses breath or turns buzzy, compare a pitch-synchronous
  waveform edit against the vocoder on that line. Keep consonants on their
  own clock. Check a repeated vowel for clicks and phase jumps.
- When a word blurs on the tuned lead, line up the two spectrograms at the
  vowel. Check how much time the preceding consonant, the vowel itself and
  the release each kept. A word can land on the beat and still lose a
  syllable. Mark which syllable carries each change of note. Follow held
  nasals and vowels past the aligner's estimated word end, and check for a
  breath before the next pickup. Try moving the inner boundaries or swapping
  takes. If you borrow a clean plosive or aspirated attack (such as `/tʰ/` or
  `/kʰ/`) from another phrase of the same voice, splice only the unvoiced
  closure and aspiration at `1:1` waveform speed and hand off to the target
  take at or just before vowel onset. Never cut mid-vowel across contexts with
  opposite F2 coarticulation (such as a fronted vowel before `/k/` into a
  back-rounded `/u/` before `/h/`) or across two independent pitch-synchronous
  pulse clocks, which creates an audible diphthong jump and a phase-cancellation
  notch. Keep the splice boundaries editable and listen in dry solo for a
  double attack.
- Listen for stable pitches on either side of a slide. Check the fundamental
  and its harmonics before turning short tracker steps into notes. Put passing
  inflections on the bend lane. After a written rest, test that editing the
  previous note leaves the next entrance unchanged.
- Inspect dry takes for three recurring speech-to-singing hazards before
  adding reverb. First, stop closures between words often leave `100-250 ms`
  dead gaps that split a connected sung line if left unshrunk. Second,
  coalescent `2-5.8 kHz` affricate bursts (such as `/tʃ/` across word edges)
  hit bright high-shelf EQ and wideband compressors hard enough to duck the
  following vowel for `80-100 ms`, so tame unvoiced `2-5.8 kHz` bursts before
  wideband dynamics. Third, unstressed voiced function words (`of`, `the`, `to`)
  naturally sit `6-10 dB` below stressed content words and can vanish against a
  dense band, yet pushing them up near `-2 dB` flattens English stress rhythm
  into mechanical syllable-by-syllable TTS cadence. Use a floor-only voiced
  body rider (`~120-160 ms` smoothing) that lifts dips only when voiced body
  energy falls below roughly `-5.5 to -6.5 dB` relative to the phrase arch while
  leaving louder syllables untouched.
- If the word is clear in solo, bring back the double, returns and band one
  at a time. Check whether the two takes pronounce the consonant at different
  times or an instrument covers the stressed vowel. Recheck the whole line
  at matched loudness. Speech recognition can flag words to revisit. Keep
  quiet echoes separate when judging how well the lead carries.

## Check the room

Listen to a sustained vowel, its release and the next breath in the original
mix. Mute the return on the replay. If the dry vowel already buzzes or jumps
in pitch, fix the performance first.

For a steady space, feed the phrase through a continuous reverb and let the
tail decay across word boundaries. Do not ride the return on each syllable
or mix short delayed copies into the Mid channel to simulate diffusion,
because center-summed short delays comb-filter held vowels and turn them
metallic. When a close dry mono lead needs intimate near-field air without
distant hall wash, add a pure-Side (`Mid == 0`) micro-chamber cushion around
`-18 to -22 dB` using `15-35 ms` decorrelated L/R taps with slow pitch-safe
modulation and a `450-2100 Hz` scoop, which wraps the voice in stereo warmth
and cancels cleanly to zero in mono.
Score a distinct rhythmic echo separately when you hear it in the recording.

Check the return alone, then listen with the band in stereo and in mono.
If the vowel hollows out or the tail disappears on fold-down, check phase
and the dry signal in the return before raising the send.

## Check the whole arrangement

Start each revision with the original recording. Compare its first entrance,
each distinct vocal role, repeated phrases and the final release with the
replay at the same timestamps and matched loudness. Plot attacks and releases
across all phrases. Listen to outliers in context, including the bar after the
voice stops. A late vowel can leave the first consonant exposed, and a
compressor can lift a fading breath until the edit cuts it off. Put extra
duration on the open vowel before the mouth closes.

Compare broad frequency bands, Mid crest factor and side-to-mid energy against
the original full mix at matched loudness using
`setloom.anatomy.comparison.mid_side_balance`. Check `150-400 Hz` Mid chest
body and crest factor so the lead stays intimate instead of crushed, scoop
`400-2200 Hz` Side buildup that makes a room sound boxy, and match `5-12 kHz`
Side reverb air against the full recording (because source separators remove
diffuse high-frequency tails from isolated vocal stems). Pair `50-90 ms`
pre-delays on separate spatial returns with a solid center dry lead so front-to-back
depth reads cleanly instead of pushing the voice back into haze. Look at the wet
and dry signals separately, since a wide double can raise side energy while the
room stays dry. Run `setloom.formants.audit_vocal_performance` across every
rendered phrase to catch sonorant freezes, overstretched or crushed vowels,
intra-vowel pitch chirps, voiced pitch staircases, syllable dropouts, affricate
blasts and open-vowel pitch errors before auditioning. When an estimate drops a
hook or its tail, check the original mix and another occurrence before setting
levels. Keep listening cues and any numerical tolerances with the song. Once a
listener approves a section such as a chorus or outro, freeze a read-only
baseline render and verify sample-exact zero regression (`max(abs(diff)) == 0.0`
past the boundary across stems and mix) whenever revising earlier verses or
interlude hooks.

## Diagnose the performed difference

| Difference | Investigate before choosing a correction |
| --- | --- |
| Stepped, chopped or doubled phrasing | Pitch fragments, syllable continuity, shared estimates and overlapping releases. |
| Hollow, washed-out or synthetic tone | Source attenuation, partial relationships, excitation, resonance motion and stereo interaction; compare the original as well as the estimate. |
| Recognizable melody but unclear words | Transcript, phonetic content, consonant excitation and syllable-to-note alignment. More harmonics cannot supply missing articulation. |
| A reply sounds like an extra lead | Independent contour versus delay or leakage, plus its original prominence and timing. |
| Ending sounds cut off or becomes another note | Direct vocal release, breath and effect return ownership. |

Verify the correction in the complete phrase and its transition at comparable
playback level. Preserve the supported performance while changing the failed
explanation. Record whether the result recovers contour, articulation or timbre;
do not treat improvement in one as proof that all three are complete.
