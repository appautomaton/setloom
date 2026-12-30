/* SPDX-License-Identifier: AGPL-3.0-only */
// Makes the solids of the piano from its measures. One unit is 10 cm; x runs from the player to the tail, y from the treble to the bass, z up from the plane of the strings.
globalThis.Build = (() => {
  const {PI, cos, sin, hypot, max, min, abs} = Math, S = Scale, {range, mix, notes} = S, X0 = 1370;
  const W = ([u, v]) => [(u - X0) / 100, v / 100], path = list => list.map(([u, v, nx, ny]) => [(u - X0) / 100, v / 100, nx, ny]);
  const WEB = -.17, BOARD = -.55, RIM = .82;

  // A list with a pen of its own for shapes that are drawn row by row.
  function pens(list, object) {
    const pen = Mesh.pen(list, object, () => [0, 0]);
    // Rows of points [x, y, z] become a smooth skin. The normals come from the neighbours; hard: rows that meet in an edge.
    pen.skin = (rows, mat, {closed = false, flip = false, uv} = {}) => {
      const R = rows.length, N = rows[0].length, first = list.count, m = Look.index(mat), sub = (a, b) => a.map((x, i) => x - b[i]), at = (r, i) => rows[max(0, min(R - 1, r))][closed ? (i + N) % N : max(0, min(N - 1, i))];
      list.used.add(object);
      rows.forEach((row, r) => row.forEach((p, i) => { const a = sub(at(r + 1, i), at(r - 1, i)), b = sub(at(r, i + 1), at(r, i - 1)); let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = (hypot(...n) || 1) * (flip ? -1 : 1); list.v.push(...p, ...n.map(x => x / l), ...(uv ? uv(r, i, p) : [p[0], p[1]]), m, object); }));
      for (let r = 0; r + 1 < R; r++) for (let i = 0; i < (closed ? N : N - 1); i++) { const a = first + r * N + i, b = first + r * N + (i + 1) % N, c = a + N, d = b + N; flip ? list.i.push(a, b, d, a, d, c) : list.i.push(a, d, b, a, c, d); }
      return pen;
    };
    // A profile [across, z] drawn along a line [u, v, nx, ny]. across counts to the right of the way. shape(k) may change the profile on the way.
    pen.sweep = (line, profile, mat) => pen.skin(line.map(([u, v, nx, ny], r) => (typeof profile === 'function' ? profile(r / (line.length - 1), r) : profile).map(([a, z]) => [(u + nx * a - X0) / 100, (v + ny * a) / 100, z])), mat, {flip: true});
    return pen;
  }
  // A profile with rounded shoulders: from the left foot over the top to the right foot. w and r in millimetres, z in units.
  const ridge = (w, z0, z1, r, draft = 0, n = 4) => { const h = r / 100, top = w / 2 - draft, turn = range(n + 1, i => [r * (1 - cos(PI / 2 * i / n)), z1 - h + h * sin(PI / 2 * i / n)]), left = [[-w / 2, z0], [-w / 2 + draft * .5, mix(z0, z1 - h, .5)], ...turn.map(([x, z]) => [x - top, z])]; return [...left, ...left.slice().reverse().map(([x, z]) => [-x, z])]; };
  const straight = (points, step = 20) => { const out = []; for (let i = 0; i + 1 < points.length; i++) { const [a, b] = [points[i], points[i + 1]], n = max(1, Math.round(hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = i ? 1 : 0; k <= n; k++) out.push([mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)]); } return faced(out); };
  const faced = out => out.map((p, i) => { const a = out[max(0, i - 1)], b = out[min(out.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0], p[1], (b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });

  // ---- What never moves.
  function still(list, object) {
    const pen = pens(list, object), {offset, outline, inner, nearEdge, farEdge, window2, plate} = S;
    // The rim: outer wall, a rounded edge, a flat top, a rounded edge, inner wall. Its two arms end round.
    const half = [[0, -1.95], [0, RIM - .05], [-.4, RIM - .03], [-1.5, RIM - .015], [-3, RIM - .004], [-5, RIM], [-30, RIM]];
    pen.sweep(outline, [...half.map(([a, z]) => [-S.RIM - a, z]), ...half.slice().reverse()], 'case');
    for (const s of [-1, 1]) pen.box({at: [(0 - X0) / 100, s * 7.41, 0], w: .30, h: .88, r: .14, z: [-1.95, RIM], bevel: .05, n: 5, mat: 'case'});
    // The inner side of the rim is veneered, and carries the plate.
    const from = inner.filter(([u]) => u > 255); pen.sweep(from, [[-4, -.9], [-4, RIM - .09], [-3.4, RIM - .072], [-2.6, RIM - .066], [2, RIM - .066]], 'inside');
    // The soundboard, with the strip of wood that closes it to the rim.
    const board = [[735, 697, 0, 0], [735, -362, 0, 0], [628, -362, 0, 0], ...inner.filter(([u, v]) => u > 628), ].slice(); pen.flat({shape: path(board), z: BOARD, mat: 'spruce'});
    pen.sweep(offset(outline, -S.RIM - 9).filter(([u]) => u > 740), ridge(18, BOARD - .01, BOARD + .10, 6, 3), 'inside');
    pen.box({at: [(735 - X0) / 100, (697 - 362) / 200, 0], w: .16, h: 10.59, r: .03, z: [-1.2, BOARD + .05], bevel: .02, mat: 'maple'}); pen.box({at: [(626 - X0) / 100, -(697 + 362) / 200, 0], w: .10, h: 3.35, r: .03, z: [-1.2, BOARD + .05], bevel: .02, mat: 'maple'});
    // The hollow of the action, and the rail that guides the dampers.
    pen.flat({shape: Mesh.rect(6.4, 14, .1, (480 - X0) / 100, 0), z: -1.45, mat: 'pit'}); pen.box({at: [(478 - X0) / 100, 0, 0], w: .36, h: 13.1, r: .04, z: [-1.4, -.86], bevel: .03, mat: 'maple'});
    pen.box({at: [(716 - X0) / 100, 1.35, 0], w: .20, h: 9.9, r: .03, z: [-1.2, -.34], bevel: .02, mat: 'damper'});

    // The plate, with the round holes over the soundboard and the window of the bass bridge.
    const rounds = holes(), Z = [WEB - .13, WEB];
    pen.solid({shape: path(plate), holes: [path(window2), ...rounds.map(([u, v, r]) => Mesh.circle(r / 100, 44, ...W([u, v])))], z: Z, bevel: .028, n: 3, cut: true, mat: 'iron'});
    for (const [u, v, r] of rounds) { const R = r / 100; pen.lathe({at: [...W([u, v]), 0], seg: 72, r: .018, mat: 'ironEdge', path: [[R + .27, WEB - .01], [R + .235, WEB + .045], [R + .175, WEB + .05], [R + .15, WEB + .018], [R + .10, WEB + .022], [R + .075, WEB + .095], [R + .015, WEB + .10], [R - .012, WEB + .05], [R - .012, WEB - .16]]}); }
    // Two beads along the outer edge, and the bolts that hold the plate down.
    const rimLine = d => offset(outline, -S.RIM - 9 - d).filter(([u, v]) => u > 300 && !(v > 640 && u < 2440)), bead = (w, h) => range(9, i => { const a = PI * i / 8; return [-w / 2 * cos(a), WEB - .01 + h * sin(a)]; });
    pen.sweep(rimLine(8), bead(11, .075), 'ironEdge'); pen.sweep(rimLine(31), bead(6, .035), 'ironEdge');
    const bolt = (u, v, r, z, mat = 'bolt', turn = 0) => { pen.lathe({at: [...W([u, v]), 0], seg: 28, r: .008, mat, path: [[r * 1.75, z - .01], [r * 1.75, z + .018], [r * 1.05, z + .03], [0, z + .03]]}); pen.solid({at: [...W([u, v]), 0], turn: [0, 0, turn], shape: Mesh.round(range(6, i => [r * cos(i * PI / 3), r * sin(i * PI / 3)]), r * .1, {n: 2}), z: [z, z + r * .95], bevel: r * .09, crown: .22, n: 2, mat}); };
    { const line = rimLine(19); let long = 0, next = 90, k = 0; line.forEach((p, i) => { if (i) long += hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]); if (long >= next) { next += 188; bolt(p[0], p[1], .075, WEB, 'bolt', k++ * 23); } }); }
    screwsOf().forEach(([u, v], i) => { pen.lathe({at: [...W([u, v]), 0], seg: 24, r: .010, mat: 'pin', path: [[.075, WEB - .01], [.075, WEB + .012], [.045, WEB + .030], [0, WEB + .032]]}); pen.box({at: [...W([u, v]), 0], turn: [0, 0, 20 + i * 47], w: .105, h: .016, r: .004, z: [WEB, WEB + .0335], bevel: .001, n: 1, mat: 'pit'}); });
    // The struts stand on the plate, rise over the strings between two groups of them, and come down again.
    for (const {line, w, feet: [a, b], low = .14, top = .50} of struts()) {
      const all = line.length === 2 ? straight(line, 9) : S.spline(line, 9), way = all.map((p, i) => i ? hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0).reduce((l, d) => [...l, (l.at(-1) ?? 0) + d], []), long = way.at(-1);
      // Where a strut leaves the plate it spreads, and where it ends it narrows and sinks into it.
      pen.sweep(all, (_, i) => { const d = way[i], e = long - d, up = min(a ? S0(d / a) : 1, b ? S0(e / b) : 1), tail = b > 100 ? min(1, .30 + .70 * S0(e / b * 1.3)) : 1, z1 = mix(WEB - .012, top, up), z0 = mix(WEB - .08, low, max(0, up * 2 - 1)), q = w * tail * (1 + .55 * (1 - up) ** 2); return [[-q * .36, z0], ...ridge(q, max(z0, z1 - .34), z1, q * .23, q * .08, 5), [q * .36, z0]]; }, 'ironEdge');
    }
    for (const [u, v, z] of noses()) { bolt(u, v, .14, z, 'bolt', 12); pen.lathe({at: [...W([u, v]), 0], seg: 24, r: .012, mat: 'pin', path: [[.062, z], [.062, z + .20], [0, z + .20]]}); }
    // The capo bar lies across the strings of the two upper groups.
    for (const [a, b] of [[53, 70], [71, 88]]) { const line = S.spline([[notes[a].near[0] - 2, notes[a].v + 13], ...S.along(a, b, o => [o.near[0] - 1, o.v], 4), [notes[b].near[0] - 1, notes[b].v - (b === 88 ? 28 : 13)]], 12); pen.sweep(line, ridge(25, .02, .27, 7, 4), 'ironEdge'); }
    // The ledge the agraffes stand on, an agraffe for each of the lower notes, and for the others a ridge that the strings press on before the bar.
    for (const [a, b, f, z] of [[1, 20, 2, .02], [21, 52, 2, -.05], [53, 70, -30, -.02], [71, 88, -28, -.02]]) { const line = S.spline([group(a, f, 8), ...S.along(a, b, o => o.at(-o.front + f), 3), group(b, f, -8)], 12); pen.sweep(line, f > 0 ? ridge(15, WEB - .02, z - .05, 3, 2) : bead(9, .15), 'ironEdge'); }
    for (const o of notes.slice(1, 53)) { const w = [.075, .115, .135][o.spread.length - 1], z = o.zNear; pen.box({at: [...W(o.near), 0], turn: [0, 0, Math.atan2(o.d[1], o.d[0]) * 180 / PI], w: .062, h: w, r: .018, z: [WEB, z + .062], bevel: .016, n: 2, mat: 'brass'}); }
    // Red cloth under the strings before the agraffes, and between the bridge and the hitch pins.
    const cloth = (a, b, at, w, z, mat = 'red') => { const line = S.spline([group(a, at(notes[a]), 6), ...S.along(a, b, o => o.at(at(o)), 3), group(b, at(notes[b]), -6)], 12); pen.sweep(line, [[-w / 2, WEB - .4], [-w / 2, z - .02], [-w / 2 + 2, z], [0, z + .006], [w / 2 - 2, z], [w / 2, z - .02], [w / 2, WEB - .4]].map(([x, q]) => [x, max(q, BOARD)]), mat); };
    cloth(1, 20, o => -o.front - 26, 25, .035); cloth(21, 52, o => -o.front - 27, 25, -.02); cloth(53, 70, o => -o.front - 44, 11, -.02); cloth(71, 88, o => -o.front - 43, 11, -.02);
    cloth(1, 20, o => o.L - o.front + 22 + (o.hitch[0] - o.rear[0]) * .60, 17, .10, 'cloth'); cloth(21, 52, o => o.L - o.front + 22 + hypot(o.hitch[0] - o.rear[0], o.hitch[1] - o.rear[1]) * .52, 11, -.05, 'cloth');
    // The upper notes have small bars of nickel there, on which the rest of the string rings along.
    for (const o of notes.slice(53)) { const m = S.mix(.42, .5, (o.n - 53) / 35), p = [mix(o.rear[0], o.hitch[0], m), mix(o.rear[1], o.hitch[1], m)]; pen.box({at: [...W(p), 0], w: .055, h: .118, r: .012, z: [-.40, -.030], bevel: .018, n: 3, mat: 'nickel'}); }

    // The long bridge and the bass bridge: maple, blackened where the strings cross.
    const bridge = (a, b, w, z0, z1, more) => { const line = S.spline(more, 12); pen.sweep(line, [[-w / 2 - 3, z0], [-w / 2, z0 + .10], [-w / 2, z1 - .05], [-w / 2 + 3, z1 - .018], [-w / 2 + 4.4, z1 - .012]], 'maple'); pen.sweep(line, [[-w / 2 + 4.4, z1 - .012], [-w / 2 + 7, z1], [w / 2 - 7, z1], [w / 2 - 4.4, z1 - .012]], 'graphite'); pen.sweep(line, [[w / 2 - 4.4, z1 - .012], [w / 2 - 3, z1 - .018], [w / 2, z1 - .05], [w / 2, z0 + .10], [w / 2 + 3, z0]], 'maple'); };
    const middle = o => [(o.far[0] + o.rear[0]) / 2, (o.far[1] + o.rear[1]) / 2], ends = (f, a, b, d) => { const p = f(notes[a]), q = f(notes[a + (a < b ? 2 : -2)]), l = hypot(p[0] - q[0], p[1] - q[1]); return [p[0] + (p[0] - q[0]) / l * d, p[1] + (p[1] - q[1]) / l * d]; };
    bridge(88, 21, 36, BOARD, -.018, [ends(middle, 88, 21, 24), ...S.along(88, 21, middle, 3), ends(middle, 21, 88, 46)]);
    bridge(20, 1, 40, BOARD, .282, [ends(middle, 20, 1, 34), ...S.along(20, 1, middle, 3), ends(middle, 1, 20, 34)]);
    for (const s of S.strings) for (const p of [s.far, s.rear]) pen.lathe({at: [...W(p), 0], seg: 6, r: .004, mat: 'bridgePin', path: [[.011, s.zFar - .03], [.011, s.zFar + .022], [0, s.zFar + .026]]});
    for (const h of S.hitches) pen.lathe({at: [...W(h.at), 0], turn: [0, 6, 0], seg: 10, r: .006, mat: 'pin', path: [[h.r / 100, WEB - .02], [h.r / 100, (h.note <= 20 ? .10 : -.005)], [0, (h.note <= 20 ? .106 : .0)]]});
    // Tuning pins: a round shaft with three turns of wire and a square head. They lean a little away from the pull.
    for (const p of S.pins) { const z = notes[p.note].zNear, at = [...W(p.at), 0], turn = [0, -2.5, p.turn], c = .010, r = .035; pen.lathe({at, turn, seg: 14, mat: 'pin', side: [[r, WEB - .02, 1, 0], [r, z - .045, 1, 0], ...range(3, k => range(5, i => { const a = -PI / 2 + PI * i / 4; return [r + c * (.5 + cos(a)), z - .03 + k * .021 + .0105 * sin(a), cos(a), sin(a)]; })).flat(), [r, z + .035, 1, 0], [r * .97, z + .085, 1, 0], [r * .8, z + .10, .5, .8]]}); pen.box({at, turn, w: .048, h: .048, r: .009, z: [z + .08, z + .175], bevel: .008, n: 2, draft: .002, mat: 'pin'}); }

    // The keyboard end: blocks at both sides, a slip before the keys, the fallboard behind them with its strip of felt, and a rail before the plate.
    for (const s of [-1, 1]) pen.box({at: [(110 - X0) / 100, s * 6.555, 0], w: 1.76, h: .79, r: .06, z: [-1.95, -.62], bevel: .05, n: 5, mat: 'case'});
    pen.box({at: [(20 - X0) / 100, 0, 0], w: .30, h: 13.9, r: .06, z: [-1.95, -1.06], bevel: .045, n: 5, mat: 'case'}); pen.flat({shape: Mesh.rect(2.4, 13.8, .1, (120 - X0) / 100, 0), z: -1.5, mat: 'pit'});
    pen.box({at: [(192 - X0) / 100, 0, 0], w: .05, h: 12.3, r: .01, z: [-1.3, -.885], bevel: .01, mat: 'red'}); pen.box({at: [(211 - X0) / 100, 0, 0], w: .34, h: 13.9, r: .07, z: [-1.4, -.12], bevel: .062, n: 6, mat: 'case'}); pen.box({at: [(244 - X0) / 100, 0, 0], w: .28, h: 13.9, r: .06, z: [-1.4, .24], bevel: .05, n: 6, mat: 'case'});
  }
  const S0 = x => { x = max(0, min(1, x)); return x * x * (3 - 2 * x); };
  const group = (n, along, across) => { const o = notes[n]; return o.at(typeof along === 'number' ? (along < -60 || along > 60 ? along : -o.front + along) : along, across); };
  // Holes in the plate between the hitch pins and the bent side, as [u, v, radius], larger towards the tail.
  const holes = () => [[925, -338, 24], [1030, -235, 29], [1290, -150, 33], [1470, -105, 36], [1650, -82, 38], [2075, -35, 42], [2225, 15, 44], [2370, 84, 42], [2492, 188, 36], [2553, 285, 28], [2512, 548, 50]];
  const screwsOf = () => [[286, 250], [286, 40], [286, -60], [286, -190], [286, -300], [286, -430], [286, -560], [330, 20], [360, -40], [372, -170], [372, -290], [372, -420], [372, -560], [330, -235], [330, -365], [330, -495]];
  const struts = () => [
    {line: [[270, 672], [1824, 464], [2596, 356]], feet: [170, 300], w: 27, low: .40, top: .62},
    {line: [[292, 366], [440, 332], [620, 325], [900, 357], [1300, 404], [1824, 464]], feet: [170, 0], w: 26, low: .40, top: .62},
    {line: [[620, 325], [1000, 252], [1400, 175], [1640, 112], [1840, 22], [1960, -98]], feet: [0, 440], w: 25, low: .40, top: .60},
    {line: [[620, 325], [1096, -176]], feet: [0, 95], w: 22, top: .52},
    {line: [[270, -117], [600, -116], [900, -108], [1040, -112], [1130, -150], [1190, -215], [1222, -300]], feet: [170, 330], w: 23, top: .50},
    {line: [[270, -364], [560, -364], [740, -363], [800, -372], [856, -404], [886, -458]], feet: [170, 220], w: 23, top: .50},
    {line: [[270, -634], [500, -634], [742, -634]], feet: [150, 95], w: 21, top: .44},
  ];
  const noses = () => [[1824, 464, .60], [622, 325, .60], [1090, -170, WEB + .05]];
  return {still, pens, W, path, WEB, BOARD, RIM, X0, ridge, holes};
})();
