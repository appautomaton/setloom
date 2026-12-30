# Tokyo

A kit of parts for a city by day, made of code. Open `parts.html` from disk: first one block with everything in it, which grows when you press *Grow*, then every part large.
Coordinates are metres: x to the right, y up, z towards the camera. A face looks towards +z when its `turn` is 0 and towards +x at a quarter turn. Times are seconds.

```js
await Tokyo.signs.load();                                   // once, before the first city
const city = Tokyo.city(canvas, {light: 'day'});            // day, blue, night, dusk
// ... put things into it, see below ...
city.finish();                                              // builds the buffers and works out the light that stays. After this nothing can be added
city.size(1280, 720); city.look(Tokyo.block.VIEW);          // look: {eye, at, tall}. tall = how many metres of height the picture shows at the distance of `at`
city.draw(t);                                               // the same second is always the same picture
```

Load the scripts in the order of `parts.html`. `block.js` is the example of a whole block. A scene replaces its `when` with the seconds of a song.

## How things are born

Everything takes `born`, the second it begins, and most take `take`, how long it needs. It is fast at first and settles without swinging back. A house rises floor by floor:
`step` is the time for one floor, so eight floors with `step: .11` are there within a second. What hangs on a house can ask for its time: `h.when(metresUp)`, `h.done`.
While something grows, its shadows are drawn anew for every picture. As soon as all stands still, they are kept.

`city.lamp(number, 0 to 1)` lights one window or one sign, for as long as a note sounds. A sign has its number in `.lamp`. A window has it in `h.tiers[i].front.first + floor * bays + bay`.

## Parts

