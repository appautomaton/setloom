<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# @appautomaton/setloom

Play a mix, switch to a solo, and return to the same moment in the song.
The player starts paused and has no runtime dependencies. A single audio
element handles ordinary playback. Multi-Solo can layer selected stems.
Custom layouts can subscribe to the same playhead as the controls.

## Start with your own song

Install the package with Node 20 or later. To build an offline page from a
local recording, put FFmpeg and ffprobe on your path and choose a new output
directory. The listener needs only a browser.

```sh
npm install --save-exact @appautomaton/setloom@0.2.3
node node_modules/@appautomaton/setloom/examples/listen.mjs mix.wav --title "Nocturne" --out listening-room
```

Open `listening-room/index.html`. Keep `mix.mp3` beside it. The page opens
paused and drives the stage with the track's measured dynamics. Add
`--layout folio` to choose the lighter, split layout. The builder copies
MP3 frames without transcoding and encodes other inputs as VBR MP3. It
omits artwork and input metadata.

For a self-contained study with three stems and switchable templates, run
the following from your consumer project. This example needs only Node.

```sh
node node_modules/@appautomaton/setloom/examples/score-plate/generate-audio.mjs --page score-plate
```

## Try the example from the repository

From the repository root, use Node 20 or newer to build the player and
generate eight seconds of synthetic ensemble, stem and excerpt audio.

```sh
node packages/setloom/scripts/build.mjs
node packages/setloom/examples/score-plate/generate-audio.mjs --page tmp/score-plate
```

Open `tmp/score-plate/index.html` directly. The room includes all its code and
styles inline. Keep the adjacent `audio/` directory with it. In a Setloom
development checkout, `setloom audition verify tmp/score-plate` checks the
payload and local paths.

Choose **Aperture** or **Folio** in the header. The example also accepts
`?layout=folio`. Change templates while playing to keep the current loop,
position and stem selection. Seek to 0:04, choose **Bridge Excerpt**, then **Full Ensemble**. The excerpt starts
three seconds into the study, so the player lands one second into that file
and returns to 0:04 in the mix. Select two stems beneath the timeline (such as
**Bass Pulse** and **Reed**) to hear them layered on one clock, then
return to **Full Ensemble**.

## Embed the player

The package includes ES modules, TypeScript declarations, a classic browser
script, two stylesheets and editable examples. It bundles no recordings or fonts.

For a bundler that supports CSS imports, put `<div id="stage"></div>` on
the page and mount the player after the element exists.

```js
import { mountPlayer } from '@appautomaton/setloom';
import '@appautomaton/setloom/player.css';

const session = {
  title: 'Study No. 4',
  default: 'ensemble',
  options: [
    { id: 'ensemble', label: 'Full mix', path: 'audio/mix.mp3', duration: 64 },
    { id: 'bass', label: 'Bass', path: 'audio/bass.mp3', duration: 64 },
    { id: 'pad', label: 'Pad', path: 'audio/pad.mp3', duration: 64 },
    { id: 'reed', label: 'Reed', path: 'audio/reed.mp3', duration: 64 },
    { id: 'bridge', label: 'Excerpt', path: 'audio/bridge.mp3', duration: 12, offset: 32 },
  ],
};

const player = mountPlayer(document.getElementById('stage'), session, {
  passages: [{ name: 'Bridge', start: 32, end: 44 }],
});
```

Each option needs a unique ID. Use seconds for file duration, session
position and offset. The default offset is 0. A switch clamps the playhead
to the selected file's bounds. Optional `gain` is linear attenuation in
`(0, 1]` and defaults to 1. Bake critical level matching into your audio
for devices that restrict programmatic volume control.

## Use plain HTML

Copy `dist/browser/setloom.js` and `dist/browser/setloom.css` next to the
page. This example expects a 64-second file at `audio/mix.mp3`, relative
to the document. The same files work with a static web host or `file://`.

```html
<link rel="stylesheet" href="setloom.css">
<div id="stage"></div>
<script src="setloom.js"></script>
<script>
  const player = SetloomAudition.mountPlayer(document.getElementById('stage'), {
    title: 'Study No. 4',
    default: 'mix',
    options: [{ id: 'mix', label: 'Full mix', path: 'audio/mix.mp3', duration: 64 }],
  });
</script>
```

## Load a pinned version on the web

