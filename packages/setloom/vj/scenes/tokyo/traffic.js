/* SPDX-License-Identifier: AGPL-3.0-only */
// Vehicles as somebody sees them who stands beside the road on a wet night. They take the place of those in cars.js when the night with its own programs is on; every other hour keeps the old ones.
//
// A body is one smooth form. What is cut into it or let into it (gaps, windows, black trim, the ribs of a roof) is drawn into a map at the start, one for each side, and read by the shader. A gap is
// thinner than a pixel most of the time, and a map gets smaller copies of itself, so nothing flickers when a car drives away. What has a depth of its own (lamps, wheels, mirrors, seats, a driver) is modelled.
// Windows are holes. One looks through a car and sees the street on its other side.
//
// A car looks towards +x and stands on y = 0; +z is its right side. Metres and seconds.
Tokyo.traffic = (() => {
  const {HEAD, SHADE, V, Model, rgb} = Tokyo, {abs, min, max, sin, cos, sqrt, PI, hypot, round} = Math, TAU = PI * 2;
  const mix = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => min(b, max(a, x)), soft = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const KINDS = ['paint', 'trim', 'rubber', 'rim', 'chrome', 'tail', 'head', 'blink', 'plate', 'cloth', 'skin', 'box', 'led', 'mirror', 'hollow', 'stop'], kind = name => KINDS.indexOf(name);
  // How many lamps of the street a body mirrors, how large the maps are, and which piece of a map belongs to which side.
  const LIGHTS = 16, MAP = [1536, 768], SIDE = {side: 0, rear: 1, front: 2, top: 3};

  // ================ Form.
  // A curve through points [x, y] that does not swing over them.
  const curve = P => {
    const n = P.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
    m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])); m.push(d[n - 2]);
    return x => {
      if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1];
      let i = 0; while (x > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return P[i][1] * (2 * t3 - 3 * t2 + 1) + h * m[i] * (t3 - 2 * t2 + t) + P[i + 1][1] * (3 * t2 - 2 * t3) + h * m[i + 1] * (t3 - t2);
    };
  };
  const smax = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * .25; };
  // The skin of a body, given by how high it is at every x, where it ends in front and behind at every y, and how wide it is at both. k and ke: how round its edges are, along the roof and at the
  // corners. crown: how much the roof falls to its sides, bow and bowR: how much front and rear are bent in plan.
  function form({top, front, rear, half, k, ke = k, crown = .05, bow = .12, bowR = .06}) {
    const f = (x, y, z) => { const s = abs(z), w = half(x, y), q = s / w; return smax(smax(smax(s - w, y - top(x) + crown * q * q, k), x - front(y) + bow * q * q * q, ke), rear(y) - x + bowR * q * q * q, ke); };
    // Goes outwards along one line until it leaves the body.
    const leave = (g, a, b) => { for (let i = 0; i < 17; i++) { const m = (a + b) / 2; g(m) > 0 ? b = m : a = m; } return a; };
    const E = .004, skin = (p, lift) => {
      const [x, y, z] = p, n = V.norm([f(x + E, y, z) - f(x - E, y, z), f(x, y + E, z) - f(x, y - E, z), f(x, y, z + E) - f(x, y, z - E)]);
      return [lift ? [x + n[0] * lift, y + n[1] * lift, z + n[2] * lift] : p, n];
    };
    const side = (x, y, lift = 0, s = 1) => {
      const w = half(x, y), t = y - top(x), a = x - front(y), b = rear(y) - x;
      return skin([x, y, s * leave(z => { const q = z / w; return smax(smax(smax(z - w, t + crown * q * q, k), a + bow * q * q * q, ke), b + bowR * q * q * q, ke); }, 0, w + .05)], lift);
    };
    const over = (x, z, lift = 0) => skin([x, leave(y => f(x, y, z), .7, top(x) + .05), z], lift), ahead = (y, z, lift = 0) => skin([leave(x => f(x, y, z), 0, front(y) + .05), y, z], lift);
    const behind = (y, z, lift = 0) => skin([-leave(x => f(-x, y, z), 0, .05 - rear(y)), y, z], lift);
    // Round a corner: `a` goes from straight behind (0) to straight aside, and the same in front with `way` = 1.
    const corner = (y, a, lift = 0, s = 1, way = -1) => {
      const x = way < 0 ? rear(y) + .30 : front(y) - .30, z = half(x, y) - .30, d = way * cos(a), e = sin(a), r = leave(r => f(x + d * r, y, z + e * r), 0, .8);
      return skin([x + d * r, y, s * (z + e * r)], lift);
    };
    return {side, over, ahead, behind, corner};
  }

  // ================ Maps. Red is the height, a grey of 128 being the skin and one step a tenth of a millimetre. Green is how far a place lies inside a window, blue is black trim.
  const EDGE = .04, STEPS = [.036, .028, .020, .013, .007, .003];
  function plan(g, [px, py, pw, ph], [u0, u1, v0, v1]) {
    const path = (P, r = 0, closed = true) => {
      g.beginPath(); const n = P.length;
      if (closed) { g.moveTo((P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2); P.forEach((p, i) => g.arcTo(...p, ...P[(i + 1) % n], r)); g.closePath(); }
      else { g.moveTo(...P[0]); for (let i = 1; i < n - 1; i++) g.arcTo(...P[i], ...P[i + 1], r); g.lineTo(...P[n - 1]); }
    };
    const line = (how, w, colour) => { g.globalCompositeOperation = how; g.lineWidth = w; g.strokeStyle = `rgb(${colour})`; g.stroke(); }, fill = (how, colour) => { g.globalCompositeOperation = how; g.fillStyle = `rgb(${colour})`; g.fill(); };
    g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip(); const sx = pw / (u1 - u0), sy = ph / (v1 - v0); g.setTransform(sx, 0, 0, sy, px - u0 * sx, py - v0 * sy); g.lineJoin = g.lineCap = 'round';
    const q = {
      // Where two sheets of metal meet.
      gap(P, r = 0, closed = false, w = .005) { path(P, r, closed); line('darken', w * 3.4, '112,255,255'); line('darken', w * 2.2, '78,255,255'); line('darken', w * 1.1, '4,255,255'); return q; },
      // A window. Outside its edge the green rises from nothing, inside it goes on to full.
      glass(P, r = .05) {
        path(P, r); const green = d => round((.5 + d / EDGE / 2) * 255);
        for (const d of STEPS) line('lighten', d * 2, `0,${green(-d)},0`);
        fill('lighten', '0,255,0'); g.save(); g.clip(); for (const d of STEPS) line('darken', d * 2, `255,${green(d)},255`); g.restore(); return q;
      },
      trim(P, r = 0) { path(P, r); fill('lighten', '0,0,255'); return q; },
      // Something pressed out of the sheet, or with a negative height into it. Metres.
      press(P, h, r = .02, closed = true, wide = .02) {
        const at = k => `${round(128 + h * 1e4 * k)},${h > 0 ? '0,0' : '255,255'}`, how = h > 0 ? 'lighten' : 'darken'; path(P, r, closed);
        if (closed) { line(how, .020, at(.25)); line(how, .010, at(.6)); fill(how, at(1)); } else for (const [k, v] of [[1.8, .2], [1.3, .6], [.8, 1]]) line(how, wide * k, at(v)); return q;
      },
      done() { g.restore(); },
    };
    return q;
  }
  const box = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]];

  // ================ The modeller. A corner knows its kind, three numbers of that kind, and its place on a map or in a lamp.
  class Body extends Model {
    constructor(o) { super(); this.o = o; this.F = form(o.form); this.mark = [0, 0, 0]; this.panes = []; }
    of(name, a = 0, b = 0, c = 0) { this.now = kind(name); if (this.now < 0) throw new Error(`A car has no ${name}`); this.mark = [a, b, c]; return this; }
    vertex(p, n, uv, ao) { const i = super.vertex(p, n, uv, ao); this.e.splice(-3, 3, ...this.mark); return i; }
    weave(ids, a, flip) { const b = ids.length / (a + 1) - 1; for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const k = j * (a + 1) + i, [p, q, r, s] = [ids[k], ids[k + 1], ids[k + a + 2], ids[k + a + 1]]; flip ? this.i.push(p, r, q, p, s, r) : this.i.push(p, q, r, p, r, s); } return this; }
    // One side of the body as a net. `at(i, j)` gives the point with its normal and its two measures on the map.
    net(side, a, b, at, flip) {
      const {x: [x0, x1], H, Z} = this.o.span, third = (z, k) => (k + clamp((z + Z) / (2 * Z), .002, .998)) / 3, ids = []; this.of('paint', this.o.layer + (side === 'side' ? 0 : 1), SIDE[side]);
      const uv = {side: ([x, y]) => [(x - x0) / (x1 - x0), y / H], rear: ([, y, z]) => [third(z, 0), y / H], front: ([, y, z]) => [third(z, 1), y / H], top: ([x, , z]) => [third(z, 2), (x - x0) / (x1 - x0)]}[side];
      for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const [p, n] = at(i, j); ids.push(this.vertex(p, n, uv(p))); } return this.weave(ids, a, flip);
    }
    // The whole skin. Neighbours lie over each other by two centimetres at the edges, where both show plain paint.
    skin() {
      const {F, o} = this, {top, front, rear, half, k, ke = k, crown = .05, bow = .12, bowR = .06} = o.form, low = o.low, close = t => mix(t, .5 - .5 * cos(PI * t), .72), M = .020;
      const rows = (y0, y1, n, more = []) => [...new Set([...Array.from({length: n + 1}, (_, i) => mix(y0, y1, close(i / n))), ...more.filter(y => y > y0 + .004 && y < y1 - .004)])].sort((a, b) => a - b);
      { const a = 46, b = 26, all = []; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) {
        let y = mix(low, 1, close(j / b)), x = 0; for (let q = 0; q < 4; q++) { x = mix(rear(y) + bowR + ke * .25 - M, front(y) - bow - ke * .25 + M, close(i / a)); y = mix(low, top(x) - crown - k * .25 + M, close(j / b)); }
        all.push(F.side(x, y)); }
      this.net('side', a, b, (i, j) => all[j * (a + 1) + i], false).net('side', a, b, (i, j) => { const [p, n] = all[j * (a + 1) + i]; return [[p[0], p[1], -p[2]], [n[0], n[1], -n[2]]]; }, true); }
      // Front, rear and roof are the same on both halves, so only one is worked out.
      const halves = (side, a, list, point, flip) => {
        // The last row on every side dives under the neighbour, or the two would flicker through each other where they are equally high.
        const all = list.map((v, j) => Array.from({length: a + 1}, (_, i) => { const [p, n] = point(v, sin(i / a * PI / 2) ** .92), d = i === a || !j || j === list.length - 1 ? .005 : 0; return [V.sub(p, V.mul(n, d)), n]; }));
        this.net(side, a * 2, list.length - 1, (i, j) => { if (i >= a) return all[j][i - a]; const [p, n] = all[j][a - i]; return [[p[0], p[1], -p[2]], [n[0], n[1], -n[2]]]; }, flip);
      };
      halves('rear', 13, rows(low, top(rear(1) + .1) - ke * .25 + M, 26, o.rows?.rear), (y, u) => F.behind(y, u * (half(rear(y) + .1, y) - ke * .25 + M)), false);
      halves('front', 13, rows(low, top(front(o.nose ?? 1) - .1) - ke * .25 + M, 24, o.rows?.front), (y, u) => F.ahead(y, u * (half(front(y) - .1, y) - ke * .25 + M)), true);
      const from = rear(top(rear(1))) + ke * .25 - M, to = front(top(front(o.nose ?? 1.7) - .05)) - ke * .25 + M;
      halves('top', 10, rows(from, to, 38, o.rows?.top), (x, u) => F.over(x, u * (half(x, top(x)) - k * .25 + M)), false);
      return this;
    }
    // A sheet on the skin: `on(u, v, lift)`, both from 0 to 1. Its border sinks into the body, so that it has an edge.
    sheetOn(on, a, b, lift, flip, rim = .10) {
      const ids = [], line = n => [0, rim / 2, rim, ...Array.from({length: n - 1}, (_, i) => mix(rim, 1 - rim, (i + 1) / n)), 1 - rim, 1 - rim / 2, 1], U = line(a), W = line(b), h = t => min(1, min(t, 1 - t) / rim);
      for (const v of W) for (const u of U) {
        const k = sqrt(1 - (1 - h(u)) ** 2) * sqrt(1 - (1 - h(v)) ** 2), [p, n] = on(u, v, mix(-.006, lift, k)), e = .02, [pu] = on(min(1, u + e), v, 0), [qu] = on(max(0, u - e), v, 0), [pv] = on(u, min(1, v + e), 0), [qv] = on(u, max(0, v - e), 0);
        const su = V.norm(V.sub(pu, qu)), sv = V.norm(V.sub(pv, qv)), out = (t, d) => t < rim ? V.mul(d, -(1 - t / rim) * .8) : t > 1 - rim ? V.mul(d, (1 - (1 - t) / rim) * .8) : [0, 0, 0];
        ids.push(this.vertex(p, V.norm(V.add(n, V.add(out(u, su), out(v, sv)))), [u, v]));
      }
      return this.weave(ids, U.length - 1, flip);
    }
    // A round body: an egg with flattened sides, as mirrors, handles, heads and headrests are. `e` is how square it is, 2 is round.
    blob([x, y, z], [a, b, c], e = 2.6, n = 14, m = 8) {
      const p = (v, k) => Math.sign(v) * abs(v) ** (2 / k), ids = [];
      for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const t = (j / m - .5) * PI, s = i / n * TAU, q = [p(cos(t), e) * p(cos(s), e), p(sin(t), e), -p(cos(t), e) * p(sin(s), e)], N = V.norm(q.map((v, k) => Math.sign(v) * abs(v) ** (e - 1) / [a, b, c][k])); ids.push(this.vertex([x + q[0] * a, y + q[1] * b, z + q[2] * c], N)); }
      return this.weave(ids, n, false);
    }
    // A wheel. What turns on it is worked out in the shader from `uv`, so the tyre stays where it is and a fast rim is a blur, as on film.
    wheels() {
      const {R, axles, form: {half}, tyre = .165, rimR = .66, well = R + .045} = this.o;
      for (const [i, x] of axles.entries()) for (const s of [1, -1]) {
        const a0 = Math.asin(clamp((this.o.low - R) / well, -1, 1));
        const z = half(x, R) - .018, turn = (name, P, n = 40) => { this.of(name, i); const ids = []; for (const [r, h, nr, nh] of P) for (let q = 0; q <= n; q++) { const a = q / n * TAU, c = cos(a), d = sin(a); ids.push(this.vertex([x + c * r * R, R + d * r * R, s * (z + h)], [c * nr, d * nr, s * nh], [c * r, d * r])); } this.weave(ids, n, s > 0); };
        turn('rubber', [[.985, -tyre, 1, 0], [1, -tyre + .02, 1, 0], [1, -.028, 1, .1], [.985, -.012, .8, .6], [.95, -.002, .35, .94], [.86, .004, .1, 1], [.76, .002, -.1, 1], [rimR + .01, -.010, -.5, .86]]);
        turn('rim', [[rimR + .012, -.010, -.2, .98], [rimR - .01, -.014, -.7, .7], [rimR - .04, -.034, -.5, .86], [.40, -.030, .05, 1], [.24, -.016, .25, .97], [.18, -.006, .4, .9], [.0, -.002, 0, 1]]);
        // The dark house round it, and the lip of the metal over it.
        this.of('hollow'); { const ids = []; for (const h of [.02, -.30]) for (let q = 0; q <= 20; q++) { const a = mix(a0, PI - a0, q / 20); ids.push(this.vertex([x + cos(a) * well, R + sin(a) * well, s * (z + h)], [-cos(a), -sin(a), 0])); } this.weave(ids, 20, s > 0); ids.length = 0; for (const r of [well + .01, .3]) for (let q = 0; q <= 20; q++) { const a = mix(a0, PI - a0, q / 20); ids.push(this.vertex([x + cos(a) * r, R + sin(a) * r, s * (z - .27)], [0, 0, s])); } this.weave(ids, 20, s < 0); }
        const ids = []; this.of(this.o.lip ?? 'paint', this.o.layer, 4);
        for (const [r, l, k] of [[-.012, -.030, -1], [-.004, .003, -.5], [.010, .010, 0], [.028, .004, .5], [.036, -.004, .5]]) for (let q = 0; q <= 30; q++) { const a = mix(a0 + .02, PI - a0 - .02, q / 30), [p, n] = this.F.side(x + cos(a) * (well + r), max(this.o.low, R + sin(a) * (well + r)), l, s); ids.push(this.vertex(p, V.norm(V.add(n, V.mul([cos(a), sin(a), 0], k))))); } this.weave(ids, 30, s < 0);
      }
      return this;
    }
    // The floor, and what one sees through the windows: seats, a wheel, somebody who drives.
    cabin({floor = .42, seats, front, dash, wide = .62, driver = true}) {
      const {rear, front: nose, half} = this.o.form, {low} = this.o, a = rear(.5) + .06, b = nose(.5) - .10, w = half(0, .5) - .05;
      this.of('hollow').box((a + b) / 2, low - .06, 0, b - a - .3, .10, w * 1.35).box((a + b) / 2, floor - .10, 0, b - a - .1, .10, w * 1.45);
      const seat = (x, z, w, head = true, tall = .60) => { this.of('cloth', 0); this.blob([x + .20, floor + .22, z], [.25, .10, w], 4); this.at([x - .02, floor + .24 + tall / 2, z], () => this.blob([0, 0, 0], [.065, tall / 2, w], 3.6), .16, 'z'); if (head) for (const o of head === 2 ? [-w * .5, w * .5] : [0]) { this.blob([x - .125, floor + .36 + tall, z + o], [.045, .085, .115], 3); this.pipe([[x - .11, floor + .22 + tall, z + o - .04], [x - .12, floor + .33 + tall, z + o - .04]], .007, 5).pipe([[x - .11, floor + .22 + tall, z + o + .04], [x - .12, floor + .33 + tall, z + o + .04]], .007, 5); } };
      for (const [x, z, w, head, tall] of seats) seat(x, z, w, head, tall);
      this.of('cloth', 1); this.at([dash[0], dash[1] - .20, 0], () => this.blob([0, 0, 0], [.20, .20, wide], 4)); this.at([dash[0] - .06, dash[1] + .0, front[1]], () => this.blob([0, 0, 0], [.12, .06, .17], 3));
      const hub = [dash[0] - .27, dash[1] - .03, front[1]], ring = Array.from({length: 21}, (_, i) => { const t = i / 20 * TAU; return [hub[0] - sin(t) * .175 * .42, hub[1] + sin(t) * .175 * .9, hub[2] + cos(t) * .175]; }); this.of('cloth', 1).pipe(ring, .014, 6).pipe([hub, [hub[0] + .2, hub[1] - .1, hub[2]]], .03, 6);
      if (!driver) return this;
      // Hips, a back, a neck and a head, and two arms that end at the rim.
      const [x, z] = front, y = floor + .32; this.of('cloth', 2); this.at([x + .045, y + .24, z], () => this.blob([0, 0, 0], [.125, .30, .205], 2.7), .12, 'z'); this.pipe([[x + .1, y + .02, z - .1], [x + .5, y + .04, z - .11]], .075, 8).pipe([[x + .1, y + .02, z + .1], [x + .5, y + .04, z + .11]], .075, 8);
      for (const s of [-1, 1]) this.pipe([[x + .02, y + .42, z + s * .19], [x + .13, y + .22, z + s * .25], [hub[0] - .02, hub[1] + .03, z + s * .16]], t => .055 - .02 * t, 8, true);
      this.of('skin', 0).pipe([[x + .00, y + .48, z], [x + .03, y + .62, z]], .052, 8); this.blob([x + .045, y + .705, z], [.095, .122, .078], 2.2); this.of('cloth', 3).blob([x + .022, y + .735, z], [.098, .115, .086], 2.3); for (const s of [-1, 1]) this.of('skin', 0).blob([hub[0] - .02, hub[1] + .03, z + s * .165], [.045, .045, .03], 2.2);
      return this;
    }
    // A number plate, let into its place. `n` is its picture.
    plate(x, y, way, n, tilt = 0) { this.of('hollow').box(x - way * .004, y - .087, 0, .012, .174, .338); this.of('plate', n, way < 0 ? 1 : 0); this.at([x + way * .006, y, 0], () => this.quad([-.165, -.0825, 0], [.165, -.0825, 0], [.165, .0825, 0], [-.165, .0825, 0]), way * PI / 2); return this; }
    // The glass of a mirror. It looks back.
    looking(x, y0, y1, z, w) { return this.of('mirror').quad([x, y0, z - w], [x, y0, z + w], [x, y1, z + w], [x, y1, z - w]); }
    wiper(from, to, r = .008) { return this.of('trim', 255).pipe([from, V.add(V.mix(from, to, .45), [r * .5, r, 0]), to], r, 5, true); }
  }
  // A sheet between two corners of a side, given in the two measures of that side. `on` is one of the ways of a form.
  const patch = (on, a, b, c, d) => (u, v, lift) => on(mix(mix(a[0], b[0], u), mix(d[0], c[0], u), v), mix(mix(a[1], b[1], u), mix(d[1], c[1], u), v), lift);

  // ================ The four of them. `span` is what the maps cover. `tail` and `head`: the middle of a lamp as [x, y, z], for its glow and for what it throws on the body.
  const TYPES = {
    // ---- As large as the law for small cars lets a van be, and as square.
    van: {
      span: {x: [-1.76, 1.78], H: 2.0, Z: .80}, low: .235, R: .272, axles: [-1.12, 1.29], rim: 0, nose: 1.72, privacy: .28, tail: [-1.67, .87, .675], head: [1.63, .80, .56], stop: 1,
      form: {
        k: .085, ke: .085, crown: .030, bow: .085, bowR: .022,
        top: curve([[-1.72, 1.80], [-1.55, 1.866], [-1.1, 1.888], [-.2, 1.897], [.55, 1.880], [.90, 1.830], [1.10, 1.760], [1.30, 1.66]]),
        front: curve([[.22, 1.635], [.34, 1.685], [.50, 1.70], [.62, 1.688], [.90, 1.668], [.975, 1.625], [1.05, 1.49], [1.12, 1.395], [1.76, 1.025], [1.92, .93]]),
        rear: curve([[.22, -1.640], [.30, -1.678], [.485, -1.690], [.525, -1.668], [.56, -1.652], [.98, -1.650], [1.02, -1.640], [1.70, -1.572], [1.745, -1.582], [1.80, -1.572], [1.9, -1.55]]),
        half: (x, y) => .7375 - .078 * soft(.96, 1.92, y) - .006 * soft(.875, .905, y) + .006 * soft(.70, .82, y) * soft(.92, .84, y) - .022 * soft(.46, .22, y) - .035 * soft(.95, 1.75, x) - .010 * soft(-1.2, -1.7, x),
      },
      rows: {rear: [.29, .47, .485, .505, .525, .545, .56, .98, 1.0, 1.02, 1.70, 1.725, 1.745, 1.77], front: [.62, .93, .955, .975, 1.0, 1.025, 1.05, 1.08, 1.12]},
      draw(side, rear, front, top) {
        const B = .985, T = 1.655;
        side.trim([[-.60, B - .022], [1.27, B + .01], [.87, T + .028], [-.60, T + .028]], .03).glass([[.31, B], [1.185, B + .02], [.835, T], [.31, T]], .035).glass([[-.51, B], [.215, B], [.215, T], [-.51, T]], .035).glass([[-1.44, B], [-.60, B], [-.60, T], [-1.385, T]], .05)
          .gap([[.262, T + .024], [.262, .372], [.90, .372], [.945, .56], [1.10, .69], [1.205, .80], [1.255, 1.0]], .05).gap([[-.552, T + .024], [-.552, .372], [.262, .372]], .04).gap([[-1.77, .525], [-1.42, .525]]).gap([[1.80, .665], [1.56, .665], [1.50, .60]], .03)
          .trim(box(-1.60, -.57, .908, .926), .004).press(box(-1.60, -.57, .906, .928), -.009, .004).press(box(.315, .475, .845, .895), -.010, .022).press(box(.075, .235, .845, .895), -.010, .022).trim(box(-.80, .99, .20, .305), .02).trim([[1.02, B + .02], [1.20, B + .02], [1.075, B + .22]], .02);
        rear.glass([[-.592, 1.062], [.592, 1.062], [.548, 1.655], [-.548, 1.655]], .075).gap([[-.612, .548], [.612, .548], [.607, 1.0], [.572, 1.725], [-.572, 1.725], [-.607, 1.0]], .05, true).press(box(-.225, .225, .640, .872), -.0115, .025).trim(box(-.27, .27, .876, .926), .012).trim(box(-.80, .80, .16, .345)).trim(box(-.44, .44, .478, .512), .012)
          .press([[-.60, .985], [.60, .985]], .005, 0, false, .016).gap([[-.80, .525], [.80, .525]], 0, false, .004);
        front.glass([[-.605, 1.145], [.605, 1.145], [.535, 1.700], [-.535, 1.700]], .07).trim(box(-.66, .66, 1.058, 1.135), .02).gap([[-.80, .665], [-.50, .665], [-.44, .70], [.44, .70], [.50, .665], [.80, .665]], .03).gap([[-.655, .92], [-.60, 1.05]]).gap([[.655, .92], [.60, 1.05]]).trim(box(-.42, .42, .735, .80), .03).press(box(-.42, .42, .735, .80), -.010, .03).trim(box(-.44, .44, .33, .47), .05).press(box(-.44, .44, .33, .47), -.010, .05).trim(box(-.80, .80, .16, .285));
        for (const z of [-.44, -.15, .15, .44]) top.press([[z, -1.40], [z, .52]], .0055, 0, false, .034); for (const s of [-1, 1]) top.gap([[s * .600, -1.56], [s * .597, .86]], 0, false, .009); top.glass([[-.52, 1.06], [.52, 1.06], [.52, 1.4], [-.52, 1.4]], .02);
      },
      build(m) {
        const {F} = m; m.skin().wheels().cabin({floor: .50, dash: [1.12, 1.09], front: [.38, .33], seats: [[.33, .33, .23, 1, .58], [.33, -.33, .23, 1, .58], [-.60, 0, .56, 2, .48]]});
        for (const s of [1, -1]) {
          const wrap = (y0, y1, a0, a1) => (u, v, l) => F.corner(mix(y0, y1, v), mix(a0, a1, u), l, s);
          m.of('tail', 1, 17, 40).sheetOn(wrap(.665, 1.055, .545, .955), 6, 8, .012, s < 0, .07); m.of('stop', 2, 14, 4).sheetOn(patch((z, y, l) => F.behind(y, s * z, l), [.44, .395], [.60, .395], [.60, .43], [.44, .43]), 4, 1, .005, s < 0, .2);
          m.of('head', 1, 26, 24).sheetOn((u, v, l) => F.corner(mix(.685, .895, v), mix(.20, .86, u) - .06 * v, l, s, 1), 8, 6, .010, s > 0, .07); m.of('blink', 1, 8, 4).sheetOn(patch((x, y, l) => F.side(x, y, l, s), [1.50, .735], [1.57, .735], [1.57, .765], [1.50, .765]), 2, 1, .006, s < 0, .2);
          for (const x of [.395, .155]) { const [p] = F.side(x, .872, .016, s); m.of('paint', m.o.layer, 4).blob(p, [.085, .015, .013], 3, 12, 6); }
          // The mirror stands off the door on a short foot.
          m.of('trim', 255).pipe([[1.13, 1.035, s * .70], [1.145, 1.05, s * .775]], .024, 8).blob([1.15, 1.115, s * .835], [.055, .115, .083], 3.4); m.looking(1.092, 1.025, 1.205, s * .836, .064);
        }
        const [g] = F.behind(.76, 0); m.plate(g[0] - .004, .750, -1, 0); m.of('trim', 255).blob([g[0] - .010, .892, 0], [.020, .017, .255], 4); m.of('stop', 1, 18, 3).sheetOn(patch((z, y, l) => F.behind(y, z, l), [-.10, 1.690], [.10, 1.690], [.10, 1.715], [-.10, 1.715]), 4, 1, .006, false, .2);
        m.plate(F.ahead(.56, 0)[0][0] + .006, .565, 1, 0); m.of('trim', 255); const w = F.behind(1.085, .02, .024)[0], e = F.behind(1.125, -.50, .018)[0]; m.wiper(w, e, .008).blob(w, [.022, .022, .024], 2.6);
        for (const [z0, z1] of [[.10, -.46], [.56, .02]]) m.wiper(F.ahead(1.10, z0, .012)[0], F.ahead(1.18, z1, .014)[0], .009); m.of('trim', 255).pipe([[.62, 1.875, -.50], [.30, 2.06, -.52]], .004, 5); m.of('chrome').pipe([[-1.52, .235, -.42], [-1.71, .225, -.42]], .021, 10);
      },
    },
    // ---- A short nose and as much room behind it as fits.
    kei: {
      span: {x: [-1.76, 1.78], H: 1.85, Z: .80}, low: .215, R: .285, axles: [-1.20, 1.25], rim: 1, nose: .9, privacy: .32, tail: [-1.66, .93, .665], head: [1.60, .76, .54], stop: 1,
      form: {
        k: .10, ke: .11, crown: .035, bow: .13, bowR: .035,
        top: curve([[-1.72, 1.64], [-1.5, 1.715], [-1.1, 1.745], [-.3, 1.760], [.25, 1.735], [.50, 1.670], [.66, 1.565], [1.02, 1.165], [1.10, 1.100], [1.20, 1.070], [1.50, 1.020], [1.72, .930]]),
        front: curve([[.22, 1.64], [.36, 1.692], [.52, 1.70], [.75, 1.690], [.90, 1.65], [1.0, 1.57], [1.8, 1.5]]),
        rear: curve([[.22, -1.635], [.34, -1.685], [.50, -1.692], [.55, -1.662], [.95, -1.655], [1.66, -1.545], [1.9, -1.50]]),
        half: (x, y) => .7375 - .100 * soft(.93, 1.80, y) - .007 * soft(.84, .875, y) + .008 * soft(.62, .78, y) * soft(.92, .82, y) - .028 * soft(.48, .20, y) - .055 * soft(.9, 1.72, x) - .015 * soft(-1.2, -1.7, x),
      },
      rows: {rear: [.47, .50, .52, .55, .60], front: [.5, .62, .8, .88], top: [.50, .56, .62, 1.0, 1.05, 1.10, 1.15]},
      draw(side, rear, front, top) {
        const B = .945, T = 1.545;
        side.trim([[-1.46, B - .02], [1.12, B + .0], [.565, T + .03], [-1.36, T + .03]], .05).glass([[.235, B], [.80, B + .01], [.475, T], [.235, T]], .035).glass([[.86, B + .015], [1.02, B + .02], [.70, 1.33]], .02).glass([[-.60, B], [.165, B], [.165, T], [-.60, T]], .035).glass([[-1.40, B + .02], [-.70, B], [-.70, T], [-1.33, T]], .06)
          .gap([[.20, T + .024], [.20, .355], [.86, .355], [.90, .55], [1.05, .70], [1.10, .92]], .05).gap([[-.655, T + .024], [-.655, .60], [-.80, .355], [.20, .355]], .06).gap([[-1.77, .54], [-1.50, .54]]).gap([[1.80, .64], [1.60, .64], [1.50, .58]], .03).press(box(.25, .41, .80, .85), -.010, .022).press(box(-.60, -.44, .80, .85), -.010, .022).trim(box(-.88, .94, .18, .275), .02);
        rear.glass([[-.57, 1.02], [.57, 1.02], [.515, 1.535], [-.515, 1.535]], .08).gap([[-.60, .56], [.60, .56], [.60, .97], [.545, 1.615], [-.545, 1.615], [-.60, .97]], .06, true).press(box(-.225, .225, .60, .84), -.0115, .03).trim(box(-.30, .30, .85, .885), .012).trim(box(-.80, .80, .14, .34)).gap([[-.80, .54], [.80, .54]]);
        front.gap([[-.80, .64], [-.52, .64], [-.40, .72], [.40, .72], [.52, .64], [.80, .64]], .03).gap([[-.58, .90], [-.45, .915], [.45, .915], [.58, .90]], .05).trim(box(-.40, .40, .745, .795), .02).press(box(-.40, .40, .745, .795), -.010, .02).trim(box(-.48, .48, .30, .47), .06).press(box(-.48, .48, .30, .47), -.010, .06).trim(box(-.80, .80, .14, .25));
        top.glass([[-.565, 1.045], [.565, 1.045], [.50, .625], [-.50, .625]], .07).trim(box(-.62, .62, 1.05, 1.10), .02).gap([[-.60, 1.12], [-.54, 1.60]]).gap([[.60, 1.12], [.54, 1.60]]).press([[-.30, 1.15], [-.24, 1.58]], .004, 0, false, .03).press([[.30, 1.15], [.24, 1.58]], .004, 0, false, .03); for (const s of [-1, 1]) top.gap([[s * .555, -1.52], [s * .55, .50]], 0, false, .008);
      },
      build(m) {
        const {F} = m; m.skin().wheels().cabin({floor: .36, dash: [.90, 1.07], front: [.18, .33], seats: [[.12, .33, .23, 1, .60], [.12, -.33, .23, 1, .60], [-.95, 0, .55, 2, .52]]});
        for (const s of [1, -1]) {
          m.of('tail', 2, 19, 30).sheetOn((u, v, l) => F.corner(mix(.785, 1.075, v), mix(.50, 1.00, u), l, s), 7, 7, .012, s < 0, .08); m.of('stop', 2, 12, 4).sheetOn(patch((z, y, l) => F.behind(y, s * z, l), [.42, .40], [.55, .40], [.55, .435], [.42, .435]), 4, 1, .005, s < 0, .2);
          m.of('head', 2, 24, 20).sheetOn((u, v, l) => F.corner(mix(.665, .865, v), mix(.12, .84, u), l, s, 1), 8, 6, .010, s > 0, .08); m.of('blink', 1, 7, 3).sheetOn(patch((x, y, l) => F.side(x, y, l, s), [1.42, .70], [1.49, .70], [1.49, .725], [1.42, .725]), 2, 1, .006, s < 0, .2);
          for (const x of [.33, -.52]) { const [p] = F.side(x, .826, .016, s); m.of('chrome').blob(p, [.080, .014, .013], 3, 12, 6); } m.of('trim', 255).pipe([[.90, .965, s * .70], [.92, .985, s * .765]], .020, 8); m.of('paint', m.o.layer, 4).blob([.93, 1.045, s * .825], [.060, .075, .098], 3); m.looking(.868, .990, 1.100, s * .826, .078);
        }
        const [g] = F.behind(.72, 0); m.plate(g[0] - .004, .715, -1, 1); m.of('trim', 255).blob([g[0] - .008, .868, 0], [.018, .015, .26], 4); m.of('stop', 1, 18, 3).sheetOn(patch((z, y, l) => F.behind(y, z, l), [-.10, 1.565], [.10, 1.565], [.10, 1.59], [-.10, 1.59]), 4, 1, .006, false, .2); m.plate(F.ahead(.54, 0)[0][0] + .006, .54, 1, 1);
        const w = F.behind(1.04, .02, .022)[0], e = F.behind(1.075, -.46, .018)[0]; m.wiper(w, e, .008).blob(w, [.02, .02, .022], 2.6); for (const [z0, z1] of [[.08, -.44], [.54, .02]]) m.wiper(F.over(1.07, z0, .012)[0], F.over(.99, z1, .012)[0], .009); m.pipe([[-1.05, 1.745, .1], [-1.38, 1.92, .1]], .005, 5);
      },
    },
    // ---- A taxi one gets into with a hat on. Its lamp is on the roof, and behind the windscreen a small red sign says that it is free.
    taxi: {
      span: {x: [-2.28, 2.30], H: 1.90, Z: .92}, low: .215, R: .315, axles: [-1.34, 1.40], rim: 2, nose: .85, privacy: .42, tail: [-2.11, .92, .755], head: [2.06, .735, .64], stop: 1,
      form: {
        k: .11, ke: .15, crown: .045, bow: .20, bowR: .085,
        top: curve([[-2.22, 1.28], [-2.10, 1.43], [-1.92, 1.595], [-1.70, 1.690], [-1.1, 1.742], [-.3, 1.750], [.20, 1.715], [.46, 1.630], [.62, 1.530], [1.10, 1.150], [1.20, 1.092], [1.34, 1.062], [1.80, 1.000], [2.10, .930], [2.24, .875]]),
        front: curve([[.22, 2.12], [.36, 2.185], [.52, 2.20], [.70, 2.185], [.84, 2.12], [.92, 2.03], [1.8, 1.9]]),
        rear: curve([[.22, -2.11], [.36, -2.185], [.54, -2.195], [.60, -2.160], [1.0, -2.145], [1.30, -2.055], [1.62, -1.88], [1.8, -1.80]]),
        half: (x, y) => .8475 - .125 * soft(.94, 1.80, y) - .008 * soft(.80, .84, y) + .010 * soft(.60, .76, y) * soft(.88, .78, y) - .032 * soft(.48, .20, y) - .075 * soft(1.2, 2.25, x) - .050 * soft(-1.4, -2.2, x),
      },
      rows: {rear: [.50, .54, .57, .60, .64], front: [.5, .62, .8], top: [.46, .54, .62, 1.08, 1.13, 1.17, 1.21, 1.27]},
      draw(side, rear, front, top) {
        const B = .955, T = 1.545;
        side.trim([[-1.76, B - .02], [1.20, B - .015], [.53, T + .028], [-1.46, T + .028]], .06).glass([[.035, B], [.80, B + .005], [.415, T], [.035, T]], .035).glass([[.86, B + .008], [1.08, B + .014], [.68, 1.345]], .02).glass([[-.90, B], [-.035, B], [-.035, T], [-.90, T]], .035).glass([[-1.69, B + .02], [-1.00, B], [-1.00, T], [-1.43, T]], .06)
          .gap([[.0, T + .024], [.0, .345], [.98, .345], [1.02, .56], [1.16, .74], [1.18, .93]], .05).gap([[-.95, T + .024], [-.95, .345], [.0, .345]], .05).gap([[-2.30, .585], [-1.76, .585]]).gap([[2.30, .62], [2.02, .62], [1.86, .55]], .03).press(box(.06, .23, .79, .845), -.010, .022).press(box(-.88, -.71, .79, .845), -.010, .022).trim(box(-.98, 1.04, .18, .275), .02);
        rear.glass([[-.63, 1.065], [.63, 1.065], [.56, 1.52], [-.56, 1.52]], .08).gap([[-.60, .61], [.60, .61], [.69, 1.02], [.60, 1.60], [-.60, 1.60], [-.69, 1.02]], .06, true).press(box(-.24, .24, .665, .885), -.0115, .03).trim(box(-.92, .92, .14, .33)).gap([[-.92, .585], [.92, .585]]);
        front.gap([[-.92, .60], [-.62, .60], [-.50, .84], [.50, .84], [.62, .60], [.92, .60]], .04).trim(box(-.44, .44, .655, .80), .03).press(box(-.44, .44, .655, .80), -.010, .03).trim(box(-.58, .58, .28, .44), .06).press(box(-.58, .58, .28, .44), -.010, .06).trim(box(-.92, .92, .14, .24));
        top.glass([[-.675, 1.085], [.675, 1.085], [.585, .59], [-.585, .59]], .07).trim(box(-.74, .74, 1.09, 1.155), .02).gap([[-.71, 1.20], [-.62, 2.02]]).gap([[.71, 1.20], [.62, 2.02]]).press([[-.36, 1.22], [-.28, 2.0]], .005, 0, false, .035).press([[.36, 1.22], [.28, 2.0]], .005, 0, false, .035); for (const s of [-1, 1]) top.gap([[s * .635, -1.80], [s * .63, .46]], 0, false, .008);
      },
      build(m) {
        const {F} = m; m.skin().wheels().cabin({floor: .34, wide: .70, dash: [.99, 1.09], front: [.16, .38], seats: [[.10, .38, .25, 1, .62], [.10, -.38, .25, 1, .62], [-1.05, 0, .64, 2, .60]]});
        for (const s of [1, -1]) {
          m.of('tail', 3, 30, 22).sheetOn((u, v, l) => F.corner(mix(.805, 1.015, v), mix(.36, 1.05, u), l, s), 9, 6, .012, s < 0, .09); m.of('stop', 2, 12, 4).sheetOn(patch((z, y, l) => F.behind(y, s * z, l), [.50, .42], [.64, .42], [.64, .455], [.50, .455]), 4, 1, .005, s < 0, .2);
          m.of('head', 3, 32, 17).sheetOn((u, v, l) => F.corner(mix(.655, .835, v), mix(.16, .98, u), l, s, 1), 9, 6, .010, s > 0, .08); m.of('blink', 1, 8, 3).sheetOn(patch((x, y, l) => F.side(x, y, l, s), [1.86, .68], [1.94, .68], [1.94, .705], [1.86, .705]), 2, 1, .006, s < 0, .2);
          for (const x of [.145, -.795]) { const [p] = F.side(x, .818, .016, s); m.of('chrome').blob(p, [.085, .014, .013], 3, 12, 6); } m.of('chrome').pipe(Array.from({length: 13}, (_, i) => F.side(mix(-1.74, 1.10, i / 12), .932, .002, s)[0]), .006, 5);
          m.of('trim', 255).pipe([[.94, .985, s * .80], [.96, 1.005, s * .87]], .022, 8); m.of('paint', m.o.layer, 4).blob([.97, 1.065, s * .945], [.065, .075, .112], 3); m.looking(.903, 1.010, 1.120, s * .946, .090);
        }
        const [g] = F.behind(.78, 0); m.plate(g[0] - .004, .775, -1, 2); m.of('chrome').blob([g[0] - .010, .905, 0], [.016, .014, .30], 4); m.of('stop', 1, 20, 3).sheetOn(patch((z, y, l) => F.behind(y, z, l), [-.11, 1.548], [.11, 1.548], [.11, 1.572], [-.11, 1.572]), 4, 1, .006, false, .2); m.plate(F.ahead(.50, 0)[0][0] + .006, .50, 1, 2); m.of('chrome').blob([F.ahead(.728, 0)[0][0] - .002, .728, 0], [.012, .008, .42], 4);
        for (const [z0, z1] of [[.08, -.50], [.62, .04]]) m.wiper(F.over(1.12, z0, .012)[0], F.over(1.02, z1, .012)[0], .009); m.of('trim', 255).box(-.10, 1.742, 0, .20, .022, .50, {soft: .01});
        // The lamp on the roof has its name on both faces and is lit from inside all round.
        m.of('box', 255).blob([-.10, 1.828, 0], [.075, .066, .235], 4.5, 28, 10); for (const s of [1, -1]) { m.of('box', 0); m.at([-.10 + s * .0765, 1.828, 0], () => m.quad([-.17, -.040, 0], [.17, -.040, 0], [.17, .040, 0], [-.17, .040, 0]), s * PI / 2); }
        m.of('hollow').box(.815, 1.155, -.30, .035, .095, .21); m.of('led', 0); m.at([.834, 1.2025, -.30], () => m.quad([-.092, -.036, 0], [.092, -.036, 0], [.092, .036, 0], [-.092, .036, 0]), PI / 2);
      },
    },
    // ---- The town bus: a low floor, large panes, and light over empty seats.
    bus: {
      span: {x: [-5.35, 5.40], H: 3.15, Z: 1.32}, low: .28, R: .485, axles: [-2.05, 3.0], rim: 3, nose: 2.6, privacy: .72, tail: [-5.17, 1.25, 1.10], head: [5.15, .72, .92], stop: 1, lit: 1,
      form: {
        k: .12, ke: .15, crown: .05, bow: .15, bowR: .05, top: curve([[-5.3, 2.90], [-4.9, 2.985], [0, 3.02], [4.7, 2.98], [5.25, 2.88]]), front: curve([[.25, 5.19], [.8, 5.25], [1.6, 5.22], [2.9, 5.08]]), rear: curve([[.25, -5.16], [.5, -5.24], [.62, -5.21], [1.2, -5.20], [2.9, -5.12]]),
        half: (x, y) => 1.245 - .05 * soft(1.6, 3.0, y) - .02 * soft(.5, .25, y),
      },
      draw(side, rear, front, top) {
        const B = 1.32, T = 2.42; side.trim(box(-4.75, 5.0, B - .04, T + .05), .10); for (const [a, b] of [[-4.62, -3.22], [-3.12, -1.86], [-1.76, -.50], [-.40, .86], [.96, 2.22], [2.32, 3.58]]) side.glass(box(a, b, B, T), .06); side.glass(box(3.72, 4.88, .62, T), .08).press([[-5.2, 1.02], [5.0, 1.02]], .006, 0, false, .05); for (const x of [-4.68, -3.17, -1.2, .4, 1.9, 3.66, 4.94]) side.gap([[x, .30], [x, B - .05]]); side.gap([[-5.3, .62], [5.3, .62]]);
        rear.glass(box(-.98, .98, 1.72, 2.50), .10).gap(box(-.88, .88, .66, 1.52), .05, true).trim(box(-.70, .70, .80, 1.36), .04).trim(box(-1.3, 1.3, .2, .42)); front.glass([[-1.08, 1.08], [1.08, 1.08], [1.03, 2.44], [-1.03, 2.44]], .12).trim(box(-1.08, 1.08, 2.44, 2.86), .06).trim(box(-1.3, 1.3, .2, .46)).gap([[-1.3, .95], [1.3, .95]]);
      },
      build(m) {
        const {F} = m; m.skin().wheels().cabin({floor: .62, wide: 1.0, dash: [4.85, 1.35], front: [4.05, .72], seats: [[4.0, .72, .26, 1, .66], ...[-4.3, -3.4, -1.2, -.3, .7, 1.7].flatMap(x => [[x, .76, .42, 2, .62], [x, -.76, .42, 2, .62]])]});
        for (const s of [1, -1]) {
          m.of('tail', 4, 13, 62).sheetOn(patch((z, y, l) => F.behind(y, s * z, l), [1.02, .94], [1.16, .94], [1.15, 1.56], [1.02, 1.56]), 3, 10, .014, s < 0, .06); m.of('head', 3, 34, 20).sheetOn((u, v, l) => F.corner(mix(.62, .82, v), mix(0, .80, u), l, s, 1), 8, 6, .010, s > 0, .08);
          m.of('trim', 255).pipe([[5.05, 2.75, s * 1.10], [5.38, 2.70, s * 1.32], [5.42, 2.45, s * 1.36]], .018, 6).blob([5.42, 2.20, s * 1.36], [.05, .24, .12], 3.4); m.of('box', 254).box(-.3, 2.86, s * .62, 8.2, .02, .16);
          for (const x of [-2.4, .2, 2.6]) m.of('chrome').pipe([[x, .62, s * .42], [x, 2.86, s * .42]], .016, 6);
        }
        // Three people who go home.
        for (const [x, z, y] of [[-3.15, -.62, 0], [.95, -.95, .02], [1.95, .60, -.03]]) { m.of('cloth', 2); m.blob([x + .03, 1.24 + y, z], [.13, .32, .22], 2.7); m.of('skin', 0).blob([x + .05, 1.72 + y, z], [.095, .122, .08], 2.2); m.of('cloth', 3).blob([x + .02, 1.75 + y, z], [.10, .115, .09], 2.3); }
        m.plate(F.behind(.52, 0)[0][0] - .01, .52, -1, 3); m.plate(F.ahead(.54, 0)[0][0] + .008, .54, 1, 3); const P = globalThis.TOKYO_SHEET?.places['bus-front'];
        if (P) { const [q] = F.ahead(2.66, 0, .012), [u0, v0, u1, v1] = P; m.of('led', 1); m.at([q[0], 2.65, 0], () => m.quad([-.92, -.155, 0], [.92, -.155, 0], [.92, .155, 0], [-.92, .155, 0], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]), PI / 2); }
      },
    },
  };

  // What is written on them: plates in the first two rows, four to a row, then the lamp on the roof of a taxi and the sign behind its windscreen. The town is called Kirisaka, as everywhere here.
  const WORDS = [1024, 512], PLATES = [['#c4951a', '#101010', '霧坂 480', 'た', '27-35'], ['#c4951a', '#101010', '霧坂 581', 'の', '・6 18'], ['#1d6a45', '#f0f0ea', '霧坂 500', 'あ', '41-06'], ['#1d6a45', '#f0f0ea', '霧坂 200', 'か', '・9 40']];
  function words() {
    const c = document.createElement('canvas'), g = c.getContext('2d'), FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",sans-serif'; [c.width, c.height] = WORDS; g.fillStyle = '#000'; g.fillRect(0, 0, ...WORDS); g.textBaseline = 'middle'; g.textAlign = 'center';
    PLATES.forEach(([ground, ink, over, kana, number], i) => {
      g.save(); g.translate(i % 4 * 256, Math.floor(i / 4) * 128); g.fillStyle = ground; g.fillRect(0, 0, 256, 128); g.strokeStyle = ink; g.globalAlpha = .5; g.lineWidth = 2; g.strokeRect(5, 5, 246, 118); g.globalAlpha = 1; g.fillStyle = ink;
      g.font = `600 27px ${FONT}`; g.fillText(over, 128, 26); g.font = `600 27px ${FONT}`; g.fillText(kana, 25, 84); g.font = `600 72px "Helvetica Neue",Arial,${FONT}`; g.fillText(number, 146, 84, 196); g.fillStyle = '#8a8a86'; for (const x of [58, 198]) { g.beginPath(); g.arc(x, 22, 6, 0, TAU); g.fill(); } g.restore();
    });
    g.fillStyle = '#fbf3dd'; g.fillRect(0, 256, 512, 128); g.fillStyle = '#1b2f63'; g.font = `800 84px ${FONT}`; g.fillText('霧  坂', 256, 322);
    g.fillStyle = '#fff'; g.font = `700 88px ${FONT}`; g.fillText('空車', 640, 322); return new THREE.CanvasTexture(c);
  }

  // ================ Shading.
  const K = Object.fromEntries(KINDS.map((k, i) => [k, i])), is = name => `kind==${K[name]}`;
  const VERTEX = `${HEAD}uniform vec4 uAt;uniform float uSlope;in vec3 position;in vec4 normal,aMat;in vec2 uv;out vec3 vW,vL,vN;out float vAo;out vec2 vUv;flat out vec4 vMark;
void main(){float c=cos(uAt.w),s=sin(uAt.w);vec3 p=position,w=uAt.xyz+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);w.y+=(uAt.z-w.z)*uSlope;vW=w;vL=p;vN=normal.xyz;vAo=normal.w;vUv=uv;vMark=aMat;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
  const FIELD = `// How much light there is at one place of the street: the grid of glow.js, without what stands nearest.
