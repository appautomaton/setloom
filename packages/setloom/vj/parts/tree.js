/* SPDX-License-Identifier: AGPL-3.0-only */
// What every tree is made of, whatever its kind: limbs that wander as wood does, bark, and the mesh around them. What makes a willow a willow is in
// `salix.js`, and what makes a plum a plum is in `../plum/mume.js`. The same seed gives the same tree. Metres, and y is up.
globalThis.Tree = (() => {
  const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const V = {add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }};

  // Smooth noise that repeats after `per` cells, for whatever is baked into a tile.
  const lattice = seed => { const R = random(seed), p = Float32Array.from({length: 4096}, R); return (x, y, px = 64, py = 64) => {
    const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const at = (a, b) => p[((a % px + px) % px * 73 + (b % py + py) % py * 151 + 17) % 4096];
    return mix(mix(at(i, j), at(i + 1, j), f), mix(at(i, j + 1), at(i + 1, j + 1), f), g); }; };

  // Old willow bark: long corky ridges that part and join again, deep furrows between them, short cracks across, and the crumbling grain of cork on top. Height from 0 to 1.
  const bark = ({w = 512, h = 1024, ridges = 9, slant = [2, 3], cracks = 30} = {}) => {
    const a = lattice(3), b = lattice(8), c = lattice(21), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, bend = (a(u * 3, v * 5, 3, 5) - .5) * 1.2 + (b(u * 6, v * 14, 6, 14) - .5) * .36 + (c(u * 18, v * 40, 18, 40) - .5) * .10;
      // The furrows are where two slanting families of waves meet zero, which gives the net of long diamonds of an old trunk.
      const wave = Math.abs(Math.sin((u * ridges + v * slant[0] + bend) * Math.PI)), counter = Math.abs(Math.sin((u * ridges - v * slant[1] + bend * .8 + .3) * Math.PI)), net = Math.min(wave, counter * .85 + .25 * a(u * 9, v * 9, 9, 9));
      const fine = Math.abs(b(u * 34 + bend * 3, v * 16, 34, 16) - .5) * 2, across = Math.abs(c(u * 11 + 3, v * cracks + bend * 3, 11, cracks) - .5) * 2, broken = c(u * 5 + 9, v * 9, 5, 9);
      const grain = .5 * c(u * 64, v * 60, 64, 60) + .3 * a(u * 128, v * 150, 128, 150) + .2 * b(u * 256, v * 400, 256, 400), top = Math.min(1, net / (.42 + .3 * broken)) ** .8;
      out[y * w + x] = clamp(top * (.52 + .48 * ease(fine / .34)) * (.72 + .28 * ease(across / .13)) * .92 + (grain - .5) * .34 * (.35 + .65 * top) + .05);
    }
    return {w, h, height: out, at(u, v) { const x = Math.floor((u - Math.floor(u)) * w) % w, y = Math.floor((v - Math.floor(v)) * h) % h; return out[y * w + x]; }};
  };

  const heading = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];

  // Dry, scaly bark: plates that have cracked apart, each at a height and a tilt of its own, with smaller cracks across them and edges that lift. Height from 0 to 1.
  const scales = ({w = 768, h = 1024, across = 14, up = 9, seed = 4} = {}) => {
    const a = lattice(seed), b = lattice(seed + 9), c = lattice(seed + 20), R = random(seed), out = new Float32Array(w * h);
    // The two nearest seeds of a field of scattered ones: how far the border between them is, and which one is nearest.
    const field = (nx, ny) => { const sx = Float32Array.from({length: nx * ny}, () => .5 + (R() - .5) * .86), sy = Float32Array.from({length: nx * ny}, () => .5 + (R() - .5) * .86), high = Float32Array.from({length: nx * ny}, R), way = Float32Array.from({length: nx * ny}, () => R() * 6.283);
      return (x, y) => { const i = Math.floor(x), j = Math.floor(y); let d1 = 9, d2 = 9, k1 = 0, vx = 0, vy = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const k = ((j + q) % ny + ny) % ny * nx + ((i + p) % nx + nx) % nx, dx = i + p + sx[k] - x, dy = j + q + sy[k] - y, d = Math.sqrt(dx * dx + dy * dy); if (d < d1) { d2 = d1; d1 = d; k1 = k; vx = -dx; vy = -dy; } else if (d < d2) d2 = d; } return [d2 - d1, high[k1], vx * Math.cos(way[k1]) + vy * Math.sin(way[k1]), d1]; }; };
    const large = field(across, up), small = field(across * 2, up * 6);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, wx = (a(u * 7, v * 9, 7, 9) - .5) * 1.5 + (b(u * 30, v * 40, 30, 40) - .5) * .28, wy = (b(u * 6, v * 7, 6, 7) - .5) * 1.3 + (c(u * 28, v * 36, 28, 36) - .5) * .28;
      const [gap, high, tilt] = large(u * across + wx, v * up + wy), [gap2, high2, tilt2] = small(u * across * 2 + wx * 1.6, v * up * 6 + wy * 3), here = ease((c(u * 9 + 5, v * 12 + 2, 9, 12) - .38) / .2), shut = .30 * ease((a(u * 9 + 3, v * 11 + 2, 9, 11) - .56) / .22), wide = .03 + .24 * b(u * 5 + 3, v * 6 + 2, 5, 6) ** 1.6;
      const plate = ease((gap + shut) / wide), chip = mix(1, ease(gap2 / .13), here), lift = .10 * Math.exp(-(((gap - wide * 1.1) / .10) ** 2)), grain = .45 * c(u * 90, v * 60, 90, 60) + .35 * a(u * 190, v * 150, 190, 150) + .2 * b(u * 380, v * 380, 380, 380);
      const flake = Math.abs(a(u * 46, v * 34, 46, 34) - .5) * 2, rough = b(u * 64, v * 44, 64, 44);
      out[y * w + x] = clamp(plate * (.27 + .27 * high + .20 * tilt + lift + chip * (.10 + .10 * high2 + .06 * tilt2) + .13 * ease(flake / .35) + .12 * (rough - .5)) + (grain - .5) * (.12 + .30 * plate) + .04);
    }
    return {w, h, height: out, at(u, v) { const x = Math.floor((u - Math.floor(u)) * w) % w, y = Math.floor((v - Math.floor(v)) * h) % h; return out[y * w + x]; }};
  };

  // Limbs from one source of chance. `limb` grows one and keeps it, `along` says where a part of it is, which way it goes there, and how thick it is.
  const wood = R => {
    const limbs = [], rr = (a, b) => a + (b - a) * R();
    // One limb. Its elevation goes from `from` over `mid` to `to`, and its direction wanders as old wood does, in kinks and not in waves.
    const limb = ({p, az, from, mid = from, to, len, r0, r1, order, step, kink, bend = 0, collar = .35}) => {
      const n = Math.max(3, Math.round(len / step)), pts = [], r = [], az_ = [], el_ = []; let q = p, turn = 0, tilt = 0;
      for (let i = 0; i <= n; i++) {
        const u = i / n, el = u < .5 ? mix(from, mid, ease(u * 2)) : mix(mid, to, ease(u * 2 - 1));
        pts.push(q); az_.push(az + turn); el_.push(el + tilt); r.push(mix(r0, r1, u ** .8) * (1 + collar * Math.exp(-u * len / (r0 * 1.6))) * (1 + (R() - .5) * .09));
        if (R() < .55) { turn += (R() - .5) * kink; tilt = tilt * .6 + (R() - .5) * kink * .7; }
        q = V.add(q, heading(az + turn, el + tilt), len / n);
      }
      const l = {pts, r, az: az_, el: el_, len, order, bend0: bend, bend1: Math.min(1, bend + len * (order ? .1 : .06))}; limbs.push(l); return l;
    };
    const along = (l, u) => { const x = clamp(u) * (l.pts.length - 1), i = Math.min(l.pts.length - 2, Math.floor(x)), f = x - i; return {p: V.add(l.pts[i], V.sub(l.pts[i + 1], l.pts[i]), f), az: mix(l.az[i], l.az[i + 1], f), el: mix(l.el[i], l.el[i + 1], f), r: mix(l.r[i], l.r[i + 1], f), bend: mix(l.bend0, l.bend1, u)}; };
    return {R, rr, limbs, limb, along};
  };

  // One mesh of tubes around `list`. Each has its points and radii, how many sides and rings it gets, how deep the bark is on it, and how often the bark goes round. `part` says how
  // thick the wood is at a point, from 0 to 1. The first ones may flare out into roots.
  function tubes(list, tile) {
    const pos = [], nor = [], uv = [], part = [], index = [], R = random(5);
    const knots = lattice(31), tube = (pts, r, {sides, rings, relief = 0, repeat = 1, flare = 0, thick = [1, 1]}) => {
      let n = [1, 0, 0]; const first = pos.length / 3, L = pts.length - 1, start = R() * 7, S = [], foot = Array.from({length: 7}, (_, i) => [i / 7 * 6.283 + R() * .6, .5 + R() * .9, 2.2 + R() * 3]), P = [], N = []; let s = 0, was = pts[0];
      for (let i = 0; i <= rings; i++) {
        const x = i / rings * L, k = Math.min(L - 1, Math.floor(x)), f = x - k, a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(L, k + 2)];
        const c_ = [0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f ** 3)), t = V.norm([0, 1, 2].map(j => (c[j] - a[j]) * (1 - f) + (d[j] - b[j]) * f)), rad = mix(r[k], r[k + 1], f);
        n = V.norm(V.sub(n, t.map(v => v * V.dot(n, t)))); const m = V.cross(t, n); s += Math.hypot(...V.sub(c_, was)); was = c_;
        for (let j = 0; j <= sides; j++) {
          const th = j / sides * 6.28318, dir = V.add(n.map(v => v * Math.cos(th)), m, Math.sin(th)); let q = rad;
          if (flare) { const h = i / rings * 2.75 - .35; let root = 0; for (const [at, w, k] of foot) root += w * Math.exp(-((Math.atan2(Math.sin(th - at), Math.cos(th - at)) * k) ** 2)); q *= 1 + root * .55 * Math.exp(-Math.max(0, h + .05) / .42) + .10 * Math.sin(th * 2 + h * 1.6 + 1) + .07 * Math.sin(th * 3 - h * 1.3) + .05 * Math.sin(th * 5 - h * 2.1); }
          if (relief) q *= 1 + .16 * (knots(j / sides * 7, s * 2.1 + start * 9, 7, 64) - .5) + .10 * (knots(j / sides * 15, s * 4.7 + start * 5, 15, 64) - .5);
          S.push(V.add(c_, dir, q)); if (relief) q += relief * (tile.at(j / sides * repeat, s / 1.5 + start) - .6); P.push(V.add(c_, dir, q)); uv.push(j / sides * repeat, s / 1.5 + start); part.push(mix(...thick, i / rings)); N.push(dir);
        }
      }
      const w = sides + 1; for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = first + i * w + j; index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
      P.forEach((p, k) => { const i = Math.floor(k / w), j = k % w; let normal = N[k]; if (relief || flare) { const l = S[i * w + (j ? j - 1 : sides - 1)], r_ = S[i * w + (j < sides ? j + 1 : 1)], d = S[Math.max(0, i - 1) * w + j], u = S[Math.min(rings, i + 1) * w + j]; normal = V.norm(V.cross(V.sub(r_, l), V.sub(u, d))); if (V.dot(normal, N[k]) < 0) normal = normal.map(v => -v); } pos.push(...p); nor.push(...normal); });
    };
    for (const l of list) tube(l.pts, l.r, l);
    return {pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), part: new Float32Array(part), index: new Uint32Array(index)};
  }

  // A curve through points [x, y, z, radius], cut into pieces of about `step`, with the length so far and a frame that does not spin. `round` is 1 for a smooth bend and 0 for a corner.
  // `soft` then rounds what corner is left over that many radii, and at most `most` metres, so that the angle stays and the edge goes.
  const curve = (points, step = .02, round = 1, soft = 0, most = 1) => {
    const out = []; let s = 0, n = [0, 0, 1];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]], many = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / step)), last = i === points.length - 2;
      for (let j = 0; j < many + (last ? 1 : 0); j++) { const f = j / many, q = [0, 1, 2, 3].map(k => { const m = (c[k] - a[k]) * .5 * round, o = (d[k] - b[k]) * .5 * round, l = c[k] - b[k]; return round === 1 || k === 3 ? b[k] + m * f + (3 * l - 2 * m - o) * f * f + (m + o - 2 * l) * f ** 3 : b[k] + l * f + (m - l * round) * f * (1 - f) ** 2 - (o - l * round) * f * f * (1 - f); }); out.push({p: q.slice(0, 3), r: q[3]}); }
    }
    if (soft) { const at = [0]; for (let i = 1; i < out.length; i++) at.push(at[i - 1] + Math.hypot(...V.sub(out[i].p, out[i - 1].p))); const smooth = out.map((o, i) => { const wide = Math.min(soft * o.r, most, at[i] / 2.5, (at.at(-1) - at[i]) / 2.5); if (wide < step * .2) return o.p; let sum = [0, 0, 0], w = 0; for (const way of [-1, 1]) for (let j = way < 0 ? i : i + 1; j >= 0 && j < out.length && Math.abs(at[j] - at[i]) < wide * 2.5; j += way) { const k = Math.exp(-(((at[j] - at[i]) / wide) ** 2) / 2); sum = V.add(sum, out[j].p, k); w += k; } return sum.map(v => v / w); }); out.forEach((o, i) => { o.p = smooth[i]; }); }
    out.forEach((o, i) => { const a = out[Math.max(0, i - 1)].p, b = out[Math.min(out.length - 1, i + 1)].p, t = V.norm(V.sub(b, a)); if (i) s += Math.hypot(...V.sub(o.p, out[i - 1].p)); n = V.norm(V.sub(n, t.map(v => v * V.dot(n, t)))); Object.assign(o, {s, t, n, b: V.cross(t, n)}); }); return out;
  };

  // Wood that breaks its direction from node to node: every corner of the line becomes a short bend, as long to each side as `soft` times its thickness, of `many` points.
  const bend = (pts, r, soft = 1.4, many = 4) => {
    const P = [pts[0]], Q = [r[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const b = pts[i], u = V.sub(pts[i - 1], b), v = V.sub(pts[i + 1], b), lu = Math.hypot(...u), lv = Math.hypot(...v), angle = Math.acos(clamp(-V.dot(u, v) / (lu * lv), -1, 1));
      if (angle < .06) { P.push(b); Q.push(r[i]); continue; }
      const d = Math.min(soft * r[i], .48 * lu, .48 * lv), a = V.add(b, u, d / lu), c = V.add(b, v, d / lv);
      for (let k = 0; k < many; k++) { const f = k / (many - 1), x = 2 * f - 1; P.push([0, 1, 2].map(j => (1 - f) ** 2 * a[j] + 2 * f * (1 - f) * b[j] + f * f * c[j])); Q.push(x < 0 ? mix(r[i], r[i - 1], -x * d / lu) : mix(r[i], r[i + 1], x * d / lv)); }
    }
    P.push(pts.at(-1)); Q.push(r.at(-1)); return {pts: P, r: Q};
  };

  // The place of a point beside one piece of a line: how far from it, how thick it is there, how far along, and at which part of a turn around it. The length goes on for `beyond` metres
  // past the ends, for a limb whose round end is seen.
  const where = (line, i, p, beyond = 0) => { const a = line[i], b = line[i + 1], d = V.sub(b.p, a.p), v = V.sub(p, a.p), far = V.dot(v, d) / V.dot(d, d), f = clamp(far), over = i && i < line.length - 2 ? 0 : clamp((far - f) * (b.s - a.s), -beyond, beyond), w = V.sub(v, d.map(x => x * f)); return {d: Math.hypot(...w), r: mix(a.r, b.r, f), s: mix(a.s, b.s, f) + over, turn: Math.atan2(V.dot(w, a.b), V.dot(w, a.n)) / 6.2831853}; };

  // The thin end of a limb whose thick part is made by `flesh`, which would need too fine a grid there. It takes over at `from` metres, inside the skin of the other, with the same shape,
  // and closes round at the end. Its parts are those of `flesh`, and `join` puts them together.
  function sleeve(l, k, from, {sides = 22, under = .012} = {}) {
    const all = l.line, grain = l.grain ?? all, line = all.map((o, at) => ({...o, at})).filter(o => o.s >= from - under), end = line.at(-1), rings = line.map(o => ({...o, r: o.r * mix(.84, 1, ease((o.s - from + under) / (under * 1.6)))})), P = [], N = [], A = [], M = [], F = [], index = [], w = sides + 1;
    for (const f of [.3, .55, .76, .91, 1]) rings.push({...end, p: V.add(end.p, end.t, end.r * f), s: end.s + end.r * f, r: end.r * Math.sqrt(1 - f * f)});
    const S = rings.map(o => Array.from({length: w}, (_, j) => { const a = j / sides * 6.2831853; return V.add(o.p, V.add(o.n.map(x => x * Math.cos(a)), o.b, Math.sin(a)), o.r * (l.shape?.(j / sides - (j > sides / 2 ? 1 : 0), o.s) ?? 1)); }));
    rings.forEach((o, i) => { for (let j = 0; j < w; j++) { const p = S[i][j], up = V.sub(S[Math.min(rings.length - 1, i + 1)][j], S[Math.max(0, i - 1)][j]), round = V.sub(S[i][j < sides ? j + 1 : 1], S[i][j ? j - 1 : sides - 1]), out = V.sub(p, o.p); let n = o.r > 1e-6 ? V.norm(V.cross(round, up)) : o.t; if (V.dot(n, out) < 0) n = n.map(x => -x); const q = where(grain, Math.min(o.at, grain.length - 2), p), turn = o.r > 1e-4 ? q.turn + Math.round(j / sides - q.turn) : j / sides; P.push(...p); N.push(...n); A.push(turn, q.s + Math.max(0, o.s - end.s), k); M.push(1, 1, o.r); F.push(i * w + j % sides); } });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) { const a = i * w + j; index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    return {pos: new Float32Array(P), nor: new Float32Array(N), a: new Float32Array(A), b: new Float32Array(A), look: new Float32Array(M), bare: new Float32Array(F.length), from: new Uint32Array(F), index: new Uint32Array(index), many: rings.length * w};
  }
  const join = meshes => { const out = {many: 0}; for (const k of Object.keys(meshes[0])) if (ArrayBuffer.isView(meshes[0][k])) { const all = new meshes[0][k].constructor(meshes.reduce((s, m) => s + m[k].length, 0)); let at = 0, first = 0; for (const m of meshes) { all.set(k === 'index' || k === 'from' ? m[k].map(i => i + first) : m[k], at); at += m[k].length; first += k === 'from' ? m.many : m.pos.length / 3; } out[k] = all; } for (const m of meshes) out.many += m.many; return out; };

  // One skin around several limbs, with no seam where they meet. The limbs are a field of distances in cells of the size `cell`, a limb flows into the next one over `blend` times its
  // radius, and the surface is where the field is zero. Only blocks of cells near the wood are worked out.
  // A limb is {line: curve(...), grain, shape(turn, metres)}: the shape makes it thinner or thicker than round, and the bark follows `grain`, a calmer line with as many points, because on
  // the outside of a sharp bend it would be stretched. A lump is {at, r, blend} and a cut {at, size, d(p)}, a distance to what is taken away.
  // Every point knows its place, [turn, metres], on its two nearest limbs, how much it belongs to the first, how open it is, how thick the wood is there, and whether a cut has laid it bare.
  function flesh(limbs, {cell = .007, blend = .8, lumps = [], cuts = []} = {}) {
    const B = 4, unit = cell / .0052, FAR = Math.fround(.1 * unit), DEEP = -.05 * unit, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], wide = o => o.r * 1.5 + cell * 5; for (const l of limbs) for (const o of l.line) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], o.p[k] - wide(o) - cell * B); hi[k] = Math.max(hi[k], o.p[k] + wide(o) + cell * B); }
    const m = lo.map((v, k) => Math.ceil((hi[k] - v) / cell / B) + 1), n = m.map(v => v * B), X = 1, Y = n[0], Z = n[0] * n[1], field = new Float32Array(Z * n[2]).fill(FAR), near = new Map(), diag = cell * B * .87;
    const block = (i, j, k) => (k * m[1] + j) * m[0] + i, span = (p, r, k) => [Math.max(0, Math.floor((p - r - lo[k]) / cell / B)), Math.min(m[k] - 1, Math.floor((p + r - lo[k]) / cell / B))];
    const gap = (a, b, x, y, z) => { const A = a.p, C = b.p, dx = C[0] - A[0], dy = C[1] - A[1], dz = C[2] - A[2], px = x - A[0], py = y - A[1], pz = z - A[2], f = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz))), vx = px - dx * f, vy = py - dy * f, vz = pz - dz * f; at_ = f; away_ = Math.sqrt(vx * vx + vy * vy + vz * vz); return away_ - (a.r + (b.r - a.r) * f); }; let at_ = 0, away_ = 0;
    limbs.forEach((l, k) => {
      const mine = new Map(), soft = blend * l.line[0].r; for (let i = 0; i < l.line.length - 1; i++) { const a = l.line[i], b = l.line[i + 1], R = Math.max(wide(a), wide(b)), box = [0, 1, 2].map(q => [span(Math.min(a.p[q], b.p[q]), R, q)[0], span(Math.max(a.p[q], b.p[q]), R, q)[1]]); for (let z = box[2][0]; z <= box[2][1]; z++) for (let y = box[1][0]; y <= box[1][1]; y++) for (let x = box[0][0]; x <= box[0][1]; x++) { const id = block(x, y, z), g = gap(a, b, lo[0] + (x + .5) * B * cell, lo[1] + (y + .5) * B * cell, lo[2] + (z + .5) * B * cell); if (g > a.r * .5 + cell * 5 + diag) continue; let e = mine.get(id); if (!e) mine.set(id, e = {x, y, z, list: [], least: 9}); e.list.push(i, g); if (g < e.least) { e.least = g; e.r = a.r; } } }
      for (const e of mine.values()) { const list = []; for (let q = 0; q < e.list.length; q += 2) if (e.list[q + 1] <= e.least + diag * 2) list.push(e.list[q]); e.list = list; }
      for (const [id, e] of mine) { let all = near.get(id); if (!all) near.set(id, all = {...e, limbs: []}); all.limbs.push([k, e.list]); const inner = e.least < -e.r * .55 - diag, list = e.list;
        for (let z = e.z * B; z < e.z * B + B; z++) for (let y = e.y * B; y < e.y * B + B; y++) for (let x = e.x * B; x < e.x * B + B; x++) { const at = z * Z + y * Y + x; if (inner) { field[at] = Math.min(field[at], DEEP); continue; }
          const wx = lo[0] + x * cell, wy = lo[1] + y * cell, wz = lo[2] + z * cell; let b = 9, i = 0, f = 0; for (let q = 0; q < list.length; q++) { const g = gap(l.line[list[q]], l.line[list[q] + 1], wx, wy, wz); if (g < b) { b = g; i = list[q]; f = at_; } }
          if (l.shape) { const o = l.line[i], p = l.line[i + 1], r = o.r + (p.r - o.r) * f; if (b > -r * .6 && b < r * .5) { const vx = wx - o.p[0], vy = wy - o.p[1], vz = wz - o.p[2]; b += r * (1 - l.shape(Math.atan2(vx * o.b[0] + vy * o.b[1] + vz * o.b[2], vx * o.n[0] + vy * o.n[1] + vz * o.n[2]) / 6.2831853, o.s + (p.s - o.s) * f)); } }
          const a = field[at], h = Math.max(soft - Math.abs(a - b), 0) / soft; field[at] = Math.min(a, b) - h * h * soft * .25; } } });
    const around = (at, R, f) => { const box = at.map((p, k) => [Math.max(0, Math.floor((p - R - lo[k]) / cell)), Math.min(n[k] - 1, Math.ceil((p + R - lo[k]) / cell))]); for (let z = box[2][0]; z <= box[2][1]; z++) for (let y = box[1][0]; y <= box[1][1]; y++) for (let x = box[0][0]; x <= box[0][1]; x++) { if (!near.has(block(x / B | 0, y / B | 0, z / B | 0))) continue; const q = z * Z + y * Y + x; field[q] = f(field[q], lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell); } };
    for (const c of lumps) around(c.at, c.r * 1.6 + cell * 3, (a, x, y, z) => { const b = c.d ? c.d(x, y, z) : Math.hypot(x - c.at[0], y - c.at[1], z - c.at[2]) - c.r, k = c.blend, h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; });
    for (const c of cuts) around(c.at, c.size, (a, x, y, z) => { const b = -c.d([x, y, z]), k = c.blend ?? .012, h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; });
    const read = (x, y, z) => { x = (x - lo[0]) / cell; y = (y - lo[1]) / cell; z = (z - lo[2]) / cell; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); if (i < 0 || j < 0 || k < 0 || i > n[0] - 2 || j > n[1] - 2 || k > n[2] - 2) return FAR; const f = x - i, g = y - j, h = z - k, a = k * Z + j * Y + i; return mix(mix(mix(field[a], field[a + X], f), mix(field[a + Y], field[a + Y + X], f), g), mix(mix(field[a + Z], field[a + Z + X], f), mix(field[a + Z + Y], field[a + Z + Y + X], f), g), h); };

    // A point in every cell that the surface goes through, in the middle of where it cuts the edges.
    const id = new Map(), skin = [], corners = [0, X, Y, X + Y, Z, X + Z, Y + Z, X + Y + Z], edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].map(([a, b]) => [corners[a], corners[b], a & 1, a >> 1 & 1, a >> 2, (b & 1) - (a & 1), (b >> 1 & 1) - (a >> 1 & 1), (b >> 2) - (a >> 2)]);
    for (const e of near.values()) for (let z = e.z * B; z < Math.min(n[2] - 1, e.z * B + B); z++) for (let y = e.y * B; y < Math.min(n[1] - 1, e.y * B + B); y++) for (let x = e.x * B; x < Math.min(n[0] - 1, e.x * B + B); x++) {
      const at = z * Z + y * Y + x; let inside = 0; for (let c = 0; c < 8; c++) if (field[at + corners[c]] < 0) inside++; if (!inside || inside === 8) continue;
      let sx = 0, sy = 0, sz = 0, many = 0; for (const [a, b, px, py, pz, qx, qy, qz] of edges) { const u = field[at + a], v = field[at + b]; if (u < 0 === v < 0) continue; const f = u / (u - v); sx += px + qx * f; sy += py + qy * f; sz += pz + qz * f; many++; }
      id.set(at, skin.length); skin.push({cell: at, e, p: [lo[0] + (x + sx / many) * cell, lo[1] + (y + sy / many) * cell, lo[2] + (z + sz / many) * cell]}); }
    for (const v of skin) {
      const {p} = v, d = cell * .9, normal = V.norm([read(p[0] + d, p[1], p[2]) - read(p[0] - d, p[1], p[2]), read(p[0], p[1] + d, p[2]) - read(p[0], p[1] - d, p[2]), read(p[0], p[1], p[2] + d) - read(p[0], p[1], p[2] - d)]);
      // How open the place is: the field a little way out is smaller than that way where something else is near.
      let open = 1; for (const [d, w] of [[.012 * unit, 9 / unit], [.028 * unit, 6 / unit], [.055 * unit, 3.2 / unit]]) open -= Math.max(0, d - read(p[0] + normal[0] * d, p[1] + normal[1] * d, p[2] + normal[2] * d)) * w;
      const places = v.e.limbs.map(([k, list]) => { const l = limbs[k]; let best = 9, i = 0; for (const q of list) { const g = gap(l.line[q], l.line[q + 1], p[0], p[1], p[2]); if (g < best) { best = g; i = q; } } const line = l.grain ?? l.line; let at = i; if (l.grain) { const far = j => { gap(line[j], line[j + 1], p[0], p[1], p[2]); return away_; }; let least = far(i); for (let way = -1; way < 2; way += 2) for (let j = i + way, miss = 0; j >= 0 && j < line.length - 1 && miss < 6; j += way) { const d = far(j); if (d < least) { least = d; at = j; miss = 0; } else miss++; } } const q = where(line, at, p, l.beyond); return {k, v: best, r: q.r, s: q.s, turn: q.turn, at}; }).sort((a, b) => a.v - b.v);
      let bare = 0; for (const c of cuts) if (Math.hypot(...V.sub(p, c.at)) < c.size) bare = Math.max(bare, 1 - ease((c.d(p) - cell * .15) / (cell * .6)));
      Object.assign(v, {normal, bare, open: clamp(open, .12, 1), a: places[0], b: places[1] ?? places[0], places}); }

    // Quads that show the same two limbs share their corners. Where they show others, or where the bark closes around a limb, a corner is kept twice.
    const share = (a, b) => a.k === b.k ? 1 : clamp(.5 + (b.v - a.v) / (.9 * Math.min(a.r, b.r)) * .5), out = {pos: [], nor: [], a: [], b: [], look: [], bare: [], from: []}, index = [], known = new Map();
    // The place of a corner beside the one that leads. Where the bark folds in a crease it goes on straight from there and does not jump.
    const beside = (v, k, lead, first) => { let q = v.places.find(q => q.k === k); if (!q || Math.abs(q.s - first.s) > cell * 4) { fold_ = 1; const l = limbs[k]; q = where(l.grain ?? l.line, first.at, v.p, l.beyond); q.s = first.s + clamp(V.dot(V.sub(v.p, lead.p), (l.grain ?? l.line)[first.at].t), -cell * 2, cell * 2); } else fold_ = 0; const wrap = Math.round(q.turn - first.turn); return [q.turn - wrap, q.s, q, wrap + 1]; }; let fold_ = 0;
    const quad = ids => { const vs = ids.map(i => skin[i]), lead = vs.reduce((x, v) => share(v.a, v.b) < share(x.a, x.b) ? v : x), swap = lead.a.k > lead.b.k, fa = swap ? lead.b : lead.a, fb = swap ? lead.a : lead.b, A = fa.k, C = fb.k;
      const at = vs.map((v, i) => { const [ta, sa, qa, wa] = beside(v, A, lead, fa), folded = fold_, [tb, sb, qb, wb] = A === C ? [ta, sa, qa, wa] : beside(v, C, lead, fb), key = folded || fold_ ? -1 : (((ids[i] * 64 + A) * 64 + C) * 4 + wa) * 4 + wb; let k = known.get(key); if (k !== undefined && key >= 0) return k; k = out.from.length; known.set(key, k);
        const va = v.places.find(q => q.k === A)?.v ?? FAR, vb = v.places.find(q => q.k === C)?.v ?? FAR; out.pos.push(...v.p); out.nor.push(...v.normal); out.a.push(ta, sa, A); out.b.push(tb, sb, C); out.look.push(A === C ? 1 : share({k: 0, v: va, r: qa.r}, {k: 1, v: vb, r: qb.r}), v.open, v.a.r); out.bare.push(v.bare); out.from.push(ids[i]); return k; }); index.push(at[0], at[1], at[2], at[0], at[2], at[3]); };
    for (const v of skin) { const at = v.cell, inside = field[at] < 0; for (const [e, u, w] of [[X, Y, Z], [Y, Z, X], [Z, X, Y]]) { if (inside === field[at + e] < 0) continue; const q = [id.get(at), id.get(at - u), id.get(at - u - w), id.get(at - w)]; if (q.some(i => i === undefined)) continue; quad(inside ? q : q.reverse()); } }
    return {...Object.fromEntries(Object.entries(out).map(([k, v]) => [k, k === 'from' ? new Uint32Array(v) : new Float32Array(v)])), index: new Uint32Array(index), many: skin.length, read};
  }

  return {random, lattice, bark, scales, wood, tubes, curve, bend, flesh, sleeve, join, V, clamp, mix, ease, heading};
})();
