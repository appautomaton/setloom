/* SPDX-License-Identifier: AGPL-3.0-only */
// One old plum tree that lives through the whole song.
// The trunk and the main boughs are drawn by hand and stand from the first second. Everything on them grows: each part of
// the song has a branch of its own, which carries its flowers and answers its notes.
// Units: ground at y = 0, up is negative, about 50 to the metre. The sun stands behind it, high on the right.
(function () {
  const {n, through, cut, leaf, blob, bust, bar, ribbon, circle, rand, ease} = Loom.pen;
  const TAU = Math.PI * 2, UP = -Math.PI / 2, clamp = x => Math.max(0, Math.min(1, x)), mix = (a, b, k) => a + (b - a) * k;
  const wave = x => { const i = Math.floor(x), k = x - i; return mix(rand(i), rand(i + 1), k * k * (3 - 2 * k)) * 2 - 1; };   // Slow noise, -1..1.
  const SUN = [0.62, -0.78];

  // From the base to the tip: x, y and how thick it is there. Old plum wood turns at its nodes and runs almost straight between them.
  const TRUNK = [
    [210, 6, 176], [184, -28, 126], [150, -64, 100], [94, -104, 95], [74, -156, 88], [112, -208, 74], [146, -262, 58],
    [118, -320, 46], [84, -366, 36], [104, -422, 26], [66, -468, 18], [74, -516, 11], [48, -556, 6], [50, -590, 2],
  ];
  const BOUGHS = [
    [[84, -138, 58], [22, -188, 50], [-50, -170, 42], [-112, -206, 37], [-206, -204, 30], [-280, -236, 24],
      [-356, -206, 18], [-430, -238, 12], [-504, -222, 7], [-572, -262, 2]],
    [[134, -232, 44], [196, -276, 35], [262, -270, 27], [312, -322, 20], [384, -316, 14], [434, -362, 8], [500, -366, 2]],
    [[104, -334, 32], [44, -384, 26], [-28, -372, 21], [-84, -416, 16], [-166, -406, 11], [-226, -446, 6], [-290, -440, 2]],
    [[98, -388, 26], [160, -428, 21], [180, -482, 15], [240, -512, 10], [258, -560, 5], [294, -588, 2]],
  ];
  const FORKS = [
    [0, [[-166, -206, 22], [-214, -258, 16], [-208, -306, 11], [-262, -346, 6], [-266, -388, 2]]],
    [1, [[276, -284, 22], [312, -230, 15], [370, -218, 10], [408, -178, 5], [462, -172, 2]]],
  ];
  const ROOTS = [[[160, -46, 62], [104, -26, 42], [52, -24, 27], [8, -9, 18], [-40, -8, 8]], [[196, -44, 60], [258, -24, 42], [312, -24, 26], [356, -9, 16], [398, -7, 6]]];

  // Points along a bough, closer together where it is thin: x, y, half its width to the left and right, its direction, and how far along.
  function walk(points, rough, seed = 0) {
    const out = [], at = i => points[Math.max(0, Math.min(points.length - 1, i))];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], long = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const steps = Math.max(2, Math.round(long / Math.max(4.5, Math.min(9, b[2] * 0.4))));
      for (let k = i ? 1 : 0; k <= steps; k++) {
        const s = k / steps, S = s * s, C = S * s, on = j => (2 * C - 3 * S + 1) * b[j] + 0.3 * (C - 2 * S + s) * (c[j] - a[j]) + (3 * S - 2 * C) * c[j] + 0.3 * (C - S) * (d[j] - b[j]);
        out.push([on(0), on(1), mix(b[2], c[2], s) / 2]);
      }
    }
    let far = 0;
    return out.map(([x, y, r], i) => {
      const p = out[Math.max(0, i - 1)], q = out[Math.min(out.length - 1, i + 1)], k = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      if (i) far += Math.hypot(x - out[i - 1][0], y - out[i - 1][1]);
      const bark = side => 1 + rough * (wave(far / 19 + seed + side * 40) + 0.6 * wave(far / 7 + seed + side * 90));
      return {x, y, u: (q[0] - p[0]) / k, v: (q[1] - p[1]) / k, r, left: r * bark(1), right: r * bark(2), far};
    });
  }
  // A point across a bough. `f` runs from -1 on its right edge to 1 on its left.
  const across = (p, f) => { const r = f * (f > 0 ? p.left : p.right); return [p.x + p.v * r, p.y - p.u * r, p.r]; };
  const near = (line, [x, y]) => line.reduce((best, p, i) => { const k = Math.hypot(p.x - x, p.y - y); return k < best.k ? {k, i} : best; }, {k: Infinity, i: 0});
  function grow(parent, points, rough, seed) {
    const line = walk(points, rough, seed), {i} = near(parent.line, points[0]), p = parent.line[i], q = line[Math.min(line.length - 1, 6)];
    const kid = {line, i, side: (q.x - p.x) * p.v - (q.y - p.y) * p.u > 0 ? 1 : -1, kids: []};
    parent.kids.push(kid);
    return kid;
  }
  function plant(rough) {
    const trunk = {line: walk(TRUNK, rough, 3), kids: []}, boughs = BOUGHS.map((b, i) => grow(trunk, b, rough, 20 + i * 9));
    for (const [on, b] of FORKS) boughs.push(grow(boughs[on], b, rough, 61 + on * 9));
    return {trunk, boughs, roots: ROOTS.map((r, i) => grow(trunk, r, rough, 80 + i * 7))};
  }
  // One line round the whole tree. The pen goes up the left of a bough, out round everything that grows there, over the tip and down again.
  // It leaves out what is thinner than `least`.
  function around({line: whole, kids}, least = 0) {
    const line = whole.filter(p => p.r > least), out = [], twigs = kids.filter(k => k.i < line.length && k.line[0].r > least);
    for (const side of [1, -1]) {
      const own = side > 0 ? line : [...line].reverse(), clear = spot => { const c = near(line, spot); return c.k > line[c.i].r * 0.94; };
      const mine = twigs.filter(k => k.side === side).map(k => ({...k, i: side > 0 ? k.i : line.length - 1 - k.i, edge: around(k, least).filter(clear)}));
      mine.sort((a, b) => a.i - b.i);
      own.forEach((p, i) => {
        for (const kid of mine) if (kid.i === i) out.push(...kid.edge);
        const spot = across(p, side);
        if (!mine.some(({line: twig}) => { const c = near(twig, spot); return c.k < twig[c.i].r * 1.1; })) out.push(spot);
      });
    }
    return out;
  }
  const ends = ({line, kids}, least) => [line.findLast(p => p.r > least), ...kids.flatMap(k => ends(k, least))].filter(Boolean);
  const level = ([x, y]) => [x, Math.min(y, 3)];   // Nothing of it reaches below the ground.
  function smooth(points) {
    const mid = (a, b) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
    return `M${mid(points.at(-1), points[0])}` + points.map((p, i) => `Q${n(p[0])} ${n(p[1])} ${mid(p, points[(i + 1) % points.length])}`).join('') + 'Z';
  }
  const {trunk, boughs, roots} = plant(0.13), bare = plant(0.03).trunk;
  const OUTLINE = smooth(around(trunk).map(level)), TUBE = smooth(around(bare).map(level));
  // The pencil draws thick wood with the broad nib and thin wood with the fine one, and lifts where the tree goes into the earth.
  const THIN = 6.5, BROAD = smooth(around(trunk, THIN).map(level)), LIFTS = 'M-80 -5V60H440V-5Z' + ends(trunk, THIN).filter(p => p.r < THIN + 3).map(p => circle(p.x, p.y,
    p.r * 1.12)).join('');
  const FINE = [trunk, ...boughs].flatMap(({line}) => [1, -1].map(side => through(line.filter((p, i) => p.r <= THIN + 0.4 && (i % 2 || i === line.length - 1)).map(p => across(p, side))))).join('');

  // Where the wood turns away from the sun. The edge of the shadow is as torn as the bark.
  function shadow({line}, depth, seed) {
    const runs = [];
    let run = null;
    for (const p of line) {
      const lit = p.v * SUN[0] - p.u * SUN[1], k = depth / (lit || 1e-6), side = lit < 0 ? 1 : -1;
      if (!run || run.side !== side) runs.push(run = {side, inner: [], outer: []});
      run.outer.push(across(p, side));
      run.inner.push(across(p, Math.max(-1, Math.min(1, -k / Math.hypot(1, k) + 0.36 * wave(p.far / 11 + seed) + 0.22 * wave(p.far / 4 + seed)))));
    }
    return runs.filter(r => r.outer.length > 3).map(({outer, inner}) => cut([...outer, ...inner.reverse()].map(level))).join('');
  }
  // Long cracks that run with the grain and wind round the trunk.
  function cracks({line}, count, seed, wide) {
    return Array.from({length: count}, (_, i) => {
      const start = Math.floor(line.length * mix(0.02, 0.62, rand(i + seed))), long = 5 + Math.floor(9 * rand(i + seed + 50)), f = 1.7 * rand(i + seed + 90) - 0.95,
        turn = 0.5 * (rand(i + seed + 130) - 0.5);
      const points = line.slice(start, start + long).filter((_, k) => k % 2 === 0).map((p, k) => across(p, Math.max(-0.95, Math.min(0.95,
        f + turn * k / 4 + 0.10 * wave(k * 1.7 + i)))));
      return points.length > 2 ? ribbon(points, points.map((_, k) => wide * Math.sin(Math.PI * (k + 0.35) / points.length) * (0.5 + rand(i * 3 + k)))) : '';
    }).join('');
  }
  const all = [trunk, ...boughs, ...roots];
  const DUSK = all.map((b, i) => shadow(b, i ? 0.10 : 0.04, i * 31)).join(''), CORE = all.map((b, i) => shadow(b, i ? 0.62 : 0.5, i * 31 + 9)).join('');
  // A hollow where a bough was lost, with the lip the tree has grown around it.
  const HOLLOW = blob([[97, -196], [106, -204], [112, -191], [109, -174], [99, -160], [91, -165], [90, -181]])
    + ribbon([[82, -160], [80, -186], [92, -210], [110, -214], [121, -200]], [0.6, 2.6, 3.4, 2.4, 0.6])
    + ribbon([[118, -186], [116, -168], [104, -150], [92, -148]], [0.6, 2.8, 3, 0.6]);
  const BARK = HOLLOW + cracks(trunk, 54, 7, 3.8) + cracks(boughs[0], 24, 400, 2.8) + cracks(boughs[1], 14, 500, 2.4)
    + cracks(boughs[2], 8, 540, 2) + roots.map((b, i) => cracks(b, 9, 600 + i * 40, 2.6)).join('');

  // A branch as it grows in nature: it turns at every node, twigs leave wide on alternate sides, and young shoots go straight up.
  // Twigs are {points, from, long}: how far the branch has grown when the twig starts, and how much longer it takes.
  function branch(seed, angle, long, thick, along) {
    const twigs = [], flowers = [], r = i => rand(seed * 7.3 + i);
    function twig(x, y, a, long, w, from, depth, side, key) {
      const count = Math.max(2, Math.round(long / (depth ? 20 : 29))), points = [[x, y, depth ? w : w * 0.35]];
      for (let i = 1; i <= count; i++) {
        const k = i / count, step = long / count * (0.8 + 0.4 * r(key + i + 30)), begin = from + 0.72 * k * (depth ? 0.5 : 1);
        const way = a + (i % 2 ? 1 : -1) * side * (depth ? 0.17 : 0.27) * (0.6 + 0.8 * r(key + i)) + (depth > 1 ? 0 : 0.16 * k * Math.sin(UP - a));
        // It leaves the bough thin, along the grain, and only then has its own thickness.
        if (!depth && i === 1) points.push([x + 0.35 * step * Math.cos(way), y + 0.35 * step * Math.sin(way), w]);
        x += step * Math.cos(way); y += step * Math.sin(way);
        points.push([x, y, mix(w, 1.1, k ** 0.8)]);
        if (depth < 2 && i < count) {
          const s = (i % 2 ? 1 : -1) * side, shoot = r(key + i + 60) > 0.72, wide = way + s * (0.78 + 0.4 * r(key + i + 90));
          twig(x, y, shoot ? UP + 0.16 * (r(key + i + 70) - 0.5) : wide + 0.2 * Math.sin(UP - wide), long * (shoot ? 0.46 : 0.64 - 0.26 * k) * (0.6 + 0.6 * r(key + i + 120)),
            mix(w, 1.1, k) * 0.66, begin, depth + 1, s, key * 3.1 + i * 17);
        }
        bud(x, y, way, begin, key + i * 5, i === count);
      }
      twigs.push({points, from, long: depth ? 0.42 : 0.86});
    }
    // Flowers crowd close to the wood and leave long gaps. A few are large and stand in front, most are small, and the tips have only buds.
    // The ones on the side away from the sun lie behind, in the shade of the others.
    function bud(x, y, a, from, key, tip) {
      const many = tip ? 2 : r(key + 210) > 0.24 ? Math.floor(5 + 8 * r(key + 200)) : 0;
      for (let j = 0; j < many; j++) {
        const turn = a + TAU * (j + r(key + j + 220) * 0.8) / many, off = tip ? 3.4 * j : 2 + 15 * r(key + j + 240) ** 0.8, u = off * Math.cos(turn), v = off * Math.sin(turn);
        const f = {x: x + u, y: y + v, r: tip ? 3.6 + 1.6 * r(key + j + 260) : 5.4 + 8.8 * r(key + j + 260) ** 2, back: u * SUN[0] + v * SUN[1] < -0.8};
        if (flowers.some(g => g.back === f.back && Math.hypot(g.x - f.x, g.y - f.y) < 0.62 * (g.r + f.r))) continue;
        flowers.push({...f, turn: TAU * r(key + j + 280), flat: 0.6 + 0.4 * r(key + j + 300), lean: TAU * r(key + j + 310), from: Math.min(0.97, from + 0.06),
          late: tip ? 0.7 + 0.2 * r(key + j) : 0.72 * r(key + j + 320), most: tip || r(key + j + 330) < 0.12 ? 0.34 : 1, falls: r(key + j + 340)});
      }
    }
    // Some sit on the bough itself, to both sides of where the branch leaves it.
    [-3, -2, -1, 0, 1, 2, 3].forEach(k => bud(17 * k * along[0], 17 * k * along[1], angle, 0.05 * Math.abs(k), 700 + k * 23, false));
    twig(0, 0, angle, long, thick, 0, 0, r(1) > 0.5 ? 1 : -1, 3);
    return {twigs, flowers: flowers.sort((a, b) => a.r - b.r)};
  }
  // As much of its wood as has grown so far, 0-1.
  function sticks({twigs}, grown) {
    return twigs.map(({points, from, long}) => {
      const k = clamp((grown - from) / Math.min(long, 1 - from + 1e-6));
      if (k <= 0) return '';
      const whole = k * (points.length - 1), last = Math.min(points.length - 2, Math.floor(whole)), s = whole - last, thick = (0.4 + 0.6 * k) / 2, sides = [[], []];
      const line = [...points.slice(0, last + 1), [0, 1, 2].map(j => mix(points[last][j], points[last + 1][j], s) * (j < 2 ? 1 : 0.3 + 0.7 * k))];
      line.forEach(([x, y, w], i) => {
        const p = line[Math.max(0, i - 1)], q = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = -(q[1] - p[1]) / l * w * thick,
          v = (q[0] - p[0]) / l * w * thick;
        sides[0].push(`${n(x + u)} ${n(y + v)}`); sides[1].unshift(`${n(x - u)} ${n(y - v)}`);
      });
      return `M${sides[0].join('L')}L${sides[1].join('L')}Z`;
    }).join('');
  }

  // A plum flower: five round petals. `open` runs from a bud to the full flower, seen at a slant.
  const PETALS = [0, 1, 2, 3, 4];
  function flower({x, y, r, turn, flat, lean}, open, petals = PETALS) {
    const R = r * (0.36 + 0.64 * open), q = R * (1 - 0.5 * open), c = Math.cos(lean), s = Math.sin(lean);
    const at = (a, k) => { const u = k * Math.cos(a), v = k * Math.sin(a) * mix(1, flat, open); return `${n(x + u * c - v * s)} ${n(y + u * s + v * c)}`; };
    const petal = j => { const a = turn - j * TAU / 5; return `C${at(a + 0.62, R * 1.3)} ${at(a - 0.62, R * 1.3)} ${at(a - TAU / 10, q)}`; };
    return petals === PETALS ? `M${at(turn + TAU / 10, q)}${petals.map(petal).join('')}Z` : petals.map(j => `M${n(x)} ${n(y)}L${at(turn - j * TAU / 5 + TAU / 10, q)}${petal(j)}Z`).join('');
  }
  // Its petals on the sunny side, or the ones that lie in their own shade.
  const facing = (f, lit) => PETALS.filter(j => { const a = f.turn - j * TAU / 5, u = Math.cos(a), v = Math.sin(a) * f.flat,
    k = (u * Math.cos(f.lean) - v * Math.sin(f.lean)) * SUN[0] + (u * Math.sin(f.lean) + v * Math.cos(f.lean)) * SUN[1]; return lit ? k > 0.45 : k < -0.3; });
  function blossom({flowers}, grown, open, gone, deep) {
    const out = {back: '', front: '', shade: '', shine: '', heart: '', dots: ''};
    for (const f of flowers) {
      const k = Math.min(f.most, clamp((open * 1.3 - f.late) / 0.3)) * clamp((grown - f.from) * 12);
      if (k <= 0 || f.falls < gone) continue;
      out[f.back && deep ? 'back' : 'front'] += flower(f, k);
      if (f.back && !deep) out.shade += flower(f, k);
      else if (k > 0.3 && !f.back) { out.shade += flower(f, k, facing(f, false)); if (deep) out.shine += flower(f, k, facing(f, true)); }
      if (k > 0.55 && f.r > 5.4) out.heart += circle(f.x, f.y, f.r * 0.22);
      out.dots += circle(f.x, f.y, f.r * (0.14 + 0.26 * k));
    }
    return out;
  }
  const LIT = flower({x: 0, y: 0, r: 10, turn: 0.3, flat: 1, lean: 0}, 1);

  // Where a branch can start, and which way it goes. The lower trunk stays free.
  const wood = [trunk, ...boughs];
  const PLACES = wood.flatMap(({line}, w) => {
    const whole = line.at(-1).far, out = [];
    for (let far = whole * (w ? 0.2 : 0.5), side = 1; far < whole; far += 17, side = -side) {
      const p = line.find(q => q.far >= far), [x, y] = across(p, side * 0.5);
      out.push({x, y, r: p.r, along: [p.u, p.v], angle: Math.atan2(p.v * 0.7 - p.u * side * 0.8 - 0.34, p.u * 0.7 + p.v * side * 0.8 + 0.25 * Math.sign(p.x - 60))});
    }
    return out;
  });
  // Winter twigs, on the tree from the start: which bough, how far along it, and on which side.
  const WINTER = [[0, 0.62, 1], [0, 0.8, -1], [0, 0.97, 1], [1, 0.42, -1], [1, 0.6, -1], [1, 0.74, 1], [1, 0.97, -1], [2, 0.5, 1], [2, 0.72, 1], [2, 0.96, -1], [3, 0.5, -1],
    [3, 0.78, -1], [3, 0.97, -1], [4, 0.6, 1], [4, 0.95, -1], [5, 0.7, -1], [5, 0.96, -1], [6, 0.6, 1], [6, 0.96, -1]].map(([w, s, side], i) => {
    const {line} = wood[w], p = line[Math.floor(s * (line.length - 1))], [x, y] = across(p, side * 0.5), out = s > 0.9 ? 0.2 : 0.75;
    return {x, y, d: sticks(branch(300 + i, Math.atan2(p.v * 0.8 - p.u * side * out - 0.3, p.u * 0.8 + p.v * side * out), 84 - 24 * s + 26 * rand(i), Math.max(2.6, p.r * 0.7),
      [0, 0]), 1)};
  });

  // The whole song at once: when each part is first heard, which branch it gets, and which petal falls when.
  // All the blossom keeps to one quiet run of the ring. Only a flower that is struck shows the full hue of its part.
  const quiet = x => 0.92 + 0.30 * x, HUES = 3, known = new WeakMap();
  function song(sound) {
    if (known.has(sound)) return known.get(sound);
    const {duration, parts} = sound.score, heard = parts.map((_, part) => {
      let first = sound.notes[part][0]?.[0] ?? Infinity;
      for (let t = 0; t < Math.min(duration, first); t += 0.25) if (sound.measured(part, t) > 0.08) first = t;
      return {part, first};
    }).filter(p => p.first < Infinity).sort((a, b) => a.first - b.first || rand(a.part) - rand(b.part));
    let most = 0, peak = 1;
    for (let t = 0; t < duration; t += 0.5) { const s = sound.story(t); if (s.full > most + 0.01) { most = s.full; peak = Math.max(0.2, s.grown); } }
    // A few parts share the whole crown, so each of them gets several branches.
    const each = Math.max(1, Math.round(15 / Math.max(1, heard.length))), total = heard.length * each, taken = [], branches = [];
    for (let turn = 0; turn < each; turn++) for (const {part, first} of heard) {
      const i = branches.length, long = 178 * Math.min(1.1, (17 / total) ** 0.42) * (0.8 + 0.4 * rand(i + 5));
      // From the inside out, away from the branches that are there already, and near its neighbours on the ring of hues.
      let best = null, least = Infinity;
      for (const p of PLACES) {
        const x = p.x + 0.55 * long * Math.cos(p.angle), y = p.y + 0.55 * long * Math.sin(p.angle), top = p.y + 1.15 * long * Math.sin(p.angle);
        const crowd = taken.reduce((sum, q) => sum + Math.exp(-((x - q[0]) ** 2 + (y - q[1]) ** 2) / 9000), 0), out = Math.hypot((x - 60) / 520, (y + 360) / 300);
        const hue = Math.abs(((Math.atan2(-(y + 230), x - 60) - Math.PI * (1.12 - 1.24 * (part + 0.5) / parts.length)) / TAU + 1.5) % 1 - 0.5);
        const cost = 1.6 * crowd + 1.3 * out * (1 - i / total) + Math.max(0, y + 150) / 40 + Math.max(0, -640 - top) / 12 + 2.6 * hue + 0.2 * rand(i * 13 + p.x);
        if (cost < least) { least = cost; best = {...p, cx: x, cy: y}; }
      }
      taken.push([best.cx, best.cy]);
      // One that would leave the top of the picture stays shorter.
      const made = size => branch(i + 1, best.angle, size, Math.max(3.4, Math.min(9, best.r * 1.1)), best.along);
      let size = long, grown = made(size);
      while (size > 40 && best.y + Math.min(...grown.twigs.flatMap(w => w.points.map(q => q[1]))) < -672) grown = made(size *= 0.86);
      branches.push({part, turn, each, first: first + turn * 1.5, x: best.x, y: best.y, kept: {}, ...grown});
    }
    // Now and then one lets go while the song is loud. When it ends they all do.
    const petals = [], fall = (t, i, stays) => {
      const from = branches.filter(b => b.first < t - 9), b = from[Math.floor(rand(i * 3 + 1) * from.length)];
      if (!b) return;
      const f = b.flowers[Math.floor(rand(i * 5 + 2) * b.flowers.length)], x = b.x + f.x, y = b.y + f.y, low = 5 + 165 * rand(i * 7 + 3) ** 2.2, down = 46 + 26 * rand(i + 60);
      petals.push({t, x, y, low, down, stays, lands: t + (low - y) / down, i, hue: Math.floor(b.part / parts.length * HUES), size: 0.8 + 0.5 * low / 170 + 0.3 * rand(i + 8)});
    };
    const late = Math.max(0, duration - 4), rest = 4 / Math.max(1e-6, 1 - sound.story(late).ebb), start = duration - rest;
    for (let t = 12, i = 0; t < start; t += 2.1, i++) if (sound.story(t).full > 0.6 + 0.3 * rand(i)) fall(t + 2 * rand(i + 40), i, false);
    for (let i = 0; i < 170; i++) fall(start + rest * ((i + 0.5) / 170) ** 0.75, 1000 + i, true);
    const story = {branches, peak, petals: petals.sort((a, b) => a.lands - b.lands), lying: {}};
    known.set(sound, story);
    return story;
  }
  // A petal sinks in slow curves, turning over as it goes, and drifts with the wind.
  function falling({x, y, t: from, down, i, size}, t) {
    const age = t - from, w = age * 1.9 + i, px = x - 13 * age + 24 * (Math.sin(w) - Math.sin(i)), py = y + down * age + 9 * Math.sin(2 * w) - 9 * Math.sin(2 * i),
      a = 0.8 * Math.cos(w) + i, wide = 3.2 * size * (0.35 + 0.65 * Math.abs(Math.sin(w * 1.3)));
    return leaf(px - 4 * size * Math.sin(a), py + 4 * size * Math.cos(a), a, 8.4 * size, wide, 0.3);
  }
  const lies = p => { const age = p.lands - p.t, x = p.x - 13 * age + 24 * (Math.sin(age * 1.9 + p.i) - Math.sin(p.i)); return leaf(x - 5 * p.size, p.low,
    Math.PI / 2 + 0.24 * (rand(p.i + 5) - 0.5), 10 * p.size, 2.1 * p.size, 0.16); };

  // The bank the roots hold on to, with stones and grass. Its edge lies in front of them.
  const TUFTS = [-172, -164, -156, -96, -88, -20, -12, -5, 352, 362, 420, 429, 437, 446, 452].map((x, i) => leaf(x, x < 0 ? -3 : -6, (rand(i) - 0.62) * 1.1,
    16 + 17 * rand(i + 9), 2.2, 0.5 * (rand(i + 4) - 0.6))).join('');
  const BANK = bust([[-262, 5], [-214, -1], [-160, -4], [-110, -5], [-40, -10], [40, -20], [130, -27], [230, -26], [320, -18],
    [372, -9], [430, -7], [470, -4], [508, 5]]) + bust([[378, 2], [381, -11], [392, -18], [409, -17], [419, -9], [424, 2]]) + TUFTS;
  const LIP = blob([[-262, 4], [-180, 1], [-110, 1], [-52, -3], [0, 0], [60, -6], [120, -12], [170, -7], [236, -12], [300, -4], [350, -5], [420, 0], [508, 4], [420, 9], [300,
    10], [230, 15], [90, 17], [-10, 11], [-120, 9]]);

  // A swing on the low bough, and someone who comes every year. She faces right, with the seat at the origin.
  const HUNG = boughs[0].line[near(boughs[0].line, [-243, -220]).i], ROPE = -HUNG.y - 46;
  const ROPES = [-1, 1].map(side => bar(side * 3, -ROPE, side * 6.5, 1, 0.6)).join('');
  const RIDER = ROPES + cut([[-13, 0], [13, 0], [13, 2.6], [-13, 2.6]]) + circle(-6, -44, 5.6) + blob([[-2, -49.4], [-8, -50.6], [-12.6, -46], [-12, -40], [-16, -33], [-22,
    -27], [-14, -29], [-8.6, -36], [-7, -43]]) + bar(-6.4, -40, -7, -34, 1.9)
    + ribbon([[-7, -32], [0, -26], [6, -34]], [3.6, 3, 2.6]) + ribbon([[21, 6], [27, 17], [31, 25], [37, 26]], [4, 3.2, 2.4, 2]);
  const DRESS = blob([[-3, -35.6], [-9.6, -36], [-12, -28], [-10, -18], [-12.4, -7], [-9, 0.4], [4, 1], [12, 6], [20, 13], [30, 9], [26, -1], [16, -7], [5, -8], [-1, -18],
    [-1.4, -28]]);

  const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
  const on = (m, x, y, a, k = 1) => times(m, [k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), x, y]);

  Loom.forms.tree = {
    about: 'An old plum tree that grows over the whole song. Every part has a branch of its own, which grows when the part is first heard, and each note lights a flower on it. '
      + 'The tree is in full blossom where the song is fullest, and at the end the petals fall.',
    box: [1380, 725], fill: [0.96, 0.96], at: 0.52, ground: 0,
    shots: [{}, {size: [2.4, 2.2], x: 0.74, sun: {at: 0.30, size: 0.6, high: 0.12}}, {size: 0.5, x: 0.30, sun: {at: 0.62, size: 1.25}}],
    draw({sound, t, flow = 0, kick = 0, grown = 0, full = 0, ebb = 0}) {
      const bars = flow * 4, wind = 0.6 * Math.sin(bars * TAU / 4) + 0.4 * Math.sin(bars * TAU / 2.5 + 1);
      const count = sound.score.parts.length, {branches, peak, petals, lying} = song(sound);
      // The whole tree leans by a hair and the kick weighs on its long bough. The roots stay where they are.
      const sway = [1, -0.0035 * kick, -0.006 * wind, 1, 0, 0], ripe = Math.min(1, grown / peak), bloom = clamp(0.62 * ripe + 0.42 * full),
        gone = Math.round(24 * ebb ** 1.3 * 0.98) / 24;
      const deep = branches.length <= 24;   // In a crowded crown each branch makes do with fewer layers.
      const out = [{d: 'M-620 0H640', role: 'ground', tier: 1}, {d: BANK, role: 'dark', tier: 2, tube: ''}], front = [], lit = [];
      WINTER.forEach((w, i) => out.push({d: w.d, role: 'figure', tube: '', tier: 2, m: on(sway, w.x, w.y, 0.018 * wind + 0.012 * Math.sin(bars * TAU / 2 + i * 1.9))}));
      branches.forEach((b, i) => {
        const age = t - b.first, {kept} = b, weight = sound.weight[b.part];
        if (age < 0) return;
        const size = Math.round(90 * (0.74 * ease(0, 7, age) + 0.26 * ripe)) / 90, open = Math.round(24 * bloom * ease(1.5, 12, age)) / 24, key = `${size}|${open}|${gone}`;
        if (kept.key !== key) {
          const ready = b.flowers.filter(f => f.from < size && f.most === 1 && f.r > 5).sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y));
          Object.assign(kept, {key, wood: sticks(b, size), out: ready, ...blossom(b, size, open, gone, deep)});
        }
        // The last few notes that belong to this branch. Low ones sit near the bough and high ones at its tips.
        const notes = sound.notes[b.part], struck = [];
        for (let j = sound.after(notes, t) - 1; j >= 0 && struck.length < 2 && t - notes[j][0] < 6; j--) {
          const since = t - notes[j][0], glow = Math.max(Math.exp(-since * 2.8), since < notes[j][1] ? 0.55 : 0.55 * Math.exp(-(since - notes[j][1]) * 5));
          if (j % b.each === b.turn && glow > 0.04) struck.push({since, glow: glow * (0.5 + notes[j][3] / 254) * weight, at: (sound.place(b.part,
            notes[j]) ?? rand(j)) * 0.86 + 0.14 * rand(j + 7)});
        }
        // Each of them sends a small shiver through it.
        const shiver = struck.reduce((sum, {since}) => sum + 0.016 * Math.sin(since * 15) * Math.exp(-since * 4), 0) * weight;
        const m = on(sway, b.x, b.y, 0.022 * wind + 0.014 * Math.sin(bars * TAU / 2 + i * 1.3) + shiver), tint = quiet(b.part / count), seen = 0.12 + 0.88 * weight,
          awake = sound.level(b.part, t);
        out.push({d: kept.back, role: 'accent', matte: true, tint, tube: '', tier: 2, m, o: 0.92 * seen}, {d: kept.back, role: 'shade', tube: '', tier: 2, m, o: 0.42 * seen},
          {d: kept.wood, role: 'figure', tube: '', tier: 2, m});
        front.push({d: kept.front, role: 'accent', matte: true, tint, tube: '', tier: 2, m, o: 0.92 * seen}, {d: kept.shade, role: 'shade', tube: '', tier: 2, m,
          o: 0.3 * seen}, {d: kept.shine, role: 'glint', tier: 3, m, o: 2.6 * seen});
        front.push({d: kept.heart, tube: kept.dots, role: 'light', small: true, tint, tier: 2, m, o: (0.55 + 0.45 * awake) * seen});
        for (const {since, glow, at} of struck) {
          const f = kept.out[Math.floor(at * kept.out.length)] || {x: 0, y: 0, r: 8, turn: 0};
          lit.push({d: LIT, role: 'light', tint: b.part / count, tier: 1, m: on(m, f.x, f.y, f.turn, Math.max(8, f.r) / 10 * (0.7 + 0.75 * (1 - Math.exp(-since * 22)))),
            o: glow, since});
        }
      });
      // The main wood stands in front of the branches that come out from behind it.
      out.push({d: OUTLINE, tube: TUBE, role: 'body', tier: 1, m: sway}, {d: DUSK, role: 'dusk', tier: 2, m: sway, o: 0.8}, {d: CORE, role: 'dark', tube: '', tier: 2, m: sway,
        o: 0.55}, {d: BARK, role: 'dark', tube: '', tier: 2, m: sway, o: 0.8});
      out.push({d: BROAD, hide: LIFTS, tube: '', role: 'contour', tier: 1, m: sway}, {d: FINE, tube: '', role: 'contour', fine: true, tier: 1, m: sway}, {d: LIP, role: 'dark',
        tube: '', tier: 2});
      const seat = on(on(sway, HUNG.x, HUNG.y + HUNG.r * 0.6, -(0.10 + 0.12 * full) * Math.sin(bars * TAU / 2)), 0, ROPE, 0);
      out.push({d: RIDER, tube: '', role: 'figure', tier: 2, m: seat}, {d: DRESS, tube: '', role: 'accent', matte: true, tint: 0.02, tier: 2, m: seat}, {d: '',
        tube: `M-3 ${n(-ROPE)}L-6.5 1M3 ${n(-ROPE)}L6.5 1M-13 1H13`, role: 'line', tier: 2, m: seat});
      out.push(...front, ...lit.sort((a, b) => a.since - b.since).slice(0, 20));

      const air = Array(HUES).fill(''), landed = petals.findLastIndex(p => p.lands <= t) + 1, first = petals.findIndex(p => p.stays || p.lands > t - 24),
        key = `${first}|${landed}`;
      for (const p of petals) if (p.t < t && p.lands > t) air[p.hue] += falling(p, t);
      if (lying.key !== key) Object.assign(lying, {key, d: air.map((_, hue) => petals.slice(Math.max(0, first), landed).filter(p => p.hue === hue).map(lies).join(''))});
      const afloat = [1, 0, 0, 1, 5 * Math.sin(bars * TAU / 8), 0];
      air.forEach((d, hue) => out.push({d: lying.d[hue], tube: '', role: 'accent', matte: true, tint: quiet((hue + 0.5) / HUES), tier: 2, m: afloat, o: 0.85}, {d,
        role: 'light', small: true, tint: quiet((hue + 0.5) / HUES), tier: 2, o: 0.95}));
      return out.filter(p => p.d || p.tube);
    },
  };
})();
