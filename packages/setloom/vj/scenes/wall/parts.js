/* SPDX-License-Identifier: AGPL-3.0-only */
// What many machines have in common: the case, knobs, keys, screws, scales and small holes. `m` is the machine that is being built.
globalThis.Parts = (() => {
  const {rect, circle, round} = Mesh, {mix, clamp} = Music, {sin, cos, PI, hypot, asin, max, min, sqrt} = Math, deg = 180 / PI, range = (n, f) => Array.from({length: n}, (_, i) => f(i));
  const METAL = ['steel', 'turned', 'chrome', 'brass', 'gold', 'brushed'], unit = v => { const l = hypot(...v); return v.map(x => x / l); }, dark = mat => Look.ink(mat) !== '#1b1b1c';
  const front = m => rect(m.w - .07, m.h - .07, .15, 0, 0, 9), dome = (r, h, z, n = 12) => { const R = (r * r + h * h) / (2 * h), top = asin(r / R); return range(n + 1, i => { const a = top * (1 - i / n); return [R * sin(a), z + h - R * (1 - cos(a)), sin(a), cos(a)]; }); };
  // The outline of a full ball, and of a ring with a round section, for lathe.
  const ball = (r, n = 30) => range(n + 1, i => { const a = PI * (1 - i / n); return [max(r * sin(a), 1e-4), r * cos(a), sin(a), cos(a)]; }), torus = (R, r, n = 18) => range(n + 1, i => { const a = 2 * PI * i / n; return [R + r * cos(a), r * sin(a), cos(a), sin(a)]; });
  const body = (m, z = 1, o = {}) => m.s.solid({shape: front(m), z: [-1, z], bevel: .07, lip: .035, mat: m.body, ...o});
  // A hollow in the case with something at its bottom.
  const well = (m, shape, z, mat = 'pit') => m.s.flat({shape, z, mat});
  const screw = (m, x, y, z, r = .07) => { m.s.lathe({path: [[r, z - .02], [r, z + .03], [0, z + .03]], r: .012, seg: r > .12 ? 64 : 24, at: [x, y, 0], mat: 'turned'}); m.s.flat({shape: circle(r * .5, 6, x, y), z: z + .032, mat: 'pit'}); };
  const screws = (m, z, d = .28, r = .06) => { for (const a of [-1, 1]) for (const b of [-1, 1]) screw(m, a * (m.w / 2 - d), b * (m.h / 2 - d), z, r); };
  const ticks = (m, x, y, r0, r1, n, {from = -135, to = 135, width = .016, long = 0, color} = {}) => range(n, k => { const a = mix(from, to, k / (n - 1 || 1)) / deg, r = long && k % long === 0 ? r1 + .05 : r1; m.line(x + r0 * sin(a), y + r0 * cos(a), x + r * sin(a), y + r * cos(a), {width: long && k % long === 0 ? width * 1.6 : width, ...(color ? {color} : {})}); });

  // A knob on a dark foot: a flange, a fluted grip and a cap set into it. f(t) turns it, in degrees from straight up. cap gives the cap another material.
  const knob = (m, {x = 0, y = 0, r = .3, z = 1, h = r * .95, mat = 'bone', f, cap, mark, grip = r > .45 ? 36 : 22, foot = 'black'}) => {
    if (foot) m.s.lathe({path: [[r * 1.17, z - .03], [r * 1.17, z + .035], [r * 1.10, z + .055], [r * .8, z + .055]], r: .012, seg: 72, at: [x, y, 0], mat: foot});
    m.move([x, y, z + .05], t => ({rz: -f(t)}), g => {
      const e = min(.05, r * .13), seam = r * .74, d = min(.02, r * .045), line = round([[r, 0], [r, h * .12, r * .03], [r * .95, h * .17, r * .02], [r * .90, h, e], [seam + d, h, d * .4], [seam + d * .5, h - d * .6], [seam - d * .5, h - d * .6], [seam - d, h, d * .4], ...(cap ? [] : [[0, h]])], 0, {open: true, n: r > .45 ? 3 : 1});
      g.lathe({side: line, seg: grip * 4, ripple: (a, q, k) => q > r * .88 && k > h * .16 && k < h * .86 ? 1 + .016 * cos(a * grip) : 1, mat});
      if (cap) g.lathe({path: [[seam - d, h - d], [seam - d, h + d * .6], [0, h + d * .6]], r: d * .5, seg: 72, mat: cap});
      g.box({w: max(.026, r * .085), h: r * .52, y: r * .60, r: .012, z: [h - .03, h + .014], bevel: .005, n: 2, mat: mark ?? (dark(cap ?? mat) && !METAL.includes(cap ?? mat) ? 'white' : 'pit')});
    });
  };

  // A ring of round section, half sunk into what it lies on.
  const rim = (m, R, r, z, {mat = 'chrome', x = 0, y = 0, seg = 96} = {}) => m.s.lathe({side: range(15, i => { const a = PI * (-.12 + 1.24 * i / 14); return [R + r * cos(a), z + r * sin(a), cos(a), sin(a)]; }), seg, at: [x, y, 0], mat});
  // An outline of n round lobes, joined by hollows. R is where the lobes sit, r how large they are, f how round the hollows.
  const rosette = (n, R, r, f) => {
    const h = PI / n, D = R * cos(h) + sqrt((r + f) ** 2 - (R * sin(h)) ** 2), X = D * cos(h), Y = D * sin(h), {atan2} = Math, end = atan2(Y, X - R), b0 = atan2(-Y, R - X), way = atan2(R * sin(2 * h) - Y, R * cos(2 * h) - X) - b0, turn = way - 2 * PI * Math.round(way / (2 * PI));
    const lobe = [...range(15, i => { const t = mix(-end, end, i / 14); return [R + r * cos(t), r * sin(t), cos(t), sin(t)]; }), ...range(8, i => { const t = b0 + turn * (i + 1) / 9; return [X + f * cos(t), Y + f * sin(t), -cos(t), -sin(t)]; })];
    return range(n, k => lobe.map(([x, y, u, v]) => { const c = cos(2 * h * k), q = sin(2 * h * k); return [x * c - y * q, x * q + y * c, u * c - v * q, u * q + v * c]; })).flat();
  };

  // A small lamp in a rim: a dark lens while it is off, and a glow on the panel around it while it is on. f(t) says how bright. The first two are for lamps that sit on a moving part.
  const lens = (g, r, z, mat) => g.lathe({side: dome(r * .97, r * .52, z, 5), seg: r > .12 ? 56 : 28, mat}), shining = (g, r, z, mat) => { lens(g, r, z, mat); g.flat({shape: circle(r * 4.6, 24), z: z + .004, mat}); };
  const led = (m, x, y, z, r, f, {mat = 'red', off = 'jewel', rim = 'black'} = {}) => {
    m.s.lathe({path: [[r * 1.42, z - .02], [r * 1.42, z + r * .16], [r * 1.24, z + r * .34], [r * 1.02, z + r * .34], [r * .98, z - .01]], r: r * .08, seg: r > .12 ? 80 : 32, at: [x, y, 0], mat: rim}); lens({lathe: o => m.s.lathe({...o, at: [x, y, 0]})}, r, z + r * .1, off);
    m.glow(t => ({glow: clamp(f(t)), data: [r, r / .08]}), g => shining(g, r, z + r * .1, mat), [x, y, 0]);
  };

  // Round holes in a plate, drawn with the shadow inside them and the light on their lower edge.
  const holes = (m, list, r) => { for (const [x, y] of list) m.dot(x + r * .22, y - r * .26, r * 1.02, {color: dark(m.body) ? 'rgba(255,255,255,.20)' : 'rgba(255,255,255,.75)'}); for (const [x, y] of list) { m.dot(x, y, r, {color: '#0d0d0e'}); m.dot(x + r * .2, y - r * .22, r * .62, {color: '#232325'}); } };
  const honeycomb = (R, step, shape = 'round') => { const out = []; for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) { const x = (i + (j % 2 ? .5 : 0)) * step, y = j * step * .866; if (shape === 'round' ? hypot(x, y) <= R : max(Math.abs(x), Math.abs(y)) <= R) out.push([x, y]); } return out; };

  // White and black keys from `low` to `high`, let into a case whose hollow ends at y = back. press(p, t) says how far a key is down.
  const black = p => [1, 3, 6, 8, 10].includes(p % 12);
  const keys = (m, {low, high, width, back, long, top, press, x0 = 0}) => {
    const whites = range(high - low + 1, i => low + i).filter(p => !black(p)), u = width / whites.length, sharp = long * .632, half = u * .3;
    const x = p => black(p) ? (x(p - 1) + x(p + 1)) / 2 + ({1: -.09, 3: .09, 6: -.11, 10: .11}[p % 12] ?? 0) * u : x0 - width / 2 + u * (whites.indexOf(p) + .5);
    for (const p of range(high - low + 1, i => low + i)) {
      if (black(p)) m.move([x(p), back - .02, top - .05], t => ({rx: 5.4 * press(p, t)}), g => g.solid({shape: rect(2 * half, sharp, .05, 0, -sharp / 2), z: [-.3, .36], draft: .034, bevel: .042, n: 7, crown: [.44, .05], mat: 'ebony', warp: ([a, b, c], n) => b < -sharp * .7 ? [[a, b + (c + .3) * .3, c], unit([n[0], n[1], n[2] - .3 * n[1]])] : [[a, b, c], n]}));
      else {
        // A white key is cut out where its black neighbours stand.
        const l = -u / 2 + .011, r = u / 2 - .011, cut = -sharp - .035, side = (q, s) => q >= low && q <= high && black(q) ? x(q) - x(p) + s * (half + .022) : null, L = side(p - 1, 1), R = side(p + 1, -1);
        const shape = round([[l, -long, .055], [r, -long, .055], ...(R === null ? [[r, 0, .03]] : [[r, cut, .035], [R, cut, .03], [R, 0, .03]]), ...(L === null ? [[l, 0, .03]] : [[L, 0, .03], [L, cut, .03], [l, cut, .035]])], .03, {n: 4});
        m.move([x(p), back, top], t => ({rx: 4.6 * press(p, t)}), g => g.solid({shape, cut: true, z: [-.36, 0], bevel: .026, mat: 'ivory'}));
      }
    }
    m.s.box({x: x0, y: back + .03, w: width + .04, h: .06, r: .02, z: [top - .8, top + .02], bevel: .02, mat: 'felt'});
    return {x, whites, unit: u};
  };
  return {range, deg, dark, front, dome, ball, torus, body, well, screw, screws, ticks, knob, rim, rosette, lens, shining, led, holes, honeycomb, keys};
})();