| File | What is in it | How to place it |
| --- | --- | --- |
| `house.js` | A house: tiers, ledges, the rim of the roof | `Tokyo.house.make(city, {at: [x, y, z], w, d, born, step, seed, cut, rim, tiers: [{style, floors, tint, tint2, left, right, ledge: {out, h, from, every}}]})`. `at` is the left corner of the front on the ground, `cut` cuts the right corner off |
| `facade.js` | The style book. Low houses: ribbon, tile, brick, curtain, curtainPale, flats, flatsBars, flatsGlass, pencil, grid, metal, stair, blocks, shop. Ground floors: front, shutters, under. Side walls: side, sideCast, sideMortar, blank. Towers: towerGrid, towerRibbon, towerDark, towerRibs, towerFlats | A new style is one line in `BOOK`: sizes of bay, floor and window, depth, kind of window, surface, wear. A single wall: `city.wall({at, turn, w, h, style, tint, tint2, born, step, seed})` |
| `fittings.js` | ac, acwall, actall, acroof, vent, hood, meter, gas, panelbox, flight (outer stair), windowrail, rail | `city.put(name, {at, turn, size, tint, born, take, seed})`. With a length of their own: `Tokyo.fit.pipe, duct, cables, exhaust, awning, canopy(city, {at, turn, born}, length, {...})`. `Tokyo.dress(city, house, {ac, pipes, exhaust, stairs})` hangs the usual things on the sides |
| `roof.js` | tank, tankround, cooler, cubicle, dish, dishbig, aerial, cell, lift, drum, shed, mast, trough, shrub | `city.put`, or `Tokyo.roof.furnish(city, house, {board, lift, rail, rich})` for a whole roof. `Tokyo.roof.rail, frame, lattice, pipes` have sizes of their own |
| `signs.js` | 90 pictures with their bodies | `Tokyo.signs.board(city, name, {at, turn, w or h, deep, lights, born})` flat on a wall or on a frame, `blade` standing out from a wall, `noren` a cloth. `at` is the middle of the lower edge |
| `neon.js` | Glass tubes bent into words and figures, only at night: strokes, signs, and how they are drawn | `neon` in `layout.js` says where each hangs. See *Neon and the far city* |
| `far.js` | The city behind the city, only at night: roofs, towers, an expressway and an avenue to the horizon | `far` in `layout.js` |
| `rail.js` | track, car, carcab, panto, arm, the viaduct, gantries and wires, and for the night nightcar, nightcab and riders0 to riders4 | `Tokyo.rail.girder, pier, frames, fence, gantry, wires`, and `Tokyo.rail.train(city, {cars, y, z, tint, dir, run, at: t => x})`. `run` is 1 to 4, one for each thing that moves by itself |
| `street.js` | guard, bollard, netfence, lamp, pole, signal, mirror, vendA, vendB, postbox, cone, crate, bike, planter, hedge, manhole, drain, tactile, treeA, treeB, treeC, treeFar | `city.put`. Ground and paint: `Tokyo.street.field, kerb, zebra, line, diamond`. Also `sign`, `wires` from pole to pole, `bikes` in a row. `city.wire(from, to, {sag, thick})` for a single one |
| `frontage.js` | The ground floors of the hill street at night: shutters, doors, the few shops that are open, and what stands before them | `frontages` in `layout.js`. See *The hill at eye level* |
| `cars.js` | van, kei, taxi, bus | `city.put`. They look towards +x. With `run: 2` a car moves: `city.run(2, x, [lowCorner, highCorner])`, the box throws its shadow |
| `traffic.js` | The same four at night, as one sees them from beside the road | A scene calls `Tokyo.traffic.make(city, cars, drive)` once. See *Cars and walkers at night* |
| `walkers.js` | People under umbrellas at night | `Tokyo.walkers.make(city, people)`, with the same lines that `works.js` takes |
| `back.js` | The skyline, a kilometre away | `Tokyo.back.towers(city, {list, when})` |
| `kit.js` | The table of light, the shading, the table of materials, the modeller | A new part is `Tokyo.part(name, m => {...}, axesAlongWhichItGrows)` |
| `layout.js` | What stands where in the street of piece 40, as tables: every house with a name, sign, shop, arch, pole, tree, tower and person, with place, size, style and colour, and what the houses in the rows behind are made of. Each table says what its columns are | `Tokyo.LAYOUT`. The names in it are those that `cues.ts` and `play.js` use |
| `scene.js`, `scene.html` | The scene of piece 40: a side street that climbs a hill behind the railway, from a lamp in the morning mist to ten past six. It builds the street from a layout and one seed, and asks the plan of a creation when each thing is born | `Tokyo.scene.make(city, {story, layout, seed})`, without a story everything has always stood there. `scene.html?t=340` or `?bar=120`, with `&creation=altum-tokyo&w=1280&h=720&over=1.5`. In the console `shot(t)` gives one picture and `sheet([t, ...], columns, width)` several |
| `story.js` | Turns the plan of a creation into functions of the second: camera, light, mist, rain, trains, cars, and the lamps that answer. It also has the way of the camera, `Tokyo.WAY`, and the cars by name, `Tokyo.CARS` | `Tokyo.story(plan)`. `cues.ts` lists everything a plan can hold |
| `play.js` | Gives every lamp its second from the lists of the plan, and says for any second what is on, what drives and where the camera is | `const live = await Tokyo.play.make(canvas, plan, {size: () => [w, h]}); live.draw(t)`. `Tokyo.play.table(live)` counts births and switches for every ten seconds, and how many of them lie in the picture |
| `works.js` | Scaffolds, cranes, rain, and people under umbrellas | `Tokyo.works.make(city, {scaffolds, people, rain})` |
| `rooms.js` | The rooms of the four shops under the railway at night: bar, noodle shop, bakery and flower shop, modelled and lit by themselves | A shop of the layout gets the room of its name, if there is one. See *Rooms* |
| `night.html` | The street at night without a song. A one lamp, B a third of them, C all of them in the rain, D one lamp on the wet street, and three places where somebody stands: E in the street, F before the bar, G before the bridge | `night.html?state=C&t=12`, with `&style=underground`, `&w=1280&h=720`, `&light=blue` or `&shuts=10`. In the console `shot('D')` gives a picture and `await bench('C')` the milliseconds, with other lamps in every picture as in a song |
| `glow.js` | What signs, shops and street lamps throw on their surroundings. `city.spot` names such a lamp, `city.lamp(id, level, rgb)` says how far it is on and in which colour | `city.spot({at, turn, half, way, rgb, lamp, power})`, with `round: true` for one that shines all about |
| `city.js`, `stuff.js` | The renderer, and the surfaces it bakes at the start | |

