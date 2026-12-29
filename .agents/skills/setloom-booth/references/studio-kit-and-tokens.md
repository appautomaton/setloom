<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Studio schema and custom widgets

## Choose the right surface

1. **The Booth (`build_studio_page` / `setloom audition build`)**:
   Supply `EditionSpec`, `PartSpec`, `GroupSpec` and `PassageSpec` (with `section` and
   `focus`), in Python or in `<song>/audition/studio.json`, where `groups` takes the same
   fields. The [skill](../SKILL.md#say-which-stem-became-which-parts) explains the groups.
   `PartSpec.group`, a plain name, still puts parts together on older pages, but gives them
   nothing to be compared with. `bpm` and `grid_origin_s` (bar 1, beat 1) draw the beat grid and set
   the loop lengths. Keep `grid_origin_s` distinct from `midi_offset_s`, which stays `0.0`
   when `.mid` files already start at session `0.0s`. It also takes word-clock `lyrics`,
   `estimates_href`, a paused `initial_seek_s` and `downloads`.
   The page draws all versions of the mix at one scale (`presentation["bands"]`), and every
   part and group at a scale of its own that its versions share (`partLevels`). A louder
   version therefore also looks larger. The original is white, and our parts have a colour
   each. `Space` plays. For a pair, `A` switches versions. With three or more mixes,
   press the letter beside a waveform to select it. Clicking the waveform also
   seeks to that point. `↑` and `↓` go from passage to passage, `L` loops, `Z` zooms,
   `R` slows down, and `Esc` brings the full mix back. MIDI and JSON exports up to 64 KB are embedded, and lossless
   downloads are left out.
   `preset`, `tokens`, `artwork`, `visual_shader`, `visual_fps`, `default_waveform_mode` and
   the `color` of parts and editions are still accepted for older songs and for custom
   templates. They do not change the Booth.
2. **Low-level page (`build_page` without custom HTML)**:
   Supply `Session` and optional `presentation` keys. Without `editions`, every option of
   the session becomes a version. What has no data stays hidden.
3. **Bespoke layout (`audition/index.html.in` + custom CSS/JS)**:
   Use when a release or study warrants a custom spatial visualization (such as a
   multi-lane arrangement polygon map). Mount `SetloomAudition` primitives instead
   of rewriting media state, DPI scaling, or note hit-testing.

## Declarative `presentation` schema

For reconstruction, keep `[Reference, Replay]` in the editions list and set
`default_edition="play"` in `build_studio_page` (or set the low-level session's
default option to the replay full mix). Check that a fresh load opens paused on
Replay with Reference immediately available beside it.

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
            "number": 1,  # on the pad; build_studio_page fills it in and keeps it between builds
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
on each entry in `parts`. Their pads still light up with the notes, but cannot be played alone.

To compare full mixes only, omit `parts`. `A` goes from one version to the next.

## Design tokens for custom templates (`styles` parameter)

These tokens colour the Canvas primitives below. The Booth does not read them. Ensure
WCAG-legible contrast between `--audition-paper`/`--audition-surface` and
`--audition-ink`/`--audition-muted`, and pass resolved hex/`rgba()` values so
Canvas 2D primitives (`mountStemConsole`, `mountWaveform`, `mountPianoRoll`) render
crisp colors:

```css
:root {
  --audition-paper: #0b0c10;
  --audition-surface: #101218;
  --audition-ink: #f4f5f8;
  --audition-muted: #8b909e;
  --audition-line: rgba(255, 255, 255, 0.08);
  --audition-accent: #9fb8ff;
  --audition-accent-ink: #0b0f1d;
  --audition-glow: rgba(159, 184, 255, 0.08);
  --audition-spec-low: #d4a8ff;   /* 20–250 Hz sub & bass warmth */
  --audition-spec-mid: #9fb8ff;   /* 250–2500 Hz harmonic core */
  --audition-spec-high: #a2dff5;  /* 2.5–8 kHz transient & air shimmer */
  --audition-wave-played: #eef0f6;
  --audition-wave-rest: rgba(238, 240, 246, 0.22);
  --audition-loop-fill: rgba(159, 184, 255, 0.13);
  --audition-roll-bg: #0e1016;
  --audition-roll-black-key: rgba(255, 255, 255, 0.028);
  --audition-roll-grid: rgba(255, 255, 255, 0.08);
  --audition-roll-bar: rgba(255, 255, 255, 0.22);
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
- `mountWebGLStage(canvas, transport, getBins, {getDuration, getBpm, getGridOrigin, fps=24, fragmentShader, isHidden})` — renders an offline 24fps GLSL WebGL stage driven by precomputed 3-band energy and BPM phase (uniforms `uRes`, `uTime`, `uEnergy`, `uLow`, `uMid`, `uHigh`, `uBeat`, `uPlaying`, `uLight`, `uBg`, `uAccent`, `uTint2`, `uTint3`), sleeping at 0fps when paused or scrolled out of view. Songs can swap the shader via `visual_shader` or register a custom stage renderer via `extra_script` (`globalThis.SetloomStageRenderer` or `SetloomRoom.setStageRenderer`).