vec3 field(vec3 q){float s=clamp(slice(q.z),0.,99.99),k=floor(s);vec2 v=clamp(q.xy-vec2(-44.,-1.5),vec2(0.),vec2(96.,40.)),A=vec2(980.,462.);return mix(textureLod(uFieldC,(vec2(mod(k,10.)*98.+1.,floor(k*.1)*42.+1.)+v)/A,0.).rgb,textureLod(uFieldC,(vec2(mod(k+1.,10.)*98.+1.,floor((k+1.)*.1)*42.+1.)+v)/A,0.).rgb,s-k);}
`;
  const COAT = `${HEAD}${SHADE}
uniform vec4 uAt,uAxle,uTail,uLamps,uWheel;uniform vec3 uTint,uSpan,uGive;uniform float uAwake;uniform vec4 uLampC[${LIGHTS}],uLampA[${LIGHTS}],uLampB[${LIGHTS}];uniform vec3 uLampL[${LIGHTS}];uniform mediump sampler2DArray uMaps;
in vec3 vW,vL,vN;in float vAo;in vec2 vUv;flat in vec4 vMark;out vec4 o;
float lean(float z){float k=max((-70.-z)/166.,0.);return 27.*k*k;}float ground(float z){return max(-25.-z,0.)*.08;}
vec3 turned(vec3 n){float c=cos(uAt.w),s=sin(uAt.w);return vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);}
vec3 back(vec3 n){float c=cos(uAt.w),s=sin(uAt.w);return vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);}
${FIELD}// ---- What a wet body mirrors. First the lamps themselves: each is a rectangle, and the look that comes back from the paint meets it or passes it. What is far away is blurred by more, and a tube that is
// thinner than the blur gets paler by as much as it gets wider.
float across_(float x,float h,float s){return smoothstep(-s,s,x+h)-smoothstep(-s,s,x-h);}
vec3 lampsIn(vec3 P,vec3 R,float dull){vec3 c=vec3(0.);
  for(int i=0;i<${LIGHTS};i++){vec3 C=uLampC[i].xyz-P,A=uLampA[i].xyz,B=uLampB[i].xyz,n=cross(A,B);float e=dot(R,n);if(uLampC[i].w<.5||e>-1e-3)continue;float t=dot(C,n)/e;if(t<=0.)continue;
    vec3 q=R*t-C;float s=.01+t*dull;c+=uLampL[i]*across_(dot(q,A),uLampA[i].w,s)*across_(dot(q,B),uLampB[i].w,s*1.6);}
  return c;}
