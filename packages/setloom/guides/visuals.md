<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Give a song a drawing

This guide is about the flat drawings that `page` puts behind a song. For pictures with real light and depth, start with the [VJ library](../vj/README.md).

A drawing has four choices: a **form** (what is drawn), a backdrop **behind** it, a **look** (what it is made of) and a
**palette**. Every form works in every look and every palette, and everything that moves is driven by the song's own
notes and levels. A **recipe** says which of them comes when, and which parts of the song lead.

A page that plays a song with its picture is a **Setloom Show**. The shortest way to a first one is the [`page` command](../README.md#make-a-page-for-a-song). It writes a `song.js`
with a drafted recipe, and the rest of this guide is about making that recipe right.

## Find a piece

```sh
npx @appautomaton/setloom catalog                  # every piece, with one line about it
npx @appautomaton/setloom catalog song.js          # who plays what and when in your song, and where its music changes
npx @appautomaton/setloom catalog song.js --check  # go through its recipe and draw every form with it, without a browser
npx @appautomaton/setloom catalog --json           # any of these for a program
```

The lists are read from the code, so they're always current. A song can also be a module that exports `score` and
`recipe`, or a score saved as JSON.

## Look at a combination

Open these in a browser straight from disk. They are in `examples/visuals/`, they don't need a server, and they show a
short study of ours until you give them a song. In a Setloom checkout, run `node packages/setloom/scripts/build.mjs`
first.

| Page | What you see |
| --- | --- |
| `live.html?look=sketch&form=whale&behind=city&shot=2&palette=tropic&t=40` | The picture moving, with a menu for each choice. It starts paused, and Space plays. |
| `sheet.html?forms=whale:city,coupe&looks=sketch,neon&palettes=tropic,mix-4821&t=40&cols=2` | A still of every combination you list, with its name below it. `whale:city` puts the city behind the whale, and `whale:city:2` takes the second of the whale's own shots. The page title ends in `done` when the last still is drawn, so wait for that before you take a screenshot. It starts with `failed` when a name is wrong. `cloth` shows no figure, so look at it on `live.html`. |

`own-form.html` is a page to copy when you [draw a form](#add-a-piece-of-your-own).

The page that `page` makes opens at a second of your choice too, as `index.html?t=118`. For a script it's
`player.transport.seek(118)`.

`live.html` and `sheet.html` take `song=`, the address of a `song.js`. The `page` command prints that link for your
song. A script of your own works too when it sets `globalThis.SONG = {score, recipe}` with the recipe that `addSong`
returns. It runs after `visuals.js`, so `SetloomVisuals` is there. `live.html` also takes `audio=mix.mp3`.

`mix-` followed by any number is a palette the library invents, and the same number always brings back the same colours.

## Tell it about your song

A score is what the pictures know about a song. `makeScore` builds one from notes, and the result is plain JSON, so you
can make it once and store it. `Score` in `dist/types/visuals.d.ts` says what is in it. `readMidi` takes the notes, the
tempo and the names of the parts from a MIDI file: `makeScore(readMidi(data))`. It also takes the controllers that move,
such as a filter that opens before a drop, and the words that are sung. You can also write all of it down yourself.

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
second, measured from that part's own recording. A part needs only one of the two. Levels guessed from notes are enough
to see the picture move but don't show how the part was really played, and notes guessed from levels have no pitch.

A recipe says which parts lead and which scene comes when.

```js
const recipe = addSong('nocturne', {
  groups: { low: { parts: ['bass'] }, voice: { parts: ['reed'] } },
  forms: [{ at: 0, form: 'rooms' }, { at: 40, form: 'whale', behind: 'city' }, { at: 80, form: 'jellyfish' }],
  palette: 'nebula',
  chapters: [{ at: 0 }, { at: 40, over: 12 }, { at: 80, over: 30 }],
});
```

- **`groups`** is required. It names parts by their `id`, and a song without one of these groups gives an empty list.
  - `low` is what the picture feels as the beat. Give it the kick drum alone if there is one. A long bass note would
    hold the picture down instead of moving it.
  - `voice` is who carries the tune. It leans figures, brings light to the mountains and draws the constellations.
  - `air` is optional: pads and whatever else hangs in the background. Mist and glow follow it, or `voice` without it.

  `catalog song.js` shows how many notes each part has, how high they lie and when it plays, which usually settles this.
- **`forms`** is needed for every look except `cloth`, which shows no figure. `at` is in seconds, and one form turns
  into the next over 1.6 seconds. `over` sets another time, and `over: 0` is a cut, which suits a drop. `catalog song.js`
  prints good moments for a change. A scene may also bring a `look` and a `palette`, which stay until another one does:
  `{ at: 126, form: 'whale', behind: 'stars', look: 'neon', palette: 'prism', over: 0 }`.
- **`shot`** on a scene says how it is framed, and does more for a picture than any other choice. Without one, every scene
  has its figure in the middle at the same size. `size` is 1 as the form was drawn, `x` is its place across the frame from
  0 to 1, and two values for either travel from one to the other while the scene lasts. `sun` moves the sun or the moon:
  `at` across the frame, `size`, and `high` above its usual place.

  ```js
  { at: 40, form: 'piano', behind: 'stars', shot: { size: [2.3, 2.1], x: 0.72, sun: { at: 0.22, size: 0.6, high: 0.12 } } }
  ```

  Every form brings three that suit it, in `forms.piano.shots`: as it was drawn, close, and small under a large moon. Drafts
  use them, `live.html` has a menu for them, and `sheet.html?forms=piano:stars:1,piano:stars:2,piano:stars:3` shows them side by
  side. Follow a close one with a small one, and put the sun on the other side of the figure. The horizon stays where it is in
  every shot, so what lies below it is always free for a title.
- **`chapters`** is when the colours move on, and `over` is how many seconds they take. Without it a palette stays where
  it starts for the whole song.
- **`palette`** is any name from the catalogue. You can give `colors` instead, with one set of six for each chapter, in
  this order: shadow, body and sky, sheen, key light, fill light, lamps and sun.
- **`look`** is what a stage starts with. Without it that is the open cloth.
- `timeline` and `strings` move the open cloth through the states in the catalogue.

`draftRecipe(score)` returns a first version of all this to start from, and `changes(score)` the bars where parts enter
and leave. `draftRecipe(score, { shuffle: 7 })`, or `page --shuffle 7`, deals another figure, shot, look and palette to every
scene by chance and cuts at the drops. Every number deals differently, so try a few and keep what suits the song.

**Most pieces come in several kinds.** There are six whales, three cars, three buildings and three birds, and the block,
sketch and glass looks can each be laid out in three ways. Each kind has a name of its own in the catalogue, such as `orca`
or `sketch-dots`, and you use it like any other. A shuffle deals a family once before it comes back, and then takes another
of its members.

**A song that looks pale usually has six colours.** A palette with `colors`, or a plain one, gives the whole frame one hue
at a time. The brilliant ones and `mix-<number>` carry eight, and each part of the song keeps its own.

## Put it in a page

```js
import { mountPlayer } from '@appautomaton/setloom';

// `session` lists your recordings, as the player guide shows.
const player = mountPlayer(document.getElementById('desk'), session);
const stage = createStage(document.getElementById('picture'), score, recipe);
stage.follow(player.transport);
```

`follow` takes anything whose `state()` returns `{position, playing}`. It draws at most 30 times a second, and nothing
while the picture stands still. On a busy machine it gives up resolution before motion. In the first seconds it also
makes ready every look the song comes to later, so a cut or a jump doesn't stutter. For someone who asked for less
motion, the picture holds still and moves on every few seconds, or when they seek or pause.

A new stage plays the recipe as it was written. `stage.set({ look: 'ink' })` changes what it is made of. Name a `form`,
`behind`, `shot` or `palette` as well and it stays on screen for the whole song. `form: null` and `palette: 'song'` hand them
back to the recipe.

- `stage.solo(['bass'])` lights only those parts, for when a listener solos a stem. `stage.solo(null)` brings the rest
  back.
- `stage.draw(seconds)` draws one moment, for a page that keeps its own time or exports frames.
- `stage.destroy()` takes everything off the page and gives the graphics memory back.

Without a bundler, load `dist/browser/visuals.js` with a `<script>` tag. The same functions are then on
`SetloomVisuals`. The stage needs WebGL 2 and throws when the browser doesn't have it, so catch that and keep the
player.

## Add a piece of your own

`forms`, `scenes`, `looks` and `palettes` are plain objects, so your page can add to them. Add a piece before you call
`createStage`, and the stage knows it by name like any other. Nothing in the package has to change.

**Start from `examples/visuals/own-form.html`.** It is a whole page with a lighthouse in about forty lines, and it says
what each number means. For a song you made with `page`, put the same code into its `song.js`, above the recipe, and
name your form in `forms`. The page, `live.html`, `sheet.html` and `catalog song.js --check` then all know it. When it
grows long, put it in files beside `song.js` and name them in its first line. They run right after `song.js`, in this
order, and nothing has to be built:

```js
SetloomVisuals.include('room.js', 'film.js');
```

To read how the package's own pieces are made, open `dist/esm/visuals.js`. It is the plain source of all of them, one
after the other, and each begins with its name, so search for `// ---- forms/coupe.js`. In a Setloom checkout they are
separate files in `packages/setloom/src/visuals/`. A new one there also needs its name in the `VISUALS` list of
`scripts/build.mjs`.

### A form

`draw(motion)` returns SVG paths from back to front. Each has a `role`, such as `body` or `light`, and the look decides
how that role is painted, so a form never names a colour.

**Looks leave roles out.** What reads well in silk can be missing in ink, so see what each look makes of every role
before you draw:

```sh
npx @appautomaton/setloom catalog --roles
```

Three of them carry most of the weight. `body` is the main volume, and every form needs one. `contour` is all the sketch
look draws. `coat` is a second colour lying on a body, such as the ground floor of a hotel, and only block and glass paint
it. Without coats and tints a form is one flat colour in block. `FormPath` and `Form` in `dist/types/visuals.d.ts` explain
everything a path and a form can carry, and `pen` has helpers that make paths.

| In `motion` | What it is |
| --- | --- |
| `t`, `bars` | Seconds and bars since the song began. |
| `kick`, 0 to 1 | How hard the `low` group sounds now. |
| `lean`, -1 to 1 | How strongly the `voice` group sounds, averaged over half a second. |
| `voice` | The parts of the `voice` group, as places in `sound.notes`. |
| `grown`, `full`, `ebb`, 0 to 1 | How much of the song has been played, how much of it sounds now, and how far it has died away since its last full moment. |
| `aspect` | Width over height of the picture. |
| `sun` | Where the sun stands and its radius, in half frame heights. A shot moves it, so take shadows and reflections from here. |
| `sound` | Everything else: `sound.notes[part]`, `sound.level(part, t)` and `sound.touch(part, t)`. |

A picture that follows a hand on the desk rises and falls exactly where the sound does. `sound.control('Bass', 74, t)` is
where controller 74 of that part stands, from 0 to 1, or `null` when it never moves. `catalog song.js` lists the
controllers your song has. `sound.words` holds the sung syllables as `[second, text, part]`. No picture shows them
unless you draw them.

Give your form `shots` of its own, or it is always framed as you drew it. One that hovers also names its `middle`, which
stays in place when a shot comes closer.

Another kind of something that is already there names the first of its family as `kin`, as `orca` does with
`kin: 'whale'`. Make it differ in shape, in what it does or in how many there are. A new colour is the palette's work.

`forms/coupe.js` is a good one to read first. `forms/whale.js` follows single parts of the song, `forms/piano.js` single
notes, and `forms/tree.js` changes over the whole song. A form that also has `far(motion)` can stand behind the others,
as `city` and `palms` do.

### Other pieces

- **A scene** fills the picture behind the figure, as `sea` does, and is written in GLSL. For each pixel it says how much
  light falls there, how much of the sky it hides, how much it glows and how far away it is. A look turns that into silk,
  ink, print or glass, so a scene never names a colour either. This one is whole:

  ```js
  SetloomVisuals.scenes.haze = {
    about: 'Bands of mist over the horizon that thicken with the air group.',
    glsl: `void main() {
      vec2 p = place();                          // -1 to 1 up the frame, and wider across.
      float up = p.y - HORIZON, band = .5 + .5 * sin(up * 26. - uBars * .8 + 1.6 * sin(p.x * 1.3 + uBars * .25));
      float cover = step(0., up) * exp(-up * 1.6) * band * (.6 + .4 * uAir);
      o = vec4(.5 + .4 * uVoice, cover, 0., clamp(up, 0., 1.));   // light, cover, glow, deep
    }`,
  };
  ```

  The comment at the top of `scenes/_scene.js` explains the rest: a `still` pass for whatever never changes, which is drawn
  once for each window size, a `paint` of its own for a look, `numbers` for what the shader can't find out by itself, and
  `floor: true` for a scene that fills the whole frame, such as the wet `street`, and paints what lies below the horizon too.
  Ask `sunAt()` where the sun is, because a shot can move it.
  `catalog --check` doesn't run shaders, so look at a new scene in a browser, where a mistake in it shows in the console.
- **People and the things in their rooms** are in `forms/_people.js`. Each one is a black silhouette that fills a window
  104 wide and 78 high. `people.violinist(sway, strike)` returns the path, and you place it with the `m` of the path you
  put it in.
- **A palette** is in `palettes.js`. For a brilliant one, eight hues and a night colour are enough, and `turns` says
  where on that ring each chapter stands.
- **A look** is in `materials.js`. `style` paints each role in SVG. If it also needs a shader, add that to
  `ingredients/figure-gl.js` and name it in `gl`. One function in `PLAIN` in `scenes/_scene.js` then paints every scene
  in it. Another manner of a look shares its shader and differs by a number, as `uManner` does for `block-rays`, and names the
  look as its `kin`. Mark a shader pass `still` when nothing in it moves. Ask for `mips` only when another pass reads the result
  blurred.

### What every piece keeps to

- **The same second always gives the same frame.** A form computes everything from `motion` and keeps nothing between
  frames, because people jump around in a song and may want to export it as video.
- **All colour comes from the palette.** In `materials.js`, use `of(path, plain)` and `at(x, plain)`. They return the
  plain colour you pass for a six-colour palette, and a hue from the ring for a brilliant one.
- **It leaves most of the machine to everyone else.** On an M5 Max a frame of 2560 by 1440 takes between 3 and 11 of its
  33 milliseconds, whatever the look, and up to about 25 while one figure turns into another.
- **It says how big things are.** Put something very small beside something very large, as the rowing boat under the
  whale does.
- **People stay small, or stay out.** A silhouette in a lit window reads as life. A person or a face that fills the frame
  looks like a mannequin and unsettles whoever watches, so let water, light and rooms carry a close shot.
- **It has to look finished at full size.** Small stills hide gaps, stray lines and hard edges, so open the new piece on
  `sheet.html` with `cols=1&w=2400` before you call it done.
