---
name: setloom-audition
description: Design, build, or revise directly openable local HTML auditions and listening rooms. Use for A/B version comparisons, stem contribution solos, passage loops, MIDI inspection, song-specific design tokens, and Pages staging.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Audition Rooms

Deliver a self-contained `index.html` at the song's root that opens directly via `file://` with no local server, npm project or network dependency. Playback starts only on user action.

- Ground the room in the listening question: matched-loudness A/B comparison, contribution-level stem solos, passage loops or MIDI inspection. For short in-chat checks, export a single clip with [`setloom audition clip`](../../../docs/tooling.md#short-listening-clips).
- For reconstruction, offer **Reference** and **Replay** as the two full mixes and open paused on **Replay** (`default_edition="play"`) with **Reference** right beside it at matched loudness and shared playhead. Keep superseded trial versions off the page and label separated estimates clearly where soloable. Verify with `setloom audition verify <song> --reconstruction <ref_rel> <replay_rel>`.
- Expose independent performance parts and spatial returns as soloable lanes grouped via `PartSpec.group` (with macro-section tabs via `PassageSpec.section`). When a reconstruction also needs a pure-instrumental audition alongside the strict two-edition `Reference`/`Replay` contract, expose the summed instrumental bus as a standalone soloable `PartSpec` linked to `ensemble.mid`. Link a [separated-estimates index](../../../docs/tooling.md#review-separated-parts) (`estimates_href="estimates/index.html"`) when source stems are part of the study. Disable missing counterparts explicitly without silent fallback.
- Encode preview audio as dynamic-bitrate VBR (`encode_preview`, `encode_preview_array` piped directly from RAM without temp lossless writes, `encode_mp3_preview` at `-q:a 2`, or `encode_aac_preview` with calibrated encoder VBR). Identical previews across sibling rooms share disk blocks automatically via hardlinks. Omit lossless downloads and per-stem download links.
- Compose shared primitives with song-owned visual identity: pick or customize a dual-polarity preset (`obsidian-club`, `midnight-slate`, `warm-studio`, `linen-acoustic`), `:root` tokens, `extra_css`, `visual_shader`, `visual_fps` (default `24`, sleeping at `0fps` when paused or offscreen), `default_waveform_mode`, or `extra_script` (`SetloomStageRenderer` / `SetloomRoom`) on top of `build_studio_page` (`<song>/audition/build_page.py` or `studio.json`). Use a custom `audition/index.html.in` template only when a study needs a bespoke DOM layout.

For a single mix with no comparison tools, run `node packages/setloom/scripts/build.mjs` and `node packages/setloom/bin/setloom.mjs page <mix> --title "Song title" --out tmp/<song>/listen` from the repository, then verify that directory. Use a fresh output directory. With `--midi <score folder>` the page shows a full-screen picture that follows the notes, and `song.js` beside it holds the recipe to direct. The bundled page reads a real amplitude envelope and uses no external fonts or scripts.

For a song-led page, [Aperture and Folio](../../../packages/setloom/guides/player.md#choose-or-extend-a-listening-template) pair the same player with different page layouts and score-driven scenes. Choose one for the piece or supply a custom painter. Keep timing, stem groups and cues in song source. For a full-screen picture that follows the notes, run `node packages/setloom/bin/setloom.mjs catalog` to see every form, look and palette, and read the [visuals guide](../../../packages/setloom/guides/visuals.md). For reconstruction, retain the Studio comparison and verification contract.

References:

- [Studio schema, design tokens and custom widgets](references/studio-kit-and-tokens.md): `build_studio_page` parameters, `presentation` schema, token palettes and `SetloomAudition` JS primitives.
- [Audition contract and Pages staging](../../../docs/audition.md): `AudioOption` units, custom template slots, `Transport` API, path containment and `publish_audition_pages.py`.
