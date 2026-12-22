---
name: setloom-booth
description: Build a Setloom Booth, the local page on which we review a song of our own or compare a reconstruction with its reference. Use for A/B comparison, stem solos, passage loops and short listening clips. For the public page of a finished song, use setloom-show.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Booth

The Booth is the page where we listen to a song and look for what is wrong with it. It looks and works like a DJ table. When the song has passed here, we can publish it as a [Show](../setloom-show/SKILL.md).

`build_studio_page` writes the Booth as one `index.html` at the song's root. It opens from disk without a server or a network, and nothing plays until someone presses play.

## One deck or two

The Booth counts the `editions` we pass and sets up the table to match, so there is no mode to choose.

| What we are reviewing | `editions` | What opens |
| --- | --- | --- |
| A song of our own | The current mix | One deck, without a crossfader |
| A reconstruction | **Reference**, then **Replay** | Two decks that run in step, with a crossfader that keeps our place in the song |
| Several mixes of one song | Three or more | The first mix on the left deck, and the one we pick on the right |

For a reconstruction, set `default_edition` to the replay, so that the page opens paused on it, and match the loudness of the two mixes. Leave earlier trials off the page. Then check the pair:

```sh
setloom audition verify <song> --reconstruction <ref_rel> <replay_rel>
```

## Which parts can be compared

We can compare a part only when both versions have a recording of that part alone, and often one of them doesn't. Source separation may give us all the synths in one stem, or the replay may play two source parts as one. List an edition in `PartSpec.stems` only when its recording holds that part and nothing else.

The Booth marks the parts that both versions have with `A/B`. It plays every other part on the deck that has it, locks the crossfader and says which version has no recording. If we gave such a part a broader stem to fill the gap, we would be judging it against different music.

Separated stems are estimates even when they are clean, so say that in `footnote`.

## What to put on the table

- **Parts** become pads that light up with their notes, so pass the MIDI of each one, and a `group` to keep related parts together.
- **Passages** become the pads we jump with. Give each one a `section` and a `focus`, which tells the listener the one thing to listen for.
- **Audio** goes in as VBR previews from `encode_preview`, `encode_preview_array`, `encode_mp3_preview` or `encode_aac_preview`. `encode_preview_array` takes the samples from memory, so no lossless file has to be written first. Leave lossless files and stem downloads off the page.
- **Source stems** that are part of the study get a [page of their own](../../../docs/tooling.md#review-separated-parts), which we link with `estimates_href="estimates/index.html"`.

The Booth looks the same for every song, so that we only have to learn it once. When it needs to be better, change it in `src/setloom/audition/default.*`, where every song gets the improvement. A study that needs another layout altogether can bring its own `audition/index.html.in`.

For a quick check in chat, [`setloom audition clip`](../../../docs/tooling.md#short-listening-clips) cuts one short clip, and we don't need a page.

## Read more

- [Studio schema and custom widgets](references/studio-kit-and-tokens.md): what `build_studio_page` takes, the `presentation` schema, and the parts of the player that a custom template can use.
- [Booth and audition reference](../../../docs/audition.md): time offsets, preview loudness, the `Transport` API and the rules for file paths.
