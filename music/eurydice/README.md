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
| `source/code/` | Composition (`score.py`), filter automation (`conduct.py`), synthesis & sampling (`voices.py`, `kit.py`), spatial mix (`mix.py`, `perspective.py`), and mastering (`master.py`). |
| `source/patches/` | 17 editable Surge XT `.fxp` oscillator programs. |
| `artwork/` | Cover prompt (`plate-prompt.txt`), editable typography layout (`cover.cjs`), and sleeve notes. Rendered PNG/SVG prints and audio masters stay untracked locally. |

## Sound sources

The renderer combines the 17 Surge XT programs in `source/patches/` with
locally installed Ableton Live 12 Factory Packs (including Voice Box, Upright
Piano, Orchestral instruments, Drum Machines, Drum Essentials, Drive and Glow,
Beat Tools, Build and Drop, Mood Reel, and Bricasti M7 impulse responses). No
third-party reference recording enters the renderer.

## Rebuilding the score

Run from the Setloom repository root with the project environment active. Keep
rendered audio under `tmp/`.

```sh
# Regenerate MIDI (omit to preserve direct edits to source/score/*.mid)
uv run --no-sync python music/eurydice/source/code/score.py
```
