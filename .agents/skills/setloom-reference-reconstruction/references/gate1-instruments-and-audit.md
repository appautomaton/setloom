<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Performance and verification

## Build a section

For a new arrangement, start at the opening. Pair each part with its instrument and sends. Before extending a pattern, pick a detail you can follow in the recording, such as a moving overtone under a repeated note. Compare one or two bars at the same gain, first with the part exposed and then where the voices overlap. Use the original mix where a stem cuts off the tail or picks up another player.

| What sounds wrong? | What to inspect |
| --- | --- |
| Each stroke sounds alike. | Compare adjacent strokes at the same pitch. Does the quieter one take longer to speak, lose its upper harmonics sooner or ring into the next note? Match those changes before adjusting velocity again. |
| A chord buries the melody. | Follow the melody through the change. Check its register, duration and articulation before raising the whole chord. |
| The notes match but the timbre differs. | On a [linear spectrogram](../../../../docs/tooling.md#visual-audio-inspection), follow a partial as the melody changes pitch. Compare its strength against the fundamental at the attack and again during the sustain. Which peaks stay fixed? |
| The attacks match but the rhythm blurs. | In the band that rings, compare [how far the level falls](../../../../docs/tooling.md#rhythm-evidence) before the next stroke. Check Mid and Side separately. If the dry note stops on time, mute the returns one at a time. |
| The kick sounds too long. | Find a beat where the bass drops out. Compare the kick’s click, pitch fall and decay there before shortening the drum. |
| A part loses definition in the mix. | Follow its [position and reflections](placement.md) as the neighboring voice enters and stops. |

## Make edits audible

Choose a programmable instrument or sampler that can reproduce the gesture. See the [instrument APIs](../../../../docs/tooling.md#the-stack) for units and routing.

- With Surge XT, test pitch and attack on unfamiliar patches. Use `SurgePatch` for modulation and `part.plugin_events()` for controllers and bends. If a glide steps, check the host buffer and automation interval before adding MIDI points.
- For a sampler, solo the articulation and check chain selection, velocity layers and release. For synthesized drums, trace pitch and amplitude separately.
- Run `check_midi_drives_sound` on each instrument. It checks silence after note removal and transposition for pitched parts. Use `pitched=False` for unpitched drums. For overlapping chord tones, also test an exposed note. Move a trigger in time and check that its controls and sends follow.

Pass the rendered parts to the mixer as arrays, without saving them in between. Time a full render before you cache anything. The 41 parts of one six-minute replay took about 20 seconds to play, while saving them as WAV wrote 5.2 GB every round. For a part that is slow to render, keep a [compressed copy](../../../../docs/tooling.md#audio-files-and-write-amplification) while you revise, and render it again for the final export. Use `np.savez_compressed` whenever saving numeric analysis arrays.

A limiter shared by the whole mix changes every solo when one part changes. While revising, encode the mix and the parts you are working on. Encode the complete set of solos once, when the take is ready for review. Encode the finished mix with `encode_preview_array` at `vbr_quality=0`, and encode in-memory group sums and solos together with `encode_preview_arrays_parallel` at `vbr_quality=2`.

## Check the export

Allow enough lead-in to restore controllers, sustained notes and effects. Refresh dependent returns, sidechains and the master. When a phrase returns, check the same detail in a passage you didn’t use to tune the patch. If a shorter release clears one passage but cuts the next one short, check how the articulation and sends change between sections.

For each section, start with the original. What happens between attacks, underneath held notes and after the last release? Find each detail in the exported mix. If it disappears, solo the part and its return to distinguish masking from a missing gesture. If neither accounts for it, revisit the [transcription](gate0-score-and-layers.md).

Compare section loudness at a fixed gain. Use [comparison tools](../../../../docs/tooling.md#compare-rhythmic-and-spectral-differences) to investigate differences. Verify the [Booth](../../setloom-booth/SKILL.md) and preserve the reviewed take.
