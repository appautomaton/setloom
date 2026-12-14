<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Reference reconstruction

Transcribe the music into playable parts. A close match between the performed
score and the recording is strong evidence for the transcription. Several
voicings, patches or signal paths can produce a similar sound, so describe
what you recovered without claiming access to the original session.
Use [Workflow](workflow.md) for auditions and listening feedback.

## Representation and provenance

Use the recording to work out notes, timing, articulation, dynamics and
instrument behavior. A measured onset can locate a drum hit. A pitch trace
can reveal the interval and timing of a bend. Keep those details in the
score or its controls so the instrument can play them.

For example, a bass note may dip on every kick. Check whether the pitch
continues through the dip and what happens when the kick drops out. If the
player holds one note and the kick ducks the bass, write the held note and
drive the compressor from the new kick. If the bass attacks again, score
the new attack. Copying the stem's level into a fader would hide the
difference.

When in doubt, trace what makes the sound. Move a note or mute a hit in a
scratch render. Its attack, pitched body and sends should follow the edit.
Allow for earlier notes ringing out. If the old phrase still plays, check
the sample, instrument layers and control data. A renderer can reproduce a
line from stored spectral peaks even after the original file is gone.

Play the score with instruments, independent samples or new vocal takes.
Keep the recording and separated audio for analysis and labelled comparisons.
If the brief also calls for sampling or acoustic resynthesis, identify those
parts separately. Judge transcription accuracy on the parts the score plays.

Distinguish separated estimates, inferred parts, re-performed instruments, and
authored additions in source and review labels. Separator labels and levels do
not establish independent players, prominence or original faders. Use estimates
to locate and attribute evidence; judge timbre, weight and space in the original
mix. A strong estimate may duplicate another; a weak one may omit an important
gesture. Reconcile shared content before rendering it as another part, revisiting
ownership as evidence changes. Full-mix measurements describe combined activity
until a narrower interpretation is supported.

A separated synth estimate can contain several voices and effects. Choose a
representation from behavior across the phrase:

| Source behavior | Editable representation |
| --- | --- |
| Independently moving melody, harmony or response | Notes and a distinct voice when supported. |
| Oscillators, harmonics or detune within one gesture | Instrument layers sharing the performance. |
| Continuing amplitude, filter or pitch movement | Controls, envelopes or modulation. |
| Delayed responses and spatial decay | Effects and their automation. |

Several model notes may describe one sound; one estimate may contain several
parts. Harmonic spacing alone neither proves a separate voice nor justifies
deleting an octave. Compare attacks, co-movement, envelopes and exposed repeats.

## When a layer seems to be missing

Start where the difference is easiest to hear. Include the lead-in and the
release. Listen for what enters, changes or disappears. Then compare aligned
plots of the mixes at comparable loudness. A long window separates close
pitches. A short one reveals attacks that blur together in the longer view.

- **A line moves against the chord.** Follow its pitch and attacks through
  an exposed repeat. If it moves independently, give it its own notes.
  If the partials rise together, try a bend or filter sweep on the existing
  voice. Check the bass, percussion and effects for the same motion.
- **The notes match but the sound stays flat.** Compare the attack, sustain
  and release separately. Check which harmonics open up on accents and
  whether the pulse continues between strikes. Try the same phrase with a
  different patch or articulation before doubling it.
- **The gaps sound empty or crowded.** Inspect both channels and the stereo
  width. Mute the dry part and its returns separately. An echo may fill a
  rest, or a long release may hide the next entrance.

For a long arrangement, `setloom.anatomy.triage.spectral_residual_audit`
can flag time ranges with less energy in the replay. It averages power across
channels and includes the final partial window. Use shorter windows for
fills and check stereo placement directly.
A different instrument can fill the same band, so also inspect passages with
similar levels. Never mix the audio difference back into the performance.

For individual peaks, pass aligned, level-matched arrays to
`setloom.anatomy.comparison.spectral_gaps(reference, replay, sample_rate)`.
It compares power near the same pitch. Subtracting waveforms would leave a
large difference even for identical notes played with different phases.
Check `nearby_s` first. A match one hop earlier or later can indicate a
timing or envelope difference. A persistent gap may be a missing note,
one of its harmonics, or a change in stereo placement. Compare mid and
side separately and trace the pattern back to a part. Counts depend on
level, window length and timbre. They cannot measure note accuracy.

Pitched-ridge checks miss broadband percussion, off-beat accent ratios,
low-end decay clearance between kicks and the room or noise floor in quiet
slots. When the groove or texture feels stiff even though the notes match,
compare bar-folded subdivision energy with
`setloom.anatomy.comparison.groove_grid(reference, replay, sample_rate, bpm=..., grid_origin_s=...)`
alongside `setloom inspect --view rhythm`. Check whether off-beat anticipation
slots drop below the original, whether sub decay spills into rest slots and
whether quiet mid-high gaps fall into a dry vacuum.

Change the suspected cause and compare the same passage again, first in
isolation and then in the ensemble. Check another occurrence before applying
the fix across the song. Keep unresolved interpretations with the score.

## Choose evidence for the question