A part that stands in few places is copied into one mesh, one that stands in many is drawn as instances. The city decides that by itself.

## Light

`Tokyo.LIGHT` in `kit.js` is the whole table: sun, sky, haze, how many windows are lit, how strong lamps, signs and screens are. `city.use('dusk')` changes it at once and draws the shadows anew.
Day, `night` and `blue`, the blue hour, are finished. Dusk is a first draft. `eve` turns on the light between lamps and walls, `band` is the last light at the horizon, and `wet` puts the city into the asphalt a second time: `city.slopes` lists the planes that mirror.

## Night

`city.hour({...Tokyo.LIGHT.night, sun: [-.3, .6, .7], wet: 0 to 1})` is all a scene has to say, and `Tokyo.city(canvas, {light: 'night'})` spares it the lamp light of the day at the start. `U.uRich` has to be 1 or 2, as in
every scene in which one looks into rooms. Everything that shines follows its lamp, also the screens and the inside of a train: with all lamps at 0 only the glow of the city over the roofs is left.

- `night: 1` in the table takes programs of their own: the same source with `NIGHT` defined. They leave out the sun, its shadows and the evening sky. What the wet street mirrors has a third set with `MIRROR`, where walls are
  plain and only shops have rooms. So a change of the night can't change another hour, and the other way round.
- The three lanterns nearest to the camera are worked out in `kit.js` for every pixel, with their true falloff and with shadows. The shadows are drawn once, into the map that the sun needs by day. Something that still grows
  at night costs fifteen small shadow pictures each time, so let everything stand before the song begins.
- `glow.js` works out a grid of its own for the night. In it light reaches farther, and the lit ground under a lantern or before a shop is a faint lamp that shines upwards. That is what gives the walls above the lamps a form.
- A city that is built for the night has things in it that nobody would see by day: a train with rooms and people in it, a bridge with rivets, trays and pipes. `Tokyo.rail.dark(city)` says whether it is one. See *The railway at night*.
- Lanterns are sodium, signs are paper with a tube behind it (`paper` in `kit.js`), and `film` bends early, so that a lamp still has a colour. The air round the lanterns is `damp` in `city.js`, and rain makes it thicker.

| State C, milliseconds of a picture | 1280 × 720 | 1920 × 1080 |
| --- | --- | --- |
| Night, wet, rain, all lamps, changing in every picture | 2.8 to 3.0 | 4.5 to 5.0 |
| The same at blue hour | 4.1 | 6.9 |

## Rooms

At night one looks through the windows of `yorimichi`, `mikazuki`, `komugi` and `ichirin` into rooms that are modelled. By day, at blue hour, and in every other shop, a room is still worked out in `facade.js` for each pixel of the window.

- A room is drawn alone into a picture of its own, through the same camera, before the city is. The window looks up in it what lies behind each of its pixels (`glazed` in `facade.js`), bends it with drops, blurs it with
  breath and lays the far side of the avenue over it (`opposite`). The wet street gets a picture of its own in the same way. A room out of sight, or with all lamps off, costs nothing.
  In the street, rooms that are narrower than a fifth of the picture get a quarter of the pixels.
- `PLACES` in `rooms.js` says what stands where, in metres from the lower left corner of the wall. A person is a line in `GUESTS`: how far they lean and turn, where their hands lie, what they wear. Bodies are fields that are
  meshed at the first picture of the night, about 0.2 seconds for all rooms. `COARSE` makes the pieces larger.
