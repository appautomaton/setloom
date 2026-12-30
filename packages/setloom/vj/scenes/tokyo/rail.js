/* SPDX-License-Identifier: AGPL-3.0-only */
// The railway: track with ballast, the viaduct of girders and concrete, the masts with their wires, and a commuter train of our own.
// The train is of steel with doors in one full colour, so that a passing train is a rhythm: door, window, door, window. Measures are those of a usual 20-metre car on 1067 mm track.
(() => {
  const {part, V} = Tokyo, TAU = Math.PI * 2, GAUGE = 1.067, PITCH = 4.87, DOORS = [-1.5, -.5, .5, 1.5].map(i => i * PITCH), HALF = 9.75, SIDE = 1.475;
  // ---- Five metres of track. y = 0 is the top of the rails, x runs along.
  const rail = (m, z, a, b) => { m.of('rust').at([0, 0, z], () => { const P = [[-.0635, -.153], [.0635, -.153], [.0635, -.140], [.010, -.120], [.010, -.045], [.0325, -.034], [.0325, -.004]]; for (const s of [1, -1]) for (let i = 1; i < P.length; i++) { const p = P[i - 1], q = P[i]; s > 0 ? m.quad([a, p[1], p[0]], [b, p[1], p[0]], [b, q[1], q[0]], [a, q[1], q[0]]) : m.quad([b, p[1], -p[0]], [a, p[1], -p[0]], [a, q[1], -q[0]], [b, q[1], -q[0]]); } m.of('railtop').quad([a, -.004, .0325], [b, -.004, .0325], [b, 0, .024], [a, 0, .024]).quad([a, 0, .024], [b, 0, .024], [b, 0, -.024], [a, 0, -.024]); }); };
  part('track', m => { for (const s of [-1, 1]) rail(m, s * (GAUGE / 2 + .033), 0, 5); for (let i = 0; i < 8; i++) { const x = .3125 + i * .625; m.of('concrete'); m.quad([x - .12, -.17, 1], [x + .12, -.17, 1], [x + .12, -.17, -1], [x - .12, -.17, -1]); m.quad([x - .12, -.30, 1.02], [x + .12, -.30, 1.02], [x + .12, -.17, 1], [x - .12, -.17, 1]); m.of('dark'); for (const s of [-1, 1]) for (const e of [-.10, .10]) m.box(x, -.16, s * (GAUGE / 2 + .033) + e, .10, .03, .06); }
    // The bed of stones lies a little lower than the sleepers and falls off to both sides.
    m.of('stone'); m.sheet((u, v) => { const x = u * 5, z = 1.9 - v * 3.8, e = Math.abs(z); return [x, -.205 - Math.max(0, e - 1.25) * .62 - .02 * Math.cos(x * TAU / .625) - (Math.abs(e - GAUGE / 2) < .2 ? .02 : 0), z]; }, 24, 14); }, 'x');

  // ---- The train. x along, z = +side is the side one looks at, y = 0 the top of the rails.
  const holes = (m, x0, x1, y0, y1, list, z) => { let x = x0; for (const [a, b, c, d] of [...list].sort((p, q) => p[0] - q[0])) { if (a > x) m.quad([x, y0, z], [a, y0, z], [a, y1, z], [x, y1, z]); if (c > y0) m.quad([a, y0, z], [b, y0, z], [b, c, z], [a, c, z]); if (d < y1) m.quad([a, d, z], [b, d, z], [b, y1, z], [a, y1, z]); x = b; } if (x < x1) m.quad([x, y0, z], [x1, y0, z], [x1, y1, z], [x, y1, z]); };
  const inset = (m, a, b, c, d, z, deep) => { const w = z - deep; m.quad([a, c, z], [a, c, w], [a, d, w], [a, d, z]); m.quad([b, c, w], [b, c, z], [b, d, z], [b, d, w]); m.quad([a, c, z], [b, c, z], [b, c, w], [a, c, w]); m.quad([a, d, w], [b, d, w], [b, d, z], [a, d, z]); };
  // A pane with round corners, so that it looks pressed into rubber.
  const pane = (m, a, b, c, d, z, r) => { const o = []; for (const [x, y, t] of [[b - r, c + r, -1], [b - r, d - r, 0], [a + r, d - r, 1], [a + r, c + r, 2]]) for (let i = 0; i <= 3; i++) { const q = (t + i / 3) * Math.PI / 2; o.push([x + Math.cos(q) * r, y + Math.sin(q) * r]); } const k = o.map(p => m.vertex([p[0], p[1], z], [0, 0, 1])); for (let i = 2; i < k.length; i++) m.i.push(k[0], k[i - 1], k[i]); };
  function side(m, cab) {
    const Y0 = 1.02, Y1 = 2.94, D = DOORS.map(x => [x - .66, x + .66, 1.10, 2.93]), W = [[-HALF + .32, DOORS[0] - .98], ...[0, 1, 2].map(i => [DOORS[i] + .98 + .2, DOORS[i + 1] - .98 - .2]), [DOORS[3] + .98, HALF - .32]].filter(([a, b]) => b - a > .4 && !(cab && a > 7)).map(([a, b]) => [a, b, 1.86, 2.70]);
    // The dark field round the windows, from door to door.
    m.of('steel'); holes(m, -HALF, HALF, Y0, Y1, [...D, ...W], SIDE);
    for (const [a, b, c, d] of W) { const z = SIDE + .003; m.of('black'); const A = a - .12, B = b + .12, C = c - .09, E = d + .10; holes(m, A, B, C, E, [[a + .02, b - .02, c + .02, d - .02]], z); m.of('dark'); inset(m, a, b, c, d, SIDE, .02); m.of('cabin'); pane(m, a, b, c, d, SIDE - .014, .06); if (b - a > 1.6) m.of('dark').box((a + b) / 2, c + .56, SIDE - .012, b - a, .022, .012); }
    for (const [a, b, c, d] of D) { const z = SIDE - .055, mid = (a + b) / 2; m.of('rubber'); inset(m, a, b, c, d, SIDE, .055); m.of('gloss'); for (const [x0, x1] of [[a + .01, mid - .008], [mid + .008, b - .01]]) { const w0 = x0 + .10, w1 = x1 - .10, h0 = 1.78, h1 = 2.62; m.of('gloss'); holes(m, x0, x1, c, d, [[w0, w1, h0, h1]], z); m.of('dark'); inset(m, w0, w1, h0, h1, z, .012); m.of('cabin'); pane(m, w0, w1, h0, h1, z - .008, .05); } m.of('rubber').quad([mid - .008, c, z - .004], [mid + .008, c, z - .004], [mid + .008, d, z - .004], [mid - .008, d, z - .004]); m.of('alu').box(mid, 1.07, SIDE + .006, 1.34, .035, .05); m.of('dark').box(mid, 2.955, SIDE + .012, 1.5, .03, .03); m.of('lamp').box(a - .10, 2.86, SIDE + .008, .05, .05, .016); }
    // Two thin lines in the colour of the line, and the number of the car.
    m.of('gloss'); m.quad([-HALF, 1.03, SIDE + .002], [HALF, 1.03, SIDE + .002], [HALF, 1.085, SIDE + .002], [-HALF, 1.085, SIDE + .002]); m.of('dark'); for (const y of [1.30, 1.52, 1.74]) for (const [a, b] of [[-HALF, DOORS[0] - .70], ...[0, 1, 2].map(i => [DOORS[i] + .70, DOORS[i + 1] - .70]), [DOORS[3] + .70, HALF]]) if (y < 1.7) m.quad([a, y, SIDE + .0015], [b, y, SIDE + .0015], [b, y + .008, SIDE + .0015], [a, y + .008, SIDE + .0015]); m.of('grey').box(0, 2.985, SIDE + .012, HALF * 2, .025, .035); m.of('black').box(0, 2.71, SIDE + .006, .92, .17, .008); m.of('zinc'); for (let x = -HALF + .05; x < HALF; x += PITCH / 2) if (DOORS.every(d => Math.abs(d - x) > .75)) m.box(x, 1.1, SIDE + .001, .012, .66, .003);
  }
  const shoulder = v => { const a = v * Math.PI / 2; return [Math.pow(Math.cos(a), .72) * SIDE, 2.94 + Math.pow(Math.sin(a), .80) * .66]; };
  function car(m, cab, tail) {
    for (const t of [0, Math.PI]) m.at([0, 0, 0], () => { if (!cab || t === 0) side(m, cab); else m.at([0, 0, 0], () => side(m, false)); m.of('steel').sheet((u, v) => { const [z, y] = shoulder(v); return [-HALF + u * HALF * 2, y, z]; }, 1, 9); m.of('dark').quad([-HALF, .95, SIDE - .10], [HALF, .95, SIDE - .10], [HALF, 1.02, SIDE], [-HALF, 1.02, SIDE]); }, t);
    ends(m, cab, tail); roof(m); m.of('dark').box(0, .92, 0, HALF * 2 - .3, .12, 2.7); gear(m); wheels(m);
  }
  // The ends, with the bellows between two cars.
  function ends(m, cab, tail = false) {
    for (const s of [-1, 1]) { const k = [], n = 12; for (let i = 0; i <= n * 2; i++) { const v = i <= n ? shoulder(i / n) : shoulder(2 - i / n); k.push([i <= n ? v[0] : -v[0], v[1]]); } const o = [[SIDE, 1.02], ...k, [-SIDE, 1.02]], ids = o.map(([z, y]) => m.of(cab && s > 0 ? 'black' : 'steel').vertex([s * HALF, y, z], [s, 0, 0])); for (let i = 2; i < ids.length; i++) s > 0 ? m.i.push(ids[0], ids[i], ids[i - 1]) : m.i.push(ids[0], ids[i - 1], ids[i]);
      if (cab && s > 0) { // The face: a dark mask that leans back, the windscreen, two lamps to a side and the steel apron.
        const f = (u, v) => { const y = 1.0 + v * 2.35, z = (u * 2 - 1) * SIDE * (1 - .10 * v * v), e = 1 - Math.pow(Math.abs(u * 2 - 1), 3.2); return [HALF + e * (.52 - .30 * v * v) + .02, y, -z]; }; m.of('gloss').sheet((u, v) => f(u, v * .36), 14, 3, {}); m.of('black').sheet((u, v) => f(u, .36 + v * .10), 14, 1); m.of('glass').sheet((u, v) => f(.04 + u * .92, .46 + v * .44), 14, 5); m.of('black').sheet((u, v) => f(u, .90 + v * .10), 14, 1); for (const s of [-1, 1]) m.of(tail ? 'tail' : 'lamp').sheet((u, v) => { const [x, y, z] = f(.5 + s * (.79 + .36 * u) / (2 * SIDE), .235 + .055 * v); return [x + .012, y, z]; }, 5, 1, {flip: s < 0}); m.of('dark').box(HALF + .2, .35, 0, .5, .65, 2.3); }
      else { m.of('rubber'); for (let i = 0; i < 4; i++) m.box(s * (HALF + .03 + i * .06), 1.12, 0, .035, 2.12, 1.16); } }
  }
  // The roof: the large cooler in the middle, vents, and boards one may walk on.
  function roof(m) {
    m.of('ivory').box(0, 3.55, 0, 4.4, .40, 1.96, {soft: .06}); m.of('dark'); for (const z of [-.993, .993]) for (let i = 0; i < 4; i++) m.box(-1.62 + i * 1.08, 3.66, z, .86, .20, .012); m.of('grey'); for (const z of [-.45, .45]) for (const x of [-1.1, 1.1]) m.at([x, 3.95, z], () => m.lathe([[.36, 0], [.34, .025], [.05, .03], [0, .03]], 16)); m.of('grey'); for (const x of [-7.6, -5.0, 5.0, 7.6]) m.box(x, 3.57, 0, .62, .13, .5, {soft: .03}); m.of('roof'); for (const z of [-.66, .66]) m.box(0, 3.49, z, HALF * 2 - .5, .018, .42);
  }
  // Under the floor: boxes of gear between two bogies.
  function gear(m) {
    let x = -4.6; [['grey', 1.5, .52], ['dark', .9, .42], ['grey', 2.1, .56], ['dark', .7, .36], ['grey', 1.3, .50], ['dark', 1.1, .44]].forEach(([s, w, h]) => { m.of(s).box(x + w / 2, .94 - h, .92, w - .08, h, .74, {soft: .02}).box(x + w / 2, .94 - h, -.92, w - .08, h, .74); m.of('black'); for (let i = 0; i < Math.floor(w / .3); i++) m.box(x + .22 + i * .3, .94 - h + .10, 1.294, .19, h - .22, .006); x += w + .22; });
  }
  function wheels(m) {
    for (const b of [-6.9, 6.9]) for (const s of [-1, 1]) { m.of('grey'); m.push([[b - 1.45, .40], [b - 1.15, .34], [b - .55, .30], [b + .55, .30], [b + 1.15, .34], [b + 1.45, .40], [b + 1.45, .56], [b + .6, .58], [b + .4, .50], [b - .4, .50], [b - .6, .58], [b - 1.45, .56]], s > 0 ? .86 : -1.02, s > 0 ? 1.02 : -.86); m.of('dark').at([b, .56, s * .92], () => m.lathe([[.27, 0], [.30, .10], [.28, .22], [.30, .32], [.26, .38], [0, .38]], 14)); for (const w of [-1.05, 1.05]) { m.at([b + w, .43, s * .60], () => { m.of('steel').lathe([[.43, -.055], [.43, .055]], 26); m.of('rust').lathe([[0, .056], [.10, .075], [.36, .058], [.43, .055]], 26); m.lathe([[.43, -.055], [0, -.055]], 26); }, Math.PI / 2, 'x'); m.of('dark').box(b + w, .30, s * 1.0, .26, .26, .14, {soft: .02}); } }
  }
  // Glass of the train: one looks into the car, at the seats, the poles, the straps and through the windows of the other side. city.js draws it.
  part('car', m => car(m, false), 'none'); part('carcab', m => car(m, true), 'none'); part('cartail', m => car(m, true, true), 'none');
  // The current collector: one arm with a knee, and the shoe that slides along the wire.
  part('panto', m => { m.of('zinc').box(0, 3.66, 0, 1.5, .05, 1.2); m.of('grey'); for (const x of [-.6, .6]) for (const z of [-.5, .5]) m.at([x, 3.56, z], () => m.lathe([[.05, 0], [.07, .03], [.045, .05], [.07, .08], [.045, .10], [0, .10]], 8)); m.of('alu').pipe([[.55, 3.70, 0], [-.75, 4.36, 0]], .035, 7).pipe([[-.75, 4.36, 0], [.10, 5.02, 0]], .026, 7).pipe([[.40, 3.72, .18], [-.68, 4.30, .18]], .014, 5); for (const x of [-.02, .22]) m.pipe([[x, 4.95, -.86], [x, 5.05, -.66], [x, 5.06, .66], [x, 4.95, .86]], .022, 6); m.bar([-.02, 5.02, -.5], [.22, 5.02, -.5], .02).bar([-.02, 5.02, .5], [.22, 5.02, .5], .02); }, 'none');

  // ---- The train at night. After dark one no longer looks at a train but into it, so its rooms are built: lining, lamps, benches, poles, straps and the people who are still up. The windows are holes.
  // Its panes, its steel and its light are worked out in NIGHT below. A city that is built by day has none of this. x runs along the car, z = 0 is its middle, y = 0 the top of the rails.
  const FLOOR = 1.13, WALL = 1.385, SILL = 1.86, HEAD = 2.82, ROW = .60, HUNG = 2.95, RAIL = 2.985, ENDS = 9.56;
  // From door to door, and from the last door to the end of the car.
  const BETWEEN = [[-HALF, DOORS[0] - .70], ...[0, 1, 2].map(i => [DOORS[i] + .70, DOORS[i + 1] - .70]), [DOORS[3] + .70, HALF]];
  const GLASS = [[-HALF + .36, DOORS[0] - 1.02], ...[0, 1, 2].map(i => [DOORS[i] + 1.16, DOORS[i + 1] - 1.16]), [DOORS[3] + 1.02, HALF - .36]].map(([a, b]) => [a, b, SILL, HEAD]);
  const LEAVES = DOORS.flatMap(x => [[x - .56, x - .10, SILL - .04, HEAD - .04], [x + .10, x + .56, SILL - .04, HEAD - .04]]), WAYS = DOORS.map(x => [x - .66, x + .66, 1.10, 2.93]);
  // What rubber leaves over in the corners of a hole, so that it looks pressed and not sawn.
  const corners = (m, [a, b, c, d], z, r) => {
    for (const [x, y, sx, sy] of [[a, c, 1, 1], [b, c, -1, 1], [b, d, -1, -1], [a, d, 1, -1]]) {
      const arc = [0, 1, 2, 3].map(i => { const q = i / 3 * Math.PI / 2; return m.vertex([x + sx * r * (1 - Math.sin(q)), y + sy * r * (1 - Math.cos(q)), z], [0, 0, 1]); }), tip = m.vertex([x, y, z], [0, 0, 1]);
      for (let i = 0; i < 3; i++) sx * sy > 0 ? m.i.push(tip, arc[i], arc[i + 1]) : m.i.push(tip, arc[i + 1], arc[i]);
    }
  };
  // One side from outside, at z = +SIDE. `cab`: which end of it has no window because the driver sits there, 1, -1 or 0.
  const nightSide = (m, cab) => {
    const windows = GLASS.filter(([a]) => !(cab > 0 && a > 7) && !(cab < 0 && a < -8.5)), z = SIDE;
    // Below the windows the sheet is pressed into fine ribs, which is what keeps thin steel flat. Round the windows it is only brushed.
    m.of('ribbed'); holes(m, -HALF, HALF, 1.02, 1.70, WAYS, z);
    m.of('brushed'); holes(m, -HALF, HALF, 1.70, 2.94, [...WAYS, ...windows], z);
    for (const [a, b] of BETWEEN) { m.of('brushed').box((a + b) / 2, 1.690, z + .004, b - a, .024, .014, {open: 'b'}).box((a + b) / 2, 2.905, z + .006, b - a, .016, .016, {open: 'b'}); m.of('gloss').quad([a, 1.035, z + .003], [b, 1.035, z + .003], [b, 1.085, z + .003], [a, 1.085, z + .003]); }
    for (const w of windows) {
      const [a, b, c, d] = w;
      m.of('rubber'); holes(m, a - .055, b + .055, c - .055, d + .055, [[a, b, c, d]], z + .004); inset(m, a, b, c, d, z + .004, .075); corners(m, w, z - .004, .075);
      if (b - a > 1.6) m.of('dark').box((a + b) / 2, d - .235, z - .03, b - a, .020, .02);
    }
    for (const [i, [a, b, c, d]] of WAYS.entries()) {
      const mid = (a + b) / 2, w = z - .055; m.of('rubber'); inset(m, a, b, c, d, z, .055);
      for (const [x0, x1, hole] of [[a - .03, mid - .008, LEAVES[i * 2]], [mid + .008, b + .03, LEAVES[i * 2 + 1]]]) { m.of('gloss'); holes(m, x0, x1, c, d, [hole], w); m.of('rubber'); inset(m, ...hole, w, .05); corners(m, hole, w - .003, .06); }
      m.of('rubber').quad([mid - .008, c, w - .002], [mid + .008, c, w - .002], [mid + .008, d, w - .002], [mid - .008, d, w - .002]);
      m.of('alu').box(mid, 1.07, z + .006, 1.34, .035, .05); m.of('dark').box(mid, 2.95, z + .014, 1.5, .03, .036); m.of('lamp').box(a - .10, 2.86, z + .008, .05, .05, .016);
    }
    m.of('dark').quad([-HALF, .95, z - .10], [HALF, .95, z - .10], [HALF, 1.02, z], [-HALF, 1.02, z]);
    m.of('brushed').sheet((u, v) => { const [Z, y] = shoulder(v); return [-HALF + u * HALF * 2, y, Z]; }, 1, 9);
  };
  // A bench as it is seen from the front, with its back against the wall at z = -WALL. The cloth is sat in: every seat is a shallow hollow.
  const BENCH = [[.02, 2.00], [.075, 2.005], [.105, 1.97], [.150, 1.62], [.175, 1.565], [.33, 1.555], [.50, 1.580], [.525, 1.545], [.505, 1.45]];
  const bench = (m, a, b) => {
    const seats = Math.round((b - a) / .45), n = seats * 4;
    m.of('moquette').sheet((u, v) => { const k = Math.min(BENCH.length - 1, v * (BENCH.length - 1)), [z, y] = BENCH[Math.round(k)], dip = Math.pow(Math.abs(Math.sin(u * seats * Math.PI)), .5), back = k > .5 && k < 3.5, seat = k > 3.5 && k < 6.5; return [b + (a - b) * u, y - (seat ? .016 * dip : 0), -WALL + z - (back ? .020 * dip : 0)]; }, n, BENCH.length - 1);
    m.of('soot').quad([a, FLOOR, -WALL + .42], [b, FLOOR, -WALL + .42], [b, 1.47, -WALL + .42], [a, 1.47, -WALL + .42]);
    // The board at each end leans against the knees of whoever sits there, and a pole goes up from it.
    for (const x of [a - .02, b + .02]) { m.of('lining').box(x, 1.50, -WALL + .26, .028, .62, .50); m.of('grab').pipe([[x, 1.45, -WALL + .52], [x, 2.12, -WALL + .52], [x, 2.30, -WALL + .56], [x, 3.09, -WALL + .56]], .0165, 7); }
  };
  // What one sees on the other side when one looks in: everything that lies at z < 0, facing z = +. The other half of the car is the same, turned.
  const saloon = (m, cab) => {
    const from = cab < 0 ? -8.0 : -ENDS, to = cab > 0 ? 8.0 : ENDS, z = -WALL, inside = ([a, b]) => a > from - .2 && b < to + .2, panes = GLASS.filter(inside), leaves = LEAVES;
    m.of('lining'); holes(m, from, to, FLOOR, 2.96, [...panes, ...DOORS.map(x => [x - .66, x + .66, FLOOR, 2.90])], z);
    m.sheet((u, v) => [from + (to - from) * u, 2.96 + .25 * Math.pow(Math.sin(v * Math.PI / 2), .8), z * (1 - v)], 1, 7);
    m.of('innerdoor'); for (const [i, x] of DOORS.entries()) { holes(m, x - .66, x + .66, FLOOR, 2.90, [leaves[i * 2], leaves[i * 2 + 1]], z - .035); }
    for (const w of [...panes, ...leaves]) { const at = leaves.includes(w) ? z - .035 : z; m.of('grab'); inset(m, ...w, at, .03); m.of('farpane').quad([w[0], w[2], at - .03], [w[1], w[2], at - .03], [w[1], w[3], at - .03], [w[0], w[3], at - .03]); m.of('lining'); corners(m, w, at - .02, .06); }
    m.of('cabinfloor').quad([from, FLOOR, 0], [to, FLOOR, 0], [to, FLOOR, z], [from, FLOOR, z]);
    for (const [i, [a, b]] of BETWEEN.entries()) {
      const x0 = i ? a + .13 : from + .02, x1 = i < 4 ? b - .13 : to - .02; if (x1 - x0 < .8) continue;
      bench(m, x0, x1);
      m.of('grab'); for (const k of [.09, .19, .29]) m.pipe([[x0, 2.885, z + k], [x1, 2.885, z + k]], .008, 5);
      const n = Math.round((x1 - x0) / .43); for (let k = 0; k < n; k++) strap(m, x0 + (x1 - x0) * (k + .5) / n, -.80);
    }
    for (const x of DOORS) for (const s of [-.21, .21]) strap(m, x + s, -.80);
    m.of('grab').pipe([[from, RAIL, -.80], [to, RAIL, -.80]], .014, 6);
    // One row of tubes, end to end, with a hand's breadth between two of them.
    const n = Math.floor((to - from) / 1.3), step = (to - from) / n; m.of('lampglass'); for (let k = 0; k < n; k++) m.pipe([[from + step * k + .06, HUNG, -ROW], [from + step * (k + 1) - .06, HUNG, -ROW]], .021, 8);
    m.of('lining').box((from + to) / 2, HUNG + .032, -ROW, to - from, .16, .09, {open: 'u'});
  };
  // A strap hangs straight, also when the train moves: the track is even and nobody holds on to it.
  const strap = (m, x, z) => { m.of('strap').box(x, 2.80, z, .022, .185, .006); m.pipe(Array.from({length: 11}, (_, i) => { const a = i / 10 * TAU; return [x + Math.sin(a) * .048, 2.755 + Math.cos(a) * .048, z]; }), .0070, 4); };
  // A wheel, looked at from both sides: greasy steel, a web that lies deeper than its rim, a hub, and at the very edge the ring that the rail keeps bright. It stands under the car, so little light gets there.
  const wheel = (m, x, z) => { m.at([x, .43, z], () => { m.of('railtop').dim(.55).lathe([[.43, -.055], [.43, .055]], 26); for (const t of [0, Math.PI]) m.at([0, 0, 0], () => { m.of('steel').dim(.42).lathe([[.404, .061], [.43, .055]], 26); m.of('black').dim(.6).lathe([[.12, .018], [.345, .022], [.404, .061]], 26); m.of('dark').dim(.5).lathe([[0, .084], [.10, .078], [.12, .018]], 12); }, t, 'x'); }, Math.PI / 2, 'x'); m.dim(1); };
  const bogie = (m, b) => {
    // Between the wheels: two axles with their brake discs, and the beam that joins the frames. All of it is dark, and it keeps the lights of the street behind it from shining through.
    for (const w of [-1.05, 1.05]) { m.of('black').dim(.5).pipe([[b + w, .43, -.6], [b + w, .43, .6]], .085, 6); for (const z of [-.22, .22]) m.at([b + w, .43, z], () => m.lathe([[0, -.05], [.30, -.05], [.30, .05], [0, .05]].reverse(), 16), Math.PI / 2, 'x'); }
    m.of('black').dim(.5).box(b, .34, 0, .62, .42, 1.7).box(b, .62, 0, 2.7, .30, 1.5); m.dim(1);
    for (const s of [-1, 1]) {
    m.of('dark'); m.push([[b - 1.42, .42], [b - 1.12, .33], [b - .55, .29], [b + .55, .29], [b + 1.12, .33], [b + 1.42, .42], [b + 1.42, .55], [b + .62, .60], [b + .42, .50], [b - .42, .50], [b - .62, .60], [b - 1.42, .55]], s > 0 ? .86 : -.98, s > 0 ? .98 : -.86);
    m.of('dark').at([b, .52, s * .92], () => m.lathe([[.24, 0], [.29, .06], [.25, .12], [.29, .18], [.25, .24], [.28, .30], [.22, .36], [0, .36]], 16));
    m.of('grey').pipe([[b + .55, .50, s * 1.05], [b + 1.45, .72, s * 1.05]], .035, 7).pipe([[b + .75, .55, s * 1.05], [b + 1.2, .66, s * 1.05]], .052, 7);
    for (const w of [-1.05, 1.05]) {
      wheel(m, b + w, s * .60);
      m.of('dark').box(b + w, .27, s * 1.0, .30, .30, .16, {soft: .03}); m.at([b + w, .42, s * 1.075], () => { m.of('dark').lathe([[.115, 0], [.115, .03], [.085, .05], [0, .052]], 14); }, s * Math.PI / 2, 'x');
      m.of('dark'); for (const e of [-.25, .25]) m.at([b + w + e, .40, s * .92], () => m.lathe([[.055, 0], [.075, .03], [.055, .06], [.075, .09], [.055, .12], [.07, .15]], 8));
      m.of('grey').box(b + w * .52, .30, s * 1.0, .10, .24, .12);
    }
  } };
  part('nightcar', m => nightCar(m, false), 'none'); part('nightcab', m => nightCar(m, true), 'none'); part('nighttail', m => nightCar(m, true, true), 'none');
  function nightCar(m, cab, tail) {
    for (const t of [0, Math.PI]) m.at([0, 0, 0], () => { const s = !cab ? 0 : t ? -1 : 1; nightSide(m, s); saloon(m, s); }, t);
    // The wall at each end of the room, with a door in it.
    for (const s of [-1, 1]) { const x = cab && s > 0 ? 8.0 : ENDS; m.at([s * x, 0, 0], () => { m.of('lining'); holes(m, -WALL, WALL, FLOOR, 3.21, [[-.42, .42, FLOOR, 2.98]], 0); m.of('innerdoor'); holes(m, -.42, .42, FLOOR, 2.98, [[-.24, .24, 1.9, 2.75]], -.02); m.of('soot').quad([-.24, 1.9, -.03], [.24, 1.9, -.03], [.24, 2.75, -.03], [-.24, 2.75, -.03]); }, -s * Math.PI / 2); }
    ends(m, cab, tail); roof(m); m.of('dark').box(0, .92, 0, HALF * 2 - .3, .12, 2.7); gear(m); for (const b of [-6.9, 6.9]) bogie(m, b);
  }

  // ---- Who is still up. Bodies are turned from rings and limbs, about four hundred corners each: enough for a shoulder, a bowed head, a raised arm. y = 0 is what one sits or stands on, and they look towards +z.
  const ball = (m, [x, y, z], [rx, ry, rz], a = 10, b = 7) => { const k = []; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const u = i / a * TAU, v = j / b * Math.PI, n = [Math.cos(u) * Math.sin(v), Math.cos(v), Math.sin(u) * Math.sin(v)]; k.push(m.vertex([x + n[0] * rx, y + n[1] * ry, z + n[2] * rz], V.norm([n[0] / rx, n[1] / ry, n[2] / rz]))); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const p = j * (a + 1) + i; m.i.push(p + k[0], p + 1 + k[0], p + a + 2 + k[0], p + k[0], p + a + 2 + k[0], p + a + 1 + k[0]); } return m; };
  const trunk = (m, rings, n = 12) => { const k = rings.map(([x, y, z, rx, rz], j) => { const [p, q] = [rings[Math.max(0, j - 1)], rings[Math.min(rings.length - 1, j + 1)]], slope = -(q[3] - p[3]) / Math.max(.02, q[1] - p[1]); return Array.from({length: n + 1}, (_, i) => { const u = i / n * TAU, c = Math.cos(u), s = Math.sin(u); return m.vertex([x + c * rx, y, z + s * rz], V.norm([c / rx * .15, slope, s / rz * .15])); }); }); for (let j = 1; j < k.length; j++) for (let i = 0; i < n; i++) m.i.push(k[j - 1][i], k[j][i], k[j][i + 1], k[j - 1][i], k[j][i + 1], k[j - 1][i + 1]); return m; };
  // coat: the stuff of the coat. bow, lean: how far the shoulders come forward and to the side, in metres. nod, roll: the same for the head, as angles. hold: an arm that is raised to this place. phone: something shines in the hands.
  const person = (m, {coat = 'coat', stand = false, bow = .03, lean = 0, nod = .12, roll = 0, hold = null, phone = false, long = false}) => {
    const h = stand ? .86 : .02, at = (x, y, z) => [x + lean * (y / .75), h + y, z + bow * (y / .75) ** 2], T = [[0, -.03, 0, .172, .132], [0, .10, -.01, .166, .124], [0, .26, -.02, .188, .130], [0, .40, -.02, .212, .124], [0, .475, -.015, .196, .108], [0, .525, -.01, .120, .082], [0, .572, 0, .066, .068], [0, .64, .01, .054, .056]].map(([x, y, z, a, b]) => [...at(x, y, z), a, b]);
    m.of(coat); trunk(m, T.slice(0, 7)); m.of('skin'); trunk(m, T.slice(6), 8);
    // A collar that is turned up. Without it a face over a dark window is a head on a stick.
    m.of(coat); trunk(m, [[0, .53, -.012, .098, .086], [0, .575, -.004, .082, .078], [0, .618, .002, .078, .076]].map(([x, y, z, a, b]) => [...at(x, y, z), a, b]), 10);
    m.at(at(0, .625, .005), () => m.at([0, 0, 0], () => {
      m.of('skin'); ball(m, [0, .088, .028], [.068, .098, .086]); ball(m, [0, .078, .112], [.012, .019, .015], 6, 4);
      m.of('hair'); const fall = Math.max(0, nod) * .030; ball(m, [0, .142 + fall * .3, -.026 + fall], [.080, .084, .096]); if (long) trunk(m, [[0, -.13, -.045, .080, .040], [0, .02, -.045, .092, .058], [0, .13, -.02, .084, .082]], 10);
    }, roll, 'z'), nod, 'x');
    m.of(coat); for (const s of [-1, 1]) {
      const up = hold && s > 0, S = at(s * .195, .455, -.015); if (up) { const e = [(S[0] + hold[0]) / 2 + .10, (S[1] + hold[1]) / 2 - .05, (S[2] + hold[2]) / 2 + .02]; m.pipe([S, e, V.mix(e, hold, .86)], k => .058 - .022 * k, 8, true); m.of('skin'); ball(m, hold, [.040, .048, .034], 7, 5); m.of(coat); continue; }
      const E = at(s * .245, .20, .02), H = stand ? (phone ? at(s * .06, .26, .28) : at(s * .235, -.04, .06)) : phone ? at(s * .055, .24, .25) : at(s * .06, .10, .22); m.pipe([S, E, H], k => .057 - .020 * k, 8, true); m.of('skin'); ball(m, H, [.036, .034, .046], 7, 5); m.of(coat);
    }
    m.of('trousers'); for (const s of [-1, 1]) stand ? m.pipe([[s * .088 + lean * 0, h, 0], [s * .098, .44, .01], [s * .105, .05, -.01]], k => .084 - .030 * k, 8, true) : m.pipe([[s * .09, .075, .02], [s * .105, .085, .44], [s * .11, -.10, .485], [s * .11, -.42, .46]], k => .080 - .030 * k, 8, true);
    if (long || stand) { m.of(coat); const y = stand ? .50 : 0; if (stand) trunk(m, [[0, y, 0, .20, .155], [0, .70, 0, .185, .142], [0, .86, 0, .172, .132]]); }
    if (phone) m.of('screen').at(at(0, .275, .268), () => m.box(0, 0, 0, .070, .14, .008), -.0);
  };
  // Five cars, and nobody twice. `far` sits on the other bench and looks at us, `near` has his back to the window, `up` stands. What sits by a door leans on the board there. `shade`: a blind that somebody pulled down.
  const seated = (m, x, far, o) => m.at([x, 1.565, far ? -WALL + .30 : WALL - .30], () => person(m, o), far ? 0 : Math.PI), standing = (m, x, z, turn, o) => m.at([x, FLOOR, z], () => person(m, {stand: true, ...o}), turn);
  const shade = (m, i, far, down) => { const [a, b, , d] = GLASS[i]; m.at([0, 0, 0], () => { m.of('blind').quad([a + .01, d - down, -WALL + .012], [b - .01, d - down, -WALL + .012], [b - .01, d, -WALL + .012], [a + .01, d, -WALL + .012]).quad([b - .01, d - down, -WALL - .006], [a + .01, d - down, -WALL - .006], [a + .01, d, -WALL - .006], [b - .01, d, -WALL - .006]); m.of('grab').box((a + b) / 2, d - down - .012, -WALL + .004, b - a - .03, .018, .02); }, far ? 0 : Math.PI); };
  const RIDERS = [
    m => { seated(m, -3.62, false, {coat: 'coatgrey', bow: -.02, lean: .16, nod: -.12, roll: -.42}); standing(m, .62, .42, .35, {coat: 'coat', hold: [.17, 1.62, .36], bow: .04}); seated(m, 5.6, true, {coat: 'coatbrown', phone: true, bow: .09, nod: .55, long: true}); shade(m, 3, true, .30); },
    m => { seated(m, -5.62, true, {coat: 'coatgrey', bow: .11, nod: .6}); seated(m, 1.25, false, {coat: 'coatbrown', bow: .03, nod: .3, long: true}); shade(m, 1, true, .30); },
    m => { standing(m, -1.75, .20, -.5, {coat: 'coat', phone: true, bow: .10, nod: .5}); seated(m, 4.05, true, {coat: 'coatgrey', bow: .02, lean: -.12, roll: .3, nod: .3}); shade(m, 2, true, .30); },
    m => { seated(m, -4.5, true, {coat: 'coatbrown', phone: true, bow: .10, nod: .5}); seated(m, -5.05, true, {coat: 'coat', bow: .05, lean: .16, roll: -.35, nod: .25, long: true}); standing(m, 3.35, .46, .1, {coat: 'coat', hold: [.15, 1.62, .33], bow: .06}); },
    m => { seated(m, .4, true, {coat: 'coatgrey', bow: .14, nod: .7}); seated(m, 5.75, false, {coat: 'coat', bow: -.02, lean: -.15, roll: .4, nod: -.1}); shade(m, 1, true, .30); },
  ];
  RIDERS.forEach((f, i) => part(`riders${i}`, f, 'none'));

  // ---- Masts and wires.
  // A mast on each side and a beam of angle iron across both tracks. Their feet stand on the deck; y = 0 is the top of the rails.
  // Whether a city was built for the night. Only then do the things stand there that nobody could see by day.
  const dark = city => !!Tokyo.LIGHT[city.light]?.night;
  const rail_ = Tokyo.rail = {GAUGE, CAR: 20, dark};
  // ---- What the railway is made of at night, for the materials with a number from 12 on in kit.js. city.js puts this into its programs with NIGHT.
  // Lines that repeat are worked out as far as a pixel can hold them. Beyond that they turn into what they are from afar, an even grey, and nothing crawls when the train passes.
  rail_.NIGHT = `
uniform int uTubes;uniform vec4 uTubeA[32];uniform vec3 uTubeB[32],uTubeC[32];
// How much of a pixel w wide a line of width k at x = 0 covers, with a soft edge.
float mark(float x,float k,float w){float s=sqrt(k*k+w*w);return exp(-x*x/(s*s))*k/s;}
// ---- Inside a train. q is a place in the car: how high above the rails, and how far from its middle. The two rows of tubes have no end, so what they give follows from the distance alone.
const vec3 CABIN=vec3(.80,1.,.90);
vec3 cabinLamp(int run){return CABIN*uGlow.y*ABOARD(run-1);}
vec3 cabinAt(vec3 P,int run){vec3 a=uBoxA[run-1],b=uBoxB[run-1];return vec3(mod(P.x-a.x,20.)-10.,P.y-a.y+.9,P.z-.5*(a.z+b.z));}
#ifndef MIRROR
float cabinLight(vec3 q,vec3 N){
  vec2 a=vec2(${HUNG}-q.y,${ROW}-q.z),b=vec2(a.x,-${ROW}-q.z);float A=length(a)+.03,B=length(b)+.03;
  return .34*(max(dot(N.yz,a)/A,0.)/A+max(dot(N.yz,b)/B,0.)/B)+.09+.05*N.y+.09*smoothstep(1.4,2.9,q.y);}
// What a polished pole gives back of them.
float cabinGlint(vec3 q,vec3 N,vec3 V,float tight){
  float g=0.;for(int i=0;i<2;i++){vec2 d=vec2(${HUNG}-q.y,(i==0?${ROW}:-${ROW})-q.z);vec3 L=vec3(0.,normalize(d)),H=normalize(L+vec3(0.,V.yz));g+=pow(max(dot(normalize(vec3(N.x*.3,N.yz)),H),0.),tight)/(.4+length(d));}
  return g;}
// The windows of the other side are dark mirrors. The look goes back through the car: past the tubes to the wall it came in through, to the ceiling, or out again through a window.
vec3 cabinBack(vec3 q,vec3 r,float px){
  float side=-sign(q.z)*${WALL},far=(side-q.z)/(abs(r.z)<.02?.02*sign(r.z):r.z);vec3 h=q+r*far;
  float x=mod(h.x,4.87)-2.435,door=smoothstep(.66,.62,abs(x)),hole=smoothstep(${SILL}-.02,${SILL}+.02,h.y)*smoothstep(${HEAD}+.02,${HEAD}-.02,h.y)*max(smoothstep(1.14,1.18,abs(x)),smoothstep(.08,.11,abs(x))*smoothstep(.58,.55,abs(x)));
  float lit=cabinLight(vec3(0.,min(h.y,2.9),side),vec3(0.,0.,-sign(side)));vec3 c=vec3(mix(.62,.42,door)*lit*(1.-hole)*smoothstep(1.2,2.4,h.y));
  c=mix(c,vec3(.03,.07,.05)*lit,smoothstep(2.0,1.97,h.y)*(1.-door));
  if(h.y>2.98)c=vec3(.66*cabinLight(vec3(0.,3.1,0.),vec3(0.,-1.,0.)));
  for(int i=0;i<2;i++){float z=i==0?${ROW}:-${ROW},k=(z-q.z)/r.z;if(k<=0.)continue;vec3 p=q+r*k;float gap=smoothstep(.03,.06,abs(mod(p.x+9.56+.683,1.3657)-.683));c+=vec3(5.)*smoothstep(.024+px,max(.024-px,0.),abs(p.y-${HUNG}))*gap;}
  // The straps hang in it once more, as pale lines.
  for(int i=0;i<2;i++){
    float z=i==0?.80:-.80,k=(z-q.z)/r.z;if(k<=0.)continue;
    vec3 p=q+r*k;float s=mod(p.x+2.435,4.87)-2.435,u=mod(s+.2293,.4586)-.2293,on=step(abs(s),1.60)*smoothstep(.03,.012,px);
    float band=mark(u,.011,px)*smoothstep(2.79,2.81,p.y)*step(p.y,2.985),ring=mark(length(vec2(u,p.y-2.755))-.048,.007,px);
    c=mix(c,vec3(.62*cabinLight(vec3(0.,2.75,z),vec3(0.,0.,-1.))),clamp(band+ring,0.,1.)*on);}
  return c;}

// ---- The steel of a train: rolled along its length, so what it mirrors is drawn out upwards and downwards into soft columns. They stand still in the street while the train passes under them.
// slope: how far the sheet leans up or down at this place, spread: how much it does so within one pixel.
vec3 columns(vec3 P,vec3 r,float slope,float spread){
  float flat_=r.x/max(abs(r.z),.05),up=r.y/max(abs(r.z),.05)+slope*2.,X=P.x+flat_*46.;
  // The far side of the avenue: a few lit rooms, a roofline, and the glow over it.
  float rooms=noise(vec2(X*.21,3.)),room=smoothstep(.44,.80,rooms)+smoothstep(.62,.90,noise(vec2(X*.63,9.)))*.6,high=.10+.20*noise(vec2(X*.09,5.));
  float soft_=.10+spread*1.4;vec3 c=mix(uBounce*.8+uHor*.08,uHor*1.1+uFill*.3,smoothstep(high-soft_,high+soft_,up));
  c+=mix(uHor*3.6+uFill,vec3(1.,.66,.36)*uGlow.y*.075,smoothstep(.40,.60,noise(vec2(X*.13,21.))))*room*exp(-pow((up-.04)/(.20+spread),2.));
  // The nearest lanterns stand between the train and the avenue. Each is a column of its own, and the ground it lights is a wide pale one below it.
  for(int i=0;i<3;i++){if(uKey[i].w<=0.)continue;vec3 d=uKey[i].xyz-P;if(d.z<=.5)continue;float a=(d.x/d.z-flat_),e=d.y/d.z,l=1./(1.+d.z*d.z*.02);
    c+=uKeyC[i]*l*(.0016*exp(-a*a*70.)*exp(-pow((up-e)/(.60+spread),2.))+.00030*exp(-a*a*1.8)*smoothstep(.2,-1.0,up));}
  return c;}
vec3 sheetSteel(vec3 P,vec3 q,vec3 N,vec3 V,vec3 c,float ribs,float ao,vec4 see){
  float w=max(length(dFdx(q)),length(dFdy(q))),y=q.y/.052,fw=max(fwidth(y),1e-4),keep=ribs*smoothstep(.62,.22,fw),wave=6.2832*y;
  // No sheet of two metres is quite flat between its welds. One sees it only in what it mirrors.
  vec2 bent=vec2(noise(q.xy*vec2(.55,1.3)+3.)-.5,noise(q.xy*vec2(.8,2.1)+17.)-.5);
  float brushed=(noise(vec2(q.x*1.3,q.y*210.))*.6+noise(vec2(q.x*4.,q.y*430.)+5.)*.4-.5)*smoothstep(.006,.0012,w);
  vec3 r=reflect(-V,normalize(N+vec3(bent.x*.014,0.,0.)));float slope=sin(wave)*.62*keep+bent.y*.06+brushed*.35;
  vec3 m=columns(P,r,slope,ribs*(1.-keep)*.55+.12);
  // A rib is dark where it goes under the next one.
  float groove=1.-.42*keep*smoothstep(.35,1.,cos(wave+1.4))-.16*ribs*(1.-keep);
  float weld=smoothstep(w+.003,.0,abs(mod(q.x+1.2175,2.435)-1.2175)-.002)*smoothstep(.02,.005,w);
  vec3 n=normalize(N+vec3(0.,slope*.5,0.));
  vec3 lit=dome(n,see,ao)*.30+m*.86*ao*mix(.6,1.,see.x);
  // Brake dust from below, and what the rain has drawn down from the windows.
  float low=smoothstep(1.55,1.0,q.y)*(.5+.5*noise(vec2(q.x*.9,q.y*3.))),run=smoothstep(.55,.85,noise(vec2(q.x*7.,1.))*.7+noise(vec2(q.x*23.,q.y*1.3))*.3)*smoothstep(1.0,1.8,q.y);
  return c*lit*groove*(1.+brushed*.5)*(1.-.35*weld)*mix(vec3(1.),vec3(.62,.54,.46),low*.7)*(1.-.18*run);}

// ---- Concrete and steel close to a tube. A tube on a wall lies a hand's breadth before it, so its light runs along the surface: a joint or a hole beside it throws a long shade, and a metre away the wall is black again.
// For that the grid of glow.js is far too coarse. So these two materials leave the near tubes out of it (\`exact\` in kit.js) and work out each of them as the straight line it is.
vec3 tubeC,tubeS;// what falls on the surface, and what it gives back as gloss
float lineA(float d,float l){return l/(d*(d*d+l*l))+atan(l/d)/(d*d);}
float lineB(float d,float l){return l*l/(d*(d*d+l*l));}
void tubesOn(vec3 P,vec3 N,vec3 V,float a){
  tubeC=tubeS=vec3(0.);vec3 R=reflect(-V,N);
  for(int i=0;i<uTubes;i++){
    vec3 A=uTubeA[i].xyz-P,D=uTubeB[i]-uTubeA[i].xyz;float l=length(D);vec3 T=D/l;
    float l1=dot(A,T),l2=l1+l;vec3 o=A-T*l1;float d=max(length(o),.03),r=length(vec2(d,max(max(l1,-l2),0.)));
    if(r>5.)continue;
    // One that lies across hangs under a rail and shines down. A seventh of its light still finds its way up, from the wet road.
    float e=(1.-smoothstep(1.6,5.,r))*(abs(T.y)>.5?1.:mix(.14,1.,smoothstep(-.10,.40,(A.y+D.y*.5)/r)));if(e<=0.)continue;
    vec3 C=uTubeC[i];C*=sqrt(C/max(max(C.r,max(C.g,C.b)),1e-5))*e;
    tubeC+=C*max((lineA(d,l2)-lineA(d,l1))*dot(N,o)+(lineB(d,l2)-lineB(d,l1))*dot(N,T),0.);
    float q=dot(R,T),t=clamp((dot(R,A)*q-dot(A,T))/max(1.-q*q,1e-3),0.,l);vec3 L=A+T*t;float m=length(L);
    tubeS+=C*shine(N,V,L/m,a)*max(dot(N,L/m),0.)/(m+.15);}
  tubeC*=.034;tubeS*=.030;}

// Concrete as it came out of its forms: boards of 1.45 by .90 metres, two holes of the ties to a board and row. The tubes hang in the middle of a board.
// Every board sat a little differently, so along a joint the light makes a step. Water has come down in a few places and always the same ones, and the foot is worn and damp from the street.
vec3 rawConcrete(vec3 P,vec3 G,vec3 V,vec3 c,vec4 see,float ao){
  vec3 g=abs(G);bool wall=g.x>.7,flat_=g.y>.7;vec2 t=wall?P.zy:flat_?P.xz:P.xy;vec3 T=wall?vec3(0.,0.,1.):vec3(1.,0.,0.),U=flat_?vec3(0.,0.,1.):vec3(0.,1.,0.);vec2 w=max(fwidth(t),vec2(1e-4));
  // Columns are as wide as one board. A beam has joints across, a column only from board to board upwards.
  float beam=smoothstep(5.20,5.24,P.y),across_=wall?1.45:1.85,from=wall?-.975:P.x>10.?20.:-56.2;
  vec2 u=vec2((t.x-from)/across_,t.y/.90),id=floor(u);if(!wall&&beam<.5)id.x=floor(P.x/2.);vec2 f=(fract(u+.5)-.5)*vec2(across_,.90);
  float jx=(wall||beam>.5)&&!flat_?1.:0.,jy=flat_||(!wall&&beam>.5)?0.:1.;
  vec4 h=hash4(id+vec2(wall?P.x>10.?7.:3.:21.,0.));
  vec4 s=stuff(vec3(t/3.4+h.x*.7,0.)),s2=stuff(vec3(t/1.15+.37,0.));
  vec2 lean=(s.ba*2.-1.)*.55+(s2.ba*2.-1.)*.55*smoothstep(.02,.004,w.y)+(h.yz-.5)*.060;
  vec2 dx=f/.010;lean+=vec2(jx*dx.x*exp(-dx.x*dx.x)*smoothstep(.02,.004,w.x),jy*dx.y*exp(-dx.y*dx.y)*smoothstep(.02,.004,w.y))*1.1;
  float dark=max(jx*mark(f.x,.0045,w.x),jy*mark(f.y,.0045,w.y))*.75;
  float body=(wall?.86:.93)+.20*(h.w-.5)+.25*(noise(t*vec2(.35,.5)+4.)-.5);c*=(.35+1.3*s.r)*(.62+.76*s2.r)*body;
  // The holes of the ties, filled a finger deep.
  if(wall||P.x>2.&&P.x<21.&&beam<.5){vec2 o=mod(vec2(t.x-from,t.y),vec2(.725,.45))-vec2(.3625,.225);float k=mark(o.x,.021,w.x)*mark(o.y,.021,w.y);vec2 e=o/.021;
    lean+=e*exp(-dot(e,e)*1.2)*1.5*smoothstep(.02,.006,w.x);dark=max(dark,k*.80);
    vec2 n=floor(vec2(t.x-from,t.y)/vec2(.725,.45));float rust=step(.90,hash(n+40.))*mark(o.x-.004*sin(t.y*20.),.012,w.x)*smoothstep(-.42,-.02,o.y+.02*0.)*step(o.y,0.);c=mix(c,c*vec3(.72,.50,.36),rust*.65);}
  // Water. It starts at the top, where the girders lie on the wall, and hardly reaches the ground.
  float top=6.3-t.y,n1=noise(vec2(t.x*1.05,wall?P.x:2.)),n2=noise(vec2(t.x*19.,t.y*.35)),long_=.5+7.*max(n1-.62,0.);
  float run=flat_?0.:smoothstep(.62,.80,n1)*exp(-max(top,0.)/long_)*(wall?1.:.7)*(.55+.75*n2);
  // Under the bridge there are four such places, two on each wall: one leaks, one only sweats.
  if(wall&&P.z>-9.){vec2 at=P.x>10.?vec2(-3.42,-6.85):vec2(-3.30,-.62);float bend_=.07*(noise(vec2(t.y*.8,at.x))-.5);vec2 e=(t.x-at+bend_)/vec2(.19,.11)/(.55+.45*smoothstep(-.5,2.5,top));e=exp(-e*e*vec2(1.,1.4));
    run=max(run*.4,e.x*smoothstep(4.9,1.6,top)*(.55+.6*n2)+e.y*smoothstep(2.6,.4,top)*(.35+.5*n2));}
  run=clamp(run,0.,1.);
  float lime=flat_?0.:smoothstep(.70,.90,noise(vec2(t.x*2.3+31.,1.)))*exp(-max(top,0.)/1.7)*smoothstep(.35,.75,noise(vec2(t.x*31.,t.y*.8)));
  c=mix(c,c*vec3(.36,.37,.36),run*.85);c=mix(c,vec3(.52,.52,.49),lime*.30);
  float tide=.26+.20*noise(vec2(t.x*1.3,7.))+.05*noise(vec2(t.x*8.,9.)),foot=flat_?0.:smoothstep(tide+.07,tide-.05,P.y),rub=flat_?0.:smoothstep(1.05,.70,P.y)*smoothstep(tide,tide+.10,P.y)*smoothstep(.56,.80,noise(vec2(t.x*.8,P.y*5.))*.5+noise(vec2(t.x*2.6,P.y*70.))*.5);
  c=mix(c,c*.42,foot);c*=1.+.40*rub;lean*=1.-.6*foot;
  c*=1.-dark;
  vec3 N=normalize(G+T*lean.x+U*lean.y);float damp=clamp(max(run,foot),0.,1.);
  tubesOn(P,N,V,mix(.42,.13,damp));
  vec3 lit=c*(dome(N,see,ao)+tubeC*ao)+tubeS*mix(.045,.30,damp)*(1.-dark);
  return lit+mix(.10,.30,damp)*glint(N,V,mix(.65,.35,damp))*.25*ao;}

// Painted steel under a bridge: many coats of paint, chalk where the rain runs, rust where the paint has cracked at an edge.
vec3 oldPaint(vec3 P,vec3 G,vec3 V,vec3 c,vec4 see,float ao){
  vec3 g=abs(G);bool side=g.x>.7,flat_=g.y>.7;vec2 t=side?P.zy:flat_?P.xz:P.xy;vec3 T=side?vec3(0.,0.,1.):vec3(1.,0.,0.),U=flat_?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec4 s=stuff(vec3(t/1.7,12.)),s2=stuff(vec3(t/.9+.3,1.));vec2 lean=(s.ba*2.-1.)*.16+(s2.ba*2.-1.)*.14;
  float runs=flat_?0.:smoothstep(.50,.85,noise(vec2(t.x*5.,2.))*.55+noise(vec2(t.x*27.,t.y*.9))*.45),old=smoothstep(.52,.74,noise(t*vec2(1.1,2.3)+P.z)*.6+noise(t*7.)*.4)*s.g;
  c*=(.55+.9*s.r)*(1.-.30*runs);c=mix(c,vec3(.115,.045,.022)*(.6+.9*s2.r),clamp(old*.85+(flat_?.15:0.),0.,1.));
  vec3 N=normalize(G+T*lean.x+U*lean.y);tubesOn(P,N,V,.20);
  return c*(dome(N,see,ao)+tubeC*ao)+(tubeS*.16+glint(N,V,.42)*.05)*ao*(1.-.7*old);}
#endif
`;

  rail_.gantry = (city, {x, y, z0, z1, born, tint = '#a4aba8', foot = 0}) => city.build({at: [x, y, 0], tint, born, take: .5, grow: 'y'}, m => { m.of('steelpaint'); for (const z of [z0, z1]) { m.pipe([[0, -foot, z], [0, 7.3, z]], k => .15 - .03 * k, 12); m.box(0, -foot, z, .52, .05, .52); } const n = Math.round(Math.abs(z1 - z0) / .8), a = Math.min(z0, z1), b = Math.max(z0, z1), at = i => a + (b - a) * i / n; for (const [h, X] of [[6.2, -.22], [6.2, .22], [6.75, -.22], [6.75, .22]]) m.bar([X, h, a], [X, h, b], .07, .07); for (let i = 0; i < n; i++) for (const X of [-.22, .22]) { m.bar([X, i % 2 ? 6.2 : 6.75, at(i)], [X, i % 2 ? 6.75 : 6.2, at(i + 1)], .045, .045); m.bar([X, 6.2, at(i)], [X, 6.75, at(i)], .04, .04); } for (let i = 0; i <= n; i++) m.bar([-.22, 6.2, at(i)], [.22, 6.2, at(i)], .04, .04); });
  // The arm that holds the wire over one track, with its two insulators.
  part('arm', m => { m.of('zinc').pipe([[0, 6.2, 0], [0, 5.55, 0]], .03, 6).pipe([[0, 5.62, 0], [0, 5.42, .75]], .02, 5); m.of('ivory').at([0, 5.78, 0], () => m.lathe([[.03, -.14], [.08, -.12], [.04, -.09], [.08, -.06], [.04, -.03], [.08, 0], [.04, .03], [.08, .06], [.03, .10]], 9)); m.of('dark').pipe([[0, 5.42, .75], [0, 5.12, .04]], .012, 4); }, 'y');
  // The wires over one track from mast to mast: a carrier that hangs through, the straight contact wire, and droppers.
  rail_.wires = (city, {xs, y, z, born = -1e6, pace = .12}) => { for (let i = 1; i < xs.length; i++) { const a = xs[i - 1], b = xs[i], t = born + i * pace, n = Math.round((b - a) / 5); city.wire([a, y + 5.62, z], [b, y + 5.62, z], {sag: .42, thick: .016, born: t, take: .5}); city.wire([a, y + 5.10, z], [b, y + 5.10, z], {sag: .0, thick: .015, born: t, take: .5}); for (let k = 1; k < n; k++) { const u = k / n, h = 5.62 - .42 * 4 * u * (1 - u); city.wire([a + (b - a) * u, y + h, z], [a + (b - a) * u, y + 5.1, z], {sag: 0, thick: .008, born: t + .3 * u, take: .2}); } } };

  // ---- The viaduct. `z0` is its front edge and `deep` its depth, y the top of the deck.
  // A span of steel: two high girders with their ribs, a slab between, and the railing of the walkway.
  rail_.girder = (city, {x0, x1, y, z0, deep, h = 1.55, born, tint = '#7f988b'}) => { const L = x1 - x0, night = dark(city);
    city.build({at: [x0, y, z0], tint, born, take: .7, grow: 'x', seed: x0}, m => { m.of(night ? 'plate' : 'steelpaint'); for (const [z, s] of [[-.45, 1], [-deep + .45, -1]]) { m.box(L / 2, -h, z, L, h, .05); m.box(L / 2, -h - .04, z, L, .05, .52); m.box(L / 2, -.03, z, L, .05, .52); const n = Math.round(L / 1.15); for (let i = 0; i <= n; i++) { const x = .06 + (L - .12) * i / n; m.box(x, -h, z + .13, .035, h, .22); if (i < n && i % 3 === 1) m.box(x + .575, -h + .10, z + .035, .42, h - .2, .03); } m.box(L / 2, -h * .42, z + .035, L, .10, .03); } for (let x = 1.5; x < L; x += 3) { m.box(x, -h * .8, -deep / 2, .10, h * .6, deep - 1.0); m.bar([x, -h * .85, -.7], [Math.min(x + 3, L - .1), -h * .85, -deep + .7], .10, .10); } if (night) nightGirder(m, L, h, deep); m.of(night ? 'raw' : 'concrete').box(L / 2, 0, -deep / 2, L, .20, deep - .9); });
    fence(city, {x0, x1, y: y + .02, z: z0 - .20, born, tint}); };
  const fence = rail_.fence = (city, {x0, x1, y, z, born, h = 1.15, tint = '#9aa39f'}) => city.build({at: [x0, y, z], tint, born, take: .6, grow: 'x'}, m => { m.of('steelpaint'); const L = x1 - x0, n = Math.max(1, Math.round(L / 1.5)); for (const k of [.38, .70, 1]) m.bar([0, h * k, 0], [L, h * k, 0], .045, .045); for (let i = 0; i <= n; i++) m.box(L * i / n, 0, 0, .06, h, .06); });
  // Frames of concrete: columns, a haunched beam and the edge with its cable trough. What is between two columns stays open or becomes a shop.
  rail_.frames = (city, {x0, x1, y, z0, deep, bay = 6, born = -1e6, pace = .1, tint = '#a5a299', when = (i, kind) => born + i * pace + (kind ? .2 : 0), take = .35}) => { const n = Math.max(1, Math.round((x1 - x0) / bay)), b = (x1 - x0) / n, H = y, stone = dark(city) ? 'raw' : 'concrete'; for (let i = 0; i <= n; i++) city.build({at: [x0 + i * b, 0, z0], tint, born: when(i, 0), take, grow: 'y', seed: i + x0}, m => { m.of(stone); for (const [z, d] of [[-.76, 1.17], [-deep + .65, .95]]) m.box(0, 0, z, .85, H - .3, d); m.box(0, H - 1.25, -deep / 2, .80, 1.0, deep - .3); });
    for (let i = 0; i < n; i++) city.build({at: [x0 + i * b, 0, z0], tint, born: when(i, 1), take, grow: 'x', seed: i * 3 + x0}, m => { m.of(stone); for (const z of [-.65, -deep + .65]) { m.box(b / 2, H - 1.05, z, b, .75, .70); for (const [x, s] of [[.42, 1], [b - .42, -1]]) m.at([x, H - 1.05, z], () => { const o = [[0, -.55], [s * .9, 0], [0, 0]]; m.push(s > 0 ? o : [o[0], o[2], o[1]], -.35, .35); }); } m.box(b / 2, H - .32, -deep / 2, b, .32, deep); m.of(stone).box(b / 2, H, -.13, b, .55, .20).box(b / 2, H - .42, .02, b, .18, .16); m.box(b / 2, H, -deep + .13, b, .55, .20); m.of('grey').box(b / 2, H + .02, -.42, b, .28, .30); m.of('dark').box(b / 2, H - .62, .04, b, .05, .06).box(b / 2, H - .72, .035, b, .035, .05); });
    for (let i = 0; i < n; i++) fence(city, {x0: x0 + i * b, x1: x0 + (i + 1) * b, y: y + .55, z: z0 - .13, born: when(i, 2), h: .65}); return {bays: n, bay: b}; };
  // The same wall for a city that is only seen at night. Somebody walks past it then, so it has the edges of its forms broken, a kerb, and along the inside (`way`: 1 when that is towards +x, -1 the other way) what a bridge has to carry:
  // a tray with cables, a feed to each of three places where a tube can hang, and either a switch box or the pipe that drains the deck. All of it keeps to the boards of the concrete, see NIGHT.
  const FEEDS = [-1.7, -4.6, -7.5];
  const nightPier = (m, w, y, deep, way) => {
    const mid = -deep / 2, X = w / 2, out = k => way * (X + k), clamp = (h, z, r) => m.of('iron').box(out(r + .004), h, z, r * 2 + .02, .035, r * 2 + .05);
    m.of('raw').box(0, 0, mid, w, y - .1, deep - .5, {soft: .035}).box(0, y - .1, mid, w + .3, .38, deep - .3, {soft: .03});
    m.of('grey').box(0, y + .28, -.5, .7, .10, .6).box(0, y + .28, -deep + .5, .7, .10, .6);
    if (!way) return;
    for (let i = 0; i < 6; i++) m.of('raw').box(out(.15), 0, i ? -.25 - i * 1.45 : -.6125, .30, .17, i ? 1.442 : .717, {soft: .022});
    // The tray: two rails, a rung to every hand's breadth, and the cables that lie in it, one of them not quite straight.
    m.of('iron'); for (const k of [.035, .215]) m.box(out(k), 4.42, mid, .012, .075, deep - .9); for (let z = -.6; z > -deep + .5; z -= .29) m.box(out(.125), 4.425, z, .18, .014, .028);
    for (let z = -.975; z > -deep + .5; z -= 1.45) m.box(out(.12), 4.385, z, .24, .035, .045);
    m.of('cable'); for (const [k, r, s] of [[.075, .021, 0], [.120, .016, .012], [.165, .026, 0]]) m.pipe(Array.from({length: 13}, (_, i) => [out(k + s * Math.sin(i * 2.3)), 4.445 + r, -.5 - i * (deep - 1) / 12]), r, 6);
    for (const z of FEEDS) { m.of('iron').box(out(.035), 4.13, z, .07, .13, .11, {soft: .008}).pipe([[out(.030), 4.24, z], [out(.030), 4.43, z]], .011, 6).pipe([[out(.030), 4.04, z], [out(.030), 4.14, z]], .011, 6); }
    if (way > 0) {
      const z = -6.05; m.of('iron').box(out(.085), 1.22, z, .17, .54, .38, {soft: .012}); m.of('dark').box(out(.173), 1.44, z + .13, .012, .09, .022);
      m.of('iron'); for (const k of [-.10, 0, .10]) m.pipe([[out(.028), 1.74, z + k], [out(.028), 4.44, z + k]], .014, 6); for (const h of [2.02, 2.92, 3.82]) m.box(out(.034), h, z, .05, .03, .30);
    } else {
      const z = -3.15, r = .057; m.of('iron').pipe([[out(.16), y - .2, z], [out(.16), 4.74, z], [out(.075), 4.60, z], [out(.075), .52, z], [out(.11), .36, z], [out(.36), .20, z]], r, 10, true); for (const h of [.98, 1.88, 2.78, 3.68]) clamp(h, z, r); for (const h of [2.30, 4.10]) m.of('iron').at([out(.075), h, z], () => m.lathe([[r, 0], [.070, .01], [.070, .07], [r, .08]], 10));
    }
  };
  // The head of a rivet: six flat sides and a flat top are round enough for two centimetres.
  const rivet = (m, x, y, z, r = .019) => { const top = [0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * TAU / 6), Math.sin(i * TAU / 6)]), a = top.map(([c, s]) => m.vertex([x + c * r, y + s * r, z], [c * .8, s * .8, .6])), b = top.map(([c, s]) => m.vertex([x + c * r * .55, y + s * r * .55, z + r * .7], [c * .35, s * .35, .94])); for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; m.i.push(a[i], a[j], b[j], a[i], b[j], b[i]); if (i > 0 && i < 5) m.i.push(b[0], b[i], b[i + 1]); } };
  // What makes a plate girder of the thirties out of two flat walls: angles along both edges, plates over the joints, rivets through all of them, and the pipes that cross the street under the deck.
  const nightGirder = (m, L, h, deep) => {
    for (const z of [-.45, -deep + .45]) {
      const face = z + .025; m.of('plate').box(L / 2, -h + .01, face + .008, L, .13, .016).box(L / 2, -.17, face + .008, L, .13, .016).box(L / 2, -h + .012, face + .06, L, .018, .13);
      const n = Math.floor(L / .165); for (let i = 0; i <= n; i++) for (const y of [-h + .085, -.105]) rivet(m, .06 + (L - .12) * i / n, y, face + .016);
      for (const x of [L * .315, L * .685]) { m.box(x, -h + .19, face + .009, .50, h - .40, .018); for (const k of [-.19, -.08, .08, .19]) for (let y = -h + .26; y < -.24; y += .115) rivet(m, x + k, y, face + .018, .017); m.box(x, -h - .058, z, .62, .018, .54); }
    }
    for (let x = 1.5; x < L; x += 3) for (const z of [-.72, -deep + .72]) m.box(x, -h * .85 - .06, z, .46, .014, .42);
    m.of('iron').pipe([[0, -h + .30, -6.05], [L, -h + .30, -6.05]], .115, 12); m.of('cable').pipe([[0, -h + .20, -5.62], [L, -h + .20, -5.62]], .034, 7).pipe([[0, -h + .20, -5.52], [L, -h + .20, -5.52]], .024, 7);
    for (let x = .75; x < L; x += 2.5) { m.of('iron').box(x, -h + .13, -5.85, .05, .025, .82); for (const z of [-5.46, -6.24]) m.box(x, -h + .13, z, .018, h - .2, .018); m.at([x, -h + .30, -6.05], () => m.lathe([[.115, -.05], [.128, -.045], [.128, .045], [.115, .05]], 12), Math.PI / 2, 'z'); }
  };
  // The massive wall where the steel begins, with a striped beam at its foot that takes the bumps.
  rail_.pier = (city, {x, z0, y, deep, w = 1.5, born, tint = '#a5a299', way = 0}) => city.build({at: [x, 0, z0], tint, born, take: .5, grow: 'y', seed: x}, m => { if (dark(city)) nightPier(m, w, y, deep, way); else { m.of('concrete').box(0, 0, -deep / 2, w, y - .1, deep - .5); m.box(0, y - .1, -deep / 2, w + .3, .38, deep - .3); m.of('grey').box(0, y + .28, -.5, .7, .10, .6).box(0, y + .28, -deep + .5, .7, .10, .6); } m.of('grey').box(0, .30, -.17, w + .06, .52, .10); m.of('amber'); const n = 9; for (let i = 0; i < n; i++) { const a = -w / 2 + (w + .06) * i / n - .03, d = (w + .06) / n * .55; m.quad([a, .30, -.118], [a + d, .30, -.118], [a + d + .05, .82, -.118], [a + .05, .82, -.118]); } m.of('black'); for (let i = 0; i < n; i++) { const a = -w / 2 + (w + .06) * (i + .55) / n - .03, d = (w + .06) / n * .45; m.quad([a, .30, -.118], [a + d, .30, -.118], [a + d + .05, .82, -.118], [a + .05, .82, -.118]); } });

  // ---- The train as a whole. It moves along x. at(t) says where the middle of its first car is, dir 1 to the right.
  let line = 0;
  rail_.train = (city, {cars = 6, y, z, tint = '#d8562a', dir = 1, at, run = 1, lamp = 0}) => { const night = dark(city); for (let i = 0; i < cars; i++) { const x = -dir * i * 20, end = i === 0 || i === cars - 1, turn = (i === 0) === (dir > 0) ? 0 : Math.PI, o = {at: [x, y, z], turn: end ? turn : 0, tint, run, lamp: end ? lamp : 0}; city.put(`${night ? 'night' : 'car'}${i === 0 ? 'cab' : end ? 'tail' : night ? 'car' : ''}`, o); if (night) city.put(`riders${i % RIDERS.length}`, {...o, turn: 0}); if (i % 3 === 1) { city.put('panto', {...o, at: [x - 6.2, y, z]}); city.put('panto', {...o, at: [x + 6.2, y, z], turn: Math.PI}); } }
    city.mover({update: t => { const x = at(t), a = x + (dir > 0 ? -(cars - 1) * 20 - 10 : -10), b = x + (dir > 0 ? 10 : (cars - 1) * 20 + 10); city.aboard(run, lamp); city.run(run, x, [[a, y + .9, z - SIDE], [b, y + 3.56, z + SIDE]]); }}); };
})();
