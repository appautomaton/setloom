<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Give a song a picture

`@appautomaton/setloom/visuals` draws a picture that moves with a song. You pick a **form** (what is drawn), a
backdrop **behind** it, a **look** (what it is made of) and a **palette**. Every form works in every look and every
palette, and everything that moves is driven by the song's own notes and levels.

## Find a piece

Run these from the package folder, which is `node_modules/@appautomaton/setloom` once you have installed it:

```sh
node examples/visuals/catalog.mjs                    # every piece, with one line about it
node examples/visuals/catalog.mjs my-song.mjs        # the parts of your song, and the seconds where its music changes
node examples/visuals/catalog.mjs --json             # either list for a program
```

The lists are read from the code, so they're always current.

## Look at a combination

Open these in a browser straight from disk. They don't need a server, and they show a short study of ours until you
give them a song. In a Setloom checkout, run `node packages/setloom/scripts/build.mjs` first.

| Page | What you see |
| --- | --- |
| `live.html?look=sketch&form=whale&behind=city&palette=tropic&t=40` | The picture moving, with a menu for each choice. It starts paused, and Space plays. |
| `sheet.html?forms=whale:city,coupe&looks=sketch,neon&palettes=tropic,mix-4821&t=40&cols=2` | A still of every combination you list, with its name below it. `whale:city` puts the city behind the whale. The page title ends in `done` when the last still is drawn, so wait for that before you take a screenshot. It starts with `failed` when a name is wrong. `cloth` shows no figure, so look at it on `live.html`. |

Both take `song=my-song.js`, a script from the same disk or site that sets `SONG = {score, recipe}`. `live.html` also takes `audio=mix.mp3`.

`mix-` followed by any number is a palette the library invents, and the same number always brings back the same colours.

## Tell it about your song

A score is what the pictures know about a song. `makeScore` builds one from notes, and the result is plain JSON, so you
can make it once and store it.

```js
import { makeScore, addSong, createStage } from '@appautomaton/setloom/visuals';

const score = makeScore({
  title: 'Nocturne',
  bpm: 96,
  parts: [
    { id: 'bass', name: 'Bass', notes: [[0, 1.2, 38, 96], [2.5, 1.2, 45, 88]] },
    { id: 'reed', name: 'Reed', notes: [[1.25, 2, 69, 84]], levels: reedLevels },
  ],
});
```

A note is `[start in seconds, length in seconds, MIDI pitch, velocity 1-127]`. `levels` are values from 0 to 1, 31.25 a
second, measured from that part's own recording. A part needs only one of the two. Levels guessed from notes are enough to
see the picture move but don't show how the part was really played, and notes guessed from levels have no pitch.

A recipe says which parts lead and which scene comes when.

```js
const recipe = addSong('nocturne', {
  groups: { low: { parts: ['bass'] }, voice: { parts: ['reed'] } },
  forms: [{ at: 0, form: 'rooms' }, { at: 40, form: 'whale', behind: 'city' }, { at: 80, form: 'jellyfish' }],
  palette: 'nebula',
  chapters: [{ at: 0 }, { at: 40, over: 12 }, { at: 80, over: 30 }],
});
```

- **`groups`** is required. It says which parts carry the low end and which carry the lead, by their `id`.
  A song without a lead gives `voice: { parts: [] }`.
- **`forms`** is needed for every look except `cloth`, which shows no figure. `at` is in seconds, and one form turns
  into the next over 1.6 seconds. `catalog.mjs my-song.mjs` prints good moments for a change.
- **`chapters`** is when the colours move on, and `over` is how many seconds they take. Without it a palette stays where
  it starts for the whole song.
- **`palette`** is any name from the catalogue. You can give `colors` instead, with one set of six for each chapter, in
  this order: shadow, body and sky, sheen, key light, fill light, lamps and sun.
- `timeline` and `strings` move the open cloth through the states in the catalogue.

If a file exports both as `score` and `recipe`, `catalog.mjs my-song.mjs --check` looks through the recipe and draws
every form in your song without a browser.

## Put it in a page

