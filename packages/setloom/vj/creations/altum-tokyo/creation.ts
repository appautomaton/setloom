// SPDX-License-Identifier: AGPL-3.0-only
// ALTUM in Tokyo, from a lamp in the morning mist to ten past six in the evening. The day is as long as the song, and the camera goes back once, slowly, until the last bar.
import {compose, hear} from '../../compose.ts';
import {tokyo} from '../../scenes/tokyo/cues.ts';

const song = hear('altum'), {at, bar, notes, next, weave, over} = song, beat = bar / 4;
// A house that begins in a bar and takes so many beats for a floor.
const house = (from: number, beats: number): [number, number] => [at(from), beats * beat];
const row = (from: number, to: number, beats = 1): [number, number, number] => [at(from), at(to), beats * beat];
const passes = (...list: [number, number][]) => list.map(([b, speed]): [number, number] => [at(b), speed]);

export default compose(tokyo, song, {
  title: 'Tokyo',
  about: 'One street lamp in the morning mist, and round it a piece of Tokyo that is built while the song plays, until the whole city stands there at blue hour after rain.',
  moment: 339,
}, {
  born: {
    // Before the kick: bells set the railing, chords bring what stands at the lamp, and the soft kick raises the first columns.
    railing: weave(notes('Ping', 0, 9), notes('Vibraphone', 0, 9), notes('Surface', 0, 8)),
    lids: [1.5, 18, 20].map(b => next('Vibraphone', b)),
    postbox: next('Night Chord', 2), tree: next('Night Chord', 4), bikes: next('Night Chord', 6),
    viaduct: [...notes('Muffled Kick', 0, 8), ...notes('Keel', 8, 16)],
    // The rim shot brings the shutters down, and the small keys screw the small things on.
    track: [...notes('Engine', 11, 16), at(15.6)], masts: weave(notes('Marimba', 12, 13), notes('Droplets', 11, 12)), arms: at(13.5), wires: at(14.4),
    arches: notes('Rim', 8, 20), boards: weave(notes('Marimba', 16, 21), notes('Ping', 16, 21)), lanterns: notes('Latch', 17, 19), fittings: weave(notes('Rim', 10.1, 14), notes('Latch', 18.7, 24)),
    opens: {komugi: next('Ping', 24), mikazuki: next('Copper Line', 35.4), ichirin: next('Ping', 52), yorimichi: next('Vibraphone', 74)},
    poles: notes('Keel', 17, 24), cables: weave(notes('Droplets', 19, 20), notes('Droplets', 23, 24)), vending: [next('Ping', 20), next('Ping', 20.18)], parked: [at(21), at(22)],
    signals: [next('Keel', 22), next('Keel', 23)], treeRight: next('Night Chord', 30), treeNear: at(60),
    // The floor tom rolls the road uphill, the snare paints the crossings, and then every bar has a house.
    road: notes('Floor Tom', 48, 56), crossing: notes('Snare', 52, 56), lines: at(55), land: at(92), streetLamps: notes('Muffled Kick', 50, 56),
    hillPoles: [0, 1, 2, 3].map(i => notes('Marimba', 56, 80)[i * 2] ?? at(60 + i)),
    street: {strokes: notes('Keel'), from: at(56.2), to: at(81.7), floor: 2 * beat}, blades: {strokes: notes('Copper Line'), until: at(87.3)},
    houses: {
      a5: house(24, 4), a3: house(27.5, 4), a4: house(32, 3), b1: house(35, 4), c1: house(42, 3), c2: house(79, 2), a2: house(84, 2), b2: house(120.25, 2), b3: house(129, 2), a1: house(134, 2),
    },
    pictures: {
      namima: notes('Vibraphone'), natsume: notes('Vibraphone'), yukinone: notes('Copper Line'), oriha: notes('Copper Line'), stackB: notes('Copper Line'), hotel: next('Horn', 94), harunire: next('Copper Line', 139),
    },
    rows: {left: row(62, 78), right: row(64, 80), second: row(74, 90), third: row(84, 101, 2), fourth: row(94, 110, 2), fifth: row(102, 118, 2), sixth: row(112, 128, 2), seventh: row(122, 140)},
    towers: [121, 124, 129, 132, 126.5, 136, 139, 143, 146, 149, 151].map(at), towerTake: 11, crane: [at(23.2), at(48)],
  },
  // The evening. In the quiet part one note switches on one thing. With the kick, in bar 120, all the rest follows.
  lit: {
    first: {swell: notes('Night Chord', 0, 8), out: at(8)}, paper: notes('Lantern', 88, 120), lamps: notes('Cello', 88, 120), signs: notes('Horn', 88, 120), harunire: next('Horn', 150), floors: notes('Night Chord', 88, 120),
    rooms: notes('Vibraphone', 88, 120), hill: weave(notes('Droplets', 88, 120), notes('Copper Line', 92, 96)), shops: notes('Copper Line', 100, 116), rest: at(120), red: at(124), cars: at(88.5),
    kept: [
      ...notes('Copper Line', 144, 151.5), ...weave(notes('Ping', 152, 168), notes('Marimba', 152, 168), notes('Latch', 160, 163)),
      ...weave(notes('Vibraphone', 154, 172.1), notes('Hand Drum', 165, 168), notes('Night Chord', 168, 172.05)),
    ].sort((a, b) => a - b),
    keptFrom: at(100), last: notes('Vibraphone', 170).at(-1),
  },
  answer: {span: [at(121), at(153.5)], fade: [at(2), at(3)], rooms: notes('Night Chord', 119, 152), blades: notes('Copper Line', 120, 152), stairs: notes('Vibraphone', 120, 152)},

  way: over([[0, 0], [172.5, 1]], {line: true}), end: at(172.6),
  hours: ([[0, 'dawn'], [7.6, 'dawn'], [9.4, 'low'], [16, 'low'], [26, 'morning'], [42, 'day'], [66, 'day'], [80, 'gold'], [84.5, 'gold'], [90.8, 'dusk'], [106, 'blue']] as [number, string][]).map(([b, name]) => [at(b), name]),
  // The sun comes from the right, passes behind the camera at noon, and sets above the end of the street.
  sun: {
    around: over([[0, -34], [6.8, -8], [8.6, 20], [11, 26], [16, 33], [24, 54], [40, 92], [56, 118], [72, 141], [82, 157], [87, 178], [91, 214]]),
    above: over([[0, 11], [8, 12], [12, 14.5], [16, 19], [24, 31], [40, 47], [56, 50], [72, 33], [82, 15], [87, 7], [90.8, 1.2]]),
  },
  rain: over([[123.5, 0], [127, 1], [135, .9], [142, .35], [147, 0]]), wet: over([[124.2, 0], [128, .45], [134, .85], [139, 1]]), drops: 4600,
  mist: {
    clear: over([[0, -1], [8, 1], [16, 4], [24, 8], [48, 12], [56, 22], [64, 46], [72, 90], [84, 170], [96, 300], [112, 700]]),
    deep: over([[0, 9], [16, 14], [24, 20], [48, 30], [56, 48], [72, 100], [84, 180], [96, 320], [112, 900]]),
    veil: over([[0, 1], [64, 1], [76, .72], [88, .40], [104, 0]]), low: over([[0, .9], [10, 2.4], [20, 4.5], [32, 7], [56, 8], [72, 12], [88, 18]]), top: over([[0, 80], [16, 40], [32, 26], [56, 20], [88, 14]]),
    colour: ([
      [0, [1.18, 1.03, .84]], [7, [1.44, 1.28, 1.05]], [9.4, [2.75, 2.45, 1.92]], [16, [2.70, 2.55, 2.25]], [26, [2.05, 2.12, 2.14]],
      [48, [1.42, 1.56, 1.70]], [68, [1.20, 1.38, 1.58]], [82, [1.30, 1.02, .82]], [90, [.72, .70, .82]], [104, [.32, .50, .90]],
    ] as [number, [number, number, number]][]).map(([b, rgb]) => [at(b), rgb]),
    // Close to the ground it begins right behind the viaduct. When the road rolls up the hill it goes back before it, and stays where the hill ends until there are houses.
    foot: over([[0, -1.5], [47.6, -1.5], [50, -30], [56, -130], [66, -160], [90, -190]]), thick: over([[0, 1], [90, 1], [104, 0]]),
  },
  open: over([[0, .25], [24, .5], [48, .8], [72, 1]]),
  // No train in the quiet part, because the engine is silent there.
  trains: {
    near: passes([17.4, 13], [33.2, 15], [49.2, 14], [65.2, 15], [81.0, 15], [121.2, 16], [137.2, 15], [153.2, 14]), far: passes([25.6, 15], [41.5, 15], [57.4, 15], [73.4, 15], [122.7, 15], [138.5, 16], [161.0, 13]),
    rest: {speed: 14, stop: at(172.2), hides: at(168)},
  },
  cars: {
    blackTaxi: {passes: passes([13.3, 8], [28.2, 9], [62.7, 9.5], [106.5, 7]), rest: [at(169.5), 8]}, greyVan: {passes: passes([58.6, 7], [101.5, 6]), rest: [at(163.5), 6]},
    greyKei: {passes: passes([70.4, 7], [117.5, 6]), rest: [at(158.5), 6]}, yellowTaxi: {passes: passes([76.2, 6.5], [92.6, 5]), rest: [at(166), 5]},
    whiteVan: {passes: passes([19.6, 8.5], [45.3, 9], [87.2, 7], [131.4, 8])}, redKei: {passes: passes([30.9, 9], [54.6, 9], [79.3, 9], [126.4, 8])},
    bus: {passes: passes([37.4, 7.5], [68.4, 8], [112.2, 6.5], [150.6, 7])}, greenKei: {passes: passes([84.6, 6.5], [139.0, 6], [155.6, 6])},
  },
  people: {couple: at(136.7), down: at(129), up: at(134)},
});