- `LIGHTS` says what lights a room: up to five lamps, what throws their light back, and the large quiet light at its back, which is a shelf, an oven or a cold room.
  Each lamp follows the window behind which it hangs. Their shadows are drawn once. People and the ladle move a little, but take light and shadow from where they rest.
- The colour of a room is the colour of its lamps, as everywhere. A thing under them takes a little more of that colour than of its own; the exponent in `light()` says how much. Smaller than 1 brings the colours of the things back (`adapt` in `LIGHTS`).
  The cold room of `ichirin` also pulls its lamps towards ice blue (`hue`), so a creation that wants another colour there has to change both.
- `city.build(o, f, night)` takes a second body for the night. The cloth before the bar has one, with folds and a hem. The last byte of `e` tells the night program what a corner belongs to: 255 lantern paper, 254 cloth,
  253 a body that is left out at night. On a sign it is the number of its tubes, and from three on they lie, two above each other.
- An awning with `shut` is wound up by that much at night, from 0 to 1. `city.above(lamp)` makes a painted board dark but for the tube over it.

## Neon and the far city

Both stand only in a city that was made with `light: 'night'`, that is when a plan has no other hour than night. They are built last and take no throw of the dice and no lamp from what was there, so other hours stay as they are.
A plan that says nothing about them gets both: a sign strikes with `lit.rest`, and the far city grows while the towers do.

- **A sign** is an entry in `DESIGNS` of `neon.js` and one in `neon` of `layout.js`. Its parts are lists of strokes with one gas each, and each part is a lamp of the kind `neon` under the name of the sign. Parts with a `step`
  light one after another. A character is drawn from strokes in `GLYPHS`. A word written from above to below needs `|` for the long sound.
- The light on the cabinet and the glow before it come from one small sheet, worked out from the strokes at the start. A sheet holds four parts, and a sign with more gets two. `power` makes a sign light the street, and each colour of
  such a sign takes one of the 255 lamps.
- Cues: `born.neon`, `lit.neon`, `answer.neon`, `flicker`, `born.far`, `lit.far`, `far.lamps`, `far.traffic`. A style can change the last two and `flicker`.
- **The far city** has no numbers in `scene.lights`. Its windows, signs and cars are worked out in the shader from the second, and `scene.far.state` gives it the power of the moment, so it goes dark with the rest.
- At night the rows behind the street stand lower than by day (`Tokyo.far.lie`) and leave a gap where the avenue goes on. Otherwise they would hide the city from a camera that rises.
- A picture may be about 150 metres wide where the houses stand. Farther out there is no viaduct. The camera has to look along -z, because the houses have no backs.
- Whatever is small in `far.js` goes through `stripes` or gets a least width in pixels. A new detail that doesn't will twinkle as soon as the camera moves.

It costs 0.05 to 0.15 ms at 1280 × 720, because it covers walls and sky that cost as much, and 0.15 s when the page opens.

## The hill at eye level

By day the houses on the hill have ground floors of plain bays. In a city made with `light: 'night'`, `frontage.js` takes those away and builds each house a row of units from `frontages` in `layout.js`, so that a camera can walk past them.

- **A house** is a list of `units` from its lower corner uphill, and `things` that stand before them. What a unit can be is in `KINDS`, what can stand there is in `THINGS`. The first houses on each side have a line of their own, the rest take turns
  with `others`. What is open belongs between two street lamps and what is shut belongs under one; otherwise the street is evenly lit again.
