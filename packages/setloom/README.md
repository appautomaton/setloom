<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# @appautomaton/setloom

Turn a finished song into a web page. A page with a picture is a **Setloom Show**: the song's own notes move it from the
first second to the last. The package has two halves that share one clock:

- **A player** for a mix and its stems. Switch to a solo, layer a few stems, loop a passage, and stay at the same moment
  in the song.
- **Pictures** that move with the song's own notes. There are two kinds, [described below](#two-kinds-of-pictures).

Nothing starts by itself, nothing is loaded from elsewhere, and there are no runtime dependencies. You need Node 22.18 or
later for the VJ library, Node 20 for everything else, and a browser to open what you make.

## What do you want to do?

| You want to | Start here |
| --- | --- |
| See the pictures with real light and real shapes | `npx @appautomaton/setloom vj` prints the address of a page with all of them |
| Give your song a street in Tokyo | [A Show in Tokyo](#a-show-in-tokyo) |
| Get a page for a song in one command | [`page`](#make-a-page-for-a-song) |
| Direct a drawing: scenes, looks, colours, timing | `npx @appautomaton/setloom catalog`, the `song.js` that `page` writes, and the [visuals guide](guides/visuals.md) |
| Put a drawing into a page of your own | [In your own page](#in-your-own-page) |
| Put the player into a page of your own, with stems, loops or your own layout | [Player guide](guides/player.md) |
| Draw a new figure, backdrop, look or palette | [Add a piece of your own](guides/visuals.md#add-a-piece-of-your-own) |
| Look up a name or a type | `dist/types/*.d.ts`. The modules in `dist/esm/` are readable and commented. |

`npx @appautomaton/setloom` lists the commands. They work without installing anything.

## Two kinds of pictures

![Twelve pieces of the VJ library: machines, a desk, a plum tree, a willow, a snow crystal, cut glass, sweets, gems, cut paper, a grand piano, a valley and a street in Tokyo](https://raw.githubusercontent.com/appautomaton/setloom/main/docs/images/vj-library.webp)

- **[The VJ library](vj/README.md)** is what we recommend. It has seventeen pieces with light, depth and materials that look real, and a street in Tokyo that a song can build, light and black out. It makes
  Shows with `show` and MP4 films with `record`. Tokyo takes any song. The other sixteen play songs of ours until you name the parts of your song in their files, and for that you work in a clone of the
  [repository](https://github.com/appautomaton/setloom).
- **The drawings** came first. They are flat figures in many looks and palettes, such as a piano, a tree or a whale, and `page` puts one behind a song in a single command. The published pages of our first
  songs use them.

Both make the same page around the picture, with the same player.

## A Show in Tokyo

This needs [FFmpeg](https://ffmpeg.org) on your path. Run it in the folder of your song.

```sh
npx @appautomaton/setloom vj song night --mix night.mp3 --midi midi/ --stems stems/    # reads the song once, and prints who plays what
npx @appautomaton/setloom vj create night-tokyo --scene tokyo --song night            # a small creation that already works, and an address to watch it
npx @appautomaton/setloom vj show night-tokyo --mix night.mp3 --stems stems/ --title "Night" --out night
```

The first two commands write into a folder `setloom-vj/`. Your creation is `setloom-vj/creations/night-tokyo/creation.ts`: it says which part of the song lights which lamps, when it rains and where the camera
goes. After every change run `vj make night-tokyo`, and `vj cues tokyo` lists everything a song can do there. The last command makes the page, in a folder that opens from disk and works on any web host. The
[guide of the library](vj/README.md) has the rest, also how to record an MP4.

## Make a page for a song

This needs [FFmpeg](https://ffmpeg.org) on your path.

```sh
npx @appautomaton/setloom page mix.mp3 --midi midi/ --title "Nocturne" --out nocturne
```

`--midi` takes one MIDI file with a track for each part, or a folder with a file for each part. It has to start together
with the recording. Without MIDI, give `--stems` a folder with a recording of each part. With both, name them alike, and
the picture shows the right notes as loudly as they were really played.

This is a Setloom Show. It opens on a cover: the first moment of the picture, held still, with the title on it and one play mark in the
middle. Below the picture lies every stem you gave it, drawn as loud as it is along the song. A click plays one alone,
and a second click brings the whole song back. This is the page we recommend, and `--layout bare` leaves only the picture
and the player.

**Whoever opens the page can also save what it plays, so with `--stems` that includes the stems.** `--mix-only` measures
them for the picture and leaves them out of the page.

You get a folder that opens from disk and also works on any web host:

| File | What it is |
| --- | --- |
| `index.html` | The page, with everything it needs inside. |
| `mix.mp3` | The recording. MP3 stays as it is, and anything else is encoded. Artwork and tags are left out. |
| `tracks/` | One MP3 for each stem, for the page to play alone. |
| `song.js` | What the page knows about the song. **The recipe at the top is yours to change**: save it and reload. |

With `--shuffle 7` every scene gets another figure, framing, look and palette by chance, never two of one family in a row,
and any other number deals again.

The first recipe is only a draft. It guesses who leads from the names and the notes of the parts, and puts a new scene
where the music changes most. Look at the page at several moments, then choose what suits the song. The file lists its
parts and the seconds where the music changes, and the command prints a link to a page where you can try every choice on
this song.

```sh
npx @appautomaton/setloom catalog nocturne/song.js           # who plays what and when, and which parts lead in the recipe
npx @appautomaton/setloom catalog nocturne/song.js --check   # is everything in the recipe there, and does every form draw?
```

When the song changes, run `page` again with the same folder. The recipe and everything else you wrote in `song.js` stay as
they are, and only the measurements and the tracks are made anew. `index.html` is written again too, so name the
`--layout` again when you chose one.

With a mix alone, `page mix.mp3 --out room` makes a quieter page whose abstract stage follows the loudness of the
recording. `--layout folio` gives it a light layout.

## In your own page

```sh
npm install --save-exact @appautomaton/setloom@0.3.0
```

```js
import { mountPlayer } from '@appautomaton/setloom';
import { addSong, createStage, makeScore, readMidi } from '@appautomaton/setloom/visuals';
import '@appautomaton/setloom/player.css';

const player = mountPlayer(document.getElementById('player'), {
  title: 'Nocturne',
  default: 'mix',
  options: [{ id: 'mix', label: 'Full mix', path: 'audio/mix.mp3', duration: 64 }],
}, { theme: 'dark' });   // `light` when it stands on a light page.

const midi = readMidi(await (await fetch('audio/nocturne.mid')).arrayBuffer());
const score = makeScore({ ...midi, duration: 64 });
const recipe = addSong('nocturne', {
  groups: { low: { parts: [1] }, voice: { parts: [3] } },   // By the place of the part in `midi.parts`, counted from 1.
  forms: [{ at: 0, form: 'tree', behind: 'mountains' }, { at: 32, form: 'piano', behind: 'stars' }],
  look: 'silk',
  palette: 'nebula',
});
const stage = createStage(document.getElementById('picture'), score, recipe);   // An element with a size of its own.
stage.follow(player.transport);
```

For a page without a bundler, put the files from `dist/browser/` beside it. The same functions are then on
`SetloomAudition` and `SetloomVisuals`. The two halves are separate files, so a page that only plays music doesn't load
the pictures.

```html
<link rel="stylesheet" href="setloom.css">
<div id="player"></div>
<script src="setloom.js"></script>
<script>
  SetloomAudition.mountPlayer(document.getElementById('player'), {
    title: 'Nocturne',
    default: 'mix',
    options: [{ id: 'mix', label: 'Full mix', path: 'audio/mix.mp3', duration: 64 }],
  });
</script>
```

On a public site you can load a fixed version instead of copying it:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.3.0/dist/browser/setloom.css">
<script src="https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.3.0/dist/browser/setloom.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@appautomaton/setloom@0.3.0/dist/browser/visuals.js"></script>
```

## What is in the package

| Path | What it is |
| --- | --- |
| `bin/` | The commands. |
| `vj/` | The VJ library: `vj/README.md`, and `vj/review/index.html` to look through it. |
| `guides/visuals.md`, `guides/player.md` | Everything about each half. |
| `examples/visuals/live.html` | Any picture, moving, with a menu for each choice. Opens from disk. |
| `examples/visuals/sheet.html` | Stills of many combinations side by side. |
| `examples/visuals/own-form.html` | A figure of your own in your own page, to copy. |
| `examples/score-plate/` | A listening room with stems, passages and two layouts. |
| `dist/esm/`, `dist/browser/`, `dist/types/` | Modules, classic scripts with the stylesheets, and TypeScript declarations. |
| `dist/source/`, `scripts/build.mjs` | The shared originals and the script that makes `dist/` from them. |

| Import | What it has |
| --- | --- |
| `@appautomaton/setloom` | `mountPlayer`, `mountScene`, `Transport`, `MultiSolo` and the parts they are made of |
| `@appautomaton/setloom/visuals` | `createStage`, `readMidi`, `makeScore`, `addSong`, `draftRecipe`, `changes`, and the pieces: `forms`, `scenes`, `looks`, `palettes` |
| `/transport`, `/player`, `/indexed-mp3`, `/multi-solo`, `/scenes`, `/tube-morph` | One part of the player at a time |
| `/player.css`, `/layouts.css` | The stylesheets |
| `/browser`, `/visuals/browser` | The classic scripts |

## Development and license

The source is in the [Setloom repository](https://github.com/appautomaton/setloom), in `packages/setloom/`. The build
reads the same transport, MP3 indexing and SVG morph sources that Python reads from `src/setloom/audition/`. From the
repository root:

```sh
node packages/setloom/scripts/build.mjs
node --test tests/audition_transport.mjs packages/setloom/tests/package.test.mjs packages/setloom/tests/vj.test.mjs
node packages/setloom/scripts/build.mjs --check
```

In an unpacked npm archive, `node scripts/build.mjs --from-package --check` checks the outputs.

Code is licensed under **AGPL-3.0-only**. The pages made by the command link to its source. See `LICENSE` and `NOTICE`.
Documentation is **CC BY-SA 4.0**. The package holds no recordings and no fonts. The VJ library carries three.js under the MIT
license, and a picture of signs set in open fonts. `NOTICE` names both.