For a public static site such as Cloudflare Pages, replace the local JS and
CSS tags above with exact versioned URLs. Keep the recording on the site.
The optional layout stylesheet belongs after the player stylesheet.

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.2.3/dist/browser/setloom.css">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.2.3/dist/browser/layouts.css">
<script src="https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.2.3/dist/browser/setloom.js"></script>
```

Keep local pages self-contained. The examples above inline the browser files
and never need the CDN.

## Choose or extend a listening template

The player works on its own. To add a stage, load `layouts.css` after the
player stylesheet. In a bundler, import `@appautomaton/setloom/layouts.css`.
In plain HTML, use `dist/browser/layouts.css`. Set the page margin to zero.

| Template | Composition | Musical response |
| --- | --- | --- |
| `aperture` | A wide field of silver light on charcoal | Sustained notes open a translucent fold. Bass accents push against it and the lead lifts the brightest edge. |
| `folio` | Folded ginkgo leaves beside a light listening desk, stacked on mobile | Harmony opens the fans. The melody tips them and each pulse changes the folds' shading. |

Use this markup in place of the single player container above. The page
owns the brand and title. The template selector is optional.

```html
<main class="sl-listening" data-sl-layout="folio">
  <header class="sl-masthead"><span>setloom</span><h1>Study No. 4</h1></header>
  <div class="sl-stage"></div>
  <section class="sl-desk" id="stage"></section>
</main>
```

```js
import { mountPlayer, mountScene } from '@appautomaton/setloom';
import '@appautomaton/setloom/player.css';
import '@appautomaton/setloom/layouts.css';

const room = document.querySelector('.sl-listening');
const player = mountPlayer(room.querySelector('.sl-desk'), session, { showTitle: false });
const removeScene = mountScene(room.querySelector('.sl-stage'), player.transport, {
  scene: room.dataset.slLayout,
  cues: ({ position }) => ({
    // This study opens over two seconds and changes harmony at the bridge.
    sustain: Math.min(1, position / 2),
    lift: position >= 32 && position < 44 ? 1 : 0,
  }),
});
```

Supply only the cues that the music supports. `sustain`, `pulse`, `voice`,
`pitch` and `lift` are normalized from 0 to 1 and default to zero. Without
cues, the built-in scenes show a still. Use absolute session seconds and
mute the corresponding cues for excluded `activeStems`. The example's
`score.js` shares note envelopes with the audio generator. Other songs
can use their own score events or precomputed amplitude data.

For a new scene, pass a function as `scene`. It receives a Canvas 2D context
and a frame with `width`, `height` in pixels, `state`, `cues` and
`reducedMotion`. Call the exported `aperture(ctx, frame)` or `folio(ctx, frame)`
inside that function to extend a built-in drawing. In the example,
`studyLight` narrows the fold to a thread during the final chord's release.
This ending belongs to the study. Other tracks can use the same renderer
with a different ending. Use CSS to override
`--sl-ground`, `--sl-type`, `--sl-secondary`, `--sl-rule` and `--sl-focus`
on the room for a song-specific palette. Check text and focus contrast in
each state.

When changing scenes, call `removeScene()`, change `room.dataset.slLayout`
and mount the next scene with the same transport. Call `player.redraw()`
to refresh a paused waveform after a palette change. Only call
`player.destroy()` when the player itself is leaving. The stage uses the
transport's clock, sleeps offscreen and respects reduced motion.

## Draw a picture that moves with the notes

`@appautomaton/setloom/visuals` draws a whole picture from a song's notes and levels. You choose what is drawn,
what stands behind it, what it is made of and its colours, and any choice works with any other.

| Choice | What there is |
| --- | --- |
| Form | `tree`, `piano`, `coupe`, `hotel`, `rooms`, `city`, `palms`, `flamingo`, `jellyfish`, `whale` |
| Behind it | `mountains`, `sea`, `stars`, `city`, `palms` |
| Look | `cloth`, `silk`, `neon`, `block`, `ink`, `sketch` |
| Palette | Twelve named ones, and `mix-<number>` for as many more as you like |

```js
import { createStage, study } from '@appautomaton/setloom/visuals';

