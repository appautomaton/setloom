// SPDX-License-Identifier: AGPL-3.0-only
// Everything a song can do in Tokyo. A creation answers as many of these as it likes, in seconds. What it leaves out has always stood there, is always lit, or never comes.
import {amount, marks, named, pair, points, span, strokes, table, tablesOf, time, times} from '../../compose.ts';

// The names a plan may use come from the files of the scene.
const {HOURS, CARS, LIGHT, LAYOUT} = tablesOf('Tokyo', ['kit', 'hours', 'story', 'layout'].map(f => `scenes/tokyo/${f}`));
const KINDS = ['first', 'avenue', 'street', 'room', 'row', 'shop', 'cloth', 'sign', 'blade', 'paper', 'signal', 'vend', 'red', 'neon', 'till'];
const NAMES = [
  ...Object.keys(LAYOUT.shops), ...LAYOUT.pictures.map((p: string[]) => p[1]), ...LAYOUT.roofSigns.map((p: string[]) => p[1]), ...Object.values(LAYOUT.streetSigns).flat(),
  ...Object.keys(LAYOUT.houses), ...Object.keys(LAYOUT.housesBehind), ...Object.keys(LAYOUT.neon), 'bar', 'laundry', 'club', 'noodles', 'vending', 'door',
] as string[];
// One second for each neon sign of the layout.
const neons = (says: string) => Object.fromEntries(Object.keys(LAYOUT.neon).map(name => [name, time(`${says} ${name}.`)]));
type Broken = {[sign: string]: [number, number][]};
const VALUES = [...Object.keys(LIGHT.night), 'from'];
const rgb = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && x >= 0);

type Gels = {[lamp: string]: Colour | Colour[]};
const gel = (v: any, limits: any) => named([...KINDS, ...NAMES], 'lamp')(v, limits) ?? (Object.values(v).every((c: any) => rgb(c) || Array.isArray(c) && c.length > 0 && c.every(rgb)) ? undefined : 'needs three numbers for every colour');
type Walk = {near: [number, number][]; far: [number, number][]; rest?: {speed: number; stop: number; hides: number}};
type Drives = {[car: string]: {passes: [number, number][]; rest?: [number, number]}};
type Hours = [number, string][];
type Colour = [number, number, number];
// When, how many metres high the picture is at what it looks at, where that is (x, y, z), the eye (x, y), the lens (its distance is this times the height), and which x a narrow window looks at.
// To look aside or up, a mark has two numbers more: how far the camera turns to the left and how far it tilts up, in degrees.
type Mark = [number, number, number, number, number, number, number, number, number, number?, number?];
type Look = {from?: string; [value: string]: unknown};
type Failures = [number, number, number][];
type Colours = [number, Colour][];

const picture = strokes('Strokes that put it up piece by piece. The scene takes those after the scaffold of its house is gone.');
const house = pair('Its first second, and the seconds for a floor. A scaffold stands before it while it is built.');
const row = span('From when to when these houses begin, one after the other, and the seconds for a floor.');