// Then the street: the walls on both sides of it, lit as the grid says, the viaduct with the opening under it, dark ground, and the glow over the roofs.
vec3 beyond(vec3 P,vec3 R,float h,float fall,float tg,float tw){
  if(tg<tw){vec3 H=P+R*tg;return uBounce*.5+field(vec3(H.x,ground(H.z)+.7,H.z))*(.040+.16*exp(-max(-fall,0.)*9.));}
  vec3 H=P+R*tw;float up=H.y-ground(H.z),cell=floor((H.z+H.x*.3)/6.7),top=8.5+5.*hash(cell*3.1);if(P.z<-9.&&up>top)return glow(R.y,1.);
  vec2 g=vec2((H.z+H.x)/2.3,up/3.2);float wall=(.55+.45*hash(cell+7.))*(1.-.55*smoothstep(.18,.26,fract(g.x))*smoothstep(.92,.84,fract(g.x))*smoothstep(.15,.22,fract(g.y))*smoothstep(.95,.86,fract(g.y)));
  return field(H+vec3(-sign(R.x)*.8,0.,.5))*.21*wall+uFill*.16;}
// The far side of the avenue, behind the camera. Nobody ever sees it, but every pane shows it: a dark row of houses in which some windows are still lit.
vec3 opposite_(vec3 P,vec3 R){
  float far=(48.-P.z)/max(R.z,.02);vec2 q=vec2(P.x+R.x*far,P.y+R.y*far),g=q/vec2(2.7,3.3),i=floor(g),f=fract(g)-.5;vec3 c=mix(glow(R.y,1.),uBounce*.5,smoothstep(1.,-1.,q.y-9.-9.*hash(floor(q.x/12.)*3.7)));if(R.z<.03||q.y<.0||q.y>15.)return c;
  float w=max(length(dFdx(g)),length(dFdy(g))),h=hash(i+4.),on=step(.83,h)*smoothstep(1.4,.4,w);w=.10+w*.5;return c+mix(vec3(1.,.62,.30),vec3(.62,.86,1.),step(.955,h))*on*smoothstep(.34+w,.34-w,abs(f.x))*smoothstep(.30+w,.30-w,abs(f.y))*uGlow.y*uAwake*1.1*(.4+.6*hash(i+9.))+mix(vec3(1.,.66,.36),vec3(.60,.90,1.),smoothstep(.35,.65,noise(vec2(q.x*.045,7.))))*smoothstep(.25,.75,noise(vec2(q.x*.12,3.)))*exp(-pow((q.y-2.4)/1.7,2.))*uGlow.y*uAwake*3.6;}