- Somebody who walks in the middle of the road sees the walls at about 20 degrees. Only the uphill end of a room is ever in view, so that is where its one thing has to stand, and whatever should be read needs a face that looks down the hill.
- **Rooms** are lit once, when they are built (`bake`). Their lamp only says how much of that light is there, so they take no light from the street.
- **Lamps** are of the kind `till`. Each goes on with the lamp of the shop that the day has in the same house, and never before the house stands. `lit.open.bar`, `laundry`, `club`, `noodles`, `vending` and `door` give them a second of their own.
- `people.ahead` and `people.home` are two walkers with clear umbrellas for this shot. Nothing hides the place where they begin, so begin them with a cut.
- `frontages(site)` runs last in `scene.js` and takes no throw of the dice. A street by night with everything in it has about 148 lamps in `city.spots`; more than 255 don't fit. Shutter ribs, tiles and boards are drawn in the shader and fade before they get finer than a pixel; model nothing that is thinner
  than a wire.

At 1280 × 720 it costs nothing in the walk itself and 0.1 to 0.15 ms where the street is seen from farther away.

## Cars and walkers at night

While the night with its own programs is on, `traffic.js` and `walkers.js` stand in for `cars.js` and the figures of `works.js`. Lanes, speeds, seconds and lamps are the same; only the bodies are others. A plan that is never anything but
night does not build the old cars at all.

- A car is a line in `TYPES`: `form` gives the skin by its outlines from the side, from above and from behind, `draw` cuts gaps, windows and trim into it, `build` adds what has a depth of its own. All measures are metres on the car, x to the
  front. The gaps are drawn into maps at the start, because a gap is mostly thinner than a pixel and a map can be filtered. Windows are holes, so whatever stands behind a car is seen through it.
- What the paint mirrors is worked out in `street` and `lampsIn`: the walls as bright as the grid of `glow.js` says, and the sixteen strongest lamps of `city.spots` as rectangles. A new sign or tube shows up in the paint by itself.
  `opposite_` is the far side of the avenue, which nobody ever sees except in a pane; it wakes up with the lamps in the picture. If the width of the street or the viaduct changes, change the numbers in `street` too.
- Wheels, spray and brake lamps come from where a car is and how fast, never from the picture before. A rim is blurred by as much as it turns in a hundredth of a second.
- `NIGHTLY` gives a car another colour at night. The yellow taxi is dark blue there, because yellow under cyan lamps is green.
- `lit(t, dark)` of a mover is called after the lamps of a second are known. `update` comes before that.
- `warmUp` in `city.js` tells the driver of all night programs at once. A new material needs nothing for that, as long as its mesh is there in `city.finish()`.

## Styles

One street can be lit in many ways, and changes from one to the other within a picture. No style needs a shader: it is a row of numbers and a colour for each lamp. `night.html` holds two, and `&style=underground` is the second.

```js
city.lamp(id, .6, [.76, 1, .87]);                           // a cold lamp. Linear, 0 to 1. White or undefined gives it back its own
city.tube([5.4, 4.62, -1.7], [8.2, 4.62, -1.7], {r: .028, power: 3}).lamp;        // before city.finish(). Shines down, an upright one to the front; `way` turns it
city.U.uPuddle.value.set(1, 1, 1 + 2 * kick);               // the reflections: how long, how soft, how restless. 1, 1, 1 is the street as it is
city.hour({...Tokyo.LIGHT.night, sun: [-.3, .6, .7], wet: 1, toe: 1.42, shadows: [.84, 1.02, 1.06], grain: .02});
```

- The colour of a lamp takes the place of its own, as bright as the strongest part of that. It reaches the bulb, what it throws, the air round it and the wet street. In a sign it shines through the picture, so a red picture stays
  dark under green light. White means its own colour, so a lamp that should be neutral gets `[.98, 1, .98]`. The rooms of a train follow the colour of its head lamp.
- `city.lamp(id, level)` without a third value changes only how far a lamp is on, and it keeps its colour. So whoever dims a lamp need not know who coloured it. A colour can change in every picture, and glass, glow, walls and water
  change with it.
- A creation says all of that in its plan. `colour` gives one colour to every kind or name of lamp, or several that take turns: `street: [cyan, magenta]` lights one side of the road in each. `gels` changes them at once from a
  second on, and two entries of `hours` a thousandth of a second apart change the air with them. A song that changes its colours on every cut looks as if somebody played the lights.
