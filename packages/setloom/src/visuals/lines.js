/* SPDX-License-Identifier: AGPL-3.0-only */
// Geometry shared by every material: a line with a nib, and one drawing becoming another.
Loom.lines = (function () {
  const n = v => (Math.round(v * 10) / 10).toString();
  const memo = (make, limit) => {
    const kept = new Map();
    return (key, ...rest) => {
      if (!kept.has(key)) { if (kept.size > limit) kept.clear(); kept.set(key, make(key, ...rest)); }
      return kept.get(key);
    };
  };

  // Path data to polylines: [{points, closed}]. Corners stay exact, curves become short segments.
  function read(d) {
    const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [], subs = [];
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, qx = 0, qy = 0, sub = null;
    const num = () => +tokens[i++], to = (u, v) => { sub.points.push([x = u, y = v]); };
    const open = () => { if (!sub) { sub = {points: [[x, y]], closed: false}; subs.push(sub); } };
    const bezier = (points, steps) => {
      for (let k = 1; k <= steps; k++) {
        let p = points;
        while (p.length > 1) p = p.slice(1).map((b, j) => [p[j][0] + (b[0] - p[j][0]) * k / steps, p[j][1] + (b[1] - p[j][1]) * k / steps]);
        sub.points.push(p[0]);
      }
      [x, y] = points.at(-1);
    };
    while (i < tokens.length) {
      if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
      const C = cmd.toUpperCase(), rel = C !== cmd, ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'M') { x = sx = num() + ox; y = sy = num() + oy; sub = null; open(); cmd = rel ? 'l' : 'L'; continue; }
      if (C === 'Z') { sub.closed = true; x = sx; y = sy; sub = null; continue; }
      open();
      if (C === 'L') to(num() + ox, num() + oy);
      else if (C === 'H') to(num() + ox, y);
      else if (C === 'V') to(x, num() + oy);
      else if (C === 'C') bezier([[x, y], [num() + ox, num() + oy], [num() + ox, num() + oy], [num() + ox, num() + oy]], 14);
      else if (C === 'Q') { const p = [x, y]; qx = num() + ox; qy = num() + oy; bezier([p, [qx, qy], [num() + ox, num() + oy]], 8); continue; }
      else if (C === 'T') { const p = [x, y]; qx = 2 * x - qx; qy = 2 * y - qy; bezier([p, [qx, qy], [num() + ox, num() + oy]], 8); continue; }
      else if (C === 'A') {
        const rx = num(), ry = num(); num();
        const large = num(), sweep = num(), u = num() + ox, v = num() + oy, a = (x - u) / 2 / rx, b = (y - v) / 2 / ry, r = Math.max(1, Math.hypot(a, b));
        const h = Math.sqrt(Math.max(0, r * r / (a * a + b * b) - 1)) * (large === sweep ? -1 : 1), cx = (x + u) / 2 + h * b * rx, cy = (y + v) / 2 - h * a * ry;
        const from = Math.atan2((y - cy) / ry, (x - cx) / rx);
        let turn = Math.atan2((v - cy) / ry, (u - cx) / rx) - from;
        if (sweep && turn < 0) turn += 2 * Math.PI; else if (!sweep && turn > 0) turn -= 2 * Math.PI;
        const steps = Math.max(3, Math.ceil(Math.abs(turn) / 0.15)), ex = rx * r, ey = ry * r;
        for (let k = 1; k <= steps; k++) sub.points.push([cx + ex * Math.cos(from + turn * k / steps), cy + ey * Math.sin(from + turn * k / steps)]);
        x = u; y = v;
      } else throw new Error('Unsupported path command: ' + cmd);
      qx = x; qy = y;
    }
    return subs.filter(s => s.points.length > 1);
  }
  const flatten = memo(read, 500);

  // The outline of a pen stroke. A broad nib held at an angle: thin along it, full across it,
  // lifting at both ends, and held by a hand: the pressure and the path wander very slightly. `upto` stops the pen part of the way along.
  // With `light`, the direction of the sun in radians, the line also models the form, as a draughtsman's does:
  // it thins to a hair where the edge faces the sun and swells where the edge turns away from it.
  const NIB = -0.72;
  function stroke(d, width, upto = 1, light = null) {
    let out = '';
    for (const {points: raw, closed} of flatten(d)) {
      const ring = closed ? [...raw, raw[0]] : raw, lengths = [0];
      for (let i = 1; i < ring.length; i++) lengths.push(lengths[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
      const whole = lengths.at(-1), stop = whole * upto, step = Math.max(whole / 72, width * 0.8), points = [], along = [];
      if (whole < 1e-6 || stop <= 0) continue;
      for (let i = 1; i < ring.length && lengths[i - 1] < stop; i++) {
        const long = lengths[i] - lengths[i - 1], parts = Math.max(1, Math.ceil(long / step));
        if (long < 1e-6) continue;
        for (let k = points.length ? 1 : 0; k <= parts; k++) {
          const at = Math.min(stop, lengths[i - 1] + long * k / parts), s = (at - lengths[i - 1]) / long;
          points.push([ring[i - 1][0] + (ring[i][0] - ring[i - 1][0]) * s, ring[i - 1][1] + (ring[i][1] - ring[i - 1][1]) * s]);
          along.push(at);
          if (at === stop) break;
        }
      }
      const N = points.length;
      if (N < 2) continue;
      const slope = points.slice(1).map((p, i) => Math.atan2(p[1] - points[i][1], p[0] - points[i][0])), nib = a => Math.abs(Math.sin(a - NIB));
      let turn = 0;
      if (light !== null) for (let i = 0; i < ring.length; i++) { const [x, y] = ring[i], [u, v] = ring[(i + 1) % ring.length]; turn += x * v - u * y; }
      const press = slope.map(light === null ? a => 0.30 + 0.70 * nib(a) : a => { const away = 0.5 - 0.5 * Math.cos(a - Math.sign(turn) * Math.PI / 2 - light); return 0.13 + 0.87 * (0.76 * away ** 1.5 + 0.24 * nib(a)); });
      const shut = closed && upto >= 1, lift = Math.min(whole * 0.22, width * 9);
      let left = [], right = [], cuts = 0;
      const lay = () => { out += `M${left.join('L')}L${right.reverse().join('L')}Z`; left = []; right = []; };
      for (let i = 0; i < N; i++) {
        const a = i ? i - 1 : shut ? N - 2 : 0, b = i < N - 1 ? i : shut ? 0 : N - 2;
        let sum = 0, weight = 0;
        for (let k = -2; k <= 2; k++) { const j = shut ? (b + k + N - 1) % (N - 1) : b + k; if (j >= 0 && j < N - 1) { const w = 3 - Math.abs(k); sum += press[j] * w; weight += w; } }
        const nx = -(Math.sin(slope[a]) + Math.sin(slope[b])), ny = Math.cos(slope[a]) + Math.cos(slope[b]), k = Math.hypot(nx, ny), sharp = k < 1.2 && i > 0 && i < N - 1;
        const end = shut ? 1 : Math.min(1, 0.22 + 0.78 * Math.sin(Math.PI / 2 * Math.min(1, Math.min(along[i], stop - along[i]) / lift)));
        const half = width / 2 * sum / weight * (sharp ? 1 : Math.min(1.5, 2 / Math.max(k, 1e-6))) * end * (1 + 0.10 * Math.sin(along[i] / width * 0.31 + whole) + 0.06 * Math.sin(along[i] / width * 0.83));
        const stray = shut || closed ? 0 : width * 0.07 * Math.sin(along[i] / width * 0.19 + whole * 0.7);
        const put = (nx, ny, ahead = 0) => {
          const x = points[i][0] + ny * ahead, y = points[i][1] - nx * ahead;
          left.push(`${n(x + nx * (half + stray))} ${n(y + ny * (half + stray))}`);
          right.push(`${n(x - nx * (half - stray))} ${n(y - ny * (half - stray))}`);
        };
        // Where the line doubles back the pen is lifted and set down again, each stroke running a little past the corner.
        if (sharp) { put(-Math.sin(slope[a]), Math.cos(slope[a]), half * 0.7); lay(); cuts++; put(-Math.sin(slope[b]), Math.cos(slope[b]), -half * 0.7); }
        else put(nx / Math.max(k, 1e-6), ny / Math.max(k, 1e-6));
      }
      if (shut && !cuts) out += `M${left.join('L')}ZM${right.reverse().join('L')}Z`; else lay();
    }
    return out;
  }
  const strokes = memo(key => { const [width, upto, light, d] = key.split('|'); return stroke(d, +width, +upto, light ? +light : null); }, 500);
  const pen = (d, width, upto = 1, light = null) => strokes(`${width.toFixed(2)}|${upto.toFixed(3)}|${light === null ? '' : light.toFixed(2)}|${d}`);

  // One outline becoming another. Both are kept corner for corner, so the change begins and ends exactly on the drawings.
  // The box around a path: left, top, right, bottom.
  const reach = subs => subs.reduce((all, {points}) => points.reduce(([l, t, r, b], [x, y]) => [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)], all), [Infinity, Infinity, -Infinity, -Infinity]);
  const apply = ([a, b, c, d, e, f], subs) => subs.map(({points, closed}) => ({closed, points: points.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])}));
  function measure({points, closed}) {
    const ring = closed ? [...points, points[0]] : points, at = [0];
    for (let i = 1; i < ring.length; i++) at.push(at[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
    const whole = at.at(-1) || 1;
    let area = 0, x = 0;
    for (let i = 1; i < ring.length; i++) { area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]; x += (ring[i][0] + ring[i - 1][0]) / 2 * (at[i] - at[i - 1]); }
    return {ring, closed, at: at.map(v => v / whole), area, x: x / whole};
  }
  const flip = s => measure({closed: s.closed, points: (s.closed ? s.ring.slice(0, -1) : [...s.ring]).reverse()});
  function point({ring, at}, u) {
    let lo = 1, hi = at.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (at[mid] < u) lo = mid + 1; else hi = mid; }
    const s = at[lo] > at[lo - 1] ? (u - at[lo - 1]) / (at[lo] - at[lo - 1]) : 0;
    return [ring[lo - 1][0] + (ring[lo][0] - ring[lo - 1][0]) * s, ring[lo - 1][1] + (ring[lo][1] - ring[lo - 1][1]) * s];
  }
  const wrap = u => { const v = u % 1; return v < 0 ? v + 1 : v; };
  function pair(a, b) {
    const COUNT = 36, goal = Array.from({length: COUNT}, (_, i) => point(b, i / COUNT));
    const cost = (s, shift) => goal.reduce((sum, [x, y], i) => { const [u, v] = point(s, s.closed ? wrap(i / COUNT + shift) : i / COUNT); return sum + (u - x) ** 2 + (v - y) ** 2; }, 0);
    let best = {s: a, shift: 0, cost: Infinity};
    for (const s of a.closed && b.closed ? [a] : [a, flip(a)])
      for (let i = 0; i < (s.closed ? COUNT : 1); i++) { const c = cost(s, i / COUNT); if (c < best.cost) best = {s, shift: i / COUNT, cost: c}; }
    const {s, shift} = best, stops = [...new Set([...b.at, ...s.at.map(u => s.closed ? wrap(u - shift) : u)].map(u => Math.round(u * 1e5) / 1e5))].sort((p, q) => p - q);
    return {closed: b.closed && s.closed, x: b.x, from: stops.map(u => point(s, s.closed ? (u === 1 ? wrap(1 - 1e-9 + shift) : wrap(u + shift)) : u)), to: stops.map(u => point(b, u))};
  }
  // Pair every outline on one side with one on the other, left to right. The side with fewer splits or fuses.
  // All closed outlines turn the same way round, so copies that lie on each other fuse instead of cancelling out.
  const wound = s => { const m = measure(s); return m.closed && m.area < 0 ? flip(m) : m; };
  function plan(before, after) {
    const a = before.map(wound).sort((p, q) => p.x - q.x), b = after.map(wound), order = b.map((_, i) => i).sort((p, q) => b[p].x - b[q].x), pairs = b.map(() => []), most = Math.max(a.length, b.length);
    if (a.length) for (let i = 0; i < most; i++) { const j = order[Math.floor(i * b.length / most)]; pairs[j].push({...pair(a[Math.floor(i * a.length / most)], b[j]), delay: most > 1 ? i / (most - 1) : 0}); }
    return pairs;
  }
  const between = ({from, to, closed}, k) => `M${from.map(([x, y], i) => `${n(x + (to[i][0] - x) * k)} ${n(y + (to[i][1] - y) * k)}`).join('L')}${closed ? 'Z' : ''}`;
  const length = ({points, closed}) => (closed ? [...points, points[0]] : points).reduce((sum, p, i, all) => i ? sum + Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0, 0);
  const trace = ({points, closed}) => `M${points.map(p => p.map(n).join(' ')).join('L')}${closed ? 'Z' : ''}`;
  return {flatten, pen, apply, reach, plan, between, length, trace};
})();
