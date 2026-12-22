/* SPDX-License-Identifier: AGPL-3.0-only */
// A concert grand that plays the song by itself. It is built once in metres and seen by one fixed camera,
// so that keys, strings, rim and lid stay true to each other whatever is drawn on them.
// x runs from bass to treble, y from the player toward the tail, z up from the floor.
(function () {
  const {n, circle, cut, through} = Loom.pen;
  const WIDE = 1.57, TOP = 1.02, LOW = 0.665, HINGE = 40 * Math.PI / 180, LIP = 0.42, HARP = TOP - 0.012, SCALE = 300;

  // The camera stands to the right of the player, far away, so that parallel lines stay nearly parallel.
  const AIM = [0.75, 1.1, 0.95], EYE = (() => { const a = 48 * Math.PI / 180, e = 11 * Math.PI / 180, far = 7;
    return [AIM[0] + far * Math.cos(e) * Math.cos(a), AIM[1] - far * Math.cos(e) * Math.sin(a), AIM[2] + far * Math.sin(e)]; })();
  const less = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0), unit = a => a.map(v => v / Math.hypot(...a)),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const AHEAD = unit(less(AIM, EYE)), RIGHT = unit([AHEAD[1], -AHEAD[0], 0]), UP = cross(RIGHT, AHEAD), FAR = Math.hypot(...less(AIM, EYE));
  const raw = p => { const d = less(p, EYE), k = SCALE * FAR / dot(d, AHEAD); return [k * dot(d, RIGHT), -k * dot(d, UP)]; };
  const [MID, FLOOR] = [raw([0.86, 1.1, 0])[0], raw([0.42, 2.1, 0])[1]];
  // The looks mirror everything at the horizon, so what stands nearer than the tail is drawn a little closer to it than it would be.
  const at = (x, y, z) => { const [u, v] = raw([x, y, z]); return [u - MID, v - FLOOR - (z < LOW ? 0.30 * (1 - z / LOW) * (raw([x, y, 0])[1] - FLOOR) : 0)]; };
  const see = points => points.map(p => at(...p)), face = (...points) => cut(see(points)), run = (...points) => through(see(points)), mix = (a, b, k) => a + (b - a) * k;
  const line = (...points) => `M${see(points).map(p => p.map(n).join(' ')).join('L')}`;

  // The case from above, treble side first: straight past the keys, the long S of the bent side, the round tail, the straight bass side.
  const smooth = (points, steps) => points.slice(1).flatMap((c, i) => { const b = points[i], a = points[i - 1] || b, d = points[i + 2] || c;
    return Array.from({length: steps}, (_, k) => { const s = (k + 1) / steps;
    return [0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * s + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * s * s + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * s ** 3)); }); });
  const PLAN = [[WIDE, 0.24], ...smooth([[WIDE, 0.24], [WIDE, 0.5], [WIDE, 0.76], [1.54, 0.98], [1.45, 1.20], [1.325, 1.42], [1.20, 1.64], [1.085, 1.88], [0.995, 2.12], [0.92, 2.36],
    [0.82, 2.56], [0.66, 2.69], [0.45, 2.735], [0.24, 2.70], [0.08, 2.58], [0, 2.38], [0, 1.9], [0, 1.2], [0, 0.24]], 5)];
  // The same line some way inside the case.
  const inset = by => PLAN.map(([x, y], i) => { const a = PLAN[Math.max(0, i - 1)], b = PLAN[Math.min(PLAN.length - 1, i + 1)], k = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [x - (b[1] - a[1]) / k * by, y + (b[0] - a[0]) / k * by]; });
  const flat = (points, z) => points.map(([x, y]) => [x, y, z]);
  // The near side ends where the tail turns away from the camera.
  const TURN = PLAN.findIndex(([x, y], i) => { const [u, v] = PLAN[i + 1] || [x, y]; return y > 2 && (v - y) * (EYE[0] - x) - (u - x) * (EYE[1] - y) < 0; });
  const SIDE = PLAN.slice(0, TURN + 1);
  // The arms beside the keys sweep up to the height of the case.
  const ARM = [[0, 0.785], [0.06, 0.79], [0.11, 0.815], [0.15, 0.88], [0.185, 0.96], [0.21, 1.0], [0.24, TOP]], arm = x => ARM.map(([y, z]) => [x, y, z]);

  // The lid, by distance from its hinge and by depth. `off` lifts a line off its underside.
  const lid = (r, y, off = 0) => [r * Math.cos(HINGE) - off * Math.sin(HINGE), y, TOP + 0.012 + r * Math.sin(HINGE) + off * Math.cos(HINGE)];
  const SAIL = [[WIDE + 0.02, LIP], ...PLAN.filter(p => p[1] > LIP).map(([x, y]) => [x + (x > 0.3 ? 0.02 : 0), y]), [0, LIP]];
  const LID = SAIL.map(([r, y]) => lid(r, y)), LEAF = SAIL.map(([r, y]) => lid(r, y, 0.03));
  const turned = SAIL.findIndex(([r, y], i) => { const [u, v] = SAIL[i + 1] || [r, y], [a, b] = [v - y, -(u - r)];
    return i && a * (Math.cos(HINGE) * (EYE[0] - LID[i][0]) + Math.sin(HINGE) * (EYE[2] - LID[i][2])) + b * (EYE[1] - y) < 0; });
  const RIMS = [cut(see([lid(0, LIP), LID[0], LEAF[0], lid(0, LIP, 0.03)])), cut(see([...LID.slice(0, turned + 1), ...LEAF.slice(0, turned + 1).reverse()]))].join('');

  // A shape one long and one wide to each side, laid along the line between two points.
  const lay = ([x, y], [u, v]) => { const k = Math.hypot(u - x, v - y) || 1; return wide => [u - x, v - y, -(v - y) / k * wide, (u - x) / k * wide, x, y]; };
  // Keys: 52 white ones, the black ones between them, each narrowed where the other stands.
  const FIRST = 0.1725, PITCH = 0.0235, BED = 0.762, HIGH = BED + 0.010, FRONT = 0.008, BACK = 0.196, NOTCH = 0.084, LIPS = 0.016;
  const KEYS = Array.from({length: 88}, (_, i) => { const tone = (i + 9) % 12, black = [1, 3, 6, 8, 10].includes(tone),
    white = Math.floor((i + 9) / 12) * 7 + [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][tone] - 5;
    return {black, x: FIRST + PITCH * (white + (black ? [0, -0.09, 0, 0.09, 0, 0, -0.12, 0, 0, 0, 0.12][tone] : 0)), mid: 0}; });
  KEYS.forEach((k, i) => {
    const next = KEYS[i + 1]?.black ? KEYS[i + 1].x - 0.0062 : k.x + PITCH - 0.0014, last = KEYS[i - 1]?.black ? KEYS[i - 1].x + 0.0062 : k.x + 0.0014,
      [l, r] = [k.x + 0.0014, k.x + PITCH - 0.0014];
    k.mid = k.black ? k.x : k.x + PITCH / 2;
    k.top = k.black ? face([k.x - 0.0040, NOTCH + 0.006, HIGH], [k.x + 0.0040, NOTCH + 0.006, HIGH], [k.x + 0.0040, BACK, HIGH], [k.x - 0.0040, BACK, HIGH])
      : face([l, FRONT, BED - LIPS], [r, FRONT, BED - LIPS], [r, NOTCH, BED], [next, NOTCH, BED], [next, BACK, BED], [last, BACK, BED], [last, NOTCH, BED], [l, NOTCH, BED]);
    k.block = k.black ? face([k.x - 0.0050, NOTCH, BED], [k.x + 0.0050, NOTCH, BED], [k.x + 0.0050, BACK, BED], [k.x + 0.0040, BACK, HIGH], [k.x - 0.0040, BACK, HIGH],
      [k.x - 0.0040, NOTCH + 0.006, HIGH]) : '';
    // The polished board behind the keys shows each one a second time. Three lengths over each other make it fade upward.
    const half = k.black ? 0.005 : PITCH / 2 - 0.001, up = h => [mix(BACK + 0.003, 0.222, h), mix(BED, 0.945, h)];
    k.glow = [0.22, 0.42, 0.66].map(h => face([k.mid - half, ...up(0)], [k.mid + half, ...up(0)], [k.mid + half, ...up(h)], [k.mid - half, ...up(h)]));
    // A pressed key turns about its far end, so its near edge drops the most.
    const [[ax, ay], [bx, by], [cx, cy]] = see([[k.mid, BACK, BED], [k.mid, k.black ? NOTCH : FRONT, BED], [k.mid + 0.1, BACK, BED]]), [ux, uy] = [bx - ax, by - ay],
      [vx, vy] = [cx - ax, cy - ay], det = ux * vy - uy * vx, gx = vy / det, gy = -vx / det;
    k.press = dip => [1, dip * gx, 0, 1 + dip * gy, 0, -dip * (gx * ax + gy * ay)];
  });

  // Strings. Each octave down is nearly twice as long until the bass, which is wound with copper and crosses over the rest.
  const LAST = FIRST + 52 * PITCH;
  const STRIKE = 0.60, CROSS = 20;
  const inside = ([r, y], edge = SAIL) => { let odd = false; for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) { const [a, b] = edge[i], [c, d] = edge[j];
    if (b > y !== d > y && r < (c - a) * (y - b) / (d - b) + a) odd = !odd; } return odd; };
  // The underside of the lid is a mirror. What it shows stands as far behind it as the string lies below, and only
  // the stretch that the camera can find within the edge of the lid is seen.
  const mirrored = ([x, y, z]) => { const h = z - TOP - 0.012, c = Math.cos(2 * HINGE), s = Math.sin(2 * HINGE); return [x * c + h * s, y, TOP + 0.012 + x * s - h * c]; };
  const found = q => { const d = less(q, EYE), side = [Math.sin(HINGE), 0, -Math.cos(HINGE)], foot = [0, 0, TOP + 0.012], k = dot(less(foot, EYE), side) / dot(d, side),
    p = EYE.map((v, i) => v + d[i] * k); return inside([p[0] / Math.cos(HINGE), p[1]]); };
  const STRINGS = KEYS.map(({mid}, i) => {
    const long = i < CROSS ? 1.98 - 0.42 * i / CROSS : 0.054 * 1.88 ** ((87 - i) / 12), from = [mid, STRIKE - 0.03 * i / 87, HARP],
      to = i < CROSS ? [mid + 0.27 + 0.09 * i / CROSS, STRIKE + long, HARP + 0.01] : [mid - 0.12 * long, STRIKE + long, HARP];
    const near = Array.from({length: 41}, (_, k) => mirrored(from.map((v, j) => mix(v, to[j], k / 40)))).filter(found);
    return {line: line(from, to), ends: see([from, to]), place: lay(...see([from, to])),
      image: near.length > 1 && {line: line(near[0], near.at(-1)), ends: see([near[0], near.at(-1)]), place: lay(...see([near[0], near.at(-1)]))}};
  });
  const hair = ([[x, y], [u, v]], w) => { const k = Math.hypot(u - x, v - y) || 1, a = -(v - y) / k * w, b = (u - x) / k * w;
    return `M${n(x + a)} ${n(y + b)}L${n(u + a)} ${n(v + b)}L${n(u - a)} ${n(v - b)}L${n(x - a)} ${n(y - b)}Z`; };
  const sheen = ([[x, y], [u, v]], w) => { const k = Math.hypot(u - x, v - y) || 1, a = -(v - y) / k * w, b = (u - x) / k * w, [p, q] = [(x + u) / 2, (y + v) / 2];
    return `M${n(x)} ${n(y)}Q${n(p + a)} ${n(q + b)} ${n(u)} ${n(v)}Q${n(p - a)} ${n(q - b)} ${n(x)} ${n(y)}Z`; };
  // One swinging string, as long as 1 and as wide as 1 to each side.
  const SWING = 'M0 0C0.25 1 0.75 1 1 0C0.75 -1 0.25 -1 0 0Z';

  const rim = SIDE.map(([x, y]) => [x, y, TOP]), hem = SIDE.map(([x, y]) => [x, y, LOW]).reverse();
  // Legs and lyre are turned pieces seen from the front: half widths down their height, in metres. They begin where the case stops hiding them.
  const SKIRT = see([[0, 0, LOW], [WIDE, 0, LOW], ...hem.slice().reverse()]);
  const under = points => u => points.reduce((low, [x, y], i) => { const [a, b] = points[i + 1] || points[0];
    return a !== x && (u - x) * (u - a) <= 0 ? Math.max(low, y + (b - y) * (u - x) / (a - x)) : low; }, -1e3), skirt = under(SKIRT);
  const lathe = (x, y, list, from = 0, to = 1, skirt = under(SKIRT)) => {
    const [u] = at(x, y, 0), rows = list.map(([z, r]) => [at(x, y, z)[1], r * SCALE]), a = r => u - r + 2 * r * from, b = r => u - r + 2 * r * to, [, r0] = rows[0],
      [l, r] = [a(r0), b(r0)], high = Math.max(skirt(l), skirt(r)), top = u => { const v = skirt(u); return (v < -900 ? high : v) - 1; };
    return cut([[l, top(l)], [r, top(r)], ...rows.filter(([v]) => v > high).flatMap(([v, k]) => [[b(k), v]]), ...rows.filter(([v]) => v > high).map(([v, k]) => [a(k), v]).reverse()]);
  };
  const POST = [[LOW, 0.066], [0.555, 0.066], [0.545, 0.054], [0.525, 0.054], [0.515, 0.048], [0.135, 0.030], [0.128, 0.040], [0.098, 0.040], [0.09, 0.020], [0.040, 0.020]];
  const FEET = [[0.42, 2.12], [0.17, 0.36], [1.40, 0.36]], LYRE = [0.80, 0.34];
  const brick = (x, y, w, d, z, h) => face([x - w, y - d, z], [x + w, y - d, z], [x + w, y - d, h], [x - w, y - d, h]) + face([x + w, y - d, z], [x + w, y + d, z], [x + w, y + d, h],
    [x + w, y - d, h]) + face([x - w, y - d, h], [x + w, y - d, h], [x + w, y + d, h], [x - w, y + d, h]);
  const POSTS = FEET.map(([x, y]) => lathe(x, y, POST)).join(''), STANDS = [-0.075, 0.075].map(x => lathe(LYRE[0] + x, LYRE[1], [[LOW, 0.021], [0.52, 0.021], [0.14, 0.015]])).join(''),
    BOX = brick(...LYRE, 0.12, 0.05, 0.075, 0.15);
  const WHEELS = FEET.map(([x, y]) => circle(...at(x, y, 0.030), 0.024 * SCALE)).join('');
  const PEDALS = [-0.07, 0, 0.07].map(x => face([LYRE[0] + x - 0.013, LYRE[1] - 0.05, 0.095], [LYRE[0] + x + 0.013, LYRE[1] - 0.05, 0.095], [LYRE[0] + x + 0.018, LYRE[1] - 0.19, 0.06],
    [LYRE[0] + x - 0.018, LYRE[1] - 0.19, 0.06])).join('');
  const stand = [
    {d: POSTS + STANDS + BOX, role: 'body', tint: 0.62, tier: 1, tube: ''},
    {d: POSTS + STANDS + BOX, role: 'dusk', tier: 2, o: 0.45},
    {d: FEET.map(([x, y]) => lathe(x, y, POST, 0.62)).join('') + face([LYRE[0] + 0.12, LYRE[1] - 0.05, 0.075], [LYRE[0] + 0.12, LYRE[1] + 0.05, 0.075],
      [LYRE[0] + 0.12, LYRE[1] + 0.05, 0.15], [LYRE[0] + 0.12, LYRE[1] - 0.05, 0.15]), role: 'dusk', tier: 2, o: 0.6},
    {d: FEET.map(([x, y]) => lathe(x, y, POST.slice(4, 6), 0.2, 0.34)).join(''), role: 'glint', tier: 3, o: 2.4},
    {d: '', tube: FEET.map(([x, y]) => { const [u, v] = at(x, y, 0.03); return `M${n(u)} ${n(skirt(u) + 6)}V${n(v)}`; }).join(''), role: 'limb', tier: 1},
    {d: WHEELS + PEDALS, role: 'ledge', tier: 2, tube: ''},
    {d: POSTS + WHEELS, role: 'contour', fine: true, tier: 1, tube: ''},
    {d: STANDS + PEDALS, role: 'contour', fine: true, tier: 1, tube: '', hide: BOX},
    {d: BOX, role: 'contour', fine: true, tier: 1, tube: ''},
  ];

  // The stool, pushed back and turned a little, as if someone has just left.
  const STOOL = (() => {
    const c = Math.cos(0.42), s = Math.sin(0.42), p = (u, v, z) => [0.46 + u * c - v * s, -0.50 + u * s + v * c, z], [a, b] = [0.225, 0.145],
      round = z => Array.from({length: 24}, (_, i) => { const t = i / 24 * 2 * Math.PI, k = v => Math.sign(v) * Math.abs(v) ** 0.35; return p(a * k(Math.cos(t)), b * k(Math.sin(t)), z); });
    const hull = points => { const q = [...points].sort((g, h) => g[0] - h[0] || g[1] - h[1]),
      half = list => { const o = []; for (const r of list) {
          while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (r[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (r[0] - o.at(-2)[0]) <= 0) o.pop();
          o.push(r);
        } return o.slice(0, -1); }; return [...half(q), ...half(q.reverse())]; };
    const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([i, j]) => p(i * (a - 0.035), j * (b - 0.035), 0)),
      post = [[0.42, 0.024], [0.38, 0.024], [0.37, 0.019], [0.02, 0.011], [0, 0.011]];
    const shell = hull(see([...round(0.50), ...round(0.40)]));
    return {legs: legs.map(([x, y]) => lathe(x, y, post, 0, 1, under(shell))).join(''), seat: cut(shell), pad: cut(see(round(0.50)))};
  })();

  const FLANK = face(...arm(WIDE), ...rim, ...hem, [WIDE, 0, LOW]);
  const band = (z, wide) => face(...SIDE.map(([x, y], i) => [x, y, z + wide * Math.sin(Math.PI * i / (SIDE.length - 1)) ** 0.7]), ...SIDE.map(([x, y]) => [x, y, z]).reverse());
  const SLIP = face([0, 0, 0.785], [0.06, 0, 0.785], [0.06, 0, 0.741], [WIDE - 0.06, 0, 0.741], [WIDE - 0.06, 0, 0.785], [WIDE, 0, 0.785], [WIDE, 0, LOW], [0, 0, LOW]);
  const FRONT_FACE = face([0, 0, 0.785], ...arm(0), ...arm(WIDE).reverse(), [WIDE, 0, LOW], [0, 0, LOW]);
  // The case as one bent tube: from the tail down, along the hem, round the keys and up the far arm.
  const CASE = line(rim.at(-1), ...hem, [WIDE, 0, LOW], [0, 0, LOW], ...arm(0));
  const well = inset(0.045), [plate, edge] = [0.062, 0.125].map(by => inset(by).map(([x, y]) => [x, Math.max(0.36, y)]));
  const DECK = face(...flat(PLAN, TOP), [0, 0.24, TOP]);
  const struts = [[0.36, 0.30], [0.62, 0.60], [0.93, 0.90], [1.2, 1.17]].map(([x, u]) => {
    const end = edge.filter(p => p[1] > 0.7 && p[0] > 0.3).reduce((best, p) => Math.abs(p[0] - u) < Math.abs(best[0] - u) ? p : best);
    return face([x - 0.011, 0.5, HARP], [x + 0.011, 0.5, HARP], [end[0] + 0.011, end[1] + 0.03, HARP], [end[0] - 0.011, end[1] + 0.03, HARP]); }).join('');
  const holes = edge.map((p, i) => [p, plate[i]]).filter((_, i) => i > 14 && i < 74 && i % 5 === 0).map(([[a, b],
    [c, d]]) => cut(see(Array.from({length: 12}, (_, k) => [(a + c) / 2 + 0.018 * Math.cos(k * Math.PI / 6), (b + d) / 2 + 0.018 * Math.sin(k * Math.PI / 6), HARP])))).join('');

  const floor = {d: 'M-1000 0H1000', role: 'ground', tier: 1};
  // The dark opening of the case as the lid mirrors it: for each depth, the stretch of lid from which the opening is seen.
  const OPEN = (() => {
    const hole = [...well, [0.045, 0.27], [WIDE - 0.045, 0.27]], eye = mirrored(EYE), near = [], far = [];
    const seen = (r, y) => { if (!inside([r, y])) return false; const p = lid(r, y), k = (TOP - eye[2]) / (p[2] - eye[2]);
      return inside([eye[0] + (p[0] - eye[0]) * k, eye[1] + (p[1] - eye[1]) * k], hole); };
    for (let i = 0; i <= 60; i++) {
      const y = mix(LIP + 0.001, 2.72, i / 60), hit = Array.from({length: 60}, (_, k) => 0.004 + 1.6 * k / 60).filter(r => seen(r, y));
      if (!hit.length) continue;
      let [r, past] = [hit.at(-1), hit.at(-1) + 0.03];
      for (let k = 0; k < 7; k++) { const half = (r + past) / 2; if (seen(half, y)) r = half; else past = half; }
      near.push(lid(hit[0], y));
      far.unshift(lid(r, y));
    }
    return near.length ? face(...near, ...far) : '';
  })();
  const sail = [
    {d: face(...LID), role: 'body', tint: 0.84, tier: 1},
    {d: RIMS, role: 'ledge', tier: 2, tube: ''},
    {d: face(...LID), role: 'dusk', tier: 2, o: 1},
    {d: face(...SAIL.filter(p => p[0] > 0.9).map(([r, y]) => lid(Math.min(r, 1.13), y)), ...SAIL.filter(p => p[0] > 0.9).map(([, y]) => lid(0.98, y)).reverse()), role: 'glint', tier: 3,
      o: 0.9},
    {d: OPEN, role: 'shade', tier: 2, flat: true, o: 0.75},
  ];
  const harp = [
    {d: DECK, role: 'body', tier: 1, tube: CASE},
    {d: '', tube: run(...arm(WIDE), ...rim), role: 'line', tier: 2},
    {d: face(...flat(well, TOP), [0.045, 0.27, TOP], [WIDE - 0.045, 0.27, TOP]), role: 'plane', tier: 2, tube: ''},
    {d: face(...flat(plate, HARP), ...flat(edge, HARP).reverse()) , role: 'accent', matte: true, tier: 2, o: 0.68, tube: ''},
    {d: struts, role: 'accent', matte: true, tier: 2, o: 0.68, tube: ''},
    {d: holes, role: 'dark', tier: 3},
    {d: STRINGS.slice(CROSS).map(s => hair(s.ends, 0.32)).join(''), role: 'glint', tier: 2, o: 1.5},
    {d: STRINGS.slice(0, CROSS).map(s => hair(s.ends, 0.5)).join(''), role: 'glint', tier: 2, o: 2},
    {d: STRINGS.filter((_, i) => i % 7 === 3).map(s => s.line).join(''), role: 'seam', tier: 2, tube: ''},
  ];
  const prop = [{d: line([1.545, 0.98, TOP], lid(1.22, 0.98)), role: 'limb', tier: 1}, {d: line([1.545, 0.98, TOP], lid(1.22, 0.98)), role: 'thread', tier: 3}];
  const DESK = face([0.36, 0.31, TOP], [1.21, 0.31, TOP], [1.18, 0.50, TOP], [0.39, 0.50, TOP]);
  const front = [
    {d: FLANK, role: 'body', tier: 1, tube: ''},
    {d: FRONT_FACE + SLIP, role: 'body', tier: 1, tube: ''},
    {d: face([0, 0.24, TOP], [WIDE - 0.06, 0.24, TOP], [WIDE - 0.06, 0.222, 0.945], [0.06, 0.222, 0.945], [0.06, 0, 0.78], ...arm(0)), role: 'dusk', tier: 2, o: 0.5},
    {d: FLANK, role: 'dusk', tier: 2, o: 0.5},
    {d: face([WIDE, 0, 0.775], ...SIDE.map(([x, y], i) => [x, y, 0.80 + 0.03 * Math.min(1, i / 9)]), ...hem, [WIDE, 0, LOW]), role: 'dusk', tier: 2, o: 0.6},
    {d: band(0.93, 0.055), role: 'glint', tier: 2, o: 3},
    // Desk folded flat, stretcher, fallboard and the arm on the far side.
    {d: DESK, role: 'glint', tier: 2, o: 1.6},
    {d: face([FIRST - 0.03, 0.222, 0.945], [LAST + 0.03, 0.222, 0.945], [LAST + 0.03, BACK + 0.002, BED], [FIRST - 0.03, BACK + 0.002, BED]), role: 'dark', tier: 2, tube: ''},
    {d: face([FIRST - 0.004, 0, 0.741], [LAST + 0.004, 0, 0.741], [LAST + 0.004, BACK + 0.004, 0.757], [FIRST - 0.004, BACK + 0.004, 0.757]), role: 'dark', tier: 2, tube: ''},
    {d: face(...arm(0.06), [0.06, 0.24, 0.775], [0.06, 0, 0.775]), role: 'dusk', tier: 2, o: 0.8},
    {d: KEYS.filter(k => !k.black).map(k => k.top).join(''), role: 'ledge', tier: 1, tube: line([FIRST, FRONT, BED], [LAST, FRONT, BED])},
    {d: KEYS.filter(k => !k.black).map(k => k.top).join(''), role: 'glint', tier: 2, o: 2.2},
    {d: face([FIRST, FRONT, BED], [LAST, FRONT, BED], [LAST, FRONT, BED - LIPS], [FIRST, FRONT, BED - LIPS]), role: 'shade', tier: 2, o: 0.55},
    {d: KEYS.filter(k => k.black).map(k => k.block).join(''), role: 'figure', tier: 2, tube: ''},
    {d: KEYS.filter(k => k.black).map(k => k.top).join(''), role: 'glint', tier: 3, o: 0.9},
    {d: SLIP, role: 'dusk', tier: 2, o: 0.4},
    {d: face(...arm(WIDE - 0.045), ...arm(WIDE).reverse()), role: 'glint', tier: 2, o: 3.2},
    // Hairlines between the white keys, for the pencil. Every piece is one straight line, because the other looks would fill a bent one.
    {d: Array.from({length: 53}, (_, i) => { const x = FIRST + i * PITCH, back = KEYS.some(k => k.black && Math.abs(k.x - x) < 0.006) ? NOTCH : BACK;
      return line([x, FRONT, BED - LIPS], [x, FRONT, BED]) + line([x, FRONT, BED], [x, back, BED]); }).join('') + line([FIRST, FRONT, BED],
      [LAST, FRONT, BED]) + line([FIRST, BACK, BED], [LAST, BACK, BED]), role: 'spoke', tier: 2, tube: ''},
  ];
  const stool = [
    {d: STOOL.legs, role: 'dark', tier: 2, tube: ''},
    {d: STOOL.legs, role: 'contour', fine: true, tier: 1, tube: ''},
    {d: STOOL.seat, role: 'body', tint: 0.10, tier: 2, tube: ''},
    {d: STOOL.seat, role: 'dusk', tier: 2, o: 0.9},
    {d: STOOL.pad, role: 'glint', tier: 2, o: 1.6},
    {d: STOOL.seat, role: 'contour', fine: true, tier: 1, tube: ''},
  ];
  const drawn = [
    {d: face(...LID), role: 'contour', tier: 1, hide: DECK + FLANK},
    {d: run(...arm(WIDE)) + run(...rim) + run(...arm(0)), role: 'contour', tier: 1},
    {d: line(rim.at(-1), hem[0]) + run(...flat(PLAN.slice(TURN, -4), TOP)), role: 'contour', fine: true, tier: 1, hide: face(...LID)},
    {d: run(...hem.slice().reverse()) , role: 'contour', tier: 1},
    {d: DESK, role: 'contour', fine: true, tier: 1, tube: ''},
    {d: SLIP, role: 'contour', fine: true, tier: 1},
    {d: line([0.06, 0.24, TOP], [WIDE - 0.06, 0.24, TOP]) + line([0.06, 0.222, 0.945], [WIDE - 0.06, 0.222, 0.945]), role: 'contour', fine: true, tier: 1},
  ];

  // Who plays. A part with one or two pitches is a drum or an effect and stays off the keyboard, unless nobody else is there.
  // A song that only knows how loud its parts are has one pitch for everything, so each part gets a key of its own.
  const scores = new WeakMap(), HUES = 9;
  function played(sound) {
    if (scores.has(sound)) return scores.get(sound);
    const keys = KEYS.map(() => []), kinds = sound.notes.map(notes => new Set(notes.map(note => note[2])).size), pitched = kinds.some(k => k > 2);
    const parts = kinds.map((k, part) => part).filter(part => kinds[part] > (pitched ? 2 : 0)), single = new Set(parts.flatMap(part => sound.notes[part].map(note => note[2]))).size < 2;
    parts.forEach((part, i) => {
      const own = KEYS.reduce((best, k, key) => !k.black && Math.abs(key - 87 * (i + 0.5) / parts.length) < Math.abs(best - 87 * (i + 0.5) / parts.length) ? key : best, 2);
      for (const [start, long, pitch, velocity] of sound.notes[part]) {
        let key = single ? own : pitch - 21;
        while (key < 0) key += 12;
        while (key > 87) key -= 12;
        keys[key].push({start, end: start + Math.max(0.09, long), part, force: velocity / 127});
      }
    });
    // A key has to come up before it can go down again.
    for (const list of keys) { list.sort((a, b) => a.start - b.start);
      list.forEach((note, i) => { if (list[i + 1]) note.end = Math.max(note.start + 0.05, Math.min(note.end, list[i + 1].start - 0.05)); }); }
    // The strings each hue has played so far, in the order they were first struck.
    const count = sound.score.parts.length, hueOf = note => Math.floor(note.part / count * HUES);
    const first = keys.map((list, key) => ({...list[0], key})).filter(note => note.start !== undefined).sort((a, b) => a.start - b.start);
    const warm = Array.from({length: HUES}, (_, hue) => first.filter(note => hueOf(note) === hue))
      .map((seen, hue) => ({hue, seen, parts: [...new Set(seen.map(note => note.part))]})).filter(w => w.seen.length);
    scores.set(sound, {keys, warm});
    return scores.get(sound);
  }
  const clip = x => Math.max(0, Math.min(1, x));
  function sounding(sound, t) {
    const out = [], count = sound.score.parts.length;
    played(sound).keys.forEach((list, key) => {
      let lo = 0, hi = list.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].start <= t) lo = mid + 1; else hi = mid; }
      for (let i = lo - 1; i >= Math.max(0, lo - 5); i--) {
        const {start, end, part, force} = list[i], weight = sound.weight[part];
        if (weight < 0.02) continue;
        const age = t - start, gone = Math.max(0, t - end), down = weight * clip(age / 0.03) * (1 - clip(gone / 0.12)) ** 2,
          ring = weight * (0.45 + 0.55 * force) * Math.exp(-age * (0.45 + 1.1 * key / 87) - gone * 2.1) * clip(age / 0.02);
        if (down > 0.01 || ring > 0.03) out.push({key, tint: part / count, down, ring, strike: Math.exp(-age * 7), level: sound.level(part, t)});
        break;
      }
    });
    return out;
  }

  // Every string that has been played keeps some warmth, so the harp and its mirror image fill with colour and cool at the end.
  function warmth(sound, t, image, strong) {
    const struck = key => image ? sheen(STRINGS[key].image.ends, 5) : hair(STRINGS[key].ends, 0.5);
    return played(sound).warm.map(({hue, seen, parts}) => ({
      d: seen.filter(note => note.start <= t && (!image || STRINGS[note.key].image)).map(note => struck(note.key)).join(''),
      role: 'light', small: true, tier: 2, tube: image ? '' : undefined, tint: (hue + 0.5) / HUES, o: strong * Math.max(...parts.map(part => sound.weight[part])),
    })).filter(p => p.d && p.o > 0.01);
  }

  Loom.forms.piano = {
    about: 'A concert grand with its lid open that plays the song by itself. Each key that goes down is a real note of the song, and its string rings under the lid until it dies away.',
    box: [800, 560], fill: [0.95, 0.96], at: 0.55, ground: 0,
    shots: [{}, {size: [2.3, 2.1], x: 0.72, sun: {at: 0.22, size: 0.6, high: 0.12}}, {size: 0.42, x: 0.30, sun: {at: 0.60, size: 1.25}}],
    draw({sound, t, grown = 0, full = 0, ebb = 0}) {
      const now = sounding(sound, t), warm = (0.12 + 0.20 * grown + 0.14 * full) * (1 - 0.85 * ebb), out = [floor, ...stand, ...sail, ...warmth(sound, t, true, warm * 0.35)];
      const swing = (place, wide, o, tint, rest) => ({d: SWING, role: 'accent', tier: 2, tint, m: place(wide), o: clip(o), tube: '', ...rest});
      // On the lacquer the light is wide and soft. It has no core, so it never looks like a second set of strings.
      for (const {key, ring, tint} of now) if (STRINGS[key].image) {
        const {place} = STRINGS[key].image;
        if (ring > 0.15) out.push(swing(place, 7 + 20 * ring, 0.20 * ring, tint), swing(place, 4 + 11 * ring, 0.26 * ring, tint));
        out.push(swing(place, 2 + 5 * ring, 0.34 * ring, tint, {tube: SWING, role: 'light', small: true}));
      }
      out.push(...harp, ...warmth(sound, t, false, warm));
      // A string swings widest when it is struck. Glass has a tube of its own for it.
      for (const {key, ring, tint} of now) {
        const {place, line} = STRINGS[key];
        if (ring > 0.15) out.push(swing(place, 4 + 9 * ring, 0.42 * ring, tint));
        out.push({d: line, role: 'thread', tier: 3, tint, o: clip(1.3 * ring)}, swing(place, 0.9 + 3 * ring, 1.5 * ring, tint, {tier: 1}),
          {d: '', tube: line, role: 'accent', tier: 2, tint, o: clip(1.3 * ring)});
      }
      out.push(...prop, ...front);
      // A key takes the light of its part, brightest at the stroke, and the lacquer behind it mirrors that light until it is lost in the dark.
      for (const {key, down, strike, tint, level} of now) if (down > 0.01) {
        const {black, block, top, glow, press} = KEYS[key], d = black ? block : top, m = press(5 * down), shine = down * clip(0.6 + 0.4 * level + 0.4 * strike);
        const lit = {role: 'accent', tier: 2, tint, tube: ''};
        out.push(...glow.map(g => ({...lit, d: g, o: (0.17 + 0.13 * strike) * shine})), {d, role: 'mass', tier: 2, tint, m, o: down});
        out.push({...lit, d, tier: 1, m, o: shine * (0.5 + 0.5 * strike)});
      }
      out.push(...stool, ...drawn);
      return out;
    },
  };
})();