- `vivid` says how far colours stand from grey, 1.03 by itself. At 1.3 street and signs burn, and then the lamps of a room in which people sit have to be paler, or their faces turn into one yellow spot.
- A tube is off until its lamp is on. `body: false` leaves out the rail behind it, `round: true` is for one that hangs free, and `power: 0` is only glass that lights nothing.
- As many tubes as you like can hang. The air has room for 32 in one picture: if more are on, those get it that are brightest from where the camera stands, and the last of them fade out before they lose it. A tube without
  it still shines, lights the walls and lies in the water. All lamps that light something, tubes and signs together, are 255 at most, and one more is an error.
- For a kick there are two controls. The third number of `uPuddle` makes the water tremble and leaves the street as bright as it is: up to 3 it trembles, over 4 it falls to pieces. `U.uWet`, set after `city.hour`, is how much
  water lies there. Lowered it takes the reflections away and the light with them: at .7 of it the asphalt is a quarter darker and the whole picture a thirtieth. Shorter or softer reflections make the asphalt a little brighter.
- The film is part of the hour: `toe`, `knee`, `shadows`, `highlights`, `halation`, `reach`, `flare`, `grain`, `vignette`, `damp`, `rainlight`. `kit.js` says beside `LIGHT.night` what each of them does. The second look:

```js
{zenith: [.0034, .0042, .0046], horizon: [.030, .038, .040], fill: [.0090, .0112, .0116], bounce: [.0060, .0076, .0074], haze: [.0185, .0235, .0245, .0014], steep: 16, lamp: 1.3, sign: .50, expo: 1.86,
 toe: 1.42, knee: .76, shadows: [.84, 1.02, 1.06], highlights: [1, 1.01, .97], halation: .5, reach: 11, flare: [.85, 1, .92], grain: .020, vignette: .16, damp: 1.5, rainlight: 1.4}
```

- A place is lit from near by four lamps at most: by the four nearest, and as soon as one lamp has a colour or a tube is on, by the four that are strongest there.
- A camera may stand in the street. The street climbs, so the height of an eye is `1.7 + Tokyo.scene.hill(z)`. There the mirror gets finer and reaches up to the feet: lower than three metres over the ground, and from
  `z` = 25 on into the city lower than twelve, so that a camera can rise out of the street.

### The railway at night

Models and shaders of it are in `rail.js`, the shaders under `rail.NIGHT`, and `city.js` puts them into the one program that draws everything but cars and walls (`RAIL`).

- The windows of `nightcar` and `nightcab` are holes, and behind them is a modelled room. Its light is worked out from two endless rows of tubes and asks no lamp of the city, so it costs next to nothing. The windows of its other side
  mirror it. `RIDERS` says who sits and stands in each of five cars. A train of more cars begins with the first again. The colour of the tubes is `CABIN`, in `rail.js` for the room, in `kit.js` for what falls out of the windows, and
  in `city.js`, where the head lamp of the train can replace it.
- `raw` and `plate`, `iron`, `cable` are concrete and steel close to a tube. They work out every tube nearer than five metres as the line it is, because light that runs along a wall shows its relief. Any wall of `raw` gets boards of
  1.45 by .90 metres, counted from the corner of the bridge. The feeds in `FEEDS` lie in the middle of a board, at `z` = -1.7, -4.6 and -7.5, and a tube on a pier should hang there, from `y` = .75 to 4.05.
- On the ground, `wet` in `city.js` shows stones, cracks, three filled holes, and water only where it is low, to a camera nearer than forty metres. The higher `U.uWet`, the farther the puddles reach.

| Milliseconds of a picture, lamps changing in every one | 1280 × 720 | 1920 × 1080 |
| --- | --- | --- |
| Under the bridge | 2.6 | 4.4 to 4.5 |
| State C, warm | 3.0 to 3.2 | 4.7 to 5.0 |
| State C, underground | 3.0 to 3.1 | 4.7 to 5.0 |
| In the street, E and G | 2.1 to 2.9 | 3.4 to 5.0 |
| Before the bar, F | 2.5 to 3.9 | 4.1 to 6.5 |