const { score, recipe } = study();   // A short piece of ours. Use your own song here.
const stage = createStage(document.getElementById('picture'), score, recipe);
stage.set({ look: 'neon', form: 'coupe', behind: 'palms', palette: 'tropic' });
stage.follow(player.transport);
```

To try the choices first, open `node_modules/@appautomaton/setloom/examples/visuals/live.html` from disk. The
[visuals guide](examples/visuals/README.md) shows how to use your own song and how to add a form, a look or a palette.
The stage needs WebGL 2, draws at most 30 times a second and rests while the player is paused. It is a separate file,
so a page that only plays music doesn't load it.

## Typography for hosted pages

Set `data-sl-type` on `.sl-listening` and load only the chosen stylesheet
in the hosting page. Each stack has system fallbacks. The package makes
no automatic font requests. The clock retains tabular figures.

| Setting | Use | Fontshare stylesheet |
| --- | --- | --- |
| `satoshi` | Close listening, compact names and controls | [Satoshi](https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700&display=swap) |
| `boska` | Folio's italic titles and quieter text | [Boska and General Sans](https://api.fontshare.com/v2/css?f[]=boska@400,401,500&f[]=general-sans@400,500&display=swap) |
| `clash` | Short, angular titles on Aperture | [Clash Display](https://api.fontshare.com/v2/css?f[]=clash-display@500,600&display=swap) |

For another pairing, set `--sl-display-font`, `--sl-body-font` and
`--sl-serif-font` on the host. Include a local fallback for the song's
language. Review the selected typeface's [Fontshare license](https://www.fontshare.com/licenses/itf-ffl)
and site privacy requirements before enabling third-party requests.

## Optional Multi-Solo layering

To let listeners combine a few independent stems (such as kick + bass or
vocal + piano) without turning the player into a full mixer, pass an explicit
`multiSolo` allowlist to `mountPlayer` or wrap a `Transport` directly with
`MultiSolo`:

```js
const player = mountPlayer(document.getElementById('stage'), session, {
  multiSolo: {
    stems: [
      { id: 'bass', group: 'Foundation' },
      { id: 'pad', group: 'Foundation' },
      { id: 'reed', group: 'Melodic' },
    ],
    maxActive: 3,
  },
});
```

Only list independent, full-timeline stems (`offset: 0`). Leave alternate
masters and excerpts out of the list. Groups affect presentation only.
The default cap is four. Budget memory for each selected stem's full decoded
audio when layering.
Zero or one active stem stays on the single `<audio>` transport with zero
extra preloading. Selecting two or more stems schedules only those selected
stems on one shared `AudioContext` clock for sample-accurate start and loop
alignment. Over HTTP the player fetches selected stems on demand.
For `file://`, supply `loadBuffer` or inert `<script id="file-<id>" type="application/octet-stream">`
Base64 blocks. The player reports when synchronized playback is unavailable.

The example listens for shortcuts on the page. Embedded players listen
inside their own root by default. Space toggles playback, left and right
seek five seconds, and L loops the current authored passage. For Multi-Solo,
move the mouse over a stem or focus its button and press S to toggle it.
M returns to the mix. Editable fields and native keyboard actions retain
their usual behavior.

## Share the playhead

`player.transport.subscribe(fn)` delivers an initial state, then updates
during playback and after seeks or switches. Use `state.position` in session
seconds to draw the corresponding frame. Use `state.playing` for actual
playback and `state.wanted` for intent while a selection loads.

```js
const unsubscribe = player.transport.subscribe(({ position }) => drawAt(position));
// When leaving the page or replacing the view
unsubscribe();
player.destroy();
```

Passing an existing `transport` to `mountPlayer` keeps that transport alive
when the view is destroyed, unless you pass `ownTransport: true`.
For custom views, the root module also exports `Transport`, `MultiSolo`, `EditionMatrix`,
`mountWaveform`, `mountStemConsole`, `mountPianoRoll` and `mountWebGLStage`.
The focused imports are `/transport`, `/player`, `/indexed-mp3`, `/multi-solo`, `/scenes`, `/tube-morph` and `/visuals`.

Pass `theme: 'dark'` for the dark palette. Scope overrides to your host,
for example `#stage .sl-player { --sl-accent: #1b436b; --sl-radius: 2px; }`.
Optional `waveforms` map option IDs to amplitude or spectral bins covering
the full session from zero through the largest `offset + duration`. Excerpts
display the corresponding slice.

## Development and license

The build reads the same transport, MP3 indexing and SVG morph sources that
Python reads from `src/setloom/audition/`. The visuals are in `src/visuals/`
and become one module and one browser script. Python's offline page builder
continues to work without npm. From the repository root, run
`node --test tests/audition_transport.mjs packages/setloom/tests/package.test.mjs`
and `node packages/setloom/scripts/build.mjs --check` to verify the outputs.

To check a standalone unpacked npm archive, run
`node scripts/build.mjs --from-package --check` in its root. The archive
includes the original shared scripts, unminified modules, CSS and build script.

Code is licensed under **AGPL-3.0-only**. See `LICENSE`, `NOTICE` and the
[Setloom source repository](https://github.com/appautomaton/setloom).
Documentation is **CC BY-SA 4.0**.
