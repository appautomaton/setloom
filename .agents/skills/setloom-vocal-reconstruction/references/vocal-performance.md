<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Vocal performance

## 1. Phrase analysis and representation

Inspect the original full mix across each phrase's pickup, stressed vowels and released tail, using the isolated vocal estimate only for local timing and pitch cues (separators strip `5-12 kHz` stereo reverb air into accompaniment stems).

| Vocal behavior | Editable representation |
| --- | --- |
| Distinct pitched attack or repeated syllable | Note event with timing and velocity |
| Intra-syllable scoop, passing arch, vibrato or micro-inflection | Continuous pitch curve (`setloom.formants.snap_pitch_to_articulation` + `setloom.vocal_tuning.extract_syllabic_micro_inflection`) |
| Vowel duration pacing vs consonant preservation | Open-vowel time warp (`open_vowel_stretchability`, `warp_open_vowels(..., strict_stretch_cap=True, max_stretch_concentration=2.6)`) |
| Throat/larynx depth and breathiness | Coupled grain-rate formant shift (`render_psola_phrase`) + `add_formant_coupled_aspiration` |
| Independent double, harmony or call-and-response | Separate voice lane when contour or diction moves independently |
| Near-field stereo wrap, plate/hall bloom or dub repeats | Dedicated send buses (pure-Side micro-chamber, multiband RT60 reverb, multi-tap delay) |

## 2. 44.1 kHz TD-PSOLA tuning and formant primitives (`setloom.vocal_tuning` & `setloom.formants`)

