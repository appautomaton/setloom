---
name: setloom-booth
description: Build or check a local Setloom Booth for listening to a mix, comparing versions, matching stems to parts, soloing instruments or looping a passage. Use setloom-show for a finished song's public page.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Booth

Use `build_studio_page` to write `index.html` in the song folder. It opens paused from disk. Each `EditionSpec` supplies a mix. Each `PartSpec` supplies a pad.

## Which mixes to share

Listen to the candidates first. Check the passage the listener named, the lead-in, the tail and a repeat in a different section. A track number gives us a place to start. When the feedback concerns the whole mix, check the other parts, their levels, stereo placement and effects in context. A change to one solo can leave the full mix sounding much the same.

For a reconstruction, match listening levels and share the reference and the strongest replay. Keep working trials private. If none addresses the feedback, keep working. Offer more versions when the listener asks to compare them or has a musical choice to make between distinct takes.

| Review | `editions` in display order | Controls |
| --- | --- | --- |
| Our song | Current mix | One waveform |
| Reconstruction | Reference, replay | A above, B below. Press `A` to switch between them. |
| Several mixes | Three or more | One row per mix. Press its letter to select it. |

Click a version button to switch at the current time. Click the large waveform to hear that version at the point you clicked. Drag it to scrub the current version. Paused playback stays paused.

Set `default_edition` to the replay. To check the reference and replay paths, run

```sh
setloom audition verify <song> --reconstruction <ref_rel> <replay_rel>
```

For other layouts, run `setloom audition verify <song>`. Open the generated `file:///` page at desktop and narrow widths. Check that the buttons line up with the waveforms. Click away from the playhead, then switch versions by button or key. The first action should move the playhead and the second should keep the new time.

## Clip time and song time

When someone says “0:09”, start at nine seconds on the page they heard. For a reel of excerpts, use the cut list to find that instant in the full song. Keep the same cuts and playback gains across versions. Give each passage a short `section` label and use `name` or `focus` to identify any time taken from the original song.

For a solo comparison, check what each side contains. A filtered excerpt can include nearby instruments and reverb. A dry solo can leave its reverb on a separate return. Check both full mixes before attributing that difference to the instrument.

## Say which stem became which parts

Source separation often gives us one synth stem, and we rebuild it as five or six instruments. The page cannot guess that, but whoever transcribed the song knows it, so we declare it with `GroupSpec`:

```python
groups = [
    GroupSpec(
        id="synth",
        name="Synth",
        parts=["low-chords", "second-lead", "arpeggio"],  # PartSpec ids, in the order of the pads
        stems={"ref": "estimates/synth.mp3"},             # what they are compared with
        stem_gains={"ref": headgain},                     # the gain that matches it to the mixes
        role="The stem also holds some of the vocal reverb.",
    ),
    GroupSpec(id="returns", name="Returns", parts=["room", "delay"]),  # the original has no stem for these
]
build_studio_page(..., parts=parts, groups=groups)
```

On the page, the stem of the original becomes a white bar as wide as the pads that were made from it. Pressing the white bar plays the stem. Pressing the coloured bar below it plays our parts together. The builder mixes them from their recordings into `audition/group-<id>-<edition>.mp3`, which works only when every part of the group has a recording. It does the same for the original when we name no stem and every part has one of its own, so the white bar is then the sum of those. A script that checks the files of the song has to expect these. A group of one part needs no such file, because the stem is then compared with that part directly. When one part is chosen and we switch to A, the original answers with the whole stem and says so.

- Put each part in one group only, the one whose stem holds most of it. Groups are about where a part came from in the original, which may differ from how we would sort our own tracks.
- When separation also gave us a clean stem for a single part, such as the kick inside the drums, list it in that part's own `PartSpec.stems`. Its pad gets a small white bar, and the group keeps its own.
- An estimate can catch a part in one passage and lose it in the next. Give a part its own stem only when that stem follows it through the song. Otherwise let the group answer for it, and say in `role` where the stem falls silent.
- When one group needs two stems of the original, add them up first with `sum_recordings([(path, gain), ...], target)`. Stems from different models can hold the same sound twice, so listen to the result.
- Leave `stems` out when the original has nothing for the group. The missing white bar tells the listener that there is nothing to compare. A stem that mostly holds something else would only make us judge the part against different music.

Separated stems are estimates even when they are clean, so say that in `footnote`.

## When the listener says a number

Keep the listener's description separate from our diagnosis. If they name a pad and a time, check what plays there before naming the sound or its cause.

Every pad has a number, and people will say "12 is too loud" instead of the name. Look it up on the page that they heard, before building it again:

```sh
setloom audition parts <song> 12     # its name and id, its group, its recordings and its MIDI file
```

The builder gives out the numbers and keeps them when it writes over the old `index.html`, so 12 is still the same part in the next round, even in another group. A new part takes the next free number, and the number of a part that we removed is not used again. Use the number and the name together when we report back.

## What else goes on the page

- **Parts** light their pads with their notes, so pass the `midi` of each one. A part without MIDI follows the level of its recording. Keep names short, because they have to fit on a pad.
- **Passages** mark places to jump to. A short listening cue such as “Snare decay after the last hit” is enough for `focus`.
- **Audio** goes in as VBR previews from `encode_preview`, `encode_preview_array`, `encode_mp3_preview` or `encode_aac_preview`. `encode_preview_array` takes the samples from memory, so no lossless file has to be written first. Leave lossless files and stem downloads off the page.
- **Source stems** that are part of the study get a [page of their own](../../../docs/tooling.md#review-separated-parts), which we link with `estimates_href="estimates/index.html"`.

Keep audio paths, cues and routing in the song's builder. Fix shared layout and controls in `src/setloom/audition/default.*` and cover the behavior in `tests/audition_transport.mjs`. Each HTML page carries its own player, so rebuild the affected pages from the existing media after a UI change. A study that needs a different layout can supply `audition/index.html.in`.

For a quick check in chat, [`setloom audition clip`](../../../docs/tooling.md#short-listening-clips) cuts one short clip, and we don't need a page.

## Read more

- [Studio schema and custom widgets](references/studio-kit-and-tokens.md): what `build_studio_page` takes, the `presentation` schema, and the parts of the player that a custom template can use.
- [Booth and audition reference](../../../docs/audition.md): time offsets, preview loudness, the `Transport` API and the rules for file paths.
