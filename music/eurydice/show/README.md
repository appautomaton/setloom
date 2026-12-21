<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# EURYDICE · Blown-Glass Light Performance

Widescreen continuous stage for **EURYDICE** built directly on
[`@appautomaton/setloom@0.1.0`](https://www.npmjs.com/package/@appautomaton/setloom)
(`SetloomAudition.tubeMorph`, `makePlayer`, `MultiSolo`, `bindKeyboard`, and
`formatTime`).

- **Visual architecture:** 13 parametric 3D blown-glass sculptures morphing
  continuously across all 172 bars (`eurydice-scenes.js`), layered over a
  subtle audio-reactive WebGL dark-room phosphor backdrop with exact-parity
  Canvas 2D fallback (`gl-stage.js`), 4 floating rotary filter arcs driven by
  `conduct.py`, 6 vertical spatial return filaments, and 12 part-by-part
  articulated glowing instrument pads (`svg-stage.js`) that reflow cleanly into
  a tactile 3×4 grid on portrait phones.
- **Dynamic 10-color palette:** shifts across the 15 acts from obsidian ice and
  iris through rose-pearl at 2:51 and arctic frost at 3:20–3:31 before
  permanently bleaching into alabaster ivory and molten amber from 4:08 onward.
- **46-track timeline:** scrollable studio console below the stage with family
  filters, color-matched stem waveforms, `Next sound` jump-over-silence, and
  synchronized multi-stem layering (`MultiSolo`, up to 4 stems over HTTP;
  exclusive single-stem solo directly over `file://`).
- **Dual builds (`build.py`):**
  - `--offline-only`: inlines `packages/setloom/dist/browser/setloom.js` for
    zero-network `file://` viewing.
  - `--web-only`: loads pinned
    `https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.1.0/dist/browser/setloom.js`
    and injects Open Graph + Twitter Card tags referencing `eurydice-social.png`.