export const tokyo = {
  id: 'tokyo',
  cues: {
    // ---- When each thing is there.
    born: {
      railing: times('The railing beside the first lamp, from the lamp outwards.'),
      postbox: time('The red postbox under the first lamp.'),
      tree: time('The tree beside it, which grows for nine seconds.'),
      bikes: time('Two bicycles at the lamp.'),
      lids: times('Three manhole covers: at the lamp, at the right, far in front.'),
      viaduct: times('A column or a beam of the viaduct for each stroke, first beside the lamp, then to both sides. The bridge is the twelfth.'),
      track: times('Fifty lengths of rail. When the list ends, the rest comes with its last second.'),
      masts: times('Five masts over the rails.'),
      arms: time('What the masts hold.'),
      wires: time('The wires over the rails.'),
      arches: times('The walls and shutters that close thirteen arches.'),
      boards: times('The names over the four shops.'),
      lanterns: times('Five paper lanterns at the bar.'),
      opens: {
        komugi: time('The baker rolls up the shutters.'), mikazuki: time('The noodle shop does.'), yorimichi: time('The bar does.'), ichirin: time('The flower shop does.'),
      },
      shuts: {
        komugi: time('The baker lets the shutters down again.'), mikazuki: time('The noodle shop does.'), yorimichi: time('The bar does.'), ichirin: time('The flower shop does.'),
      },
      fittings: times('Pipes, meters, boxes and cables on the columns.'),
      poles: times('Poles along the avenue, two lamps, and the railing at the right. Every second stroke sets a pole.'),
      cables: times('The wires from pole to pole.'),
      vending: times('Two vending machines.'),
      parked: times('Two rows of bicycles.'),
      signals: times('Two traffic lights.'),
      treeRight: time('The tree at the right.'),
      treeNear: time('The large tree close to the lens.'),
      crossing: times('The stripes of both crossings.'),
      lines: time('The lines of the avenue.'),
      road: times('The asphalt of the street, from the avenue up the hill.'),
      land: time('The ground behind the hill.'),
      streetLamps: times('The lamps of the street, from below to above.'),
      hillPoles: times('Four poles up the hill.'),
      street: table<{strokes: number[]; from: number; to: number; floor: number}>('{strokes, from, to, floor}', v => v.strokes?.length ? undefined : 'has no strokes')('The houses along the street, one after the other from near to far. Each begins on a stroke.'),
      blades: table<{strokes: number[]; until: number}>('{strokes, until}', v => v.strokes?.length ? undefined : 'has no strokes')('The signs along the street. Each comes on a stroke after its house is done, and none waits longer than `until`.'),
      houses: {
        a1: house, a2: house, a3: house, a4: house, a5: house, b1: house, b2: house, b3: house,
        c1: pair('The stairwell of glass blocks.'), c2: pair('The small hotel.'),
      },
      pictures: {
        namima: picture, yukinone: picture, oriha: picture, natsume: picture, stackB: picture,
        harunire: time('The large board on the roof at the right.'), hotel: time('The name of the hotel on its roof.'),
      },
      rows: {left: row, right: row, second: row, third: row, fourth: row, fifth: row, sixth: row, seventh: row},
      neon: neons('When it is hung up. By itself that is as soon as its house is done:'),
      towers: times('Eleven towers, floor by floor, already lit.'),
      towerTake: amount('How many seconds a tower takes.'),
      far: span('The city behind the towers, which only a night has: when its first and its last houses begin, from near to far, and the seconds for one. By itself it grows while the towers do.'),
      crane: pair('From when to when a crane stands behind the first row.'),
    },
    // ---- When each lamp goes on.
    lit: {
      first: table<{swell?: number[]; out?: number}>('{swell, out}')('The first lamp burns when the song begins. `swell`: strokes that make it brighter. `out`: when it goes out for the day. Without this it burns all the time.'),
      paper: times('The bar with its paper lanterns, then the shops under the arches and three in the street.'),
      lamps: times('The first lamp again, the avenue, the street from below to above, then rooms of the hotel.'),
      signs: times('The large signs, the signals and the vending machines.'),
      harunire: time('The board on the roof at the right.'),
      floors: times('Whole floors, first in the near houses, then in the rows behind.'),
      rooms: times('Single rooms. Strokes within half a bar light one house from below to above.'),
      hill: times('Rooms along the street, from near to far.'),
      shops: times('Shops and signs along the street, by turns.'),
      seen: times('Each stroke switches on one more lamp that can be seen from where the camera is at that moment, from the first lamp outwards.'),
      towers: times('The towers light up from below, all of them at the same time, and are done with the last stroke.'),
      neon: neons('When its tubes strike. By itself with `rest`:'),
      rest: time('Everything that is still dark, in a wave up the street and over the roofs.'),
      far: pair('From when to when the lights of the far city go on, from near to far. By itself with `rest`, each house when it stands.'),
      red: time('The red lamps on the towers.'),
      kept: times('Windows that are kept back for the end, large and small, near and far. One for each stroke.'),
      keptFrom: time('Only windows of houses that begin after this are kept back. Leave it out and any may be.'),
      open: {
        bar: time('What is still open along the hill at night: the bar where one stands. By itself each goes on with the shop that the day has in the same house.'), laundry: time('The machines for washing.'), club: time('The stairway to the club.'), noodles: time('The noodle counter.'),
        vending: time('The vending machines along the hill.'), door: time('The lamps over some doors.'),
      },
      last: time('The very last window, in the dark house.'),
      cars: time('When the cars switch on their lamps.'),
      out: times('Each stroke switches one lamp off again, the farthest first. The first lamp stays on.'),
    },
    dark: table<Failures>('[[from, to, how much], …]')('The power fails: every lamp but the first goes out, from far to near, and comes back from near to far. 1 is total darkness.'),
    // ---- Lamps that answer what is played, once they are on.
    answer: {
      span: pair('From when to when they do.'),
      fade: pair('How long it takes to begin and to end.'),
      rooms: times('Each stroke lifts the rooms of two of six groups.'),
      blades: times('Each stroke lifts one of eight groups of signs in the street.'),
      stairs: times('Each stroke lifts the stairwell of glass blocks.'),
      neon: times('Each stroke lights the next line of steam in one neon sign and the next piece on the stick in another. Without it that goes on every one and a half seconds.'),
      sag: times('Each stroke draws so much current that every lamp sinks for a moment.'),
      run: times('Each stroke sends a brighter light up the street, from lamp to lamp.'),
    },
    flicker: table<Broken>('{sign: [[from, to], …]}', named(Object.keys(LAYOUT.neon), 'neon sign'))('From when to when the transformer of a neon sign is about to fail. Without this none ever flickers.'),
    far: {lamps: points('How bright the lights of the far city are, from 0 to 1.'), traffic: points('How many of its cars are on their way, from 0 to 1.')},
    // ---- How it goes over the whole song.
    way: points('How far the camera has gone back, from 0 before the lamp to 1 with the whole city.'),
    shots: table<Mark[][]>('[[mark, …], …], a mark is [second, height of the picture, x, y, z, eye x, eye y, lens, x for a narrow window], and if the camera looks aside or up, also how many degrees to the left and how many up', (v, limits) => {
      if (!Array.isArray(v) || !v.length) return 'has no shot';
      const wrong = v.map(shot => marks(9, 11)(shot, limits)), at = wrong.findIndex(Boolean);
      return at >= 0 ? `${wrong[at]}, in shot ${at + 1}` : v.every((shot, i) => !i || shot[0][0] >= v[i - 1][0][0]) ? undefined : 'has shots that are not in the order of time';
    })('Shots with a cut between them, instead of `way`. Within a shot the camera moves from mark to mark.'),
    end: time('The second at which everything is there. The camera has arrived by then.'),
    hours: table<Hours>('[[second, name], …]', v => !Array.isArray(v) || !v.length ? 'has no hour' : v.every((h, i) => !i || h[0] >= v[i - 1][0]) ? undefined : 'has hours that are not in the order of time')('The light. Between two hours it changes evenly. A name is one of the hours below or one of your own in `light`.'),
    light: table<{[name: string]: Look}>('{name: {from, …}}', (v, {notes}) => {
      for (const [name, look] of Object.entries(v) as [string, Look][]) {
        const wrong = named(Object.keys(HOURS), 'hour')([look.from ?? 'night'], {duration: 0, notes}), own = Object.keys(look).filter(k => !VALUES.includes(k));
        if (wrong) return wrong;
        // An act may keep values of its own in the table. A slip of the pen looks the same, so it is mentioned.
        if (own.length) notes.push(`light.${name}: only an act can read ${own.join(', ')}. The scene knows ${VALUES.join(', ')}.`);
      }
    })('Hours of its own, for `hours`: the values of kit.js that differ from the hour named in `from`.'),
    colour: table<Gels>('{lamp: [red, green, blue]}, or {lamp: [colour, colour, …]}', gel)('The colour of lamps, in linear light, by kind or by name. Several colours for one name take turns, from the nearest lamp to the farthest.'),
    gels: table<[number, Gels][]>('[[second, {lamp: colour}], …]', (v, limits) => !Array.isArray(v) ? 'is no list' : v.some((g, i) => i && g[0] < v[i - 1][0]) ? 'is not in the order of time' : v.map(g => gel(g[1], limits)).find(Boolean))('Other colours from a second on, all at once, as somebody at a lighting desk does it. What an entry leaves out has its colour from `colour`.'),
    sun: {around: points('Where the sun stands, in degrees: 0 is right, 90 behind the camera, 180 left.'), above: points('How high, in degrees.')},
    rain: points('How strong it rains, from 0 to 1.'),
    wet: points('How wet the asphalt is. What is wet mirrors.'),
    mist: {
      clear: points('How many metres behind the houses the mist begins.'), deep: points('Over how many metres it closes.'), veil: points('How much of the sky it takes.'),
      low: points('How low it lies before the sky.'), top: points('How high it reaches, in metres.'), foot: points('Where the ground mist begins, in metres into the picture.'), thick: points('How much of it there is.'),
      colour: table<Colours>('[[second, [red, green, blue]], …]')('Its colour, in linear light.'),
    },
    open: points('How much sky the near houses leave free, from 0 to 1.'),
    trains: table<Walk>('{near, far, rest}')('Near and far track: [second at the bridge, metres a second]. `rest`: the last near train stops at `stop`, from `speed`, and hides what is behind it from `hides` on.'),
    cars: table<Drives>('{car: {passes, rest}}', named(Object.keys(CARS), 'car'))('The cars by name. `passes`: [second at the bridge, metres a second]. `rest`: [second of its stop, metres a second].'),
    people: {
      couple: time('Two under one umbrella each walk up and stay.'), down: time('One comes down.'), up: time('One goes up.'),
      ahead: time('One goes up on the right pavement, from z -43 at 0.95 metres a second. Begin it with a cut, because nothing hides the place.'), home: time('One comes down on the left pavement, from z -123 at 1.02 metres a second, and stops after 41 seconds at the stairway to the club. Begin it with a cut too.'),
    },
    drops: amount('How many drops of rain there are in the air at most.'),
  },
  whole({hours = [], light = {}}: {hours?: Hours; light?: object}) {
    const names = [...Object.keys(HOURS), ...Object.keys(light)], odd = hours.find(([, name]) => !names.includes(name));
    return odd && `"hours" knows no hour "${odd[1]}". There is: ${names.join(', ')}.`;
  },
  // What stands where, and when it comes, is built once.
  styles: ['hours', 'light', 'colour', 'gels', 'answer', 'dark', 'flicker', 'far', 'rain', 'wet', 'mist', 'open', 'sun', 'way', 'shots'],
  help: `
Where things are, in metres: x to the right, y up, z towards the camera. The first lamp stands at x -12.5, z 3. The railway lies above the avenue at z -9 to 0, 6.4 high, with the bridge from x 4 to 19.
Under the bridge the street begins at z -25 and climbs to z -236, 4 to 19 wide. The first camera is at [-9.4, 3.3, 33], the last one at [11.5, 21, 150], and both look along -z.

Hours    ${Object.keys(HOURS).join(', ')}
Values   ${VALUES.join(', ')}. kit.js explains them
Lamps    by kind: ${KINDS.join(', ')}
         by name: ${NAMES.join(', ')}
Cars     ${Object.keys(CARS).join(', ')}`,
};