## The scene with its song

`packages/setloom/vj/film.html?piece=tokyo&mute` plays it, without `&mute` with sound. Its card is `packages/setloom/vj/pieces/tokyo.js`. Things that only a scene needs:

- `city.wall({opens, falls})`: `falls` lets a wall come down from its lintel, and `opens` is the second in which the steel shutters of its shops roll up. Without it a shop has none. `shuts` is the second in which they come down again.
- `Tokyo.signs.board(..., {panels: [columns, rows, seconds]})` puts a picture up piece by piece. `h.free` of a house is the second in which its scaffold is gone.
- `story.js` has two mists: `clear`, `deep`, `veil`, `low` and `top` for the one behind the houses, `foot` and `thick` for the one that lies on the ground until the road is there.
- `play.js` keeps back the last windows. `sight()` makes sure that each of them can be seen in the finished picture, with nothing before it, and `table()` counts by the same rule.

| Milliseconds of a picture | 1280 × 720 | 1920 × 1080 |
| --- | --- | --- |
| Morning and day | 1.1 to 2.5 | 1.7 to 4.5 |
| Dusk, before the rain | 2.3 to 2.7 | 4.3 to 4.7 |
| Wet street, to the end | 3.4 to 4.0 | 5.6 to 6.6 |
| Graphics memory of its buffers, in megabytes | 236 | 292 |

## What it costs

The sample block on an M5 Max, everything grown, a train passing: 30 draw calls, 2.05 million triangles, 52,000 windows. Drawn at twice the width and height with four samples, then
filtered down. The lowest of several measurements, while other programs used the card too.

| Milliseconds of a picture | 1280 × 720 | 1920 × 1080 |
| --- | --- | --- |
| Everything | 2.3 | 3.8 |
| of this: walls with all windows | 1.0 | 2.0 |
| signs, ledges, frames, viaduct, ground | 0.6 | 1.1 |
| trees | 1.1 | 1.0 |
| roofs and air conditioners | 0.2 | 0.4 |
| train and tracks | 0.2 | 0.4 |
| cars | 0.2 | 0.3 |
| poles, rails, bicycles | 0.1 | 0.2 |
| sky and filter alone | 0.3 | 0.7 |
| While the city grows, with new shadows | up to 2.3 | up to 2.7, at 1.5 times the size |

The groups do not add up exactly, because in the whole picture one hides another. Graphics memory: surfaces 85 MB, signs 85, shadows 100, meshes 18, light 2, and the picture 141 at 720p or 316 at 1080p
(178 with `city.size(1920, 1080, 1.5)`, which takes 2.6 ms). The city is built and lit in 0.5 seconds, and the page shows it within 1.5 seconds after it was opened.

## Signs

All names are invented. An entry that ends with `'last'` goes where the sheet has room, so no other sign moves. `signs/designs.js` draws them, `signs/bake.html` sets them into one sheet, `signs/store.py` stores it. The photographs are our own stills from `../../stills`. To change one:

1. `node packages/setloom/vj/scenes/tokyo/signs/stills.mjs`, then open `signs/bake.html` from disk and wait for a title that begins with `ready`.
2. Save the result of `() => ({image: SHEET(.88), places: PLACES})` to a file, and run `python3 packages/setloom/vj/scenes/tokyo/signs/store.py <that file>`.

Fonts, all under the SIL Open Font License 1.1, from the Google Fonts repository: Dela Gothic One, Zen Kaku Gothic New, Zen Maru Gothic, Shippori Mincho, Kaisei Tokumin, Yuji Boku, RocknRoll One, DotGothic16,
M PLUS Rounded 1c, Yusei Magic, Archivo, Bodoni Moda, Jost. They lie in `signs/fonts` and are needed only for baking.
