---
name: setloom-booth
description: Build a Setloom Booth, the local page on which we review a song of our own or compare a reconstruction with its reference. Use for A/B comparison, matching separated stems to the parts that rebuild them, solos, passage loops and short listening clips. For the public page of a finished song, use setloom-show.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Booth

The Booth is the page where we listen to a song and look for what is wrong with it. It is laid out like a DJ controller, with the waveform on top and a pad for every part below. When the song has passed here, we can publish it as a [Show](../setloom-show/SKILL.md).

`build_studio_page` writes the Booth as one `index.html` at the song's root. It opens from disk without a server or a network, and nothing plays until someone presses play.

## One version or two

The Booth counts the `editions` we pass and sets itself up to match, so there is no mode to choose.

| What we are reviewing | `editions` | What opens |
| --- | --- | --- |
| A song of our own | The current mix | One waveform and the pads |
| A reconstruction | **Reference**, then **Replay** | The reference above and the replay below on one waveform. Keys A and B switch between them and keep our place in the song |
| Several mixes of one song | Three or more | The first mix stays above, and the one we pick is drawn below |

For a reconstruction, set `default_edition` to the replay, so that the page opens paused on it, and match the loudness of the two mixes. Leave earlier trials off the page. Then check the pair:

```sh
setloom audition verify <song> --reconstruction <ref_rel> <replay_rel>
```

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

Every pad has a number, and people will say "12 is too loud" instead of the name. Look it up on the page that they heard, before building it again:

```sh
setloom audition parts <song> 12     # its name and id, its group, its recordings and its MIDI file
```

The builder gives out the numbers and keeps them when it writes over the old `index.html`, so 12 is still the same part in the next round, even in another group. A new part takes the next free number, and the number of a part that we removed is not used again. Use the number and the name together when we report back.

## What else goes on the page

- **Parts** light their pads with their notes, so pass the `midi` of each one. A part without MIDI follows the level of its recording. Keep names short, because they have to fit on a pad.
- **Passages** are the places we jump to. Give each one a `section` and a `focus`, one sentence that tells the listener what to listen for there.
- **Audio** goes in as VBR previews from `encode_preview`, `encode_preview_array`, `encode_mp3_preview` or `encode_aac_preview`. `encode_preview_array` takes the samples from memory, so no lossless file has to be written first. Leave lossless files and stem downloads off the page.
- **Source stems** that are part of the study get a [page of their own](../../../docs/tooling.md#review-separated-parts), which we link with `estimates_href="estimates/index.html"`.

The page chooses the colours and the arrangement of the pads itself, and it looks the same for every song, so that we only have to learn it once. When it needs to be better, change it in `src/setloom/audition/default.*`, where every song gets the improvement. A study that needs another layout altogether can bring its own `audition/index.html.in`.

For a quick check in chat, [`setloom audition clip`](../../../docs/tooling.md#short-listening-clips) cuts one short clip, and we don't need a page.

## Read more

- [Studio schema and custom widgets](references/studio-kit-and-tokens.md): what `build_studio_page` takes, the `presentation` schema, and the parts of the player that a custom template can use.
- [Booth and audition reference](../../../docs/audition.md): time offsets, preview loudness, the `Transport` API and the rules for file paths.