Prefer full-rate `44.1 kHz` single-period TD-PSOLA (`setloom.vocal_tuning.analyze_vocal_take` + `render_psola_phrase`) over `24 kHz` additive sinusoid resynthesis (`setloom.voicebox`) for exposed lead singing within `~+-10 st` of the dry take so natural vocal-fold micro-texture survives without oscillator buzz. When the melody lies far from any take, or many syllables need new lengths, use [the Voice Box](#3-sing-a-full-lead-with-the-voice-box). On exposed high upward shifts (`>+10..+12 st`) where TD-PSOLA's single-period window shrinks below `~2.5 ms` and truncates voiced consonants (`/b, l, v, m, n, r/`), either source a higher native dry anchor or route those phrases through formant-preserving `setloom.voicebox.VoiceBox` (whose separate 40-band noise path keeps consonant articulation intact).

- **Octave-repaired glottal epochs (`analyze_vocal_take`)**: repairs multi-frame `+-12 st` tracker spikes against a `155 ms` median contour before heterodyne glottal-pulse detection, paired with Schmitt-trigger periodicity hysteresis (`setloom.formants`).
- **Open-vowel stretching with water-filled ceiling (`open_vowel_stretchability`, `warp_open_vowels`)**: isolates steady oral-formant open vowels from voiced sonorants (`/m, n, ng, l, r, j, w, z, v/`) that turn metallic if stretched, keeps a `~0.22` closed-vowel floor so `/u/` words (`to`, `you`) stretch smoothly, excises dead stop-closure silences first, enforces a `~0.48x` compression floor, and caps local stretch at `~2.4-2.8x` (`strict_stretch_cap=True, max_stretch_concentration=2.6`, lowering the `3.2` default). When a note holds longer than `2.8x` the spoken vowel, use a genuinely sung sustained take.
- **Articulation-locked leaps and dual-timescale pitch curves (`snap_pitch_to_articulation`, `extract_syllabic_micro_inflection`)**: hide discrete note leaps inside preceding unvoiced closures (`~12-20 ms` cosine ramp) or voiced sonorant dips (`~26-54 ms`), reserving `~56-68 ms` portamento for intra-vowel melismas. Across wide leaps (`>= 2.8 st`), suppress pre-pivot bend leaks (`pre_leap_bend_scale ~ 0.15`) while retaining post-attack expressive scoops (`post_leap_bend_scale ~ 0.55-0.65`) and post-unvoiced vocal-fold settle tails (`unvoiced_settle_ratio ~ 0.14-0.24`, `~16-28 ms` decay). Shape `< 250 ms` continuously voiced passing notes as smooth bell arches (`voiced_arch_max_note_s ~ 0.25 s`), layer `18-240 ms` zero-DC syllabic micro-arcs (`+-25-35 cents`) on conversational phrases, and reserve zero-mean `5-5.5 Hz` vibrato for holds `>= 300 ms`.
- **Coupled downward formant & grain-window relaxation (`render_psola_phrase(lower_formants=True)`)**: cap grain half-width to one native period (`1.03 / (f_native * rate)`) with bounded smoothed overlap-add normalization, and place unvoiced consonants at native `1:1` waveform speed without varispeeding fricative noise. On downward shifts beyond `~1.5 st`, lowering `rate` smoothly toward `0.865-0.945` drops pressed high-larynx formants `~2-3 st` into chest warmth while widening `T_native / rate` by `12-16%` to close narrow-pulse duty-cycle buzz, reinforced by zero-phase glottal tilt softening (`+135-340 Hz` warmth, `-1.85-4.8 kHz` glare).
- **Formant-coupled aspiration air (`add_formant_coupled_aspiration`)**: avoid `3-6 kHz` presence EQ boosts on speech-derived takes (which amplify periodic TTS buzz). Soften periodic `3-6 kHz` glare and add `2.9-11.8 kHz` aperiodic whisper air modulated by the vocal's `1.6-6.8 kHz` upper-formant envelope so breath tracks mouth opening without hissing in pauses.

## 3. Sing a full lead with the Voice Box

`setloom.voicebox.VoiceBox` has carried one complete lead vocal that the user liked, with every word understood by speech recognition. It rebuilds the voice from sine partials and noise, so pitch, length and words can each change without harming the others.

1. **Ask the speech model to sing.** Prompt for `[singing a cappella, slow soulful low melody, long sustained vowels]`, one lyric line per take, three seeds each. Pick takes by diction. Their melody and timing do not matter.
2. **Write one MIDI note per syllable.** The note starts and ends with the vowel, carries the syllable as a lyric, and the wheel carries slides and vibrato. Reject tracked pitch outside the range each line can reach before writing the curve.
3. **Build `time_map` from vowel to note.** Consonants fill the gap between two notes. When the take's consonant is longer than the gap, keep a short piece of its start and give the last three quarters of the gap to the next vowel's onset. When a take's vowel is over 1.4 times the note, keep both ends at natural speed and skip the middle.
4. **Leave out the fading end of each vowel** before stretching, then hold each vowel at its written level. A stretched fade turns a long note dull.
5. **Set the harmonic slope per line.** Low verses sat near `-1` to `+1` dB per octave, belted choruses near `+7`. The Voice Box stops at 10 kHz, so add quiet noise above 7 kHz that follows the voice.

Read syllable times by eye on a plot of the smoothed spectral envelope. Forced alignment timed the low verses well and failed on long, belted notes. Glides such as `/j/` and `/w/` show clearly as patches that move between 1 and 3 kHz.

Transcribe the voice alone and in the full mix. A phrase misheard at every repeat usually has one syllable in the wrong place: a "you" marked 0.1 s early turned "where you are" into "way harder" until it moved. Recognition only proves diction. Whether it sounds like a person is for the user to hear.

## Check the take before the mix

- **Never clone wet/separated stems for dry TTS takes**: source-separated `vocals` stems carry hall reverb and separation phase artifacts that zero-shot TTS bakes directly into the dry voice. Start from a studio-dry voice anchor; when fast conversational TTS pace would force `>2.5x` vowel stretching, cleanly time-stretch the dry anchor (`0 st`) before cloning so generated phrases arrive near singing length.
- **Blind-listen to candidate takes and maintain dual-register sung anchors**: never select takes by F0 median alone (speech-cloned models prompted for low notes without a sung audio prefix often fall back into flat spoken narration). Audition candidate takes by ear, and keep both a high lyrical sung anchor and a low chest-mix whisper-croon anchor when a song spans low conversational verses and high sustained hooks.
- **Calibrate sparse vocal chops by active-region RMS**: intermittent hooks and chops (e.g., 1.5 s active per 4-bar cycle) sit `6–10 dB` higher during sounding windows than across a full-section average; calibrate against active sounding RMS, never a silence-diluted section mean.
- **Unvoiced-only consonant borrowing**: when splicing a cleaner plosive or aspirated onset (`/tʰ/`, `/kʰ/`) from another phrase of the same voice, cut strictly inside the `1:1` unvoiced closure/aspiration and hand off at or just before vowel onset. Never cut mid-vowel across opposite F2 coarticulation contexts (e.g., fronted vowel before `/k/` into rounded `/u/` before `/h/`) or across two independent PSOLA pulse clocks.
- **Three dry-take cleanup rules before reverb**:
  1. Shrink `100-250 ms` dead TTS stop closures (`~35-45 ms` natural closure) so connected phrases do not fracture.
  2. Tame `2.0-5.8 kHz` coalescent affricate bursts (`/tʃ/` across word edges, `affricate_ceiling_ratio ~ 0.40`) before high-shelf EQ or wideband compression so bursts cannot duck the following vowel.
  3. **Floor-only prosodic support (`apply_floor_prosody_rider`)**: unstressed English function words (`of`, `the`, `to`) sit `6-10 dB` below content words, yet pushing every syllable to `-2 dB` creates robotic machine-gun cadence. Lift voiced body only when it dips below roughly `-5.5 to -6.0 dB` of the phrase arch (`~140 ms` smoothing), leaving louder syllables untouched.
- **Incremental phrase caching (`IncrementalVocalRenderer`)**: cache short rendered phrases by `(phrase_id, start_s, fingerprint_data)` so single-line vocal edits recompute only the changed phrase in milliseconds and assemble the full timeline in RAM for `encode_preview_array`.

## Check the room

- Feed continuous stereo reverbs across phrase boundaries without syllable-by-syllable send pumping, and never sum short delayed copies (`15-35 ms`) into the Mid channel (which comb-filters held vowels).
- **Pure-Side near-field micro-chamber**: to wrap a dry mono verse lead in intimate proximity without distant hall wash, use a strictly Side-only (`Mid == 0`) `15-35 ms` decorrelated micro-chamber around `-18 to -22 dB` with slow pitch-safe modulation and a `450-2100 Hz` scoop (100% transparent in mono fold-down).
- **Front-to-back depth & full-mix Mid/Side match**: pair `50-90 ms` pre-delays and vocal-ducked sends (ducking wet tails `-5 to -8 dB` while dry syllables articulate so large cathedral halls bloom in rests without washing out consonants) on multiband-RT60 plate/cathedral returns with a solid `150-400 Hz` Mid dry core, scoop `400-2200 Hz` boxy Side buildup, and match `5-12 kHz` Side air against the original full mix via `setloom.anatomy.comparison.mid_side_balance`.
- **Pre-audition gate & zero-regression lock**: require `0` flags from `setloom.formants.audit_vocal_performance` across all phrases before auditioning. Once a section (such as a chorus or outro) is approved, verify sample-exact zero regression (`max(abs(diff)) == 0.0` past the boundary) on every subsequent edit to earlier sections.
