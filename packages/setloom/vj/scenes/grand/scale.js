/* SPDX-License-Identifier: AGPL-3.0-only */
// The measures of a concert grand of 274 cm, in millimetres. u runs from the player to the tail, v from the treble (minus) to the bass (plus),
// both on the plane of the plain strings. Everything else (solids, strings, what a note moves) is worked out from this file.
globalThis.Scale = (() => {
  const {PI, sin, cos, tan, log2, hypot, min, max, floor} = Math, range = (n, f) => Array.from({length: n}, (_, i) => f(i)), mix = (a, b, k) => a + (b - a) * k;
  // A smooth line through [x, y] pairs without overshoot.
  const through = pairs => {
    const n = pairs.length, d = range(n - 1, i => (pairs[i + 1][1] - pairs[i][1]) / (pairs[i + 1][0] - pairs[i][0])), m = range(n, i => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    return x => { let i = 0; while (i < n - 2 && x > pairs[i + 1][0]) i++; const h = pairs[i + 1][0] - pairs[i][0], t = (x - pairs[i][0]) / h, a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t), c = -t * t * (1 - t); return pairs[i][1] * (1 - a) + pairs[i + 1][1] * a + h * (m[i] * b + m[i + 1] * c); };
  };
  // An even curve that is drawn towards its points, as [x, y, nx, ny] with the normal on its right side.
  const spline = (points, step = 14, closed = false) => {
    const P = closed ? [...points, ...points.slice(0, 3)] : [points[0], points[0], ...points, points.at(-1), points.at(-1)], out = [];
    for (let i = 0; i + 3 < P.length; i++) { const [a, b, c, d] = P.slice(i, i + 4), far = (p, q) => hypot(p[0] - q[0], p[1] - q[1]), n = max(1, Math.ceil(max(far(b, c), far(a, b) / 3, far(c, d) / 3) / step)); for (let k = 0; k < n + (!closed && i + 4 === P.length ? 1 : 0); k++) { const t = k / n, w = [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3], e = [-((1 - t) ** 2), 3 * t * t - 4 * t, -3 * t * t + 2 * t + 1, t * t], at = (q, j) => (a[j] * q[0] + b[j] * q[1] + c[j] * q[2] + d[j] * q[3]); const x = at(w, 0) / 6, y = at(w, 1) / 6, dx = at(e, 0), dy = at(e, 1), l = hypot(dx, dy); if (l < 1e-6) { out.push([x, y, 0, 0]); continue; } out.push([x, y, dy / l, -dx / l]); } }
    if (!out[0][2] && !out[0][3]) out[0].splice(2, 2, out[1][2], out[1][3]); if (!out.at(-1)[2] && !out.at(-1)[3]) out.at(-1).splice(2, 2, out.at(-2)[2], out.at(-2)[3]);
    return out;
  };
  const offset = (path, d) => path.map(([x, y, nx, ny]) => [x + nx * d, y + ny * d, nx, ny]);

  // ---- The case. The outline runs from the front of the treble side around the tail to the front of the bass side.
  const HALF = 785, RIM = 88, STRIKE = 620;
  const outline = spline([[0, -HALF], [200, -HALF], [400, -HALF], [560, -HALF], [690, -784], [800, -742], [905, -652], [1005, -545], [1125, -452], [1280, -382], [1460, -334], [1680, -302], [1920, -276], [2150, -248], [2335, -207], [2490, -138], [2610, -34], [2692, 104], [2736, 262], [2750, 430], [2738, 600], [2668, 742], [2560, HALF], [2420, HALF], [2200, HALF], [1800, HALF], [1200, HALF], [600, HALF], [200, HALF], [0, HALF]]);
  const inner = offset(outline, -RIM);

  // ---- The 88 notes, 1 to 88. Four groups of hammers with a gap for a strut between them; the first 20 notes lie on the bass bridge.
  const BASS = 20, GROUPS = [[1, 20], [21, 52], [53, 70], [71, 88]], PITCH = 12.83, GAPS = [56, 30, 30], DAMPERS = 70;
  const hammerV = n => 597 - (n - 1) * PITCH - (n > 20 ? GAPS[0] - PITCH : 0) - (n > 52 ? GAPS[1] - PITCH : 0) - (n > 70 ? GAPS[2] - PITCH : 0);
  const plain = through([[21, 1655], [28, 1190], [34, 885], [40, 655], [46, 479], [52, 348], [58, 254], [64, 186], [70, 135], [76, 98.5], [82, 71.5], [88, 52]].map(([n, l]) => [n, log2(l)])), wound = through([[1, 2015], [7, 1868], [14, 1672], [20, 1480]]);
  const speaking = n => n <= BASS ? wound(n) : 2 ** plain(n);
  const struck = through([[1, 1 / 8.2], [40, 1 / 8.4], [52, 1 / 8.8], [64, 1 / 10], [76, 1 / 12.5], [88, 1 / 17]]);              // Where the hammer meets the string, as a part of its length.
  // The way a string runs, in radians from straight back. Bass strings lean to the treble and cross over the others, which lean to the bass.
  const lean = n => (n <= BASS ? -mix(8.3, 10.8, (n - 1) / 19) : 6.6 * ((88 - n) / 67) ** 2.2) * PI / 180;
  const count = n => n <= 8 ? 1 : n <= BASS ? 2 : 3, behind = through([[1, 142], [20, 118]]), behindPlain = through([[21, 124], [30, 104], [40, 82], [52, 62], [64, 54], [76, 47], [88, 42]]);
  const thick = n => n <= 8 ? mix(6.0, 4.6, (n - 1) / 7) : n <= BASS ? mix(3.9, 2.5, (n - 9) / 11) : mix(1.22, .80, (n - 21) / 67);       // Across, with the copper.
  const white = p => ![1, 3, 6, 8, 10].includes(p % 12), WHITES = range(88, i => 21 + i).filter(white), KEY = 1226 / 52;
  const keyV = p => white(p) ? 613 - KEY * (WHITES.indexOf(p) + .5) : (keyV(p - 1) + keyV(p + 1)) / 2 - ({1: -.09, 3: .09, 6: -.11, 10: .11}[p % 12] ?? 0) * KEY;

  const notes = [null, ...range(88, i => {
    const n = i + 1, L = speaking(n), a = lean(n), d = [cos(a), sin(a)], s = [-d[1], d[0]], v = hammerV(n), front = L * struck(n), at = (along, across = 0) => [STRIKE + d[0] * along + s[0] * across, v + d[1] * along + s[1] * across], bass = n <= BASS;
    const spread = {1: [0], 2: [3.3, -3.3], 3: [4.3, 0, -4.3]}[count(n)];
    return {n, pitch: n + 20, L, d, s, v, front, bass, at, spread, r: thick(n) / 2, near: at(-front), far: at(L - front), rear: at(L - front + 22), hitch: at(L - front + 22 + (bass ? behind(n) : behindPlain(n)), 3.4), group: GROUPS.findIndex(([a, b]) => n >= a && n <= b), zNear: bass ? .10 : 0, zFar: bass ? .30 : 0, zHitch: bass ? .04 : -.06};
  })];

  // ---- Every string, as the places it touches: its tuning pin, the felt, the agraffe or the capo bar, the two pins on the bridge, the hitch pin.
  const PINROW = 23, strings = [], pins = [], hitches = [];
  for (const o of notes.slice(1)) o.spread.forEach((e, j) => {
    const row = o.bass ? strings.length % 3 : j, back = o.front + (o.bass ? 48 : 54) + row * PINROW, slip = o.bass ? [0, -2.4, -.8][row] : -2.4 * j, r = 3.5, pin = o.at(-back, e * (o.bass ? 1 : .72) + slip - r - o.r * .4), touch = o.at(-back, e * (o.bass ? 1 : .72) + slip);
    pins.push({at: pin, turn: (o.n * 47 + j * 101) % 90, note: o.n}); const k = strings.length;
    // Plain wire comes back around its hitch pin as the next string. Every wound string has an eye of its own.
    const plainIndex = k - 32, mate = o.bass ? null : plainIndex % 2 ? -1 : 1;
    strings.push({note: o.n, j, e, k, r: o.r, wound: o.bass, mate, touch, felt: o.at(-o.front - 26, e), near: o.at(-o.front, e), far: o.at(o.L - o.front, e), rear: o.at(o.L - o.front + 22, e + 3.4), hitch: [o.hitch[0] + o.s[0] * e, o.hitch[1] + o.s[1] * e], zNear: o.zNear, zFar: o.zFar, zHitch: o.zHitch});
  });
  for (const a of strings) { if (a.wound) { hitches.push({at: a.hitch.slice(), note: a.note, r: 2.6}); continue; } if (a.mate < 0) continue; const b = strings[a.k + 1], mid = [(a.hitch[0] + b.hitch[0]) / 2, (a.hitch[1] + b.hitch[1]) / 2], s = notes[a.note].s; hitches.push({at: mid, note: a.note, r: 2.1}); a.hitch = [mid[0] + s[0] * 2.3, mid[1] + s[1] * 2.3]; b.hitch = [mid[0] - s[0] * 2.3, mid[1] - s[1] * 2.3]; }

  // ---- The iron plate. Its window for the plain strings is open towards the straight side, and the bass bridge has a window of its own.
  const along = (from, to, f, every = 3) => { const out = [], step = from < to ? every : -every; for (let n = from; step > 0 ? n < to : n > to; n += step) out.push(f(notes[n])); out.push(f(notes[to])); return out; };
  const edge = offset(outline, -RIM - 9), PLATE = 262, beyond = (o, d, e = 0) => [o.hitch[0] + o.d[0] * d + o.s[0] * e, o.hitch[1] + o.d[1] * d + o.s[1] * e];
  const outer = edge.filter(([u, v]) => u >= PLATE && !(v > 600 && u < 2452));
  // The near edge of the window: along the agraffes, and under the capo bar.
  const nearEdge = [...spline([[notes[88].near[0] + 12, -622], ...along(88, 21, o => [o.near[0] + (o.n > 52 ? 13 : 9), o.v - o.front * o.d[1]], 4), [notes[21].near[0] + 7, notes[21].near[1] + 16]]), ...spline([[notes[21].near[0] + 26, notes[21].near[1] + 36], [notes[20].near[0] + 20, notes[20].near[1] - 34], ...along(20, 1, o => [o.near[0] + 9, o.near[1]], 3), [notes[1].near[0] + 6, 646]])];
  const farEdge = spline([[2456, 690], [2432, 640], [2370, 585], [2290, 545], beyond(notes[21], -16, 30), ...along(21, 88, o => beyond(o, -16), 3), [notes[88].hitch[0] - 14, -618]]);
  const plate = [...outer, ...farEdge, ...nearEdge, [notes[1].near[0] + 4, 688, 1, 0], [PLATE, 688, -1, 0]];
  const window2 = spline((() => { const front = along(22, 31, o => beyond(o, 74), 3), back = along(20, 1, o => beyond(o, -17), 3), P = [[2352, 462], ...front, [1712, 176], [1722, 112], [1800, 62], [1920, 52], ...back, [2508, 372], [2462, 440]]; return P; })(), 14, true);
  return {range, mix, through, spline, offset, HALF, RIM, STRIKE, PLATE, BASS, GROUPS, DAMPERS, KEY, WHITES, outline, inner, notes, strings, pins, hitches, plate, edge, nearEdge, farEdge, window2, keyV, hammerV, white, along, beyond};
})();
