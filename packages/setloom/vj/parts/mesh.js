/* SPDX-License-Identifier: AGPL-3.0-only */
// Solid shapes with rounded edges, written as triangles. One unit is one cell of the wall. x is right, y is up, z comes out of the wall.
globalThis.Mesh = (() => {
  const {PI, hypot, sin, cos, tan, atan2, abs, min, max, sign} = Math, unit = (x, y) => { const l = hypot(x, y) || 1; return [x / l, y / l]; };

  // A path [x, y, radius?] with its corners rounded, as [x, y, nx, ny]. Walk counter-clockwise and the normal points outwards.
  function round(points, radius = 0, {open = false, n = 5} = {}) {
    const out = [], N = points.length;
    points.forEach((p, i) => {
      const a = points[(i - 1 + N) % N], b = points[(i + 1) % N];
      if (open && (i === 0 || i === N - 1)) { const [x, y] = i ? unit(p[0] - a[0], p[1] - a[1]) : unit(b[0] - p[0], b[1] - p[1]); return out.push([p[0], p[1], y, -x]); }
      const [ux, uy] = unit(p[0] - a[0], p[1] - a[1]), [vx, vy] = unit(b[0] - p[0], b[1] - p[1]), turn = atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      if (abs(turn) < 1e-3) return out.push([p[0], p[1], uy, -ux]);
      const room = .499 * min(hypot(p[0] - a[0], p[1] - a[1]), hypot(b[0] - p[0], b[1] - p[1])), R = min(p[2] ?? radius, room / tan(abs(turn) / 2)), s = sign(turn), cut = R * tan(abs(turn) / 2);
      const x = p[0] - ux * cut - s * uy * R, y = p[1] - uy * cut + s * ux * R;
      for (let k = 0; k <= n; k++) { const t = turn * k / n, nx = uy * cos(t) + ux * sin(t), ny = uy * sin(t) - ux * cos(t); out.push([x + s * nx * R, y + s * ny * R, nx, ny]); }
    });
    return out;
  }
  const rect = (w, h, r = .05, x = 0, y = 0, n = 5) => round([[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], r, {n});
  const circle = (r, n = 64, x = 0, y = 0) => Array.from({length: n}, (_, i) => { const a = 2 * PI * i / n; return [x + r * cos(a), y + r * sin(a), cos(a), sin(a)]; });

  // Fills an outline with holes: every hole is joined to the outline by a cut, then ears are taken off one by one. Returns triples of points.
  function fill(outline, holes = []) {
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), same = (a, b) => a[0] === b[0] && a[1] === b[1];
    const crosses = (a, b, c, d) => !same(a, c) && !same(a, d) && !same(b, c) && !same(b, d) && cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0;   // Touching counts.
    let ring = outline.slice(); const left = holes.map(h => h.slice().reverse()).sort((a, b) => max(...b.map(p => p[0])) - max(...a.map(p => p[0])));
    left.forEach((hole, i) => {
      // The rightmost point of the hole is tried first, then the others. A point that already holds a cut is left alone.
      const right = hole.reduce((m, p, j) => p[0] > hole[m][0] ? j : m, 0), edges = [ring, ...left.slice(i)].flatMap(r => r.map((p, j) => [p, r[(j + 1) % r.length]])), single = ring.map((p, j) => !ring.some((q, l) => l !== j && same(p, q)));
      const reach = k => ring.map((p, j) => [hypot(p[0] - hole[k][0], p[1] - hole[k][1]), j]).sort((a, b) => a[0] - b[0]).find(([, j]) => single[j] && edges.every(([a, b]) => !crosses(hole[k], ring[j], a, b)))?.[1];
      let k = right, to = reach(k); for (let n = 1; to === undefined && n < hole.length; n++) to = reach(k = (right + n) % hole.length); to ??= 0;
      ring = [...ring.slice(0, to + 1), ...hole.slice(k), ...hole.slice(0, k + 1), ...ring.slice(to)];
    });
    // Where no clean ear is left, points on the edge of an ear are let through, and then points that lie on a straight line are dropped.
    const out = []; let i = 0, idle = 0, slack = 0;
    while (ring.length > 3 && slack < 3) {
      const N = ring.length, a = ring[(i + N - 1) % N], b = ring[i % N], c = ring[(i + 1) % N], e = slack ? 1e-9 : -1e-12, area = cross(a, b, c);
      if (slack === 2 && Math.abs(area) < 1e-7) { ring.splice(i % N, 1); idle = slack = 0; }
      else if (area > 1e-10 && !ring.some(p => !same(p, a) && !same(p, b) && !same(p, c) && cross(a, b, p) > e && cross(b, c, p) > e && cross(c, a, p) > e)) { out.push(a, b, c); ring.splice(i % N, 1); idle = slack = 0; } else { i++; if (++idle > N) { idle = 0; slack++; } }
      i %= ring.length;
    }
    if (ring.length > 3) console.warn('An outline could not be filled.');
    out.push(...ring.slice(0, 3)); return out;
  }

  // Where a list keeps its triangles: position 3, normal 3, surface coordinates 2, material, object.
  const list = () => ({v: [], i: [], used: new Set(), get count() { return this.v.length / 10; }});

  // A pen writes for one object. `print` turns a place on the module into a place on the sheet of printed lettering.
  function pen(to, object, print) {
    const place = ({at = [0, 0, 0], turn = [0, 0, 0], mat, warp}) => {
      const [a, b, c] = turn.map(d => d * PI / 180), m = [[cos(b) * cos(c), sin(a) * sin(b) * cos(c) - cos(a) * sin(c), cos(a) * sin(b) * cos(c) + sin(a) * sin(c)], [cos(b) * sin(c), sin(a) * sin(b) * sin(c) + cos(a) * cos(c), cos(a) * sin(b) * sin(c) - sin(a) * cos(c)], [-sin(b), sin(a) * cos(b), cos(a) * cos(b)]];
      const go = p => m.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]);
      return (x, y, z, nx, ny, nz, u = x, v = y) => { let p = [x, y, z], q = [nx, ny, nz]; if (warp) [p, q] = warp(p, q); p = go(p).map((v, i) => v + at[i]); to.used.add(object); to.v.push(...p, ...go(q), ...(Look.printed(mat) ? print(p[0], p[1]) : [u, v]), Look.index(mat), object); return to.count - 1; };
    };
    const strip = (rows, closed) => { for (let r = 0; r + 1 < rows.length; r++) { const a = rows[r], b = rows[r + 1], n = a.length; for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n; to.i.push(a[i], a[j], b[j], a[i], b[j], b[i]); } } };
    const quarter = (n, f) => Array.from({length: n + 1}, (_, k) => f(1 - cos(PI / 2 * k / n), sin(PI / 2 * k / n)));
    const me = {
      // An outline pulled up from z[0] to z[1], with a rounded upper edge. draft narrows it towards the top, lip is the rounding of the holes.
      solid(o) {
        const {shape, holes = [], z, bevel = .04, lip = bevel, n = 4, draft = 0} = o, put = place(o), [z0, z1] = z, h = z1 - z0;
        const wall = (path, s, bevel, draft) => { const row = (inset, zz, k) => path.map(p => put(p[0] - s * p[2] * inset, p[1] - s * p[3] * inset, zz, s * p[2] * cos(k), s * p[3] * cos(k), sin(k)));
          strip([row(0, z0, 0), ...quarter(n, (c, d) => row(draft * (1 - (bevel * (1 - d)) / h) + bevel * c, z1 - bevel + bevel * d, Math.asin(d)))], true); };
        wall(shape, 1, bevel, draft); holes.forEach(q => wall(q, -1, lip, 0));
        const lid = (path, s, k = bevel + draft) => path.map(p => [p[0] - s * p[2] * k, p[1] - s * p[3] * k]);
        // A plain lid is a fan around its middle and may be slightly domed: crown is how far it leans outwards at its edge, or [across, along]. An outline that is not convex needs cut: true.
        const top = lid(shape, 1), [cx, cy] = [o.crown ?? 0].flat().length > 1 ? o.crown : [o.crown ?? 0, o.crown ?? 0], [X, Y] = [0, 1].map(k => { const all = top.map(p => p[k]), a = min(...all), b = max(...all); return [(a + b) / 2, (b - a) / 2]; });
        if (holes.length || o.cut) fill(top, holes.map(q => lid(q, -1, lip))).forEach(p => to.i.push(put(p[0], p[1], z1, 0, 0, 1)));
        else { const middle = put(X[0], Y[0], z1, 0, 0, 1), edge = top.map(p => { const x = (p[0] - X[0]) / X[1] * cx, y = (p[1] - Y[0]) / Y[1] * cy, l = hypot(x, y, 1); return put(p[0], p[1], z1, x / l, y / l, 1 / l); }); edge.forEach((e, i) => to.i.push(middle, e, edge[(i + 1) % edge.length])); }
        return me;
      },
      flat(o) { const put = place(o); fill(o.shape, o.holes).forEach(p => to.i.push(put(p[0], p[1], o.z ?? 0, 0, 0, 1))); return me; },
      box(o) { const {x = 0, y = 0, w, h, r = .05, bevel = .04, draft = 0} = o; return me.solid({...o, shape: rect(w, h, Math.max(r, bevel + draft + .001), x, y, o.n ?? 4)}); },
      // A profile [radius, z] turned around the axis, from the outer foot to the middle of the top. ripple(angle) changes the radius, for a grip.
      lathe(o) {
        const {path, r = .03, seg = 64, ripple} = o, put = place(o), side = o.side ?? round(path, r, {open: true, n: 4});
        strip(side.map(([q, z, nq, nz]) => Array.from({length: seg}, (_, i) => { const a = 2 * PI * i / seg, k = ripple ? ripple(a, q, z) : 1, d = ripple ? (ripple(a + .002, q, z) - ripple(a - .002, q, z)) / .004 / k : 0, l = hypot(nq, nq * d, nz) || 1; return put(q * k * cos(a), q * k * sin(a), z, nq * (cos(a) + d * sin(a)) / l, nq * (sin(a) - d * cos(a)) / l, nz / l); })), true); return me;
      },
      // A round cord through points [x, y, z].
      tube(o) {
        const {points: P, radius, seg = 20, step = 12} = o, put = place(o), at = (i, k) => P[max(0, min(P.length - 1, i))][k], line = [];
        for (let i = 0; i + 1 < P.length; i++) for (let s = 0; s < step; s++) { const u = s / step; line.push([0, 1, 2].map(k => { const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k); return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); })); }
        line.push(P.at(-1)); const norm = v => { const l = hypot(...v) || 1; return v.map(x => x / l); }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; let side = null, long = 0;
        strip(line.map((p, i) => { const a = line[max(0, i - 1)], b = line[min(line.length - 1, i + 1)], t = norm(b.map((x, k) => x - a[k])); side = norm(side ? X(X(t, side), t) : X(t, abs(t[2]) > .9 ? [1, 0, 0] : [0, 0, 1])); const up = X(side, t); long += i ? hypot(...p.map((x, k) => x - line[i - 1][k])) : 0;
          return Array.from({length: seg + 1}, (_, j) => { const w = 2 * PI * j / seg, n = side.map((x, k) => x * cos(w) + up[k] * sin(w)); return put(...p.map((x, k) => x + n[k] * radius), ...n, long, j / seg); }); }), false); return me;
      },
      // A band across x that follows a path [y, z], such as paper over rollers. Its surface coordinates are x and the length along the path.
      sheet(o) { const put = place(o); let long = 0; strip(o.path.map(([y, z, ny, nz], i, all) => { if (i) long += hypot(y - all[i - 1][0], z - all[i - 1][1]); return o.x.map(x => put(x, y, z, 0, ny, nz, x, long)); }), false); return me; },
      // The front of a picture tube: a rounded rectangle that bulges by `rise` towards the middle.
      screen(o) {
        const {cx, cy, w, h, z, rise, n = 20} = o, put = place(o), rows = [];
        for (let j = 0; j <= n; j++) rows.push(Array.from({length: n + 1}, (_, i) => { const u = i / n * 2 - 1, v = j / n * 2 - 1, k = hypot(rise * u / w * 4, rise * v / h * 4, 1); return put(cx + u * w / 2, cy + v * h / 2, z + rise * (1 - (u * u + v * v) / 2), rise * u / w * 2 / k, rise * v / h * 2 / k, 1 / k, u * w / 2, v * h / 2); }));
        strip(rows, false); return me;
      },
    };
    return me;
  }
  return {round, rect, circle, list, pen, fill};
})();
