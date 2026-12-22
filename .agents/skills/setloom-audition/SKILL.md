---
name: setloom-audition
description: Build a Setloom Booth, the local page on which we review a song of our own or compare a reconstruction with its reference, or a Setloom Film, the page that publishes a song. Also use for stem solos, passage loops, short listening clips and Pages staging.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Booth and Film

**Setloom Booth** is for us: a DJ table in the browser where we listen, compare and find fault. **Setloom Film** is for the public: a page whose picture moves with the song's own notes. A song is reviewed in the Booth and published as a Film.

Deliver a self-contained `index.html` at the song's root that opens directly via `file://` with no local server, npm project or network dependency. Playback starts only on user action.

## Booth

- Pass the versions you have and the Booth picks its form. `build_studio_page` needs no other setting:

  | The work | `editions` | What opens |
  | --- | --- | --- |
  | A song of our own | One, the current mix | One deck. Nothing to compare, so no crossfader. |
  | A reconstruction | **Reference**, then **Replay**, with `default_edition` on the replay | Two decks in step. The crossfader switches at the same moment of the song. |
  | Several mixes of one song | Three or more | The first on the left deck, the chosen one on the right. |

- A part can be compared only when both versions have a recording of that part alone. In `PartSpec.stems`, list an edition only when that is true. Leave it out when the source separation gives a broader stem, such as all synths together, or when the replay plays several source parts as one. The page then marks the comparable parts `A/B`, plays the others where they exist, locks the crossfader and says why. Never point a part at a broader stem to fill the gap.
- A reconstruction opens paused on Replay, at matched loudness. Keep superseded trials off the page and say in `footnote` that separated stems are estimates. Verify with `setloom audition verify <song> --reconstruction <ref_rel> <replay_rel>`.
- Give every part a `group` and every passage a `section` and a `focus`, the one thing to listen for. Parts become pads that light up with their notes, so pass their MIDI. Link a [separated-estimates index](../../../docs/tooling.md#review-separated-parts) (`estimates_href="estimates/index.html"`) when source stems are part of the study.
- For short in-chat checks, export a single clip with [`setloom audition clip`](../../../docs/tooling.md#short-listening-clips).
- Encode preview audio as dynamic-bitrate VBR (`encode_preview`, `encode_preview_array` piped directly from RAM without temp lossless writes, `encode_mp3_preview` at `-q:a 2`, or `encode_aac_preview` with calibrated encoder VBR). Identical previews across sibling rooms share disk blocks automatically via hardlinks. Omit lossless downloads and per-stem download links.
- The Booth looks the same for every song. Do not restyle it per song. Improve it in `src/setloom/audition/default.*` instead. Use a custom `audition/index.html.in` template only when a study needs another layout.

## Film

Each Film is a separate project with its own picture. Going online needs the user's word each time.

Run `node packages/setloom/scripts/build.mjs` and `node packages/setloom/bin/setloom.mjs page <mix> --title "Song title" --out tmp/<song>/listen` from the repository, then verify that directory. Use a fresh output directory. With `--midi <score folder>` the page shows a full-screen picture that follows the notes, and `song.js` beside it holds the recipe to direct. The bundled page reads a real amplitude envelope and uses no external fonts or scripts.

For a song-led page, [Aperture and Folio](../../../packages/setloom/guides/player.md#choose-or-extend-a-listening-template) pair the same player with different page layouts and score-driven scenes. Choose one for the piece or supply a custom painter. Keep timing, stem groups and cues in song source. For a full-screen picture that follows the notes, run `node packages/setloom/bin/setloom.mjs catalog` to see every form, look and palette, and read the [visuals guide](../../../packages/setloom/guides/visuals.md). A reconstruction is still reviewed in the Booth.

References:

- [Studio schema and custom widgets](references/studio-kit-and-tokens.md): `build_studio_page` parameters, `presentation` schema, and the tokens and `SetloomAudition` JS primitives for custom templates.
- [Audition contract and Pages staging](../../../docs/audition.md): `AudioOption` units, custom template slots, `Transport` API, path containment and `publish_audition_pages.py`.
