# Wall

A library of 67 small music machines and 6 things for a table, and the pictures that are put together from them. Everything that moves reads the notes of
sixteen bars (95 to 110) of the library's study. There is no recording of it. Open `index.html` from disk. A click or the space bar stops and starts it.

- **Machines.** `modules.js` holds the first fourteen, `more.js` the small ones and `desk.js` what lies on a table. `parts.js` has the knobs, lamps, keys, rings, screws and holes they share.
- **A machine in other clothes.** A picture asks for `name/body/part/accent`, for example `gain/maize/kick/black`: the same knob in yellow, turned by the kick.
- **Pictures.** `plans.js` has the lists `wall`, `medium` and `small`, and packs any list into a rectangle without gaps. `?pick=octave,gears,ball//felt/ballA` tries a list of your own, `?seed=3` another arrangement, `?set=table` the table, `?set=all` every machine once.
- **Colours.** `look.js` has six themes: studio, night, porcelain, blossom, lagoon, olive. A theme changes the materials and never the machines. `?theme=night` starts with one.
- **Light.** Lamps and screens throw their light on what is near them. How far is in `levels` in `look.js`; it shows most at night.
- **Quality.** The page runs with 1280 × 720 pixels and 30 pictures a second, `?quality=present` with 1920 × 1080 and 60. Another shape of window gets as many pixels in its own shape. A picture that stands still for a third of a second is drawn once more with all the pixels of `present`.
- **In another page.** `?bare` leaves out the choices. The page around it sends `{run: true}` or `{run: false}`.

## What a machine shows

Every entry says it itself: `title`, `about` (what it is) and `reads` (what the notes do to it, or null). The whole list:

```js
Object.entries(Modules).map(([name, {title, about, reads, w, h}]) => ({name, title, about, reads, w, h}))
```

Loudness is measured against the loudest moments of each part, so a quiet hat moves its fader as fully as the kick. The shape of the bass wave
is drawn from three harmonics: the notes hold no recording of it.

## Using it from a program

```js
const wall = Wall.make(canvas);
Look.use('night'); wall.hang(Plans.pack(Plans.sets.wall, 16 / 9).plan);
for (const _ of wall.light(1920, 1080));      // A generator of 144 steps, about a second in all. Take a few at a time to keep the page alive.
wall.draw(Music.FROM + 12);                   // Any second from Music.FROM, for Music.LOOP seconds. The same second is always the same picture.
wall.size(1280, 720);                         // Fewer or more pixels in the same shape, at once and without new light. Then draw again.
wall.free();                                  // Gives the graphics memory back. The canvas can't be used afterwards.
```

Work the light out for the larger of two qualities and change between them with `size`. A new theme, plan or shape of window needs `hang` and `light` again.

## How it is drawn

- `songs/study.data.js` is the piece, `music.js` answers questions about a second of it. A picture depends on the second and on nothing else.
- `mesh.js` builds solids with rounded edges: pulled up outlines, turned profiles, cords, sheets. `look.js` is the table of materials.
- `wall.js` builds the machines of a plan and draws them, `light.js` has the camera and the shaders.
- What never moves is lit once: 144 passes, each with one point of the large lamp and one direction of the room, each shifted by
  less than a pixel. Together they give soft shadows, light from neighbours and clean edges. The shadow maps hold only what is in the picture, so they are as sharp from close by as from far away.
- A picture begins with three small maps of what moves and shines: the cover (as the lamp sees it), the relief (as the camera sees it) and the halo of the lamps. Their ever smaller
  copies give soft shadows without grain from few looks. Then it copies the kept light less those shadows, draws the moving parts, and lays the lamps and screens on top.
- The shadows on the moving parts are worked out once for every pixel, before those parts are drawn. Their triangles are so small that it would otherwise happen several times over.

## What it costs

Milliseconds of the graphics card for a picture, on an M5 Max, measured with `await Test.cost()`. Other programs used the card at the same time, so the numbers are ranges.

| | preview | present |
| --- | --- | --- |
| Wall | 0.8 to 1.3 | 2.2 to 2.6 |
| Table | 0.8 to 1.1 | 1.5 to 1.6 |
| Every machine once | 1.2 | 2.2 |

A picture that nobody asks for is not drawn: nothing happens while it stands still or its tab is hidden.

## How to add a machine

1. Add an entry to `modules.js` with its title, about and reads, its size in cells and a `make(m)`. The comment at the top of the file lists what `m` can do. Give every rounded
   outline a radius at least as large as its bevel plus its draft.
2. Write its name into a list in `plans.js`.
3. Look at it from close by: `Test.show(12.5, {w: 1500, h: 1000, crop: [x, y, width]})` in the console, in cells from the middle of the wall. `Test.free()` goes back to the running wall.
4. Keep moving parts coarse where nobody sees it: a triangle smaller than a pixel costs as much as a large one and shimmers.