| Question | Useful evidence | Interpretation limit |
| --- | --- | --- |
| Did pitch move or another voice enter? | Spectrogram and raw pitch/onset activations. | A ridge may be a harmonic, modulation product, or effect. |
| Is this a fresh strike or a continuing pulse? | Short-window rhythm and onset evidence. | Energy peaks and grid points do not prove retriggers. |
| Did a source part disappear? | Original mix and relevant separated estimates. | A separator may lose content or share it across outputs. |
| Why does an unwanted sound remain? | Current rendered passage, contributing tracks, effects, and routing. | Muting one layer does not remove every source of a similar sound. |
| Why does a new instrument feel different? | Notes, controller routing, excitation, partial relationships, envelopes and release. | Correct notes do not validate a sound model; the performer must realize the gesture. |
| Why is the mix thin, muddy or crowded? | Original and rebuilt phrases in ensemble, then contributing parts, levels and returns. | Added layers or a matched average spectrum can conceal omitted, duplicated or misrepresented gestures. |

Automation locates passages, exposes evidence and executes understood operations.
The primary agent must render and visually read the relevant time- and
frequency-domain views ([visual inspection](tooling.md#visual-audio-inspection)),
comparing the original, separated estimates and rebuilt passage. A plot saved to
disk without visual inspection, a summary metric or decoded MIDI does not perform
that comparison. Use auditory perception when available; viewing plots or playing
audio does not establish hearing, and coarse auditory perception cannot
substitute for visual inspection of spectrogram, spectrum, rhythm and stereo plots.

Inspect complete phrases, their development and transitions. Focus close analysis
on distinct gestures and ambiguities; check returns before reusing a recovered
pattern. Zoom into individual attacks, durations, overlapping voices and partials
where needed, then verify their relationships in the complete phrase. Use solos
to diagnose; judge their contribution in ensemble.

For a persistent mismatch, locate where source behavior diverges: separated
evidence, musical interpretation, instrument response or mix interaction. Test
that explanation against the source before changing parameters. If the model
cannot express the gesture, revise its representation before compensating with
gain, equalization or additional layers. Keep the supporting passage, cause and
material uncertainty with the track so work can resume.

[Tooling](tooling.md) defines analysis units and runtimes. Keep file seconds,
excerpt offsets, frame times, and MIDI ticks distinct. A small spectrogram hop
does not undo long-window smearing, and separately normalized excerpts can hide
the relative levels that matter in the mix.

Basic Pitch, MuScriptor, Kong and fusion produce candidates. If a short note
appears in one pass and disappears in another, check its attack and harmonics
in the original mix. Lossy encoding and [decoder settings](tooling.md#separation-and-transcription)
can change a detection. Without ground-truth notes, do not report a
note-recovery percentage.

### Checking a transcription model

When a part is hard to decode, play a known MIDI phrase through a similar
patch and transcribe the isolated render. Include a fast figure, a held
note or a bend if that is where the detector struggles. Reuse the same
audio when comparing settings.

Check attack timing separately from pitch. A detector may catch a strike
on time but assign it to a harmonic. Group simultaneous chord tones for
the timing check. For the note check, pair each prediction with at most
one scored note of the same pitch within a stated onset tolerance. Count
each scored note once. Compare the share of scored notes recovered with
the share of predictions that matched. Inspect the extras and misses.
The results describe that render and patch. A separated mix can behave
differently.

## First audition

Use the original recording as the sole fidelity reference on every revision.
Compare the same passage at matched loudness in the original full mix and
the current replay. Use an estimate to locate a detail, then check its
prominence in the recording. Keep prior renders for internal troubleshooting.
The [listening page](../.agents/skills/setloom-audition/SKILL.md) opens paused
on Reference and offers the current Replay at the same playhead position.

Present a coherent performance of the commissioned scope once its defining
phrases, principal voices, groove and entrances/exits have supported
interpretations, and demonstrated material mismatches have been corrected.
Check from the original toward the reconstruction for content no implemented
part explains. Neither a fixed number of analysis passes nor a similarity score
decides readiness.

Include the timbral movement and articulation that carry musical identity:
bass breathing, synth pulses, drum weight and spatial responses can matter as
much as pitch. Prioritize differences that alter identity, groove or development;
quiet supporting detail should retain its role in the source. Exact presets or
fine effect tails can remain approximate where they do not change the gesture.
Disclose unresolved material uncertainty.
Continue close investigation where it could change the performance; do not
delay a useful audition solely to reproduce every synthesis detail. The human
judges the result; the agent owns evidence-based corrections before delivery.

## Instrument reinterpretation

Identify what carries the melody, pulse, and expression in the source, and decide
how the target instrument will carry those roles. A held synth note may contain
amplitude pulses that need separate piano strikes. Other gestures need sustained
tone, overlap, pedal, or dynamic shaping. Preserve recurring phrase identity when
it matters to the brief; keep additional composition distinguishable from a swap.

Choose touch, note length, density, and timing to realize the intended gesture.
Inspect the rendered phrase against that intent, including its interaction with
the accompaniment. Fixed event counts, constant density, and random timing offsets
do not establish musicality. An otherwise supported score needs re-transcription
when evidence exposes a specific gap, not whenever its new performance fails.

Check the target instrument's actual response to velocity, expression, pitch
bends, pedal, and release. Keep musical preferences scoped to the current brief;
a request for fast piano in one track is not a rule for every performance.

For reconstructing tone and modulation on either the original instrument type or
a new one, read [Sound, gesture and control](../.agents/skills/setloom-expressive-arrangement/references/expressive-controls.md).
