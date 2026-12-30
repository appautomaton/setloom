/* SPDX-License-Identifier: AGPL-3.0-only */
// The weeping willow: a short trunk that divides low, limbs that rise and arch over, branchlets that droop, and the hanging shoots, each one a curve of
// sixteen points. The water is at y = 0, and the lake lies towards +z.
globalThis.Salix = (() => {
  const {random, V, clamp, mix, ease, heading} = Tree, NODES = 16;

  function grow({seed = 11, base = [0, .7, 0], ground = () => .5, water = () => false} = {}) {
    const {R, rr, limbs, limb, along} = Tree.wood(random(seed)), shoots = [];
    // The trunk leans towards the water and goes over into the first leader without a seam.
    const D = Math.PI / 180, trunk = {pts: [], r: [], len: 0, order: -1, bend0: 0, bend1: 0};
    for (let i = 0; i <= 24; i++) { const u = i / 24, y = u * 2.75; trunk.pts.push([base[0] - .62 * u * u - .16 * Math.sin(u * 5), base[1] - .35 + y, base[2] + .20 * u * u + .10 * Math.sin(u * 4 + 1)]); trunk.r.push(.66 - .1 * ease(u) + .1 * ease((u - .55) / .45)); }
    const fork = h => { const x = clamp(h / 2.75) * 24, i = Math.min(23, Math.floor(x)); return V.add(trunk.pts[i], V.sub(trunk.pts[i + 1], trunk.pts[i]), x - i); };
    // The scaffold is composed by hand: a low limb far over the water, leaders for the dome, and the others where the crown needs them. Azimuth 0 is right, 90 is towards the lake, 180 is left.
    const scaffold = [
      {h: 1.9, az: 168, from: 30, mid: 38, to: -10, len: 8.2, r: .31}, {h: 2.35, az: 200, from: 66, mid: 50, to: 0, len: 8.4, r: .29}, {h: 2.45, az: 118, from: 56, mid: 46, to: -8, len: 6.4, r: .23},
      {h: 2.6, az: 24, from: 74, mid: 56, to: 4, len: 8.6, r: .35}, {h: 2.1, az: 350, from: 36, mid: 44, to: -12, len: 7.6, r: .28}, {h: 2.5, az: 62, from: 50, mid: 44, to: -10, len: 6.2, r: .22},
      {h: 2.5, az: 285, from: 56, mid: 44, to: -10, len: 7.0, r: .25}, {h: 2.7, az: 250, from: 80, mid: 68, to: 22, len: 8.6, r: .29}, {h: 2.7, az: 84, from: 82, mid: 66, to: 20, len: 8.2, r: .27}, {h: 2.6, az: 142, from: 74, mid: 60, to: 8, len: 7.8, r: .24}];
    const big = scaffold.map(s => limb({p: fork(s.h), az: s.az * D, from: s.from * D, mid: s.mid * D, to: s.to * D, len: s.len, r0: s.r, r1: .034, order: 0, step: .42, kink: .5, collar: .5}));
    // A bough rises from its limb before it arches over, so the leaves lie over the wood and the crown closes above it. The limb ends in one.
    const boughs = [], twigs = [];
    for (const l of big) { let side = R() < .5 ? 1 : -1; for (let u = rr(.22, .3); u < .97; u += rr(.42, .72) / l.len) { const a = along(l, u); side = -side;
        boughs.push(limb({p: a.p, az: a.az + side * rr(.4, 1.3), from: Math.max(a.el, 0) * .6 + rr(.2, .95), mid: rr(.1, .6), to: rr(-.9, -.3), len: rr(2.1, 3.7) * (1.1 - .4 * u), r0: Math.min(a.r * .7, mix(.09, .04, u)), r1: .010, order: 1, step: .2, kink: .5, bend: a.bend})); }
      const e = along(l, 1); boughs.push(limb({p: e.p, az: e.az, from: e.el, mid: e.el * .4 - .1, to: -.9, len: rr(1.6, 2.4), r0: e.r, r1: .010, order: 1, step: .2, kink: .4, bend: e.bend, collar: 0})); }
    // Leaves need light. Close to the trunk the inside of a willow is an empty room.
    const inside = p => Math.hypot(p[0] - base[0], p[2] - base[2]) < 2.5 && p[1] < base[1] + 6.8;
    for (const l of boughs) { let side = 1; for (let u = rr(.1, .2); u < 1.02; u += rr(.17, .31) / l.len) { const a = along(l, u); side = -side; if (inside(a.p)) continue; const last = u > .94;
      twigs.push(limb({p: a.p, az: a.az + (last ? rr(-.3, .3) : side * rr(.3, 1.3)), from: a.el * .4 + rr(.1, 1.05), mid: a.el * .3 + rr(-.15, .5), to: rr(-1.3, -.7), len: rr(.6, 1.5), r0: Math.min(a.r * .75, .014), r1: .004, order: 2, step: .14, kink: .55, bend: a.bend, collar: .2})); } }
    // The shoots of a branchlet hang as one tress, of about one length, with a few that are much shorter. They start upwards and fall over, like water from a fountain.
    // On the upper side of the boughs stand short ones, which close the crown over the wood.
    for (const [tress, l] of [...twigs, ...boughs].entries()) {
      const bough = l.order < 2, over = water(l.pts[0][0], l.pts[0][2]), fall = bough ? rr(.9, 2.6) : over ? rr(4.4, 9) : rr(2.4, 6.6), end = R() ** (over ? 3 : 2) * 1.6, hue = R();
      for (let u = bough ? .3 : rr(.05, .25); u < 1.03; u += (bough ? rr(.05, .12) : rr(.1, .2)) / l.len) {
        const a = along(l, u); if (bough && inside(a.p)) continue; const free = a.p[1] - ground(a.p[0], a.p[2]) - (water(a.p[0], a.p[2]) ? .05 : .38) - end * rr(.7, 1.3), len = Math.min(free, fall * rr(.72, 1.12)) * (R() < .16 ? rr(.3, .7) : 1); if (len < .5) continue;
        let q = a.p; const out = heading(a.az + (bough ? rr(-1.8, 1.8) : rr(-1.3, 1.3)), a.el * .5 + (bough ? rr(.4, 1.3) : rr(0, .95))), slack = bough ? rr(.25, .7) : rr(.16, .62), nodes = [], ds = len / (NODES - 1), sway = [rr(0, 6.3), rr(0, 6.3), rr(.02, .075), rr(.5, 1.1)];
        for (let i = 0; i < NODES; i++) { nodes.push(q); const s = (i + .5) * ds, k = Math.exp(-s / slack), w = sway[2] * (1 - k); q = V.add(q, V.norm([out[0] * k + w * Math.sin(s * sway[3] * 2 + sway[0]), out[1] * k - (1 - k), out[2] * k + w * Math.sin(s * sway[3] * 2.3 + sway[1])]), ds); }
        shoots.push({nodes, len, tress, hue: clamp(hue + rr(-.2, .2)), bend: a.bend, az: Math.atan2(out[2], out[0]), wet: water(nodes[NODES - 1][0], nodes[NODES - 1][2])});
      }
    }
    return {trunk, limbs, shoots, base};
  }

  // The wood. Trunk, roots and the great limbs are one skin that flows from one into the other, so a fork has a collar and no crease, and the ends of the limbs are sleeves. Boughs and
  // branchlets are thin tubes. What a limb is thick enough for, its shape has too: flutes that run up from the roots, burls and swellings.
  function mesh(tree, ground = () => tree.base[1]) {
    const R = random(91), rr = (a, b) => a + (b - a) * R(), slow = Tree.lattice(401), quick = Tree.lattice(402), {base, trunk} = tree, step = .07, big = tree.limbs.filter(l => l.order === 0), line = (pts, soft = .5) => ({line: Tree.curve(pts, step, .8, soft, .10), grain: Tree.curve(pts, step, .8, 1.2)});
    const lumpy = (wide, seed, deep = 1) => (turn, s) => { const t = turn * 6.2832, y = s / wide; return 1 + deep * (.07 * Math.cos(2 * t + y * .5 + seed) + .30 * (slow(turn * 4 + 8, y * .55 + seed, 4, 64) - .5) + .16 * (quick(turn * 9 + 9, y * 1.4 + seed, 9, 64) - .5)); };
    const foot = {beyond: .7, ...line(trunk.pts.map((p, i) => [...p, trunk.r[i] * (1 + .16 * Math.exp(-Math.max(0, p[1] - base[1]) / .3))]).filter((_, i) => i % 2 === 0)), shape: (turn, s) => { const t = turn + .10 * (slow(turn * 3 + 9, s * .8, 3, 64) - .5), flute = Math.abs(Math.sin((t * 4 + s * .06) * Math.PI)), low = Math.exp(-s / 1.3); return 1 + (.10 + .16 * low) * (flute ** .7 - .62) + .24 * (slow(turn * 5 + 5, s * 1.3 + 31, 5, 64) - .5) + .12 * (quick(turn * 11 + 5, s * 3.1, 11, 64) - .5); }};
    const roots = Array.from({length: 8}, (_, i) => { const a = i / 8 * 6.283 + rr(-.28, .28), long = rr(1.0, 1.9), bend = rr(-.35, .35), at = (d, y, r) => { const x = base[0] + Math.cos(a + bend * d) * d, z = base[2] + Math.sin(a + bend * d) * d; return [x, mix(base[1], ground(x, z), clamp(d)) + y, z, r]; }, thick = rr(.17, .28); return {...line([at(.16, .78, thick * .8), at(.42, .30, thick), at(.72, .10, thick * .82), at(.55 + long * .5, -.03, thick * .55), at(.6 + long, -.22, thick * .28)]), shape: lumpy(thick, i * 7.1), root: true}; });
    const arms = big.map((l, i) => { const pts = l.pts.map((p, k) => [...p, l.r[k] * rr(.93, 1.08)]); return {...line(pts), shape: lumpy(l.r[0], i * 11.3)}; }), all = [foot, ...roots, ...arms], ends = all.map((l, k) => k > 8 ? l.line.find(o => o.s > 1.6 && o.r < .165)?.s ?? 2.4 : 1e9);
    const thick = all.map((l, k) => { const keep = l.line.map((o, i) => i).filter(i => l.line[i].s < ends[k] + .12); return {...l, line: keep.map(i => { const o = l.line[i]; return {...o, r: o.r * (1 - .22 * ease((o.s - ends[k] + .02) / .14))}; }), grain: keep.map(i => l.grain[i])}; });
    const lumps = [[0, 1.2, [.5, .1, 1], .17], [0, 2.0, [-.7, .1, .7], .15], [0, 1.6, [1, 0, .1], .16]].map(([k, s, way, size]) => { const o = all[k].line.find(o => o.s >= s), d = V.norm(V.sub(way, o.t.map(x => x * V.dot(way, o.t)))), at = V.add(o.p, d, o.r * .98 - size * .45), a = R() * 40; return {at, r: size, blend: size, d: (x, y, z) => Math.hypot(x - at[0], y - at[1], z - at[2]) - size * (.72 + .55 * quick(x * 9 + a, y * 9 + z * 7))}; });
    const skin = Tree.join([Tree.flesh(thick, {cell: .038, blend: .62, lumps}), ...all.flatMap((l, k) => ends[k] < 1e3 ? [Tree.sleeve(l, k, ends[k], {sides: 18, under: .12})] : [])]), limbs = all.map(l => ({long: l.grain.at(-1).s + (l.beyond ?? .1), thick: l.line.reduce((a, o) => a + o.r, 0) / l.line.length}));
    const thin = Tree.tubes(tree.limbs.filter(l => l.order).map(l => ({pts: l.pts, r: l.r, sides: [0, 9, 4][l.order], rings: (l.pts.length - 1) * [0, 2, 1][l.order], thick: [clamp(l.r[0] / .1), clamp(l.r.at(-1) / .1)]})), {at: () => 0});
    return {skin, limbs, thin};
  }

  // How much leaf and how much wood is in every cell of the volume of `air.js`, as pairs of half floats.
  function cells(tree) {
    const {lo, n, cell} = Air.GRID, leaf = new Float32Array(n[0] * n[1] * n[2]), wood = new Float32Array(leaf.length), out = new Uint16Array(leaf.length * 2), put = (grid, p, v) => { const i = p.map((v, k) => Math.floor((v - lo[k]) / cell)); if (i.every((v, k) => v >= 0 && v < n[k])) grid[(i[2] * n[1] + i[1]) * n[0] + i[0]] += v; };
    for (const s of tree.shoots) { const v = s.len / 15 / cell ** 3 * .021; for (const p of s.nodes) put(leaf, p, v); }
    for (const l of [tree.trunk, ...tree.limbs]) if (l.r[0] > .08) for (let i = 0; i < l.pts.length - 1; i++) for (let f = .25; f < 1; f += .5) { const r = l.r[i], long = Math.hypot(...V.sub(l.pts[i + 1], l.pts[i])); for (let k = 0; k < 6; k++) put(wood, V.add(l.pts[i], V.sub(l.pts[i + 1], l.pts[i]), f).map((v, j) => v + (j === 1 ? 0 : r * .6 * (j ? Math.sin(k * 1.047) : Math.cos(k * 1.047)))), Math.min(3, long * r * r * 3.1 / 12 / cell ** 3 * 5)); }
    const half = THREE.DataUtils.toHalfFloat; for (let i = 0; i < leaf.length; i++) { out[i * 2] = half(leaf[i]); out[i * 2 + 1] = half(Math.min(4, wood[i])); }
    // How much of what lies behind the leaves still comes through to the point `a` from `b`.
    const seen = (a, b) => { const d = V.sub(b, a), long = Math.hypot(...d), many = Math.min(40, Math.ceil(long / cell)); let s = 0; for (let k = 0; k < many; k++) { const f = (k + .5) / many, x = Math.floor((a[0] + d[0] * f - lo[0]) / cell), y = Math.floor((a[1] + d[1] * f - lo[1]) / cell), z = Math.floor((a[2] + d[2] * f - lo[2]) / cell); if (x >= 0 && y >= 0 && z >= 0 && x < n[0] && y < n[1] && z < n[2]) s += leaf[(z * n[1] + y) * n[0] + x]; } return Math.exp(-s * long / many * .62); };
    return {data: out, seen};
  }
  return {grow, mesh, cells, NODES};
})();
