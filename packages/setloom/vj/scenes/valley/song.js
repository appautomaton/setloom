/* SPDX-License-Identifier: AGPL-3.0-only */
// What the valley hears. The song is read as a whole before anything is drawn: CAST says which part gives birth to what, and SCORE says how light, mist and camera move over its bars. For another
// song these two tables are all that changes. A part that a song does not have simply leaves its things to the others.
globalThis.ValleySong = (() => {
  const {S, BAR, own} = Core, {mix, clamp} = Tree;
  const CAST = {
    shoots: ['felt'],            // One blade for each note, close to the lens, low notes long and on the left.
    turf: ['kick'],              // The meadow, one ring farther with each stroke, and a wave that runs through what stands already.
    land: ['sub', 'bass'],       // Slopes, then ridges.
    trees: ['pad'],              // First a tall plant near the lens for each chord, then the trees, then with each change of the chord a grove, and at last the poppies.
    flowers: ['tile'],           // One for each note. The pitch is its place across the picture, and each phrase runs from near to far.
    heads: ['closed', 'shaker'], // Seed heads in the grass.
    reeds: ['gated'], seeds: ['arp'], rain: ['rain'], dew: ['frost'], gust: ['dub'],
    clear: ['crash'],            // The mist gives way.
    oak: ['low']};               // One single note in the whole song, and one single tree.
  // Everything in bars. Between two of them a value moves without a corner. \`log\` is for what doubles and not adds.
  const SCORE = {
    brook: [40, 46.5], leaf: 64, last: S.duration / BAR,
    // How far one sees, in metres, before the page begins.
    sight: {log: true, at: [[0, 3.4], [4, 4.6], [7.9, 8], [9.5, 15], [16, 22], [26, 40], [29, 62], [40, 66], [48, 72], [64, 88], [70, 140], [78, 300], [83, 700], [87, 2600], [96, 4000], [102, 6000], [110, 9000], [122, 14000], [128, 60000]]},
    // How far the camera has come on its way back and up, from 0 to 1.
    way: {at: [[0, 0], [2, .004], [4, .018], [8, .054], [16, .092], [30, .148], [40, .205], [50, .272], [64, .395], [75, .515], [88, .645], [104, .785], [112, .845], [124, .925], [134, .984], [140, 1]]},
    // How far the turf reaches from the first shoot.
    turf: {log: true, at: [[4, .30], [5, .9], [8, 2.6], [12, 4.4], [16, 6.2], [24, 10.5], [28, 13], [40, 21], [48, 27], [56, 38], [62, 52], [68, 82], [76, 112], [84, 130], [88, 135], [96, 200], [104, 320]]},
    sun: {at: [[0, .50], [40, .55], [48, .7], [64, .95], [83, .95], [86.5, .10], [94, .10], [98, .74], [103, .92], [109.6, .95], [112.2, 0], [119.5, 0], [123.8, .26], [127.5, 1]]}, patch: {at: [[0, 0], [62, 0], [74, .5], [83, .5], [87, 1]]}, shade: {at: [[0, 0], [50, 0], [72, 1]]},
    sky: {at: [[0, 1.12], [48, 1.10], [64, 1.0], [83, 1.0], [87, .90], [94, .90], [98, 1.02], [109.5, 1.05], [112.3, .76], [123.8, .78], [128, 1]]}, grey: {at: [[82.5, 0], [87.5, 1], [123.6, 1], [128.5, 0]]}, done: {at: [[123.6, 0], [128.5, 1]]},
    wet: {at: [[112, 0], [116, 1]]}, rain: {at: [[111.9, 0], [112.8, 1], [116, .85], [120, .3], [123.6, 0]]}, wind: {at: [[0, .35], [16, .7], [40, 1], [82, 1], [85.5, .06], [92, .10], [104, 1], [139, 1]]}, mist: {at: [[0, 1], [110, 1], [119, 1.7], [127, 1.25], [138, 1]]},
    // The film is exposed a little longer when it is dark.
    gain: {at: [[83, 1], [88, 1.28], [96, 1.25], [98, 1.12], [107, 1.12], [112, 1.30], [123.6, 1.26], [128, 1]]},
    page: {at: [[0, 1], [8, .9], [28, .68], [48, .46], [64, .24], [80, 0]]},
    // The oak: how high it is, and how many of its limbs it has. It comes into full leaf from `leaf` on, in eight bars.
    tall: {at: [[27.2, .02], [28.6, .15], [30.5, .215], [34, .27], [40, .35], [50, .53], [64, .84], [76, 1]]}, limbs: {at: [[27.2, .10], [28.4, .17], [33, .26], [40, .38], [50, .58], [64, .86], [74, 1]]}, veil: {at: [[27.4, 0], [29, .7], [40, .8], [62, 1]]},
    // The wave of flowers that runs over the meadow in the loudest part, from the lens to the woods. The flowers close in the rain, and some open again in the sun.
    bloom: {log: true, at: [[96, 1.4], [99, 7], [102, 20], [105, 55], [107.5, 120], [109, 185]]}, open: {at: [[96, 1], [111.2, 1], [115, .10], [123.8, .10], [130, .34]]},
    blur: {at: [[0, .0125], [8, .0085], [16, .0040], [26, .0010], [30, 0]]}};
  // A curve through points that never swings past them.
  const curve = ({at, log}, unit = BAR) => { const x = at.map(p => p[0] * unit), y = at.map(p => log ? Math.log(p[1]) : p[1]), n = x.length, d = y.slice(1).map((v, i) => (v - y[i]) / (x[i + 1] - x[i])), m = y.map((_, i) => !i ? 0 : i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
    return t => { if (t <= x[0]) return log ? Math.exp(y[0]) : y[0]; if (t >= x[n - 1]) return log ? Math.exp(y[n - 1]) : y[n - 1]; let i = 0; while (t > x[i + 1]) i++; const h = x[i + 1] - x[i], u = (t - x[i]) / h, v = y[i] * (2 * u ** 3 - 3 * u * u + 1) + m[i] * h * (u ** 3 - 2 * u * u + u) + y[i + 1] * (3 * u * u - 2 * u ** 3) + m[i + 1] * h * (u ** 3 - u * u); return log ? Math.exp(v) : v; }; };
  function read() {
    const notes = role => CAST[role].flatMap(p => S.parts.includes(p) ? own[S.parts.indexOf(p)] : []).map(n => ({t: n[0], long: n[1], pitch: n[2], force: n[3] / 127})).sort((a, b) => a.t - b.t), at = Object.fromEntries(Object.entries(SCORE).filter(([, v]) => Array.isArray(v.at)).map(([k, v]) => [k, curve(v)]));
    // A change of the chord is a moment when the pad plays other notes than before.
    const chords = []; let was = ''; const pads = new Map(); for (const n of notes('trees')) { const k = n.t.toFixed(2); pads.set(k, [...(pads.get(k) ?? []), n.pitch]); } for (const [k, v] of pads) { const now = v.sort((a, b) => a - b).join(); if (now !== was) chords.push(+k); was = now; }
    const range = l => l.length ? [Math.min(...l.map(n => n.pitch)), Math.max(...l.map(n => n.pitch))] : [0, 1], next = (l, t) => { let a = 0, b = l.length; while (a < b) { const m = a + b >> 1; if (l[m].t < t) a = m + 1; else b = m; } return l[Math.min(a, l.length - 1)]?.t ?? t; };
    // Every stroke of the pad, also when the chord stays.
    const strikes = [...pads.keys()].map(Number).sort((a, b) => a - b).filter((t, i, l) => !i || t - l[i - 1] > .3);
    const all = Object.fromEntries(Object.keys(CAST).map(k => [k, notes(k)]));
    return {BAR, end: S.duration, at, chords, strikes, notes: all, range, next, brook: SCORE.brook.map(b => b * BAR), leaf: SCORE.leaf * BAR, woods: 88 * BAR, peak: 124 * BAR, oak: all.oak[0]?.t ?? 27 * BAR, last: Math.max(all.shoots.at(-1)?.t ?? 0, all.flowers.at(-1)?.t ?? 0)};
  }
  return {read, curve, CAST, SCORE};
})();
