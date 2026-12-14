<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Studio schema, design tokens and custom widgets

## Choose the right surface

1. **Declarative studio compiler (`build_studio_page` / `setloom audition build`)**:
   Supply `EditionSpec`, `PartSpec` (with optional `group` & `color`), `PassageSpec`
   (with optional `section`), and song-owned styling (`preset`, `tokens`, `extra_css`,
   `visual_shader`, `visual_fps=24`, `visual_enabled`, `default_waveform_mode="mono"`,
   `extra_script`, either in Python or `<song>/audition/studio.json`). Supports native
   synchronized word-clock `lyrics`, `estimates_href` / `estimates_label`, paused
   `initial_seek_s`, optional `artwork`, dual-polarity dark/light toggling, passage zoom
   (`Z`), timestamped Markdown feedback pins (`N`), blind A/B (`B`), `0.75×` slow
   inspection (`R`), and a mobile bottom thumb dock. Computes cached 3-band chromatograms,
   MIDI velocity capsules, size-guarded Base64 inline exports (`<= 64 KB`), and
   compatibility redirects. Preview rooms prioritize storage efficiency (VBR MP3 or VBR
   AAC via `encode_preview` / `encode_mp3_preview` / `encode_aac_preview`, automatically
   omitting lossless audio downloads and per-stem download buttons), default to uncluttered
   monochrome waveforms with an optional 3-band spectral toggle, include a 24fps
   audio-reactive WebGL stage (`mountWebGLStage`) that sleeps at 0fps when paused or
   scrolled offscreen, and render viewport-culled matte canvases for smooth scrolling.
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
