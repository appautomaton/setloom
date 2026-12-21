<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# EURYDICE

Original music and continuous blown-glass light performance by **appautomaton**.
F minor · 125 BPM · 172 bars · 5:30.24 · 40 instrument and voice parts · 6 spatial returns.

Live stage: [https://eurydice.setloom.pages.dev/](https://eurydice.setloom.pages.dev/)

Two low notes sound three sixteenths apart and return every eight bars. A voice
gradually takes shape until the singer is close enough to hear her turn from C
to A♭ and G. When the footsteps resume, the third note never sounds: the hats
draw back over two beats where G belongs. Forty bars later, the instruments
inherit her exact pacing and carry the phrase into daylight while the last
brass chord releases from the bottom up.

## Repository layout

| Path | Contents |
| --- | --- |
| `source/score/` | 40 numbered editable MIDI tracks plus `ensemble.mid`. |
| `source/code/` | Composition (`score.py`), filter automation (`conduct.py`), synthesis & sampling (`voices.py`, `kit.py`), spatial mix (`mix.py`, `perspective.py`), mastering (`master.py`), and studio page builder (`page.py`). |
| `source/patches/` | 17 editable Surge XT `.fxp` oscillator programs. |
| `show/` | Continuous widescreen blown-glass VJ stage built on `@appautomaton/setloom@0.1.0` (`tubeMorph`, `makePlayer`, `MultiSolo`), WebGL optical atmosphere with Canvas 2D fallback, 12 articulated instrument pads, 46-track timeline, `1200 × 630` social card generator (`social.mjs`), and Chrome verification suite (`verify_stage.mjs`). |
| `artwork/` | Cover prompt (`plate-prompt.txt`), editable typography layout (`cover.cjs`), and sleeve notes. Rendered PNG/SVG prints and audio masters stay untracked locally. |

## Sound sources

The renderer combines the 17 Surge XT programs in `source/patches/` with
locally installed Ableton Live 12 Factory Packs (including Voice Box, Upright
Piano, Orchestral instruments, Drum Machines, Drum Essentials, Drive and Glow,
Beat Tools, Build and Drop, Mood Reel, and Bricasti M7 impulse responses). No
third-party reference recording enters the renderer.

## Rebuilding the score and light performance

Run from the Setloom repository root with the project environment active. Keep
rendered audio and generated pages under `tmp/`.

```sh
# 1. Regenerate MIDI (omit to preserve direct edits to source/score/*.mid)
uv run --no-sync python music/eurydice/source/code/score.py

# 2. Extract 46-stem envelopes, conduct.py curves, waveforms, and MP3 seek indices
uv run --no-sync python music/eurydice/show/extract_cues.py \
  --media-dir tmp/eurydice --out tmp/eurydice/vj-stage/cues-data.json

# 3. Render the 1200 × 630 sRGB social share card
node music/eurydice/show/social.mjs

# 4. Build both offline (stage/) and Cloudflare Pages CDN (stage-web/) bundles
uv run --no-sync python music/eurydice/show/build.py \
  --media-dir tmp/eurydice \
  --cues tmp/eurydice/vj-stage/cues-data.json \
  --social music/eurydice/show/artwork/eurydice-social.png \
  --out tmp/eurydice
```
