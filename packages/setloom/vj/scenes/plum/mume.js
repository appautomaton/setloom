/* SPDX-License-Identifier: AGPL-3.0-only */
// The old plum, Prunus mume. Its great limbs are composed by hand, because in this picture they are the brush strokes: a trunk that has bent under every
// winter, hollowed and split, and one long beam that crosses the wall. What grows on them follows the rules of the kind: sharp angles, short spurs that
// carry the blossom, and a few long green shoots of last year. The wall is the plane z = 0, the tree stands before it, and +z comes towards the eye.
globalThis.Mume = (() => {
  const {random, V, clamp, mix, ease} = Tree;
  // Points are [right, up, from the wall, radius]. Each limb belongs to a part of the song and flowers with it.
  const LIMBS = [
    {part: null, turns: 2, pts: [[-1.40, -.44, .66, .150], [-1.20, -.12, .67, .122], [-1.25, .07, .62, .108], [-1.06, .25, .67, .099], [-.86, .37, .71, .096], [-.90, .56, .67, .088], [-.79, .72, .63, .074], [-.63, .95, .58, .044]]},
    {part: 'felt', pts: [[-.85, .46, .70, .070], [-.61, .585, .78, .053], [-.42, .495, .83, .048], [-.03, .600, .78, .038], [.07, .665, .80, .036], [.41, .640, .82, .027], [.52, .725, .79, .024], [.87, .800, .82, .0150], [1.03, .765, .85, .0120], [1.36, .885, .83, .0055]]},
    {part: 'tile', pts: [[-.70, .85, .60, .056], [-.60, 1.00, .57, .044], [-.655, 1.11, .60, .038], [-.33, 1.215, .55, .028], [-.29, 1.31, .58, .024], [.05, 1.415, .55, .0135], [.09, 1.52, .57, .0100], [.27, 1.60, .55, .0050]]},
    {part: 'mono', pts: [[-.92, .50, .68, .046], [-1.09, .66, .77, .033], [-1.07, .81, .74, .029], [-1.29, .97, .80, .021], [-1.26, 1.11, .76, .0170], [-1.46, 1.27, .80, .0095], [-1.47, 1.45, .78, .0050]]},
    {part: 'sub', pts: [[-1.00, .27, .70, .052], [-.80, .195, .86, .036], [-.57, .260, .92, .029], [-.45, .125, .94, .024], [-.13, .155, .98, .0150], [-.03, .040, .97, .0120], [.21, .065, 1.0, .0070], [.30, -.03, .98, .0040]]},
    {part: 'dub', pts: [[-.09, .59, .78, .029], [-.02, .82, .71, .0205], [.125, .895, .69, .0175], [.14, 1.02, .67, .0140], [.335, 1.095, .67, .0085], [.37, 1.20, .65, .0050]]},
    {part: 'arp', pts: [[.43, .65, .81, .021], [.57, .865, .76, .0140], [.60, .965, .73, .0120], [.81, 1.04, .72, .0075], [.86, 1.15, .70, .0050]]},
    {part: null, pts: [[-1.24, .09, .64, .060], [-1.35, .17, .74, .046], [-1.40, .29, .77, .040]]}];

  function grow({seed = 5} = {}) {
    const wood = Tree.wood(random(seed)), {R, rr, limb, along} = wood, great = LIMBS.map((l, k) => ({...l, pts: l.part ? l.pts.map(([x, y, z, r], i) => [x, y, z, r * mix(.94, .74, i / (l.pts.length - 1))]) : l.pts})).map((l, k) => ({...l, line: Tree.curve(l.pts, k ? .020 : .03, k ? .42 : .8), fine: null, grain: null})), thin = [], buds = [];
    age(great, random(seed + 900));
    // ---- What grows on a limb. `up` is where the light is, and long shoots go there.
    const way = (l, i) => { const o = l.line[clamp(i, 0, l.line.length - 1)]; return {p: o.p, t: o.t, r: o.r, n: o.n, b: o.b}; }, angles = d => ({az: Math.atan2(d[2], d[0]), el: Math.asin(clamp(d[1], -1, 1))});
    const on = (l, u) => { const a = along(l, u); return {p: a.p, t: Tree.heading(a.az, a.el), r: a.r, of: l, u}; };
    const twig = (at, d, len, r0, kink, step, part, kind) => { const {az, el} = angles(V.norm(d)), l = limb({p: at.p, az, from: el, mid: el, to: kind === 'shoot' ? mix(el, 1.45, .35) : el + rr(-.15, .25), len, r0, r1: .0008, order: 2, step, kink, collar: .7}); Object.assign(l, {part, kind, root: at}); thin.push(l); return l; };
    const flower = (l, u, o, out) => buds.push({on: {of: l, u, o: V.norm(o)}, out: V.norm(out), part: l.part, kind: l.kind});
    // Blossoms sit right on the wood, one or two at a node, on alternating sides.
    const dress = (l, from, gap, chance) => { let side = R() * 6.28; for (let s = from; s < l.len; s += rr(.75, 1.35) * gap) { side += 2.4; const at = Math.round(s / l.len * (l.r.length - 1)); l.r[at] *= 1.24; if (R() > chance) continue; const a = along(l, s / l.len), d = Tree.heading(a.az, a.el), u = V.norm(V.cross(d, [.13, .2, .97])), v = V.cross(d, u), pair = R() < .24 ? 2 : 1;
      for (let k = 0; k < pair; k++) { const th = side + k * rr(1.4, 2.6), o = V.add(V.add(u.map(x => x * Math.cos(th)), v, Math.sin(th)), d, rr(.1, .55)); flower(l, s / l.len, o, V.add(o, [0, 0, .28])); } } };
    // Out of a limb or a branch: to one side of it in the picture, some more towards the eye than others, and leaning on.
    const leave = (t, side, {lean = [.25, .8], front = [-.7, .8], rise = [0, .55]} = {}) => V.add(V.add(V.norm(V.add(V.add([0, 0, 0], V.norm(V.cross(t, [0, 0, 1])), -side), [0, 0, 1], rr(...front))), [0, 1, 0], rr(...rise)), t, rr(...lean));
    const spur = (at, side, part) => { const {t, r} = at, l = twig(at, leave(t, side), rr(.020, .075) + r, Math.min(r * .6, .0034), 1.0, .010, part, 'spur'); dress(l, r * .9 + .006, .0125, .74); };
    const shoot = (at, part, long = 1) => { const {t, r} = at, l = twig(at, V.add([rr(-.35, .45), 1, rr(-.25, .25)], t, .22), rr(.16, .38) * long + r, Math.min(r * .8, .0028), .16, .04, part, 'shoot'); dress(l, r + .03, .032, .42); };
    const side = (at, way, part, long) => { const {t, r} = at, l = twig(at, leave(t, way, {lean: [.4, 1.1]}), long + r, Math.min(r * .62, .0036), .75, .022, part, 'side'); dress(l, r + .012, .021, .60); let w = 1; for (let u = rr(.25, .45); u < .92; u += rr(.018, .045) / l.len + .06) { w = -w; if (R() < .55) spur(on(l, u), w, part); } };
    // A branch between the great limb and its twigs. It breaks its direction at every node.
    const branch = (at, way, part, long) => { const {p, t, r} = at, d = angles(V.norm(leave(t, way, {lean: [.35, .9], rise: [.1, .6]}))), l = limb({p, az: d.az, from: d.el, mid: d.el + rr(-.2, .3), to: d.el + rr(-.1, .5), len: long + r, r0: clamp(r * .52, .0036, .0105), r1: .0016, order: 1, step: .045, kink: 1.35, collar: .5}); Object.assign(l, {part, kind: 'branch', root: at, goes: true}); thin.push(l); dress(l, r + .03, .030, .42); let w = 1;
      for (let s = r + rr(.03, .06); s < l.len * .97; s += rr(.028, .062)) { const a = on(l, s / l.len), luck = R(); w = -w; if (luck < .52) spur(a, w, part); else if (luck < .80) side(a, w, part, rr(.05, .14)); else if (luck < .86) shoot(a, part, .7); }
      side({...on(l, 1), r: .002, last: true}, .2 * w, part, rr(.05, .10)); };
    for (const [k, l] of great.entries()) {
      if (!l.part) continue; const long = l.line.at(-1).s; let w = R() < .5 ? 1 : -1, next = rr(.18, .3);
      for (let s = k === 1 ? .30 : .15; s < long; s += rr(.035, .085)) {
        const o = l.line[Math.max(1, l.line.findIndex(o => o.s >= s))], {r} = o, at = {p: o.p, t: o.t, r, limb: l}; w = -w;
        if (s > next) { branch(at, w, l.part, rr(.14, .34) * mix(1.15, .7, s / long)); next = s + rr(.17, .36); }
        else if (R() < .62) spur(at, w, l.part); else if (R() < .55 && r < .04) side(at, w, l.part, rr(.05, .13)); else if (R() < .45 && r < .036) shoot(at, l.part);
      }
      const e = l.line.at(-1); side({p: e.p, t: V.add(e.t, [0, .2, 0]), r: e.r, last: true, end: l}, .15 * w, l.part, rr(.10, .18));
    }
    finish(thin, buds, random(seed + 400));
    return {great, thin, buds, ...wounds(great, random(seed + 901))};
  }

  // What the years do to a limb. It is thicker at its old nodes and thinner between them, its axis has a crook in every stretch, and its section is flattened and turns on the way.
  // The trunk is a bundle of twisted sinews, and the wood between them has gone.
  function age(great, R) {
    const rr = (a, b) => a + (b - a) * R(), slow = Tree.lattice(301), quick = Tree.lattice(302);
    for (const [k, l] of great.entries()) {
      const pts = []; l.pts.forEach((p, i) => { const q = l.pts[i + 1], knee = k && i && q ? rr(1.06, 1.20) : 1; pts.push([p[0], p[1], p[2], p[3] * knee]); if (!q) return; const long = Math.hypot(...V.sub(q.slice(0, 3), p.slice(0, 3))), thick = (p[3] + q[3]) / 2; if (long < thick * 3.2) return;
        const f = rr(.38, .62), aside = V.norm([rr(-1, 1), rr(-1, 1), rr(-.7, .7)]), off = thick * rr(.18, .42) * (k ? 1 : .4); pts.push([0, 1, 2].map(j => mix(p[j], q[j], f) + aside[j] * off).concat(mix(p[3], q[3], f) * rr(.86, .96))); });
      l.fine = Tree.curve(pts, k ? .006 : .02, k ? .42 : .7, k ? 1.0 : .25, .0105); l.grain = Tree.curve(pts, k ? .006 : .02, k ? .42 : .7, 1.2);
      const a = rr(0, 6.28), b = rr(0, 6.28), turn_ = rr(1.4, 2.6) * (R() < .5 ? -1 : 1), wide = l.pts[0][3], seed = k * 13.7;
      l.shape = k ? (turn, s) => { const t = turn * 6.2832, y = s / wide; return 1 + .11 * Math.cos(2 * t + s * turn_ * 3 + a) + .055 * Math.cos(3 * t - s * turn_ * 5 + b) + .26 * (slow(turn * 3 + 9, y * .55 + seed, 3, 64) - .5) + .15 * (quick(turn * 6 + 9, y * 1.3 + seed, 6, 64) - .5); }
        : (turn, s) => { const t = turn + s * .62 + .10 * (slow(turn * 3 + 9, s * 4, 3, 64) - .5), sinew = Math.abs(Math.sin(t * 5 * Math.PI)), fine = Math.abs(Math.sin((t * 11 + 1.3 * slow(turn * 4 + 3, s * 5 + 7, 4, 64)) * Math.PI)); return 1 + .15 * Math.cos((turn * 2 + s * .9) * 6.2832 + 1.1) + .20 * (sinew ** .6 - .62) + .055 * (fine ** .7 - .6) + .22 * (slow(turn * 4 + 5, s * 7 + 31, 4, 64) - .5) + .10 * (quick(turn * 9 + 5, s * 19, 9, 64) - .5); };
    }
  }

  // Where the tree has been hurt. A hollow where a limb was lost long ago and a split that runs down from it, burls, the ring of new bark around the scars of cut branches, and dead stubs that broke off in a storm.
  function wounds(great, R) {
    const rr = (a, b) => a + (b - a) * R(), cuts = [], lumps = [], stubs = [], chips = Tree.lattice(77);
    const pod = (at, way, long, wide, deep) => { const w = V.norm(way), size = long + .05; return {at, size, d(p) { const v = V.sub(p, at), s = V.dot(v, w), q = V.sub(v, w.map(x => x * s)), f = s / long; return (Math.hypot(q[0] / wide, q[1] / wide, q[2] / deep, f) * wide - wide) * .8 + .010 * (chips(p[1] * 60 + 5, p[0] * 60 + p[2] * 40) - .5); }}; };
    const torn = (at, way, size) => ({at, size, blend: .004, d(p) { const v = V.sub(p, at); return -V.dot(v, way) - size * .42 * chips(p[1] * 95, p[2] * 95 + p[0] * 40) - size * .2 * chips(p[1] * 260 + 9, p[2] * 260 + p[0] * 90) + size * .30; }});
    cuts.push(pod([-.905, .455, .80], [-.12, 1, 0], .10, .027, .075), pod([-1.06, .19, .765], [.75, 1, -.05], .17, .015, .06), pod([-1.20, -.02, .775], [-.2, 1, 0], .14, .012, .05), torn([-1.395, .265, .77], V.norm([-.35, .9, .15]), .075));
    // A place on the skin of a limb, `s` metres along, on the side that looks along `way`.
    const skin = (k, s, way) => { const l = great[k], o = l.fine.find(o => o.s >= s) ?? l.fine.at(-1), d = V.norm(V.sub(way, o.t.map(x => x * V.dot(way, o.t)))), turn = Math.atan2(V.dot(d, o.b), V.dot(d, o.n)) / 6.2832; return {o, d, r: o.r * l.shape(turn, o.s), p: V.add(o.p, d, o.r * l.shape(turn, o.s))}; };
    const burl = (k, s, way, size) => { const {p, d} = skin(k, s, way), sink = V.add(p, d, -size * .42), a = R() * 40; lumps.push({at: sink, r: size, blend: size * .9, d: (x, y, z) => Math.hypot(x - sink[0], y - sink[1], z - sink[2]) - size * (.78 + .5 * chips(x * 55 + a, y * 55 + z * 38))}); };
    const scar = (k, s, way, size) => { const {p, d} = skin(k, s, way), side = V.norm(V.cross(d, [.3, 1, .1])), up = V.cross(side, d), ring = (x, y, z) => { const v = [x - p[0], y - p[1], z - p[2]], h = V.dot(v, d), a = V.dot(v, side), b = V.dot(v, up) * .78; return Math.hypot(Math.hypot(a, b) - size * (.92 + .22 * chips(Math.atan2(a, b) * 1.6 + 9, k * 7)), h * .9 - size * .06) - size * .30; }; lumps.push({at: p, r: size * 1.3, blend: size * .35, d: ring}); cuts.push({at: p, size: size * 1.1, blend: size * .18, d(q) { const v = V.sub(q, p), h = V.dot(v, d), a = V.dot(v, side), b = V.dot(v, up) * .78; return Math.hypot(a, b, (h - size * .30) * 1.25) - size * .72; }}); };
    const stub = (k, s, way, r, long) => { const {o, d, p} = skin(k, s, way), out = V.norm(V.add(V.add(d, o.t, rr(.2, .7)), [rr(-.2, .2), rr(0, .3), 0])), pts = [[...V.add(o.p, d, o.r * .3), r * 1.25], [...V.add(p, out, long * .3), r], [...V.add(V.add(p, out, long), [rr(-.2, .2), rr(-.2, .2), 0], long * .3), r * .86]], line = Tree.curve(pts, .008, .5); stubs.push({part: null, pts, fine: line, grain: line, shape: (turn, s) => 1 + .16 * Math.cos(turn * 12.566 + s * 40) + .3 * (chips(turn * 3 + 3, s * 60 + k * 5, 3, 64) - .5)}); cuts.push(torn(line.at(-2).p, line.at(-1).t, r * 1.9)); };
    burl(0, .30, [.5, .1, 1], .050); burl(0, .62, [-.6, .3, .7], .042); burl(0, .93, [.8, 0, .6], .040); burl(0, 1.17, [-.7, .5, .8], .032); burl(1, .33, [-.2, -.8, .7], .026); burl(1, .60, [.1, .9, .6], .019); burl(2, .22, [-.7, .2, .8], .022); burl(3, .22, [-.8, 0, .7], .020); burl(4, .30, [.1, -.7, .8], .017);
    scar(0, .47, [.35, .1, 1], .030); scar(0, 1.08, [.35, -.2, 1], .024); scar(1, .20, [0, .25, 1], .021); scar(1, .74, [-.1, -.35, 1], .014); scar(2, .30, [.5, .1, .9], .013); scar(4, .19, [0, .4, 1], .013); scar(3, .34, [.4, 0, 1], .010);
    stub(0, .80, [-1, .1, .35], .015, .085); stub(1, .43, [.1, -1, .4], .011, .042); stub(2, .16, [-1, .3, .3], .010, .040); stub(4, .43, [.2, 1, .5], .009, .036); stub(1, 1.02, [0, 1, .3], .0075, .034); stub(3, .46, [-1, 0, .3], .007, .030);
    return {cuts, lumps, stubs};
  }

  // What one only sees from close by: how a twig leaves the wood, how it bends, and how it ends. It has a source of chance of its own, so that no limb and no blossom moves for it.
  function finish(thin, buds, R) {
    const rr = (a, b) => a + (b - a) * R(), size = v => Math.hypot(...v), lengths = pts => { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + size(V.sub(pts[i], pts[i - 1]))); return s; };
    const spot = (l, u) => { const s = clamp(u) * l.wood; let i = 0; while (i < l.s.length - 2 && l.s[i + 1] < s) i++; const f = clamp((s - l.s[i]) / (l.s[i + 1] - l.s[i])); return {p: V.add(l.pts[i], V.sub(l.pts[i + 1], l.pts[i]), f), r: mix(l.r[i], l.r[i + 1], f)}; };
    const turned = (d, a, k) => V.norm(V.add(d.map(x => x * Math.cos(k)), a, Math.sin(k)));
    // Most of last year's shoots have been cut back to a spur since, with all their buds. The few that were left grow from node to node in a slight bow, thinner and with shorter steps towards the tip.
    const short = (l, mine) => { let d = V.norm(V.sub(l.pts[1], l.pts[0])), p = l.pts[0]; const n = Math.max(5, mine.length * 2 + 2), pts = [p], r = [l.r[0]]; for (let i = 1; i <= n; i++) { p = V.add(p, d, rr(.007, .011)); pts.push(p); r.push(mix(.0025, .0010, i / n) * (i % 2 ? 1.2 : 1)); d = V.norm(V.add(d, [rr(-.5, .5), rr(-.2, .5), rr(-.4, .4)])); } mine.forEach((b, i) => { b.on.u = (2 * i + 3) / n; }); return {pts, r}; };
    const long = (l, mine) => { const d = V.norm(V.sub(l.pts[1], l.pts[0])), len = l.len * rr(.62, .84), aside = V.norm(V.add(V.norm(V.cross(d, [0, 0, 1])), [0, 0, 1], rr(-.5, .5))), bow = rr(.30, .55) * (R() < .5 ? -1 : 1), thick = s => mix(.0026, .0009, (s / len) ** .8) * (1 + .5 * Math.exp(-s / .004)), pts = [l.pts[0]], r = [thick(0)], nodes = []; let p = pts[0], s = 0, k = 1;
      while (s < len) { const step = rr(.019, .030) * mix(1.1, .6, s / len), way = turned(d, aside, bow * (s / len - .35) + .035 * k), q = V.add(p, way, step), t = thick(s + step); k = -k; for (const [o, w] of [[-.0032, .98], [0, 1.36], [.0024, 1]]) { pts.push(V.add(q, way, o)); r.push(t * w); } p = q; s += step; nodes.push(s); }
      for (const b of mine) b.on.u = nodes.reduce((a, x) => Math.abs(x / s - b.on.u) < Math.abs(a - b.on.u) ? x / s : a, 9); return {pts, r}; };
    let many = 0;
    for (const l of thin) {
      const mine = buds.filter(b => b.on.of === l).sort((a, b) => a.on.u - b.on.u), {root} = l, wide = (root.of ? spot(root.of, root.u).r : root.r) * (root.last ? .97 : .72); let shape = l;
      if (l.kind === 'shoot') { const kept = many++ % 3 === 2; l.kind = kept ? 'shoot' : 'spur'; shape = kept ? long(l, mine) : short(l, mine); }
      // One that runs along its limb and into it again starts where it leaves it for good, out of its middle. The rest of it, measured from the tip, stays where it is.
      else if (root.limb) {
        const n = l.pts.length - 1, axis = root.limb.fine, at = u => { const i = Math.min(n - 1, Math.floor(u * n)); return V.add(l.pts[i], V.sub(l.pts[i + 1], l.pts[i]), u * n - i); }, near = p => axis.reduce((a, o) => { const d = size(V.sub(o.p, p)); return d < a.d ? {d, o} : a; }, {d: 9});
        let cut = .7, x = near(at(cut)); while (cut > 0 && x.d > x.o.r * 1.1 + l.r[0] * .5) x = near(at(cut -= .01)); const next = Math.floor(Math.max(0, cut) * n) + 1, all = size(V.sub(l.pts[next], x.o.p)) + (n - next) / n * l.len; shape = {pts: [x.o.p, ...l.pts.slice(next)], r: [l.r[next - 1], ...l.r.slice(next)]};
        for (const y of [...mine.map(b => b.on), ...thin.map(o => o.root).filter(y => y.of === l)]) y.u = Math.max(all - (1 - y.u) * l.len, x.o.r) / all;
      }
      // Its foot follows the wood it grows from, wherever that has moved meanwhile.
      const foot = root.of ? spot(root.of, root.u).p : root.end ? root.end.fine.at(-1).p : root.limb.fine.reduce((a, o) => size(V.sub(o.p, shape.pts[0])) < size(V.sub(a.p, shape.pts[0])) ? o : a).p, away = V.sub(foot, shape.pts[0]); shape = {pts: shape.pts.map(p => V.add(p, away)), r: shape.r};
      // No twig is thicker than what it grows from.
      const {pts, r} = Tree.bend(shape.pts, shape.r.map(x => Math.min(x, wide))), s = lengths(pts), e = pts.at(-1), re = r.at(-1), t = V.norm(V.sub(e, pts.at(-2)));
      // The end: round where another twig goes on, else a bud in its scales or a dry point.
      const bud = l.kind === 'shoot' || R() < .5, tip = l.goes ? [1, [[.5, .87], [.85, .53], [1, 0]]] : bud ? [3.2 + .0016 / re, [[.10, 1.12], [.26, 1.50], [.44, 1.62], [.62, 1.36], [.78, .92], [.92, .42], [1, 0]]] : [3 + rr(.0025, .006) / re, [[.3, .88], [.6, .62], [.85, .32], [1, 0]]], lean = [rr(-.12, .12), rr(-.05, .2), rr(-.12, .12)];
      Object.assign(l, {s, wood: s.at(-1)}); for (const [f, w] of tip[1]) { pts.push(V.add(V.add(e, t, re * tip[0] * f), lean, re * tip[0] * f * f)); r.push(re * w); } Object.assign(l, {pts, r});
    }
    for (const b of buds) { const {of, u, o} = b.on, at = spot(of, u); b.p = V.add(at.p, o, at.r * .8); delete b.on; }
  }

  // The skin of the great limbs, without a seam, and the twigs as tubes.
  function mesh(tree) {
    // The grid of the skin is right for the thick wood. Where a limb is thinner than a finger, and no other limb leaves it any more, a sleeve goes on.
    const ends = tree.great.map((l, k) => { if (!l.part) return Infinity; const busy = tree.great.reduce((s, m, j) => { if (j <= k || !m.part) return s; const [p] = m.pts, o = l.fine.reduce((a, o) => Math.hypot(...V.sub(o.p, p)) < Math.hypot(...V.sub(a.p, p)) ? o : a); return Math.hypot(...V.sub(o.p, p)) < o.r * 1.5 ? Math.max(s, o.s + .06) : s; }, l.pts[0][3] * 2 + .06); return l.fine.find(o => o.s > busy && o.r < .018)?.s ?? Infinity; });
    const thick = tree.great.map((l, k) => { const keep = l.fine.map((o, i) => i).filter(i => l.fine[i].s < ends[k] + .014 && (!k || i % 2 === 0 || i === l.fine.length - 1)); return {...l, line: keep.map(i => { const o = l.fine[i]; return {...o, r: o.r * (1 - .22 * ease((o.s - ends[k] + .002) / .014))}; }), grain: keep.map(i => l.grain[i])}; });
    // The larger branches wear the same bark. Each comes out of the middle of its limb and has a collar where it breaks through the skin.
    const lumpy = Tree.lattice(303), branches = tree.thin.filter(l => l.kind === 'branch').map((l, i) => { const line = Tree.curve(l.pts.map((p, i) => [...p, l.r[i]]), .0042, 0), out = l.root.r ?? 0; for (const o of line) o.r *= 1 + .50 * Math.exp(-Math.max(0, o.s - out * .95) / (l.r[0] * 1.5)); return {fine: line, grain: line, shape: (turn, s) => 1 + .08 * Math.cos(turn * 12.566 + s * 21 + i) + .34 * (lumpy(turn * 3 + 9, s * 75 + i * 9, 3, 64) - .5) + .12 * (lumpy(turn * 6 + 9, s * 190 + i * 5, 6, 64) - .5)}; });
    const first = tree.great.length + tree.stubs.length, limbs = [...thick, ...tree.stubs.map(l => ({...l, line: l.fine}))], skin = Tree.join([Tree.flesh(limbs, {cell: .0052, blend: .75, cuts: tree.cuts, lumps: tree.lumps}), ...tree.great.flatMap((l, k) => ends[k] < 1e3 ? [Tree.sleeve({...l, line: l.fine}, k, ends[k])] : []), ...branches.map((l, i) => Tree.sleeve({...l, line: l.fine}, first + i, 0, {sides: 14, under: 1e-6}))]);
    const twigs = Tree.tubes(tree.thin.filter(l => l.kind !== 'branch').map(l => ({pts: l.pts, r: l.r, sides: 8, rings: l.pts.length - 1, thick: l.kind === 'shoot' ? [1, 1] : [0, l.kind === 'side' ? .5 : .2]})), {at: () => 0});
    return {skin, twigs, limbs: [...tree.great, ...tree.stubs, ...branches].map(l => ({texel: ['felt', 'dub', 'arp'].includes(l.part) || !l.pts ? .0003 : .00045, long: l.grain.at(-1).s + .02, thick: l.fine.reduce((a, o) => a + o.r, 0) / l.fine.length}))};
  }
  return {grow, mesh, LIMBS};
})();