```js
import { mountPlayer } from '@appautomaton/setloom';

// `session` lists your recordings. The package README shows one.
const player = mountPlayer(document.getElementById('desk'), session);
const stage = createStage(document.getElementById('picture'), score, recipe);
stage.set({ look: 'silk' });
stage.follow(player.transport);
```

`follow` takes anything whose `state()` returns `{position, playing}`. It draws at most 30 times a second, and nothing
while the picture stands still. On a busy machine it gives up resolution before motion. For someone who asked for less
motion, the picture holds still and moves on every few seconds, or when they seek or pause.

A new stage shows the open cloth in the recipe's own colours. With only a `look` set, as above, the recipe plays as it
was written. Name a `form`, `behind` or `palette` as well and it stays on screen for the whole song. `form: null` and
`palette: 'song'` hand them back to the recipe.

- `stage.solo(['bass'])` lights only those parts, for when a listener solos a stem. `stage.solo(null)` brings the rest back.
- `stage.draw(seconds)` draws one moment, for a page that keeps its own time or exports frames.
- `stage.destroy()` takes everything off the page and gives the graphics memory back.

Without a bundler, load `dist/browser/visuals.js` with a `<script>` tag. The same functions are then on
`SetloomVisuals`. The stage needs WebGL 2 and throws when the browser doesn't have it, so catch that and keep the player.

## Add a piece of your own

`forms`, `looks` and `palettes` are plain objects, so a page can add to them before it makes a stage. In a Setloom
checkout, a new file goes in `packages/setloom/src/visuals/`, with its name in the `VISUALS` list of `scripts/build.mjs`.

- **A form** is in `forms/<name>.js`. Its `draw(motion)` returns SVG paths from back to front. Each path has a role such
  as `body`, `plane` or `light`, and the look decides how that role is painted, so a form never names a colour. The
  comment at the top of `figures.js` explains every role. `forms/coupe.js` is a good one to start from, and
  `forms/whale.js` shows how to follow single parts of the song. To change over the whole song instead of from beat to beat,
  read `grown`, `full` and `ebb` from the motion, as `forms/tree.js` does. They say how much of the song has been played, how
  much of it sounds now, and how far it has died away since its last full moment. A form that also has `far(motion)` can stand behind the
  others, as `city` and `palms` do.
- **A scene** fills the picture behind the figure, as `sea` does. It is in `scenes/<name>.js` and is written in GLSL. For
  each pixel it says how much light falls there, how much of the sky it hides, how much it glows and how far away it is. A
  look turns that into silk, ink or print, so a scene never names a colour either. The comment at the top of
  `scenes/_scene.js` explains the rest. Put whatever never changes in `still`, which is drawn once for each window size.
- **People and the things in their rooms** are in `forms/_people.js`. Each one is a black silhouette that fills a window
  104 wide and 78 high. `people.violinist(sway, strike)` returns the path, and you place it with the `m` of the path you
  put it in.
- **A palette** is in `palettes.js`. For a brilliant one, eight hues and a night colour are enough, and `turns` says
  where on that ring each chapter stands.
- **A look** is in `materials.js`. `style` paints each role in SVG. If it also needs a shader, add that to
  `ingredients/figure-gl.js` and name it in `gl`. One function in `PLAIN` in `scenes/_scene.js` then paints every scene in it. Mark a shader pass `still` when nothing in it moves, and it is drawn
  once for each window size. Ask for `mips` only when another pass reads the result blurred.

Every piece keeps to these:

- **The same second always gives the same frame.** A form computes everything from `motion` and keeps nothing between
  frames, because people jump around in a song and may want to export it as video.
- **All colour comes from the palette.** In `materials.js`, use `of(path, plain)` and `at(x, plain)`. They return the
  plain colour you pass for a six-colour palette, and a hue from the ring for a brilliant one.
- **It leaves most of the machine to everyone else.** On an M5 Max with nothing else running, no look takes more than 9
  of the 33 milliseconds in a frame of 2374 by 1614.
- **It says how big things are.** Put something very small beside something very large, as the rowing boat under the
  whale does.
- **It has to look finished at full size.** Small stills hide gaps, stray lines and hard edges, so open the new piece on
  `sheet.html` with `cols=1&w=2400` before you call it done.
