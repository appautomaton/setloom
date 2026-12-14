<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Studio schema, design tokens and custom widgets

## Choose the right surface

1. **Declarative studio compiler (`build_studio_page` / `setloom audition build`)**:
   Supply `EditionSpec`, `PartSpec`, `PassageSpec`, and `tokens` (either in Python or
   `<song>/audition/studio.json`). Computes cached 3-band chromatograms, MIDI velocity
   capsules, size-guarded Base64 inline exports (`<= 64 KB`), and compatibility redirects.
   Keep `grid_origin_s` (bar-1 beat-0 grid alignment) distinct from `midi_offset_s`
   (`0.0` when `.mid` files already start at session `0.0s`; set only when `.mid` starts
   on musical beat zero).
2. **Low-level token-themed studio room (`build_page` without custom HTML)**:
   Supply `Session` + `styles` (CSS `:root` design tokens) + optional `presentation`
   keys. Unused panels stay hidden automatically:
   - Minimal `presentation={}`: clean header, transport bar, and flat view buttons.
   - Full study: edition × solo matrix, HiDPI waveform scrubber, passage loop pills,
     collapsible MIDI piano-roll inspector, and Blob-backed `.mid`/`.json` downloads.
3. **Bespoke layout (`audition/index.html.in` + custom CSS/JS)**:
   Use when a release or study warrants a custom spatial visualization (such as a
   multi-lane arrangement polygon map). Mount `SetloomAudition` primitives instead
   of rewriting media state, DPI scaling, or note hit-testing.

## Declarative `presentation` schema

For reconstruction, put Reference first in the editions list. Set
`default_edition="ref"` in `build_studio_page` or set the low-level session's
default option to the original full mix. Check that a fresh load opens paused
on that recording and offers only Replay as the other full mix.

All fields are optional; supply only what serves the listening question:

```python
from setloom.audition import (
    AudioOption,
    Session,
    build_page,
    midi_lane_summary,
    midi_notes_projection,
    spectral_lane_summary,
    waveform_summary,
)

presentation = {
    "eyebrow": "SETLOOM · SOUND-DESIGN CANDIDATE",
    "subtitle": "Concise musical framing for this audition.",
    "meta": ["124 BPM", "B minor", "3:47", "-8.41 LUFS"],
    "verdict": "Pending human listening review.",
    "question": "Focus on formant depth in 0:14–1:18 and bell decay after 3:04.",
    "duration_seconds": 227.02,
    "spectralWaveform": spectral_lane_summary(mix_m4a, points=360),  # or "spectralWaveforms": {option_id: [...]}
    "waveform": waveform_summary(mix_m4a),  # monochrome fallback or "waveforms": {option_id: [...]}
    "editions": [
        {"id": "ref", "label": "Reference", "mixOption": "original"},
        {"id": "play", "label": "Replay", "mixOption": "play-mix"},
    ],
    "parts": [
        {
            "id": "lead",
            "name": "Sequenced lead",
            "role": "Synchronized upper edge and accelerating release",
            "color": "#8fb8de",
            "options": {"ref": None, "play": "play-lead"},
            "spectral": spectral_lane_summary(lead_m4a),
            "unavailableLabel": "Replay only",
        },
    ],
    "passages": [
        {"id": "intro", "name": "Opening", "start": 14.0, "end": 78.0, "focus": "Two-cavity formant", "part": "lead"},
    ],
    "score": {
        "bpm": 124.0,
        "grid_origin_seconds": 0.0,
        "duration_seconds": 227.02,
        "parts": [
            {
                "id": "lead",
                "name": "Sequenced lead",
                "kind": "tonal",  # "tonal" | "drum" | "noise"
                "color": "#8fb8de",
                "midi": "source/midi/lead.mid",
                "notes": midi_notes_projection(root / "source/midi/lead.mid"),
            }
        ],
    },
    "downloads": [{"label": "Full MIDI", "path": "source/song.mid"}],
}
```

When a track has no stem solo audio (full mix + MIDI inspection only), set
`"options": {}` and `"spectral": midi_lane_summary(notes, duration_s=..., kind=...)`
on each entry in `parts`; the spectral console still renders register-colored
activity lanes with live playback progress and opens the corresponding MIDI lane on click.

For **pure full-mix A/B/C version comparisons without stems**, omit `parts` and pass
`"spectral": spectral_lane_summary(version_m4a)` on each item in `editions` (along
with optional `"note"`). The console automatically stacks each version as its own
spectral lane on the shared playhead, supporting `1–9` and `A` instant A/B flipping.

## Design tokens (`styles` parameter)

Override `:root` tokens to match the song's sonic material and polarity. Ensure
WCAG-legible contrast between `--audition-paper`/`--audition-surface` and
`--audition-ink`/`--audition-muted`, and pass resolved hex/`rgba()` values so
Canvas 2D primitives (`mountStemConsole`, `mountWaveform`, `mountPianoRoll`) render
crisp colors:

```css
:root {
  --audition-paper: #0a0f14;
  --audition-surface: rgba(18, 26, 34, 0.85);
  --audition-ink: #e7ecee;
  --audition-muted: #8fa0ab;
  --audition-line: rgba(143, 160, 171, 0.16);
  --audition-accent: #8fb8de;
  --audition-accent-ink: #0a0f14;
  --audition-glow: rgba(143, 184, 222, 0.08);
  --audition-spec-low: #d97848;   /* 20–250 Hz sub & bass warmth */
  --audition-spec-mid: #5ea3cf;   /* 250–2500 Hz harmonic core */
  --audition-spec-high: #c4ebff;  /* 2.5–8 kHz transient & air shimmer */
  --audition-wave-played: #dce6ee;
  --audition-wave-rest: rgba(143, 160, 171, 0.34);
  --audition-loop-fill: rgba(143, 184, 222, 0.16);
  --audition-roll-bg: #0d131a;
  --audition-roll-black-key: rgba(255, 255, 255, 0.03);
  --audition-roll-grid: rgba(143, 160, 171, 0.16);
  --audition-roll-bar: rgba(143, 160, 171, 0.42);
}
```

## Composable JS API for custom templates

Custom scripts receive `globalThis.SetloomAudition`:

- `read()` / `new Transport(session, audioEl)` / `bindDownloads(exports)` / `bindKeyboard(transport, root, hooks)`
- `formatTime(seconds, {tenths})` / `formatBarBeat(seconds, bpm, originSeconds)` / `pitchName(midi)`
- `new EditionMatrix(transport, {editions, parts})` — tracks `{edition, solo}`, checks `available(ed, part)`, and refuses silent fallback when a counterpart is absent.
- `mountWaveform(canvas, transport, getValues, {getDuration, getSections, getHighlight, onHoverTime})` — renders a 3-layer harmonic chromatogram with inline section locator flags when `getValues(state)` returns `[amp, low, high]` bins (or `{bins}`), or a scalar envelope when given numbers.
- `mountStemConsole(lanes, transport, {getDuration, getSections, getHighlight, onHoverTime})` — renders synchronized offscreen-cached spectral lanes from `{canvas, getBins, isAvailable, isAudible}` descriptors.
- `mountPianoRoll(canvas, transport, getTrack, {isOpen, getWindowSeconds, onSelectNote})` — renders rounded note capsules with attack caps plus a dedicated bottom `VEL` velocity stem lane.
