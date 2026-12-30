<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# VJ library

Seventeen moving pictures, each made of light and real shapes: a wall of small music machines, snow crystals under a macro lens, cut glass in the afternoon sun, a plum tree, a valley, a street in Tokyo.
Every one is a drawing in code, and the notes of a song move it. Open `review/index.html` from disk to look through all of them. Nothing needs a server or a build.

```sh
node packages/setloom/vj/vj.mjs                 # every command, with one line about it, and the address of the review page
node packages/setloom/vj/vj.mjs list            # every piece: number, name, cost, and what is seen
```

**From npm** the same commands are `npx @appautomaton/setloom vj` and `npx @appautomaton/setloom vj list`. So read `node packages/setloom/vj/vj.mjs` below as `npx @appautomaton/setloom vj`. What you make then
goes into the folder `setloom-vj` where you run the command, which is [your room](#your-own-room). Whatever changes the library itself needs a clone of the repository: a new piece, or your song in a piece other
than Tokyo.

You need Node 22.18 or later, because creations are TypeScript that Node runs as it is. `song`, `show` and `record` also need FFmpeg, and in a clone `song` and `show` need the package built once with
`node packages/setloom/scripts/build.mjs`.

What changes often may lean on what changes rarely, and never the other way round:

| | Changes | |
| --- | --- | --- |
| **Stage** | almost never | The clock, the size and the quality. Knows no scene. `stage.js` |
| **Song** | rarely, and only by additions | One format for every song, read from MIDI and stems. `songs/`, `compose.ts` |
| **Scenes and parts** | slowly, there are more and more | Know no song. A scene takes nothing from another scene; what two of them need lies in `parts/`. `scenes/`, `parts/`, `pieces/` |
| **Creations** | one for each song | Which sound does what, at what hour, and how the camera goes. Changes nothing outside its folder. `creations/` |

Tokyo is built like this. The other scenes still name the parts of their song in a file of their own (`scenes/valley/song.js` for example). Move one over when a second song wants it,
and not before.

## Your own room

The library holds pictures. Your songs and what you make for them live in a room, which is any folder of yours. What the library lacks is looked for there, and your songs, creations and verdicts go there. Pieces belong to
the library, so `new`, `take` and `prints` change the library itself.

```sh
export SETLOOM_VJ_ROOM=~/my-room                # or --room FOLDER behind a command. The folder has to be there
```

| In the room | |
| --- | --- |
| `songs/<name>.data.js`, `.mp3` | The notes of a song and how loud its parts are, and a link to the recording |
| `creations/<id>/` | `creation.ts`, `act.js` and the plan that `make` writes |
| `verdicts.json` | What was said about each piece. Begin with `{}` when you want to keep, fix and drop pieces |
| `type/<name>.woff2` | Typefaces for your Shows |
| `catalog.js`, `prints.js` | Written by `build` and `prints` |

A page is told with `&room=` where that is, as a path from the library. The commands print the whole address. Without a room a clone is its own, and the library from npm takes the folder `setloom-vj` where the
command runs. It makes that folder when it first has something to put there.

## Make a creation

A scene lists everything a song can do in it. A creation answers with functions, and what it leaves out has always been there.

```sh
node packages/setloom/vj/vj.mjs song night --mix night.mp3 --midi midi/ --stems stems/   # once for a song. Prints who plays what, and from which bar to which
node packages/setloom/vj/vj.mjs create night-tokyo --scene tokyo --song night            # small, and it works: lamps, a cut, two lights, an act
node packages/setloom/vj/vj.mjs cues tokyo                                               # what a song can do in Tokyo, where things are, and the names of hours, lamps and cars
node packages/setloom/vj/vj.mjs make night-tokyo                                         # after every change: writes the plan, or says what is wrong and where
```

```ts
import {compose, hear} from '@appautomaton/setloom/vj/compose.ts';     // The commands know where that is, wherever this file lies
import {tokyo} from '@appautomaton/setloom/vj/scenes/tokyo/cues.ts';

const song = hear('night'), {at, notes, some, over} = song;

export default compose(tokyo, song, {title: 'Night', about: 'One street at night.', moment: at(80)}, {
  hours: [[0, 'night']],
  lit: {shops: some(24, notes('Voice', 24, 40)), rest: at(64)},     // Each syllable of the voice lights a sign. In bar 64 everything follows.
  answer: {sag: notes('Kick')},                                     // With every kick the lamps sink a little.
  way: over([[0, 0], [88, 1]]),                                     // The camera goes back until bar 88.
});
```

`creations/altum-tokyo/creation.ts` is a whole one, which builds the city by day. All positions are bars, counted from 0. `hear` gives:

| | |
| --- | --- |
| `at(bar)` | The second of a bar |
| `notes(part, from, to)` | Every stroke of a part between two bars. A chord is one stroke |
| `next(part, bar)` | Its first stroke from there on |
| `weave(a, b)` `every(4, a)` `some(24, a)` | Several lists as one, every fourth stroke, twenty-four of them spread evenly |
| `over([[bar, value], …])` | Something that changes over the song |
| `level(part)` | How loud a part is, as such a curve |
| `score(part, from, to)` | The notes themselves with length, pitch and force, for an act of your own |

`compose` runs in Node and gives back a plan of seconds and numbers. The browser only gets that plan, so a scene can't learn which song it plays. Watch it with
`film.html?creation=night-tokyo`, and add `&mute` in tests. When the song or the library changes, run `make` again; `check` says when a plan is old.

A creation can also bring its own direction, all from its own folder:

- **Camera.** `shots` in place of `way`: a list of shots with cuts between them, each a list of marks `[second, height of the picture in metres, x, y, z, eye x, eye y, lens, x for a narrow window]`. Two more numbers
  turn and tilt the camera, in degrees.
- **Light.** `light: {cold: {from: 'night', expo: 1.4, …}}` is an hour of its own, and `colour: {street: [.8, 1, .9], yorimichi: [1, .1, .05]}` colours lamps by kind or by name. A list of
  colours takes turns from lamp to lamp. `gels: [[second, {street: […]}], …]` changes them at a cut, and `vivid` in an hour makes all of it stronger.
- **Styles.** `options: {light: {title: 'Light', values: {warm: 'Warm night', cold: 'Underground'}}}` beside the title, and as last argument of `compose` what each value changes:
  `{cold: {hours: [[0, 'cold']], colour: {…}}}`. `film.html` has a button for every choice, and they switch while the song plays. A style changes how it looks (`hours`, `light`, `colour`, `answer`, `rain`, `wet`, `mist`, `way`, `shots`), and not
  what stands where or when it comes. `film.html?creation=…&light=cold` opens one, and `show … light=cold` makes a Show with it.
- **An act.** What no cue can say goes into `act.js` beside `creation.ts`. It may read `plan.data`, which `compose` takes beside the title:

```js
VJ.act({
  build({city, scene, story, plan}) {},                       // once, before the light is worked out: hang up more lamps, for example
  draw({city, scene, story, plan, options}, t, camera) {},    // after the state of every second. Depends on nothing but t
});
```

Never change a file of the library from a creation, and never replace text in its shaders. When a dial is missing, add it to the scene.

If a song wants something the scene can't do yet, add a cue: one line in the `cues.ts` of the scene, and what it does in the scene, in such a way that a plan without it looks as before.

## For an agent

You have a song and look for a picture.

1. Take the candidates from `list`, or `list --family Glass`.
2. `show crystal refraction` says of each what the notes change, which music it suits, its choices, its addresses, and how your song gets in. Compare *Suits* with your song: its density, its harmony,
   whether it has a drop. Read the stills it names as pictures.
3. `url wall theme=night t=12` gives the address of exactly one picture. Open it in a browser. The title begins with `ready` when the picture is there and with `failed` when it is not. Add `still` when
   you don't have to see it move.
4. *Your song* in `show` says how the piece takes other notes. `parts gear` finds single machines for a wall of your own.

In a room with a `verdicts.json`, `verdict 7 keep "..." --by user` stores the user's own words as they were said, and `verdict` alone an agent's suggestion. Only the user keeps or drops a piece. When you
have made a piece anew, `renew 7` forgets what was said about the version before.

## Publish it

`show` with a mix makes the public page of a finished song: a cover, the player, every stem to hear alone, and the picture, which moves with the song. The page is the Setloom Show of the package, and the
folder has its own copy of the picture. So it opens from disk anywhere and stays as it is when the library changes.

```sh
node packages/setloom/vj/vj.mjs show night-tokyo --mix night.mp3 --midi midi/ --stems stems/ --title "Night" --out night
```

If the first moment is still empty, `--cover 2.6` shows a later one until somebody presses play. A choice such as `light=cold` goes at the end. The page takes a typeface of the system unless `type/` has one,
see `FONTS` in `show.mjs`.

`record` writes a creation as an MP4 for places that take only videos. It draws every frame six times while a shutter is open, at twice the size, so it is slower than the song: a second of 1080p60 takes six
to twelve seconds. It serves the library on this machine and prints an address. Open that in a browser, and the title says `recorded` at the end. Every frame goes straight to FFmpeg, and only the video is
written to disk.

```sh
node packages/setloom/vj/vj.mjs record night-tokyo --mix night.mp3 --from 0 --to 90 --out part1.mp4
```

Record a long song in parts that end on a bar, so that a closed tab costs one part. `--bar` is the length of a bar in frames. Every bar begins with a key frame, so the parts can be joined, and cut on any bar,
without encoding them again. List the parts with their exact lengths and take the sound from the mix once for the whole film, because each part's own sound has a gap at the joint. FFmpeg starts a joined
picture 21 ms late, by the silence before the first part's sound, and `-itsoffset` takes that away. `ffprobe` must show `start_time=0.000000` for both.

```sh
printf "file '%s'\nduration 90\n" "$PWD"/part[1-4].mp4 > parts.txt
ffmpeg -itsoffset -0.0213541667 -f concat -safe 0 -i parts.txt -i night.mp3 -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -ar 48000 -movflags +faststart film.mp4
```

## Change the library

After every change open `prints.html`. It draws each piece and each creation at eight seconds and says which of them look different from the standard in `prints.js`. When a difference is wanted, look at it
first, then save what `() => REPORT` returns and run `node packages/setloom/vj/vj.mjs prints <that file>`. `check` finds what is missing, broken, too slow or out of date.

A picture stands or falls with its shapes. A flat outline of a car, a piano or a beach stays ugly under any light and any material, so don't polish one. Build the thing from a real shape and a real
material, or leave it out. What has worked is one clear subject on a calm ground, in few colours.

To add a piece, run `node packages/setloom/vj/vj.mjs new night-train`, draw in it, then make its still and its cost:

1. Open `bench.html?pieces=night-train` and wait until its title is `ready`. It takes about three seconds for a piece.
2. Save what `() => REPORT` returns to a file.
3. `node packages/setloom/vj/vj.mjs take <that file>`, then `build`, then `check`.

## The rules that hold it together

1. **A picture is a function of the second.** `draw(t)` gives the same picture for the same `t`, whatever was drawn before. Stills, seeking, reviewing and recording all rest on this.
2. **A piece never owns the clock or the size.** The stage runs it, stops it, holds it to one of the two qualities below, and draws nothing while it stands still or is hidden.
3. **Every piece lives in a page of its own.** `stage.html` loads the files of one piece and nothing else, so two pieces can't disturb each other, and closing the frame gives the graphics memory back.
4. **Everything a piece can do has a name.** Its choices are listed under `options`. Whatever can be seen can be written down as one address.
5. **No sound.** The one exception is `film.html`, below. Everything here opens from disk, without a server and without a build for the browser.

## Two qualities

| | Pixels | Pictures a second | A picture may cost the GPU | For |
| --- | --- | --- | --- | --- |
| `preview` | 1280 × 720 | 30 | 4 ms | Looking, comparing, the review room. The default everywhere, so that the Mac stays cool |
| `present` | 1920 × 1080 | 60 | 8 ms | A show. Only when somebody asks for it |

The number of pixels is what counts: a window of another shape gets as many pixels in its own shape, on every screen, also on a Retina one. The canvas is
scaled up to the window by the browser. The motion is the same in both, because a picture depends on the second and not on how many were drawn.

A piece that is over its budget is not finished. `cost: {preview: 2.1, present: 4.6}` in its file says what `bench.html` last measured on an M-series Mac: the
average over the whole loop, with the first value of every choice. It takes the smaller of two numbers. One is `EXT_disjoint_timer_query_webgl2`, the other the
clock around pictures that are read back at the end. Neither can be too small, but on Metal Chrome's timer query often says two or three times what really
passed. It draws without a gap, because a GPU that may rest slows down and then a small picture seems to cost more than a large one.

A picture that stands still for a third of a second is drawn once more with the pixels of `present`, so that what is looked at longest is sharp. A piece that
would need a visible pause for that says `sharp: false`. A page that is opened with `still` has that sharp picture at once.

Light that does not change is worked out once and kept. What is kept may be worked out again only when the size, the quality or a choice changes.

## Files

| Path | What it is |
| --- | --- |
| `pieces/<id>.js` | One piece: what it is, its choices, its files, and how to mount it |
| `scenes/`, `parts/` | The drawing code. A piece names those files and does not copy them |
| `engines.js` | What several pieces are drawn with: the worlds and the machines. Knows their files and mounts them |
| `stage.html` | Plays one piece. `stage.js` has the clock, the size and the messages |
| `film.html` | Plays a creation together with its song: `film.html?creation=night-tokyo&room=…`, as `make` prints it. `?piece=valley&song=night` gives a piece the notes and the sound of a song in the room, when its parts have the names the piece asks for. The sound is the clock, nothing sounds before somebody presses play, and tests add `&mute` |
| `review/index.html` | All pieces to look through. In a room with verdicts it also has the buttons to keep, fix and drop them |
| `prints.html` | Compares every piece and every creation with `prints.js`, the standard |
| `bench.html` | Makes the stills and measures the costs, of all pieces or of `?pieces=wall,crystal` |
| `vj.mjs` | The command line |
| `compose.ts`, `creations.mjs` | How a song and a scene are put together, and the commands for it |
| `room.mjs`, `room.js` | Where the room is, for the commands and for the pages |
| `show.mjs`, `bridge.js` | Make the page of a finished song. `bridge.js` runs in that page and keeps the stage with the sound |
| `record.mjs` | Takes the frames that `scenes/tokyo/record.js` draws and writes the video. Only Tokyo has the drawing half |
| `songs/` | ALTUM, EURYDICE and Potential Well, whose scores are in [`music/`](https://github.com/appautomaton/setloom/tree/main/music), and a study in D minor that `study.mjs` writes. No recordings |
| `catalog.js` | The pieces and creations as data for the pages. Written by `build`, never by hand |
| `stills/<id>.webp` | One still of each piece, 16:10, 960 pixels wide, made by `bench.html`. The review page shows them |
| `lib/three.js` | three.js 0.188.0 with a few of its add-ons, bundled into one classic script that sets `THREE`, so that it loads from disk. A piece that needs it puts `'lib/three.js'` first in `files`. MIT, licence beside it |

## A piece

```js
VJ.piece({
  no: 1,                       // Never changes and is never used again. So one can say "number 7".
  id: 'wall',
  title: 'Wall',
  family: 'Machines',          // Machines, Moonlight, Glass, Sweets, Water, Places, Drawings, Studies
  about: 'Seventy small music machines on a wall, each one played by a part of the song.',   // What is seen, in one sentence.
  notes: 'Keys go down for as long as their note lasts. The kick moves the speaker cone.',   // What the notes change, in one or two.
  fits: 'Dense, precise electronic music with many parts.',   // Which music it suits, and which it does not.
  options: {                   // The first value of each is what the piece starts with.
    set: {title: 'Arrangement', values: {wall: 'Wall', medium: 'Medium', small: 'Small'}},
    theme: {title: 'Colours', values: {studio: 'Studio', night: 'Night'}},
  },
  moment: 12,                  // The second of its still, and where it opens when nobody says `t`.
  loop: 32,                    // Seconds until it starts again. The piece only ever sees seconds from 0 to here.
  cost: {preview: 2.1, present: 4.6},                  // Milliseconds of GPU for a picture, as last measured.
  files: ['songs/study.data.js', 'scenes/wall/music.js'],    // In the order they load, from this folder.
  source: 'scenes/wall/wall.js',   // The file to read first. May be left out when it is the last of `files`.
  song: 'Replace songs/study.data.js with ...',          // How another song gets in.
  creation: 'altum-tokyo',     // Only for a scene that needs a plan: the creation it is shown with in the library.
  mount(host, {options, size, plan}) {                 // host is an empty element that fills the page. size() gives [width, height] in pixels
    return {draw(t) {}, set(options) {}, resize() {}, free() {}};      // for the quality of the moment. mount may return a promise.
  },                                                   // resize is called when size() has changed, set with all the choices. Both may return a promise, and
});                                                    // nothing is drawn until it is kept. resize, free, and set without choices, may be left out.
```

`files`, `source`, `song` and `mount` usually come from an engine: `...VJ.world('snow')`, `...VJ.wall(...)`.
A piece that draws on one canvas gets it from `VJ.canvas(host, size)`, whose `fit()` gives it the right pixels before every picture.
The choices can't be called `piece`, `t`, `still` or `quality`, and their values can't be numbers.

## The stage

`stage.html?piece=wall&theme=night&t=12` opens one piece, and `stage.html?creation=altum-tokyo` a scene with the plan of a creation. Every option is a parameter, and so is `quality=present`. It starts stopped with `&still`, and also when the system asks for
less motion. It shows no controls of its own: a click and the space bar stop and start it, and the page around it hears about that.

Messages go both ways with `postMessage(message, '*')`, and a page ignores what it does not know.

| From the page around it | |
| --- | --- |
| `{vj: 'run', on: true}` | Start or stop |
| `{vj: 'seek', t: 12}` | Go to a second. Draws it once, also while stopped |
| `{vj: 'set', options: {theme: 'night'}}` | Change some choices. The others stay |
| `{vj: 'quality', name: 'present'}` | Change the quality |
| `{vj: 'look'}` | How bright is it? Answers with `{vj: 'look', picture}` |
| `{vj: 'bench'}` | For `bench.html`. Measures for some seconds and answers `{vj: 'bench', cost, most, cpu, still}` |

| From the stage | |
| --- | --- |
| `{vj: 'ready', piece, t, on, options, quality, loop}` | The first picture is on the screen |
| `{vj: 'state', t, on, options, quality, fps}` | After every change, and four times a second while it runs |
| `{vj: 'look', picture}` | The next picture, as an `ImageData` of 8 × 16 pixels. For a page that writes on it, because nobody can read a frame that was opened from disk |
| `{vj: 'key', key}` | A key the stage has no use for, such as an arrow |
| `{vj: 'failed', message}` | It can not be shown, in words a person understands |

`document.title` begins with `ready` or `failed`, so that a script knows when to take a still.

## The catalogue

`catalog.js` sets `globalThis.VJ_CATALOG = {pieces: [...]}`, ordered by number. Each entry has everything from the piece except `files` and `mount`, and in
addition `still` (an address from this folder, or null), `source` (the main file, from the repository root) and `verdict`:

```js
verdict: {
  state: 'keep',        // keep, fix, drop, or open when nobody has said anything
  by: 'user',           // user or agent. An agent's word is a suggestion.
  words: 'The user\'s own words, or the reason of the agent, in one sentence',
}
```

`verdicts.json` keeps both for a piece, `{"gummy": {"user": {state, words}, "agent": {state, words}}}`, and the catalogue shows the user's when there is one. So an
agent can write down what it thinks and never covers what the user said. `round` counts the versions of a piece. The review page stores it with every mark and ignores
marks from an older one.