vec3 street(vec3 P,vec3 R){
  float h=max(P.y-ground(P.z),.02),fall=R.y-(P.z<-25.?-R.z*.08:0.),tg=fall<-.001?h/-fall:1e4,b=lean(P.z),tw=1e4;
  bool open_=P.z>-1.;vec3 Q=P;float t0=0.,shut=0.;
  if(open_){if(R.z>=-.02){vec3 g=opposite_(P,R);return fall<0.?mix(g,uBounce*.55+field(P+R*min(tg,20.)+vec3(0.,.6,0.))*.045+opposite_(P,vec3(R.x,-R.y,R.z))*.42*exp(fall*3.),smoothstep(0.,.05,-fall)):g;}t0=(P.z+1.)/-R.z;Q=P+R*t0;shut=1.-smoothstep(3.7,4.7,Q.x)*smoothstep(19.3,18.3,Q.x)*smoothstep(5.5,4.7,Q.y);}
  tw=t0+(R.x>0.?19.5+b-Q.x:Q.x-3.5-b)/max(abs(R.x),.004);
  if(R.z<0.)tw=min(tw,(P.z+235.)/-R.z);else if(P.z<-9.)tw=min(tw,max(-9.-P.z,.5)/max(R.z,.004));
  if(shut>0.&&tg>t0){vec3 a=field(Q+vec3(0.,0.,1.2))*.20+uBounce*.3;a=mix(a,glow(R.y,1.),smoothstep(6.3,7.1,Q.y));if(shut>=1.)return a;return mix(beyond(P,R,h,fall,tg,tw),a,shut);}
  return beyond(P,R,h,fall,tg,tw);}
vec3 seen(vec3 P,vec3 R,float dull){
#ifdef MIRROR
  return uBounce*.7+gC*.10;
#else
  // Where the metal bends sharply a pixel sees a whole piece of the street, so a lamp in it is as wide and as pale as that.
  return street(P,normalize(R))+lampsIn(P,R,dull+.8*max(length(dFdx(R)),length(dFdy(R))));
#endif
}
float schlick(vec3 N,vec3 V){float x=1.-clamp(dot(N,V),0.,1.),y=x*x;return y*y*x;}
// ---- Drops that stand on the metal and on the glass. Each is a small dome, so it shows the street once more and upside down. They are left out where they would be finer than a pixel.
vec3 bead(vec2 p,float size,float much){vec2 i=floor(p/size),f=fract(p/size)-.5;vec4 h=hash4(i+size*917.);float r=(.10+.27*h.z*h.z)*step(h.w,much);vec2 d=(f-(h.xy-.5)*.46)/max(r,.01);float l=dot(d,d);return r<=0.||l>1.?vec3(0.):vec3(d,1.-l);}
vec2 drops(vec2 p,float px,float much,out float wet){float a=smoothstep(.0046,.0016,px),b=smoothstep(.0024,.0010,px);wet=0.;if(a<=0.)return vec2(0.);vec3 q=bead(p,.019,much*.55)*a;if(b>0.){vec3 r=bead(p+vec2(.011,.007),.009,much)*b;if(r.z>q.z)q=r;}wet=min(q.z*3.,1.);return q.xy*wet*.85;}
// How the two measures of a lamp grow along the look, so that something can lie behind its lens.
vec2 behind(vec2 uv,vec3 d){vec3 p=dFdx(vL),q=dFdy(vL),n=normalize(vN),a=cross(q,n),b=cross(n,p);vec2 u=dFdx(uv),v=dFdy(uv);float e=dot(p,a);if(abs(e)<1e-12)return vec2(0.);return vec2(dot(a*u.x+b*v.x,d),dot(a*u.y+b*v.y,d))/e;}
float ring(vec2 p,vec2 h,float r){vec2 q=abs(p)-h+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
`;
  const SOLID = `${COAT}uniform sampler2D uWords,uSigns;
void main(){
  int kind=int(vMark.x+.5);vec3 V=normalize(cameraPosition-vW),n=normalize(vN),k=vec3(.02);float px=max(length(dFdx(vL)),length(dFdy(vL))),ao=vAo,dull=.016,coat=1.;vec2 m=vL.xy;bool front=gl_FrontFacing;
  if(${is('paint')}){
    k=uTint;int side=int(vMark.z+.5);
    if(length(vL.xy-uAxle.xz)<uAxle.w||length(vL.xy-uAxle.yz)<uAxle.w)if(side!=4)discard;
    if(side<4){
      vec3 at=vec3(vUv,vMark.y),s=texture(uMaps,at).rgb;if(s.g>.56)discard;
      if(!front){vec3 N=turned(-n);vec4 see=openAt(vW,N);o=vec4(film(air(vec3(.055,.054,.052)*dome(N,see,.45)*.6+vec3(.115,.108,.092)*uLamps.w*(.45+.55*smoothstep(.6,2.6,vL.y)),vW)),over(vW));return;}
#ifndef MIRROR
      vec2 scale=side==0?vec2(uSpan.x,uSpan.y):side==3?vec2(uSpan.z,uSpan.x):vec2(uSpan.z,uSpan.y),e=max(vec2(1./${MAP[0]}.,1./${MAP[1]}.),vec2(px*.7)/scale);
      float h1=texture(uMaps,at+vec3(e.x,0.,0.)).r-texture(uMaps,at-vec3(e.x,0.,0.)).r,h2=texture(uMaps,at+vec3(0.,e.y,0.)).r-texture(uMaps,at-vec3(0.,e.y,0.)).r;vec2 g=clamp(vec2(h1,h2)*.0255/(2.*e*scale),-1.4,1.4)*smoothstep(.014,.004,px);
      n=normalize(n-(side==0?vec3(g,0.):side==3?vec3(g.y,0.,g.x):vec3(0.,g.y,g.x)));
#endif
      ao*=mix(.12,1.,smoothstep(.06,.44,s.r));k=mix(k,vec3(.010),s.b);dull=mix(dull,.05,s.b);m=side==0?vL.xy:side==3?vL.zx:vL.zy;
    }
    k=mix(k,vec3(.05,.047,.042),smoothstep(.62,.22,vL.y)*.55);// what the road throws up
  }
  else if(${is('trim')}){k=vec3(.011);dull=.045;}
  else if(${is('chrome')}){k=vec3(.02);coat=14.;dull=.03;}
  else if(${is('mirror')}){k=vec3(0.);coat=16.;dull=.006;}
  else if(${is('rubber')}){k=vec3(.010);dull=.12;float r=length(vUv);coat=.75;ao*=mix(.35,1.,smoothstep(0.,.5,vL.y));k*=1.+.8*smoothstep(.02,.0,abs(r-.90))+.5*smoothstep(.012,.0,abs(r-.80));}
  else if(${is('hollow')}){vec3 N=turned(n);vec4 see=openAt(vW,N);o=vec4(film(air(vec3(.010)*dome(N,see,.35),vW)),over(vW));return;}
  else if(${is('rim')}){
    // A rim that turns while the film is open: its holes are drawn out along the turn, and at speed only their mean is left.
    float r=length(vUv),a=atan(vUv.y,vUv.x)-uWheel.x,style=uWheel.w,count=style<.5?12.:style<1.5?7.:style<2.5?10.:8.,w=style<.5?.30+smoothstep(.10,.0,abs(r-.50))*-.02:style<1.5?mix(.16,.11,r):style<2.5?.40:.34,lo=style<.5?.45:style<1.5?.22:.36,hi=style<.5?.555:style<1.5?.60:.54;
    float x=abs(fract(a*count/${TAU.toFixed(6)})-.5),b=max(uWheel.y*count/${TAU.toFixed(6)}*.5,.02+px/max(r*uAxle.z,.02)*count/${TAU.toFixed(6)}),solid=style<1.5&&style>.5?clamp((w+b-x)/(2.*b),0.,1.)*min(1.,w/b*1.):1.-clamp((.5-w+b-(.5-x))/(2.*b),0.,1.)*min(1.,(.5-w)/b);
    float f=max(length(dFdx(vUv)),length(dFdy(vUv))),in_=smoothstep(lo-.01-f,lo+.01+f,r)*smoothstep(hi+.01+f,hi-.01-f,r);solid=mix(1.,solid,in_);
    k=style<.5?vec3(.16):vec3(.12,.125,.13);k*=mix(.10,1.,solid)*mix(1.,.45,smoothstep(.60,.66,r));coat=mix(.2,style<.5?2.2:5.,solid);dull=.09;ao*=mix(.4,1.,smoothstep(.02,.35,vL.y))*mix(.35,1.,solid);n=normalize(n+vec3(vUv.x,vUv.y,0.)*.25*(1.-solid));}
  else if(${is('cloth')}||${is('skin')}){
    // Inside the car. Little light gets there, so it is seen by what stands behind it.
    float w=vMark.y;k=${is('skin')}?vec3(.36,.21,.145):w<.5?vec3(.040,.040,.043):w<1.5?vec3(.014):w<2.5?vec3(.030,.036,.050):vec3(.010,.009,.009);vec3 N=turned(front?n:-n);vec4 see=openAt(vW,N);
    vec3 c=k*(dome(N,see,.55)*.75+uLamps.w*(.5+1.*max(n.y,0.)));if(w<2.5&&w>1.5||${is('skin')})c+=k*vec3(.10,.16,.20)*.35*max(n.x,0.)*uLamps.y;o=vec4(film(air(c,vW)),over(vW));return;}
  else if(${is('plate')}){
    vec4 t=texture(uWords,(vec2(mod(vMark.y,4.),floor(vMark.y/4.))+vec2(vUv.x,1.-vUv.y))*vec2(.25,.25));k=pow(t.rgb,vec3(2.2));vec3 N=turned(n);vec4 see=openAt(vW,N);
    // Two small lamps over it, behind. They light its upper edge most.
    vec3 c=k*dome(N,see,.8);if(vMark.z>.5){float u=(vUv.x-.5)*.33,v=(1.-vUv.y)*.165+.030;float l=0.;for(int i=0;i<2;i++){float d=u-(i==0?-.085:.085),q=d*d+v*v+.0009;l+=v*.032/(q*sqrt(q)*60.+.004);}c+=k*vec3(1.,.93,.80)*l*uLamps.x*.24;}
    c+=schlick(N,V)*.5*seen(vW,reflect(-V,N),.05);o=vec4(film(air(c,vW)),over(vW));return;}
  else if(${is('box')}){// The lamp on a taxi, or a tube under the roof of a bus.
    float lit=uLamps.y;vec3 c;if(vMark.y>254.5)c=vec3(1.,.86,.62)*(.20+.75*pow(abs(dot(n,back(V))),1.5))*(1.-.35*smoothstep(1.84,1.76,vL.y));else if(vMark.y>253.5){c=vec3(1.,.97,.90)*2.6*uLamps.w;lit=1.;}else{vec3 t=texture(uWords,vec2(vUv.x*.5,.75-vUv.y*.25)).rgb;c=pow(t,vec3(2.2))*vec3(1.05,.93,.72)*1.15*(1.-.45*smoothstep(.25,.5,abs(vUv.x-.5)))*(1.-.3*smoothstep(.6,0.,vUv.y));}
    o=vec4(film(air(c*lit*(uRaw>.5?2.:1.)+vec3(.01),vW)),over(vW));return;}
  else if(${is('led')}){// Rows of small lamps. From farther away they run together.
    vec3 t;vec3 c;if(vMark.y<.5){vec2 q=vUv*vec2(32.,16.);t=texture(uWords,vec2(.5+.25*(floor(q.x)+.5)/32.,.75-.25*(floor(q.y)+.5)/16.)).rgb;vec2 f=fract(q)-.5;float w=max(length(dFdx(q)),length(dFdy(q)));float dot_=mix(smoothstep(.45,.30,length(f))*1.7,1.,smoothstep(.25,.7,w));c=vec3(1.,.035,.012)*smoothstep(.35,.65,t.r)*dot_*3.4;}else{t=texture(uSigns,vUv).rgb;c=t*t*2.4;}
    o=vec4(film(air(c*uLamps.y+vec3(.002),vW)),over(vW));return;}
  else if(${is('tail')}||${is('stop')}||${is('head')}||${is('blink')}){
    // ---- Lamps. A clear or red lens, and some centimetres behind it what shines: rails of small lamps, bowls that throw their light, a lens like an eye.
    vec3 v=back(V),d=refract(-v,n,.68);float w=vMark.y,deep=${is('head')}?.055:.030;vec2 size=vMark.zw*.01,uv=vUv+behind(vUv,d)*min(deep/max(-dot(d,n),.35),.08),p=(uv-.5)*size,q=(vUv-.5)*size;float f=max(length(dFdx(q)),length(dFdy(q)));vec3 N=turned(n),c;vec4 see=openAt(vW,N);
    float face=max(dot(n,v),0.),lip=smoothstep(.0,.010,min(min(vUv.x,1.-vUv.x)*size.x,min(vUv.y,1.-vUv.y)*size.y));
    vec2 cut=abs(fract(p/.011)-.5);float facet=mix(1.,.55+.9*smoothstep(.5,.1,max(cut.x,cut.y)),smoothstep(.008,.003,f));
    if(${is('tail')}){
      float red=1.,line,near;vec2 h=size*.5;
      if(w<1.5){// A frame of light above, and under it the blinker and the lamp for driving backwards.
        red=smoothstep(-h.y*.34-f,-h.y*.34+f,q.y);float clear_=1.-smoothstep(-h.y*.68-f,-h.y*.68+f,q.y);vec2 c0=vec2(0.,h.y*.31);line=abs(ring(p-c0,vec2(h.x*.60,h.y*.53),.018));near=line;
        vec3 off=mix(vec3(.30,.10,.012),vec3(.24),clear_);c=off*dome(N,see,1.)*(.5+.5*facet)*(1.-red);float seam=min(abs(q.y+h.y*.34),abs(q.y+h.y*.68));c*=smoothstep(.001,.004+f,seam);}
      else if(w<2.5){red=1.-smoothstep(h.x*.62-f,h.x*.62+f,abs(q.x))*0.;line=abs(ring(p,h*vec2(.62,.60),.025));near=line;c=vec3(0.);}
      else if(w<3.5){red=smoothstep(-h.y*.42-f,-h.y*.42+f,q.y);float y=p.y-h.y*.30;line=min(abs(y-h.y*.32),abs(y+h.y*.32))+max(abs(p.x)-h.x*.80,0.);near=line;c=mix(vec3(.30,.10,.012),vec3(.24),step(q.x,0.))*dome(N,see,1.)*(.5+.5*facet)*(1.-red);}
      else{float y=mod(p.y+h.y,size.y/3.)-size.y/6.,i=floor((q.y+h.y)/size.y*3.);red=1.-step(i,.5);line=max(length(vec2(p.x,y))-.022,0.);near=line;c=vec3(.30,.10,.012)*dome(N,see,1.)*(1.-red)*facet;}
      // Two strengths: driving, and with a foot on the brake. The rail is a row of small lamps, and one can count them from near.
      float on=uLamps.x*mix(.42,1.,uLamps.z),wide=.0042+f*.7,core=exp(-near*near/(wide*wide))*min(1.,.0055/wide+.25),bulb=mix(1.,.62+.6*smoothstep(.45,.1,abs(fract((p.x+p.y)/.012)-.5)),smoothstep(.006,.002,f)),spread=exp(-near*52.)*.55+exp(-near*15.)*.20;
      vec3 lit=on*(vec3(9.,1.15,.42)*core*bulb*(.35+.65*face)+vec3(3.4,.075,.030)*spread*facet+vec3(.55,.008,.004)*(.4+.6*facet));if(uRaw>.5)lit*=vec3(8.,2.6,2.6);
      c+=red*(lit+vec3(.16,.006,.005)*dome(N,see,1.)*(.6+.4*facet));}
    else if(${is('stop')}){c=vec3(.14,.006,.005)*dome(N,see,1.)*facet;if(w<1.5)c+=vec3(8.,.62,.25)*uLamps.z*uLamps.x*(.45+.75*smoothstep(.5,.15,abs(fract(p.x/.016)-.5)))*smoothstep(size.y*.5,0.,abs(p.y));}
    else if(${is('blink')})c=vec3(.42,.13,.012)*dome(N,see,1.)*(.6+.5*facet);
    else{// A headlamp: a dark bowl, an eye of glass that burns, and a line of light for the day round it.
      vec2 h=size*.5,e=vec2(-h.x*.12,h.y*.02);float r=length(p-e),R0=min(h.y*.74,.062);vec3 bowl=normalize(n+vec3(0.,p.y,p.x)*6.),B=turned(bowl);c=vec3(.10)*dome(B,see,.8)+.35*seen(vW,reflect(-V,B),.08);c*=mix(.35,1.,smoothstep(R0,R0*1.2,r));
      float beam=pow(face,5.),core=smoothstep(R0*.92,R0*.25,r),eye=smoothstep(R0+f,R0-f,r);vec3 hot=uLamps.y*uGive;c=mix(c,vec3(.03)+.5*lampsIn(vW,reflect(-V,N),.02),eye);
      float drl=w<1.5?abs(ring(p-e,vec2(R0*1.32),R0*1.32)):w<2.5?abs(ring(p-e,vec2(R0*1.28),R0*.5)):abs(p.y+h.y*.62)+max(abs(p.x)-h.x*.8,0.);c+=hot*vec3(1.,.95,.86)*exp(-drl*drl/(.0032*.0032+f*f))*(.35+.65*face)*4.2*min(1.,.004/f+.2);
      c+=hot*(vec3(1.,.93,.80)*core*(4.+(uRaw>.5?95.:26.)*beam)+vec3(1.,.90,.74)*eye*(.5+1.6*beam)+vec3(1.,.88,.70)*.08*exp(-max(r-R0,0.)*40.)*(.4+2.4*beam));}
    // The lens itself is wet and shows the lamps of the street.
    float wet=0.;
#ifndef MIRROR
    vec2 g=drops(vL.zy*vec2(1.,1.)+vL.x,px,.55,wet);N=turned(normalize(n+vec3(0.,g.y,g.x)*.7));c*=1.+wet*(.55*g.y);
#endif
    c=c*mix(.12,1.,lip)+(.04+.8*schlick(N,V))*seen(vW,reflect(-V,N),.010);o=vec4(film(air(c,vW)),over(vW));return;}

  // ---- Paint, trim, chrome and tyres: what falls on them, and over it a clear coat with a skin of water.
  float wet=0.;vec3 bent=vec3(0.);
#ifndef MIRROR
  if(coat<1.5&&!(${is('rubber')})){vec2 g=drops(m,px,.5,wet)*smoothstep(.30,.5,vL.y);vec3 t=${is('paint')}&&vMark.z>.5&&vMark.z<2.5?vec3(0.,g.y,g.x):vMark.z>2.5?vec3(g.y,0.,g.x):vec3(g,0.);bent=t*.9;}
#endif
  // The skin of a car is darker the lower one looks: the road under it is black.
  vec3 N=turned(n);vec4 see=openAt(vW,N);ao*=mix(.42,1.,smoothstep(.15,1.75,vL.y));vec3 c=k*dome(N,see,ao);N=turned(normalize(n+bent));float f=schlick(N,V),F=min((.055+.80*f)*coat,.88);
#ifdef MIRROR
  F=min(F,.12);
#endif

  // Its own tail lamps on the bumper and on the edges beside them.
  if(uLamps.x>0.)for(int i=0;i<2;i++){vec3 d=vec3(uTail.xy,i==0?uTail.z:-uTail.z)+vec3(-.03,0.,0.)-vL;float q=dot(d,d);c+=(k+.02)*vec3(1.6,.030,.012)*uLamps.x*mix(.45,1.,uLamps.z)*max(dot(n,d/sqrt(q))+.10,0.)*.018/(.012+q)*step(vL.x,uTail.x+.35);}
  c=c*(1.-F)+F*seen(vW,reflect(-V,N),dull)*mix(.25,1.,ao)*(${is('chrome')}||${is('rim')}?vec3(.92,.95,1.):vec3(1.));
  o=vec4(film(air(c,vW)),over(vW));}`;
  // ---- Glass. What lies behind it is already there; the glass takes some of it away and adds what it mirrors. Round every pane runs a black border that is burnt into it.
  const GLASS = `${COAT}uniform float uPrivacy,uPillar;
void main(){
  if(int(vMark.x+.5)!=${K.paint})discard;int side=int(vMark.z+.5);if(side>3)discard;float d=(texture(uMaps,vec3(vUv,vMark.y)).g-.5)*${(EDGE * 2).toFixed(3)};if(d<-.022)discard;
  float w=max(fwidth(d),1e-4),edge=smoothstep(-.013-w,-.013+w,d),clear_=smoothstep(.007-w,.012+w,d),px=max(length(dFdx(vL)),length(dFdy(vL)));bool dark=side==1||side==0&&vL.x<uPillar;float t=dark?uPrivacy:.74;if(edge<=0.)discard;
  if(!gl_FrontFacing){o=vec4(0.,0.,0.,uRaw>.5?t:pow(t,.45));return;}
  vec3 V=normalize(cameraPosition-vW),n=normalize(vN);float wet=0.,haze=0.;
#ifndef MIRROR
  vec2 m=side==0?vL.xy:side==3?vL.zx:vL.zy,g=drops(m,px,.80,wet);
  // Water runs down in a few paths that wander.
  if(side!=3){float a=m.x*13.+noise(vec2(m.x*5.,m.y*3.))*1.4,i=floor(a),x=fract(a)-.5,h=hash(i*7.3+3.);float run=smoothstep(.10,.03,abs(x))*step(h,.34)*smoothstep(.35,.7,noise(vec2(i*3.7,m.y*5.-uT*(.12+.2*h))))*smoothstep(.006,.002,px);g+=vec2(x*5.,0.)*run;wet=max(wet,run*.6);}
  n=normalize(n+(side==0?vec3(g,0.):side==3?vec3(g.y,0.,g.x):vec3(0.,g.y,g.x))*.8);if(side==1&&clear_>0.){float y=fract(m.y/.034)-.5;haze=smoothstep(.06+px*20.,.02,abs(y))*smoothstep(.009,.004,px)*.35;}
#endif
  vec3 N=turned(n);vec4 see=openAt(vW,N);float F=min(.075+.85*schlick(N,V),.9);vec3 r=reflect(-V,N),c=F*seen(vW,r,.006)+vec3(.006)*dome(N,see,1.)*(1.-clear_);
#ifndef MIRROR
  // A drop bends the street that lies behind the pane into itself.
  if(wet>0.)c+=wet*clear_*.10*street(vW,normalize(-V-N*.6));
#endif
  float left=(1.-F)*t*clear_*(1.-.45*wet)*(1.-haze);c=film(air(c,vW));if(uRaw<.5){c=max(c-film(air(vec3(0.),vW)),0.);left=pow(left,.45);}
  o=vec4(c*edge,mix(1.,left,edge));}`;

  // ================ What hangs in the air round a car: the glow of its lamps, two beams in the rain, and the water that its tyres throw up. All of them are light that is added.
  const PUFFS = 9, AIR_V = `${HEAD}in vec2 position;in vec4 aWhat;uniform vec4 uGo[12];uniform float uSlant[12];uniform vec4 uOn[8],uTails[8],uHeads[8],uFeet[8];uniform float uRain,uWet;out vec2 vP;out vec3 vW;flat out vec4 vHow;flat out float vSeed;
void main(){int i=int(aWhat.x),what=int(aWhat.y);float s=aWhat.z,j=aWhat.w;vec4 g=uGo[i],on=uOn[i];float c=cos(g.w),k=sin(g.w);vec3 a=vec3(0.),X=vec3(c,0.,-k),Z=vec3(k,0.,c);vP=position;vSeed=j*3.7+float(i)*5.1+s;vHow=vec4(0.);gl_Position=vec4(2.,2.,2.,1.);
#ifdef MIRROR
  if(what<2)return;
#endif
  if(g.y<-50.)return;
  if(what<2){// 0 a tail lamp, 1 a headlamp
    vec3 p=what==0?uTails[i].xyz:uHeads[i].xyz;p.z*=s;a=g.xyz+X*p.x+Z*p.z+vec3(0.,p.y,0.);a.y+=(g.z-a.z)*uSlant[i];vec3 v=cameraPosition-a;float far=length(v);v/=far;float face=dot(v,X)*(what==0?-1.:1.),l=what==0?on.x*mix(.45,1.,on.z):on.y;if(l<=0.||face<=-.2)return;
    face=what==0?smoothstep(-.1,.7,face):.05+1.4*pow(max(face,0.),6.);float r=(what==0?.62:1.5)*mix(1.,1.5,uRain);float near_=min(what==0?.8:1.7,far*.4);a+=v*near_;r*=1.-near_/far;vec3 R=normalize(cross(vec3(0.,1.,0.),v)),U=cross(v,R);vW=a+(R*position.x+U*position.y)*r;vHow=vec4(float(what),l*face,r/(1.-near_/far),0.);}
  else if(what==2){// The beams. A strip along the light that turns its face to the camera; looked at along its length nothing of it is left.
    vec3 p=uHeads[i].xyz;a=g.xyz+X*p.x+Z*p.z*s+vec3(0.,p.y,0.);a.y+=(g.z-a.z)*uSlant[i];vec3 A=normalize(X+vec3(0.,-.030-X.z*uSlant[i],0.)+Z*s*.02),v=normalize(cameraPosition-a),S=cross(A,v);float side=length(S);if(on.y<=0.||side<.35)return;float t=position.x*.5+.5,L=11.;t*=t;vW=a+A*t*L+S/side*position.y*(.14+t*L*.17);vP=vec2(t*L,position.y);vHow=vec4(2.,on.y*smoothstep(.35,.85,side),L,0.);}
  else{// Spray. It leaves the tyre, stays behind, rises a little and is gone.
    float v=on.w,much=smoothstep(3.5,9.,v)*uWet*uOn[i].x;if(much<=0.)return;float life=.62,t=fract(uT/life+j/${PUFFS}.+hash(float(i)*3.1+s)*.7);vec3 p=vec3(uFeet[i].x-uFeet[i].z*.55-v*life*t*.62,.05+.40*t*(1.-.35*t),uFeet[i].y*s*(1.+.10*t));a=g.xyz+X*p.x+Z*p.z+vec3(0.,p.y,0.);a.y+=(g.z-a.z)*uSlant[i];
    vec3 w=normalize(cameraPosition-a),R=normalize(cross(vec3(0.,1.,0.),w)),U=cross(w,R);float r=.12+.62*t;vW=a+(R*position.x*1.25+U*position.y*.62)*r;vHow=vec4(3.,much*(1.-t)*(1.-t)*smoothstep(0.,.30,t),r,on.x*mix(.5,1.,on.z)/(1.+pow((p.x-uTails[i].x)*1.3,2.)));}
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const AIR = `${HEAD}${SHADE}in vec2 vP;in vec3 vW;flat in vec4 vHow;flat in float vSeed;uniform vec3 uGive;uniform float uRain;out vec4 o;
void main(){vec3 c=vec3(0.);
  if(vHow.x<1.5){float r=length(vP)*vHow.z,e=smoothstep(1.,.35,length(vP));c=(vHow.x<.5?vec3(1.,.040,.018)*(.95*exp(-r*13.)+.16*exp(-r*4.2)):uGive*vec3(1.,.93,.80)*(.42*exp(-r*7.5)+.065*exp(-r*2.6)))*vHow.y*e*(.75+.5*uRain);}
  else if(vHow.x<2.5){float x=vP.x,y=abs(vP.y),w=exp(-y*y*5.)*smoothstep(1.,.6,y);float rain_=mix(1.,.55+.9*noise(vec2(vW.x*5.+vW.z*5.+vSeed,vW.y*1.3+uT*8.6)),min(uRain*1.4,.8));c=uGive*vec3(1.,.92,.78)*vHow.y*w*(.035+.10*uRain)*rain_*exp(-x*.26)/(.55+x*.55)*smoothstep(0.,.25,x)*smoothstep(vHow.z,vHow.z*.5,x);}
  else{float l=length(vP),n=noise(vP*vec2(1.7,2.3)+vSeed*7.+vec2(0.,uT*1.1))*.65+noise(vP*4.7+vSeed*3.)*.35,a=smoothstep(1.,.0,l)*(.25+.75*smoothstep(.25,.80,n))*vHow.y;gather(vW,vec3(0.,1.,0.));c=((gC+kC)*.42+uFill*.8+vec3(.40,.010,.005)*vHow.w)*a*.13;}
  o=vec4(uRaw>.5?c:film(c)*smoothstep(0.,.004,max(c.r,max(c.g,c.b))),0.);}`;

  // ================ On the road.
  // `cars`: {part, tint, index, lamp, way} as scene.js hands them out. `drive(car, t)` says where one is on its way.
  function make(city, cars, drive) {
    const {U, keep, renderer} = city, began = performance.now(), names = [...new Set(cars.map(c => c.part))].filter(n => TYPES[n]), meshes = [], v4 = (...a) => ({value: new THREE.Vector4(...a)}), list = (n, C) => ({value: Array.from({length: n}, () => new C())});
    if (!names.length) return null;
    // ---- The maps, two for each sort of car: one for its side, and one that rear, front and roof share.
    const [W, H] = MAP, data = new Uint8Array(W * H * 4 * names.length * 2), sheet = document.createElement('canvas'), g = sheet.getContext('2d', {willReadFrequently: true}); sheet.width = W; sheet.height = H;
    names.forEach((name, i) => {
      const o = TYPES[name], {x: [x0, x1], H: h, Z} = o.span, page = j => { data.set(g.getImageData(0, 0, W, H).data, W * H * 4 * (i * 2 + j)); }, clean = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, W, H); };
      // Rear, front and roof are drawn one after the other, so each step of `draw` opens its piece when it is first used.
      const sides = {side: [[0, 0, W, H], [x0, x1, 0, h]], rear: [[0, 0, W / 3, H], [-Z, Z, 0, h]], front: [[W / 3, 0, W / 3, H], [-Z, Z, 0, h]], top: [[W * 2 / 3, 0, W / 3, H], [-Z, Z, x0, x1]]};
      const open = only => Object.keys(SIDE).map(name => { const q = new Proxy({}, {get: (_, key) => (...a) => { if (only.includes(name)) { const p = plan(g, ...sides[name]); p[key](...a); p.done(); } return q; }}); return q; });
      clean(); o.draw(...open(['side'])); page(0); clean(); o.draw(...open(['rear', 'front', 'top'])); page(1);
    });
    const maps = keep(new THREE.DataArrayTexture(data, W, H, names.length * 2)); maps.format = THREE.RGBAFormat; maps.generateMipmaps = true; maps.minFilter = THREE.LinearMipmapLinearFilter; maps.magFilter = THREE.LinearFilter; maps.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy()); maps.needsUpdate = true;
    const written = keep(words()); written.flipY = false; written.anisotropy = maps.anisotropy; written.generateMipmaps = true; written.minFilter = THREE.LinearMipmapLinearFilter; city.memory.traffic = data.length * 4 / 3 + WORDS[0] * WORDS[1] * 16 / 3;
    const models = Object.fromEntries(names.map((name, i) => { const o = {...TYPES[name], layer: i * 2}, m = new Body(o); o.build(m); city.memory.traffic += m.p.length / 3 * 32 + m.i.length * 4; return [name, {o, geometry: city.pack(m)}]; }));

    // ---- One car: its body, its glass, and what the shaders have to know about it.
    const GIVE = [1, .90, .74], share = {uMaps: {value: maps}, uWords: {value: written}, uGive: {value: new THREE.Vector3(...GIVE)}, uAwake: {value: 1}}, flags = {glslVersion: THREE.GLSL3};
    const fleet = cars.filter(c => models[c.part]).map(car => {
      const {o, geometry} = models[car.part], {span, form: {half}, axles, R} = o, own = {
        ...U, ...share, uAt: v4(), uSlope: {value: 0}, uAxle: v4(axles[0], axles[1], R, (o.well ?? R + .045) + .002), uTail: v4(...o.tail, 0), uLamps: v4(), uWheel: v4(0, 0, 0, o.rim), uTint: {value: new THREE.Vector3(...rgb(NIGHTLY[car.name] ?? car.tint))}, uSpan: {value: new THREE.Vector3(span.x[1] - span.x[0], span.H, span.Z * 6)},
        uLampC: list(LIGHTS, THREE.Vector4), uLampA: list(LIGHTS, THREE.Vector4), uLampB: list(LIGHTS, THREE.Vector4), uLampL: list(LIGHTS, THREE.Vector3), uPrivacy: {value: o.privacy}, uPillar: {value: {van: .26, kei: .20, taxi: .0, bus: 3.6}[car.part]},
      };
      const body = {geometry, material: keep(new THREE.RawShaderMaterial({...flags, vertexShader: VERTEX, fragmentShader: SOLID, uniforms: own, side: THREE.DoubleSide})), order: 1};
      const glass = {geometry, material: keep(new THREE.RawShaderMaterial({...flags, vertexShader: VERTEX, fragmentShader: GLASS, uniforms: own, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor})), order: 56};
      meshes.push(body, glass); return {car, o, own, body, glass, long: hypot(span.x[1], half(0, .8)) + .3};
    });
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); quad.setIndex([0, 1, 2, 0, 2, 3]); keep(quad);
    const what = fleet.flatMap(({car: {index: i}}) => [1, -1].flatMap(s => [[i, 0, s, 0], [i, 1, s, 0], [i, 2, s, 0], ...Array.from({length: PUFFS}, (_, j) => [i, 3, s, j])])), haze = {...U, ...share, uOn: list(8, THREE.Vector4), uTails: list(8, THREE.Vector4), uHeads: list(8, THREE.Vector4), uFeet: list(8, THREE.Vector4)};
    for (const {car: {index: i}, o} of fleet) { haze.uTails.value[i].set(...o.tail, 0); haze.uHeads.value[i].set(...o.head, 0); haze.uFeet.value[i].set(o.axles[0], o.form.half(0, .4) - .08, o.R, 0); }
    const airy = {geometry: city.instanced(quad, {aWhat: [new Float32Array(what.flat()), 4]}, what.length), material: keep(new THREE.RawShaderMaterial({...flags, vertexShader: AIR_V, fragmentShader: AIR, uniforms: haze, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor})), order: 64}; meshes.push(airy);

    // ---- The lamps of the street that a car mirrors: the strongest where it stands. The last of them fades out before another takes its place, so none jumps on or off.
    const X = new THREE.Vector4(), lamps = [];
    const mirrored = ({own}, x, y, z) => {
      const table = U.uSpots.value.image.data; lamps.length = 0; if (table.length < 4096) return;
      city.spots.forEach((s, i) => {
        const o = (768 + i + 1) * 4, L = max(table[o], table[o + 1], table[o + 2]); if (L <= .002) return; const [hx, hy] = s.half, lantern = s.way[1] < -.9 && s.area === 1, d2 = (s.at[0] - x) ** 2 + (s.at[1] - y) ** 2 + (s.at[2] - z) ** 2;
        const gain = s.tube ? 1.5 : lantern ? 3.2 : 1; lamps.push({s, L, o, gain, lantern, score: L * gain * (s.tube ? .3 : 4 * hx * hy + .15) / (4 + d2)});
      });
      lamps.sort((a, b) => b.score - a.score); const last = lamps[LIGHTS]?.score ?? 0;
      for (let i = 0; i < LIGHTS; i++) {
        const q = lamps[i], C = own.uLampC.value[i]; if (!q) { C.set(0, 0, 0, 0); continue; } const {s, o, gain, lantern} = q, k = gain * (last ? min(1, (q.score / last - 1) * 3) : 1), to = V.norm([x - s.at[0], y - s.at[1], z - s.at[2]]); let A, B, a, b;
        // A tube and a lantern shine to all sides, so they turn their face to the car. A sign looks where it hangs.
        if (s.tube) { const d = V.sub(s.tube[1], s.tube[0]), long = hypot(...d); A = V.mul(d, 1 / long); B = V.norm(V.cross(to, A)); a = long / 2; b = .028; } else if (lantern || s.round || abs(s.way[1]) > .5) { A = V.norm(V.cross([0, 1, 0], to)); B = V.cross(to, A); a = lantern ? .28 : s.half[0]; b = lantern ? .07 : max(s.half[1], .1); }
        else { A = [cos(s.turn), 0, -sin(s.turn)]; B = [0, 1, 0]; [a, b] = s.half; if (s.both && V.dot(V.cross(A, B), to) < 0) A = V.mul(A, -1); }
        C.set(...s.at, 1); own.uLampA.value[i].set(...A, a); own.uLampB.value[i].set(...B, b); own.uLampL.value[i].set(table[o] * k, table[o + 1] * k, table[o + 2] * k);
      }
    };

    // How fast a car is, from two places a moment apart. A stop that is still to come and the way before it are two different measures, so both have to be of one kind.
    const speed = (car, t) => { const a = drive(car, t - .02), b = drive(car, t + .02); if (a === null || b === null) return 0; return typeof a === 'number' && typeof b === 'number' ? abs(b - a) / .04 : a.d !== undefined && b.d !== undefined ? abs(b.d - a.d) / .04 : 0; };
    let compiled = false; const mover = city.mover({name: 'traffic', meshes,
      // After the lamps of this second are known.
      lit(t, dark) {
        // What stands there by day goes, and this comes.
        for (const name of names) for (const m of city.groups[name] ?? []) m.visible = !dark; for (const m of meshes) if (m.object) m.object.visible = dark; if (!dark) return;
        // The side of the avenue that nobody sees is as awake as the one in the picture.
        { const table = U.uSpots.value.image.data; let on = 0; for (let i = 1; i <= city.spots.length; i++) on += min(1, max(table[(768 + i) * 4], table[(768 + i) * 4 + 1]) * 1.5); share.uAwake.value = .45 + .55 * min(1, on / city.spots.length * 2); }
        for (const q of fleet) {
          const {car, own, o, body, glass, long} = q, i = car.index, at = U.uGo.value[i], here = at.y > -50, v = here ? speed(car, t) : 0, lamp = city.lamps[car.lamp] / 255, on = haze.uOn.value[i];
          const slower = here ? clamp((speed(car, t - .15) - speed(car, t + .15) - .12) / .15) : 0, rests = here && v < .05 ? 1 : 0, brake = max(slower, rests), way = car.way === 'right' || car.way === 'left' ? at.x * cos(at.w) : -at.z * sin(at.w);
          on.set(here ? lamp : 0, here ? lamp : 0, brake, v); own.uAt.value.copy(at); own.uSlope.value = U.uSlant.value[i]; own.uLamps.value.set(lamp, lamp, brake, o.lit ? lamp : 0);
          // The film is open for a hundredth of a second.
          own.uWheel.value.x = -(way / o.R % TAU); own.uWheel.value.y = v / o.R * .010;
          X.set(at.x, at.y + 1, at.z, 1).applyMatrix4(city.camera.matrixWorldInverse); const e = city.camera.projectionMatrix.elements, w = -X.z, x = (X.x * e[0] + X.z * e[8]) / max(w, .1), r = long * e[0] / max(w, .1), sees = here && w > -long && (w < long * 1.5 || abs(x) < 1 + r);
          // The very first picture draws all of them, so that no program has to be made while the song plays.
          for (const m of [body, glass]) if (m.object) m.object.visible = sees || !compiled; if (sees) mirrored(q, at.x, at.y + .9, at.z);
        }
        compiled = true;
      }});
    mover.took = performance.now() - began; return mover;
  }
  // At night a taxi is dark, whatever it is by day: under cyan lamps yellow turns to green.
  const NIGHTLY = {yellowTaxi: '#141a33', blackTaxi: '#101216', whiteVan: '#c9cac6', greyVan: '#7b8186'};
  return {make, TYPES, FIELD};
})();
