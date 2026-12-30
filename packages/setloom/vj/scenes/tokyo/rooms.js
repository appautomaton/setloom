/* SPDX-License-Identifier: AGPL-3.0-only */
// The rooms behind the glass of the four shops under the railway, as somebody sees them who walks past at night. They are modelled: a counter, bottles, people, and lamps that light all of it with shadows.
// The window itself stays where it was, in facade.js. Before the city is drawn, a room is drawn alone into a picture of its own, through the same camera, and the window looks up in it what stands behind
// each of its pixels. So the glass can bend it, blur it with breath and lay the street over it. Only the night has them. By day and at blue hour nothing of this is built or drawn.
//
// The place of a room is given in metres from the lower left corner of its wall: x to the right, y up, z into the room and therefore negative.
Tokyo.rooms = (() => {
  const {V, Model, rgb, dice} = Tokyo, {add, sub, mul, dot, cross, norm} = V;
  const LAMPS = 5, WIDE = 6.56, DEEP = 4.0, HIGH = 3.05, ROW = [.98, 2.16, 3.30, 4.42, 5.56], ABOVE = -2.12, SEAT = .74, TOP = 1.04, HANG = 2.02, TILE = 512, RANGE = 4.5;
  const KINDS = ['wall', 'wood', 'slab', 'bottle', 'cloth', 'skin', 'hair', 'slip', 'china', 'metal', 'opal', 'bulb', 'beer', 'floor', 'steam', 'dark', 'kitchen', 'wet', 'petal', 'leaf', 'bread', 'ember', 'pane', 'frost', 'lily', 'glass'];
  const kind = name => KINDS.indexOf(name);

  // ================ Bodies.
  // A person is a field: a function that says how far a place is from the surface. Fields melt into each other, so a sleeve grows out of a shoulder as cloth does, and a mesh is laid round the result.
  const {sqrt, min, max, abs, sin, cos, PI} = Math;
  const melt = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; }, carve = (a, b, k) => -melt(-a, -b, k);
  // From a to b, ra thick at one end and rb at the other.
  const limb = (a, b, ra, rb = ra) => {
    const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, l = 1 / (dx * dx + dy * dy + dz * dz + 1e-9);
    return (x, y, z) => { const px = x - ax, py = y - ay, pz = z - az, t = min(1, max(0, (px * dx + py * dy + pz * dz) * l)), u = px - dx * t, v = py - dy * t, w = pz - dz * t; return sqrt(u * u + v * v + w * w) - ra - (rb - ra) * t; };
  };
  // An egg with three radii along the axes of a frame.
  const egg = (c, [a, b, d], [R, U, F]) => (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const r = (x * R[0] + y * R[1] + z * R[2]) / a, u = (x * U[0] + y * U[1] + z * U[2]) / b, f = (x * F[0] + y * F[1] + z * F[2]) / d, k = sqrt(r * r + u * u + f * f), r2 = r / a, u2 = u / b, f2 = f / d;
    return k * (k - 1) / max(sqrt(r2 * r2 + u2 * u2 + f2 * f2), 1e-6);
  };
  // Right, up and ahead of somebody who looks into the room. `yaw` turns to the right, `pitch` bows, `roll` tilts to the right.
  const frame = (yaw = 0, pitch = 0, roll = 0) => {
    const F = [sin(yaw) * cos(pitch), -sin(pitch), -cos(yaw) * cos(pitch)], U = [sin(yaw) * sin(pitch), cos(pitch), -cos(yaw) * sin(pitch)], R = cross(F, U), c = cos(roll), s = sin(roll);
    return [sub(mul(R, c), mul(U, s)), add(mul(U, c), mul(R, s)), F];
  };
  const from = (o, [R, U, F], r, u, f) => [0, 1, 2].map(i => o[i] + R[i] * r + U[i] * u + F[i] * f);

  // Lays a mesh round a field: one corner in every cell that the surface crosses, at the mean of the places where it cuts the edges. Most of the box is far from it, so first a coarse look says where to look closely.
  function skin(field, lo, hi, cell) {
    const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell / 4) * 4 + 1), [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz).fill(1), B = 4, near = cell * B * .87 * 1.45;
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const d = field(lo[0] + (i + 1.5) * cell, lo[1] + (j + 1.5) * cell, lo[2] + (k + 1.5) * cell), far = abs(d) > near;
      if (far && d > 0) continue;
      for (let c = k; c < min(k + B, nz); c++) for (let b = j; b < min(j + B, ny); b++) for (let a = i; a < min(i + B, nx); a++) val[(c * ny + b) * nx + a] = far ? -1 : field(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
    }
    const at = new Int32Array(nx * ny * nz).fill(-1), points = [], faces = [], step = [1, nx, nx * ny], v = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const o = (k * ny + j) * nx + i; let inside = 0;
      for (let c = 0; c < 8; c++) { v[c] = val[o + (c & 1) + (c >> 1 & 1) * nx + (c >> 2) * nx * ny]; if (v[c] < 0) inside++; }
      if (!inside || inside === 8) continue;
      let x = 0, y = 0, z = 0, m = 0;
      for (let c = 0; c < 8; c++) for (let e = 1; e < 8; e <<= 1) { if (c & e) continue; const a = v[c], b = v[c | e]; if (a < 0 === b < 0) continue; const t = a / (a - b); x += (c & 1) + (e === 1 ? t : 0); y += (c >> 1 & 1) + (e === 2 ? t : 0); z += (c >> 2) + (e === 4 ? t : 0); m++; }
      at[o] = points.length / 3; points.push(lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell);
      const here = v[0] < 0, cellAt = [i, j, k];
      for (let e = 0; e < 3; e++) {
        const p = step[(e + 1) % 3], q = step[(e + 2) % 3]; if (!cellAt[(e + 1) % 3] || !cellAt[(e + 2) % 3] || here === v[1 << e] < 0) continue;
        const a = at[o], b = at[o - p], c = at[o - p - q], d = at[o - q]; if (min(a, b, c, d) < 0) continue;
        here ? faces.push(a, b, c, a, c, d) : faces.push(a, c, b, a, d, c);
      }
    }
    return {points, faces};
  }

  // Everything of a room goes into one mesh. A corner has a colour, a stuff, two numbers of its own (`uv`), and who it belongs to, so that people can move a little.
  class Room extends Model {
    constructor(coarse = 1) { super(); this.coarse = coarse; this.who = []; this.tone = [255, 255, 255]; this.owner = 0; this.weight = 0; this.map = null; }
    stuff(name, colour = '#ffffff') { this.now = kind(name); this.tone = rgb(colour).map(v => Math.round(sqrt(v) * 255)); this.map = null; return this; }
    vertex(p, n, uv, ao) { const i = super.vertex(p, n, uv, ao); this.e.splice(-3, 3, ...this.tone); this.who.push(this.owner, this.weight); if (this.map) this.u.splice(-2, 2, ...this.map(this.p.slice(-3))); return i; }
    // Puts another room into this one, after everything that is here: what one looks through is drawn from the back to the front.
    join(o) { const base = this.p.length / 3; for (const k of ['p', 'n', 'm', 'e', 'u', 'who']) for (const v of o[k]) this[k].push(v); for (const i of o.i) this.i.push(base + i); return this; }
    // A field as a mesh, put on its stool. `whole` is the body it belongs to: near it a place is in the shade.
    body(field, points, pad, cell, {place, whole = field, uv = null, weight = null}) {
      cell *= this.coarse; const lo = [0, 1, 2].map(i => min(...points.map(p => p[i])) - pad), hi = [0, 1, 2].map(i => max(...points.map(p => p[i])) + pad), {points: P, faces} = skin(field, lo, hi, cell), base = this.p.length / 3, e = .006, c = cos(place.turn), s = sin(place.turn);
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2], a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), d = field(x - e, y + e, z - e), f = field(x + e, y + e, z + e), n = norm([a - b - d + f, -a - b + d + f, -a + b - d + f]);
        const shade = (.5 + .5 * min(1, max(0, whole(x + n[0] * .05, y + n[1] * .05, z + n[2] * .05) / .05))) * (.55 + .45 * min(1, max(0, whole(x + n[0] * .14, y + n[1] * .14, z + n[2] * .14) / .14)));
        this.p.push(place.x + x * c + z * s, y + (place.y ?? 0), place.z - x * s + z * c); this.n.push(n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c, shade); this.m.push(this.now); this.e.push(...this.tone); this.u.push(...uv ? uv(x, y, z) : [0, 0]); this.who.push(this.owner, weight ? weight(x, y, z) : 0);
      }
      for (const i of faces) this.i.push(base + i); return this;
    }
  }

  // Shoulder, elbow, wrist: the elbow goes where two bones of that length allow it, down and a little out.
  const elbow = (S, W, side, out = .5) => { const a = .29, b = .27, d = sub(W, S), l = min(Math.hypot(...d), a + b - .012), t = norm(d), x = (l * l + a * a - b * b) / (2 * l), h = sqrt(max(a * a - x * x, 0)), pole = [side * out, -1, .25], q = norm(sub(pole, mul(t, dot(pole, t)))); return [0, 1, 2].map(i => S[i] + t[i] * x + q[i] * h); };

  // How wide and how deep a trunk is, from under the hips to the neck, along its spine.
  const TRUNK = [[-.17, .175, .135], [-.02, .182, .145], [.15, .158, .122], [.33, .190, .130], [.44, .182, .112], [.51, .125, .082], [.57, .070, .062]];

  // Somebody. In a frame of their own, in which they sit at the origin and look into the room; `place` puts them on their stool.
  function person(room, {place, stands = 0, lean = .14, side = 0, twist = 0, hunch = .02, size = 1, broad = 1, head = {}, left, right, coat = {}, legs = '#15161a', skin: face = '#c08a68', stir = false, who}) {
    room.owner = who; room.weight = 0;
    const hip = [0, stands || SEAT + .075, 0], axes = frame(twist, lean, side), [, U] = axes, spine = h => from(hip, axes, 0, h * size, -hunch * sin(PI * min(1, max(0, h / .55))));
    const shoulders = [-1, 1].map(s => from(hip, axes, s * .172 * broad, .452 * size, .012)), wrists = [left, right], elbows = wrists.map((w, i) => elbow(shoulders[i], w, i ? 1 : -1, i ? coat.outR : coat.outL));
    const neck = spine(.53), look = frame((head.yaw ?? 0) + twist, (head.pitch ?? .1) + lean * .6, head.roll ?? side * .6), skull = add(add(neck, mul(norm(add(U, look[1])), .155 * size)), mul(look[2], .012));
    const reach = [hip, neck, ...shoulders, ...elbows, ...wrists];
    // The trunk, in the frame of the spine.
    const trunk = (x, y, z) => {
      x -= hip[0]; y -= hip[1]; z -= hip[2]; const [A, B, C] = axes, r = (x * A[0] + y * A[1] + z * A[2]) / broad, h = (x * B[0] + y * B[1] + z * B[2]) / size, f = x * C[0] + y * C[1] + z * C[2] + hunch * sin(PI * min(1, max(0, h / .55)));
      let i = 0; while (i < TRUNK.length - 2 && h > TRUNK[i + 1][0]) i++; const a = TRUNK[i], b = TRUNK[i + 1], t = min(1, max(0, (h - a[0]) / (b[0] - a[0]))), s = t * t * (3 - 2 * t), wx = (a[1] + (b[1] - a[1]) * s) * (coat.wide ?? 1), wz = (a[2] + (b[2] - a[2]) * s) * (coat.wide ?? 1);
      // Cloth hangs from the shoulder blades and is pressed together above the belt.
      const fall = sin(r * 47 + 2.2 * sin(h * 6 + who * 2)) * .0032 * min(1, max(0, (.40 - h) * 5)), press = sin(h * 62 + 3 * sin(r * 8 + who)) * .0035 * max(0, 1 - abs(h - .10) * 7), k = sqrt(r * r / (wx * wx) + f * f / (wz * wz));
      return max((k - 1) * min(wx, wz), h - .56, -.17 - h) + (fall + press) * (coat.folds ?? 1);
    };
    const sleeve = coat.sleeve ?? 1, arms = [0, 1].map(i => { const u = limb(shoulders[i], elbows[i], .066 * sleeve, .053 * sleeve), l = limb(elbows[i], wrists[i], .051 * sleeve, .037 * sleeve), [ex, ey, ez] = elbows[i]; return (x, y, z) => { const e = max(0, 1 - sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) * 6); return melt(u(x, y, z), l(x, y, z), .03) + sin((x + y * 1.4 - z) * 70 + who) * .0042 * e; }; });
    const yokes = [0, 1].map(i => limb(spine(.51), shoulders[i], .058, .062)), hem = coat.hem ? limb(add(hip, [0, .05, .01]), [0, coat.hem, .07], .165, .215) : null;
    const dress = (x, y, z) => { let d = trunk(x, y, z); d = melt(d, melt(yokes[0](x, y, z), yokes[1](x, y, z), .02), .05); d = melt(d, arms[0](x, y, z), .035); d = melt(d, arms[1](x, y, z), .035); if (coat.tucked) return max(d, hip[1] + .035 - y); return hem ? melt(d, max(hem(x, y, z), coat.hem - y, y - hip[1] - .1), .06) : d; }, seatOf = (x, y, z) => max(trunk(x, y, z) + .004, y - hip[1] - .055);
    const [HR, HU, HF] = look, bone = egg(skull, [.073, .098, .093], look), jaw = egg(from(skull, look, 0, -.052, .022), [.054, .068, .066], look), nose = limb(from(skull, look, 0, .004, .088), from(skull, look, 0, -.028, .103), .008, .013), throat = limb(sub(neck, mul(U, .04)), from(skull, look, 0, -.05, -.015), .053, .050), ears = [-1, 1].map(s => egg(from(skull, look, s * .077, -.008, -.004), [.012, .030, .019], look));
    const brow = limb(from(skull, look, -.034, .020, .080), from(skull, look, .034, .020, .080), .013), eyes = [-1, 1].map(s => egg(from(skull, look, s * .032, .000, .094), [.015, .008, .009], look));
    const flesh = (x, y, z) => { let d = melt(bone(x, y, z), jaw(x, y, z), .04); if (d < .06) { d = melt(d, nose(x, y, z), .015); d = melt(d, brow(x, y, z), .035); d = -melt(-d, min(eyes[0](x, y, z), eyes[1](x, y, z)) + .004, .016); d = min(d, ears[0](x, y, z), ears[1](x, y, z)); } return melt(d, throat(x, y, z), .03); };
    const whole = (x, y, z) => min(dress(x, y, z), flesh(x, y, z));
    // Where on the back a place is: across it and up it. The seam of a coat is drawn from that.
    const back = (x, y, z) => { const p = sub([x, y, z], hip); return [dot(p, axes[0]), dot(p, axes[1])]; };
    const towards = i => stir && i === 1 ? (x, y, z) => { const [a, b] = [elbows[1], wrists[1]], d = sub(b, a), t = dot(sub([x, y, z], a), d) / dot(d, d); return x > shoulders[1][0] - .02 ? min(1, max(0, t)) : 0; } : null;
    room.stuff('cloth', coat.colour ?? '#2a2c33').body(dress, coat.hem ? [...reach, [0, coat.hem, .07]] : reach, .20, .019, {place, whole, uv: back, weight: towards(1)});
    // Legs, and shoes on the rail of the counter.
    if (!stands) {
      const knee = s => [s * .095, SEAT + .055, -.40], foot = s => [s * .10, .27, -.33], both = [-1, 1].map(s => { const a = limb([s * .085, SEAT + .07, .0], knee(s), .082, .062), b = limb(knee(s), foot(s), .058, .040), c = limb(add(foot(s), [0, -.045, .04]), add(foot(s), [0, -.06, -.12]), .038, .030); return (x, y, z) => min(melt(a(x, y, z), b(x, y, z), .03), c(x, y, z)); }), all = coat.tucked ? (x, y, z) => min(both[0](x, y, z), both[1](x, y, z), seatOf(x, y, z)) : (x, y, z) => min(both[0](x, y, z), both[1](x, y, z));
      room.stuff('cloth', legs).body(all, [[-.1, .2, -.46], [.1, SEAT + .1, .05]], .10, .026, {place});
    }
    // A collar stands round the neck: of the coat, of a shirt, or thick as a scarf.
    const ring = (at, wide, thick, tall, tip = 0) => { const c = spine(at), [A, B, C] = axes; return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; const r = x * A[0] + y * A[1] + z * A[2], f = x * C[0] + y * C[1] + z * C[2], h = x * B[0] + y * B[1] + z * B[2] + f * tip, q = sqrt(r * r + f * f * 1.1) - wide + h * .25; return sqrt(q * q + (h * tall) ** 2) - thick; }; };
    for (const [colour, at, wide, thick, tall, tip] of coat.collars ?? []) room.stuff('cloth', colour).body(ring(at, wide, thick, tall, tip), [spine(at)], .15, .011, {place, whole, uv: () => [9, 9]});
    if (coat.hood) { const sack = egg(from(hip, axes, 0, .475 * size, -.105), [.118, .088, .062], axes), rim = ring(.52, .088, .026, .7, .5); room.stuff('cloth', coat.hood).body((x, y, z) => melt(sack(x, y, z), rim(x, y, z), .04) + sin(x * 60) * .002, [spine(.5)], .22, .014, {place, uv: () => [9, 9]}); }
    room.stuff('skin', face).body(flesh, [skull, neck], .15, .0115, {place, whole});
    // Hair is a cap over the skull that leaves the face free, and what hangs or is tied up behind it.
    const crown = egg(from(skull, look, 0, .012, -.008), head.wide ?? [.086, .103, .102], look), slope = head.slope ?? .035, nape = head.nape ?? .066;
    const local = (x, y, z) => { x -= skull[0]; y -= skull[1]; z -= skull[2]; return [x * HR[0] + y * HR[1] + z * HR[2], x * HU[0] + y * HU[1] + z * HU[2], x * HF[0] + y * HF[1] + z * HF[2]]; };
    const more = {none: null, bob: egg(from(skull, look, 0, -.055, -.022), [.092, .098, .084], look), tail: limb(from(skull, look, 0, .035, -.105), from(skull, look, .012, -.15, -.135), .026, .013), bun: egg(from(skull, look, 0, .055, -.108), [.040, .038, .036], look), long: limb(from(skull, look, 0, -.03, -.045), from(hip, axes, 0, .37 * size, -.115 - hunch), .078, .062)}[head.hair ?? 'none'];
    const hair = (x, y, z) => { const [r, u, f] = local(x, y, z), strands = sin(Math.atan2(r, f) * 19 + u * 23 + 3 * sin(u * 30)) * .0011 + sin(r * 90 + f * 70 - u * 50) * .0014; let d = carve(crown(x, y, z), -(u * .6 - f * .8 + slope), .012); d = carve(d, -(u + nape), .012); if (more) d = melt(d, head.hair === 'bob' || head.hair === 'long' ? carve(more(x, y, z), f - .035, .015) : more(x, y, z), .02); return d + strands; };
    const ends = head.hair === 'long' ? [skull, from(hip, axes, 0, .37 * size, -.13)] : [skull, from(skull, look, 0, -.03, -.03)];
    room.stuff(head.cloth ? 'cloth' : 'hair', head.colour ?? '#0d0b0b').body(hair, ends, .17, .0115, {place, whole, uv: head.cloth ? () => [9, 9] : (x, y, z) => { const [r, u, f] = local(x, y, z); return [Math.atan2(r, -f), u]; }});
    // Hands: a palm and closed fingers, along the arm.
    for (const i of [0, 1]) { const d = norm(sub(wrists[i], elbows[i])), a = add(wrists[i], mul(d, .035)), b = add(add(wrists[i], mul(d, .095)), [0, -.012, 0]), t = add(a, [(i ? -1 : 1) * .035, .018, -.03]), palm = limb(a, b, .031, .022), thumb = limb(a, t, .014, .011); room.stuff('skin', face).body((x, y, z) => melt(palm(x, y, z), thumb(x, y, z), .015), [a, b, t], .05, .0105, {place, weight: stir && i ? () => 1 : null}); }
    room.owner = 0; return {skull, wrists};
  }

  // ================ Things. Turned about an upright axis at (x, z), standing on y.
  const turned = (room, x, y, z, profile, sides = 12, tall = max(...profile.map(p => p[1]))) => { room.map = p => [x, (p[1] - y) / tall]; room.at([x, y, z], () => room.lathe(profile, sides)); room.map = null; };
  const round = (list, times = 2) => { for (let k = 0; k < times; k++) list = list.flatMap((p, i) => i === list.length - 1 ? [p] : [i ? V.mix([...p, 0], [...list[i + 1], 0], .25).slice(0, 2) : p, V.mix([...p, 0], [...list[i + 1], 0], .75).slice(0, 2)]).concat([list.at(-1)]); return list; };
  const BOTTLES = {
    tall: [[0, 0], [.050, 0], [.052, .01], [.052, .25], [.046, .285], [.020, .335], [.016, .35], [.016, .385], [.019, .386], [.019, .402], [0, .402]],
    beer: [[0, 0], [.034, 0], [.036, .01], [.036, .145], [.030, .175], [.015, .215], [.014, .235], [.016, .236], [.016, .245], [0, .245]],
    square: [[0, 0], [.044, 0], [.046, .01], [.046, .17], [.040, .195], [.017, .215], [.017, .235], [.022, .236], [.022, .262], [0, .262]],
    slim: [[0, 0], [.036, 0], [.038, .01], [.038, .20], [.030, .235], [.015, .27], [.014, .31], [.017, .311], [.017, .326], [0, .326]],
  };
  const LIQUOR = ['#7a3f12', '#5c2c0c', '#1f4a26', '#2d5a2a', '#8a5a1c', '#9aa89a', '#24402f', '#6a3410'], LABELS = ['#d9cdb2', '#c9bb9c', '#e2dbc8', '#8e2a20', '#1d2430'];
  function bottles(room, R, from, to, y, z, tight = 1) {
    let x = from, run = 0, sort = null, glass, label;
    while (x < to) {
      // The same sort stands together, two to four of it, as somebody has put them there.
      if (run-- <= 0) { sort = R.of(['tall', 'tall', 'slim', 'square', 'beer']); glass = R.of(LIQUOR); label = R.of(LABELS); run = 1 + Math.floor(R() * 3); if (R.yes(.22)) { x += R.in(.05, .16) * tight; continue; } }
      const shape = BOTTLES[sort], r = max(...shape.map(p => p[0])), tall = shape.at(-1)[1], at = z + R.in(-.012, .012); x += r + .004;
      room.stuff('bottle', glass); room.weight = R.in(.30, .82); turned(room, x, y, at, shape, 12); room.weight = 0;
      const low = tall * .16, high = low + tall * R.in(.24, .30); room.stuff('slip', label); room.map = () => [2, 0]; room.at([x, y, at], () => room.lathe([[r + .0012, low], [r + .0012, high]], 12)); room.map = null;
      x += r + R.in(.004, .014);
    }
  }
  // Glasses, cups, plates, bowls.
  const cup = (room, x, y, z, r, h, colour) => { room.stuff('china', colour); turned(room, x, y, z, [[0, 0], [r * .62, 0], [r, h * .55], [r, h], [r * .88, h], [r * .85, h * .6], [0, h * .5]], 12); };
  const plate = (room, x, y, z, r, colour) => { room.stuff('china', colour); turned(room, x, y, z, [[0, 0], [r * .5, 0], [r, .022], [r * .97, .026], [r * .5, .008], [0, .008]], 16); };
  const bowl = (room, x, y, z, r, colour) => { room.stuff('china', colour); turned(room, x, y, z, [[0, 0], [r * .42, 0], [r * .42, .012], [r * .74, .030], [r * .93, .058], [r, .085], [r * .95, .088], [r * .6, .05], [0, .045]], 14); };
  // A mug of beer: the glass with its handle, what is in it, and foam.
  const mug = (room, x, y, z, full = .75, side = 1) => {
    room.stuff('beer', '#c8811a'); room.weight = full; turned(room, x, y, z, [[0, 0], [.040, 0], [.042, .01], [.039, .135], [.034, .135], [.034, .13], [0, .13]], 14, .135); room.weight = 0;
    room.stuff('china', '#e8dcc0'); room.at([x, y, z], () => room.lathe([[.0405, .135 * full], [.0408, .135 * full + .018], [0, .135 * full + .022]], 14));
    room.stuff('beer', '#b9b3a4'); room.map = () => [x, .99]; room.pipe([[x + side * .038, y + .112, z], [x + side * .068, y + .104, z], [x + side * .070, y + .045, z], [x + side * .040, y + .030, z]], .0075, 6); room.map = null;
  };
  const flask = (room, x, y, z, colour) => { room.stuff('china', colour); turned(room, x, y, z, round([[0, 0], [.028, 0], [.037, .02], [.037, .07], [.016, .105], [.016, .122], [.024, .138], [.018, .136], [0, .11]], 1), 12); };
  const stool = (room, x, z) => {
    room.stuff('slab', '#3a2314'); room.at([x, SEAT - .045, z], () => room.lathe([[0, 0], [.15, 0], [.165, .012], [.165, .035], [.155, .045], [0, .045]], 18));
    room.stuff('metal', '#2a2b2d'); room.at([x, 0, z], () => { room.lathe([[.021, .03], [.021, SEAT - .045]], 8); room.lathe([[0, .035], [.05, .03], [.17, .012], [.175, 0]], 16); }); room.pipe(Array.from({length: 17}, (_, k) => [x + cos(k / 8 * PI) * .13, .30, z + sin(k / 8 * PI) * .13]), .008, 5);
  };
  // A lamp of milk glass, as they hang over the counters of old bars: a wide shade with a wavy rim, and the bulb looks out under it.
  const lamp = (room, i, x, z) => {
    room.stuff('opal'); room.map = p => [i, min(1, max(0, (p[1] - HANG) / .10))]; const f = (u, v) => { const a = u * 2 * PI, r = .026 + .132 * sin(v * PI / 2) ** 1.25, wave = 1 + .035 * v ** 4 * cos(a * 12); return [x + cos(a) * r * wave, HANG + .10 * (1 - v ** 1.9) + .004 * v ** 4 * cos(a * 12), z + sin(a) * r * wave]; }; room.sheet(f, 48, 8, {wrap: true}); room.sheet(f, 48, 8, {wrap: true, flip: true});
    room.stuff('bulb'); room.map = () => [i, 0]; room.at([x, HANG - .042, z], () => room.lathe(round([[0, 0], [.026, .002], [.034, .03], [.024, .06], [.014, .075]], 1), 12)); room.stuff('dark', '#17110c'); room.at([x, HANG + .096, z], () => room.lathe([[.030, 0], [.026, .03], [.016, .05], [0, .052]], 10)); room.pipe([[x, HANG + .14, z], [x, HIGH, z]], .005, 5); room.map = null;
  };
  // A lamp nobody looks at: a tube under a ledge, or a small spot. `i` is the lamp it belongs to.
  const strip = (room, i, x, y, z, w) => { room.stuff('bulb'); room.map = () => [i, 0]; room.box(x, y, z, w, .028, .028); room.map = null; };
  // A chrysanthemum of the kind that is grown for one large head: scoops of petals that close over the middle like hands, each over the root of the next, and a skirt of open ones below. y is where it looks.
  // A few heads are worked out once and set down many times, turned and in their own size, because a cold room holds some two hundred. `open`: how far the skirt spreads, `n`: how many petals.
  const mumShape = (R, n, open) => { const m = new Model(), V4 = [0, .42, .76, 1], reach = [.36, .88, .98, 1], dark = [.10, .40, .84, 1];
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, a = i * 2.39996 + R.in(-.12, .12), low = Math.acos(1 - 1.34 * t), skirt = max(0, (t - .62) / .38) * open, curl = R.in(.72, .92) * min(1, low / .85) * (1 - skirt * 1.35), long = R.in(.92, 1.05) + skirt * .24, wide = .128 + .074 * t, base = m.p.length / 3, at = [];
      for (let j = 0; j < 4; j++) for (let k = 0; k < 3; k++) { const v = V4[j], x = k - 1, th = low + .16 * (1 - v) - curl * v * v + skirt * .10 * v, r = long * reach[j] - .080 * x * x * (.4 + v), w = x * wide * [.45, .95, 1, .50][j], c = cos(a), s = sin(a), o = sin(th) * r; at.push([c * o - s * w, cos(th) * r, s * o + c * w]); }
      at.forEach((q, e) => { const j = e / 3 | 0, k = e % 3, g = (J, K) => at[min(3, max(0, J)) * 3 + min(2, max(0, K))]; let N = norm(cross(sub(g(j, k + 1), g(j, k - 1)), sub(g(j + 1, k), g(j - 1, k)))); if (dot(N, q) < 0) N = mul(N, -1); m.vertex(q, N, [k / 2, V4[j]], dark[j] * (k === 1 ? 1 : .60) * (1 - .25 * t)); });
      for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) { const q = base + j * 3 + k; m.i.push(q, q + 1, q + 4, q, q + 4, q + 3); } }
    return m; };
  const seedOf = dice(1207), MUMS = [[47, .6], [44, 1], [48, .3], [42, .8]].map(([n, open]) => mumShape(seedOf, n, open)), PLAIN = mumShape(seedOf, 18, .3);
  // Sets a head down at `c`, r large, looking along `d`. `tone` is its colour, `shape` which of the heads.
  function mum(room, shape, c, r, d, tone, spin = 0) { const F = norm(d), A = norm(cross(F, abs(F[2]) > .9 ? [1, 0, 0] : [0, 0, 1])), B = cross(A, F), cs = cos(spin), sn = sin(spin), X = [0, 1, 2].map(k => A[k] * cs + B[k] * sn), Z = [0, 1, 2].map(k => B[k] * cs - A[k] * sn), {p, n} = shape, turn = (x, y, z) => [X[0] * x + F[0] * y + Z[0] * z, X[1] * x + F[1] * y + Z[1] * z, X[2] * x + F[2] * y + Z[2] * z], now = kind('petal');
    // Twelve corners make a petal. Nobody stands behind the shop, so the petals at the back of a head are left out.
    for (let e = 0; e < p.length / 3; e += 12) { const o = e + 7, base = room.p.length / 3; if (turn(p[o * 3], p[o * 3 + 1], p[o * 3 + 2])[2] < -.32) continue;
      for (let k = e; k < e + 12; k++) { const i = k * 3, q = turn(p[i], p[i + 1], p[i + 2]), m = turn(n[k * 4], n[k * 4 + 1], n[k * 4 + 2]); room.p.push(c[0] + q[0] * r, c[1] + q[1] * r, c[2] + q[2] * r); room.n.push(m[0], m[1], m[2], n[k * 4 + 3]); room.m.push(now); room.e.push(tone[0], tone[1], tone[2]); room.u.push(shape.u[k * 2], shape.u[k * 2 + 1]); room.who.push(0, 0); }
      for (let k = e * 3; k < e * 3 + 36; k++) room.i.push(base + shape.i[k] - e); } }
  // No two heads have the same white: some are a little cream, some still green from the bud.
  const shadeOf = (R, colour) => { const k = R.in(.90, 1.03), warm = R.in(-.035, .035), t = rgb(colour); return [t[0] * k * (1 + warm), t[1] * k, t[2] * k * (1 - warm * 1.6)].map(v => Math.round(min(1, sqrt(v)) * 255)); };
  // A long leaf that bends over under its own weight, from `at` in the direction `turn`.
  const leaf = (room, [x, y, z], turn, long, wide, up) => room.sheet((u, v) => { const o = long * v * cos(up * (1 - .55 * v)), h = long * v * sin(up) - long * .42 * v * v * cos(up), s = (u - .5) * wide * sin(PI * (.06 + .94 * v) ** .8); return [x + cos(turn) * o - sin(turn) * s, y + h + abs(u - .5) * wide * .4, z + sin(turn) * o + cos(turn) * s]; }, 2, 4, {uv: (u, v) => [u, v]});
  // The leaf of a chrysanthemum: broad, cut into lobes, on a short stalk.
  const lobed = (room, [x, y, z], turn, long, up) => room.sheet((u, v) => { const o = long * v * cos(up * (1 - .7 * v)), h = long * (v * sin(up) - .85 * v * v), s = (u - .5) * long * .66 * (v < .15 ? .12 : sin(PI * min(1, (v - .1) / .9) ** .8) * (.74 + .34 * cos((v - .15) * 22))); return [x + cos(turn) * o - sin(turn) * s, y + h + abs(u - .5) * long * .22, z + sin(turn) * o + cos(turn) * s]; }, 2, 7, {uv: (u, v) => [u, v]});
  // The leaf of a lily: a lance, folded along its rib, that leaves the stem steeply and hangs at its tip.
  const lance = (room, [x, y, z], turn, long, wide, up, twist = 0, sag = 1) => room.sheet((u, v) => { const e = up - 1.25 * v * v, o = long * (v * cos(up) + .30 * v * v * sin(up)), h = long * (v * sin(up) - .52 * sag * v ** 2.4 * (1.1 - .3 * sin(e))), s = (u - .5) * wide * sin(PI * (.07 + .93 * v) ** .72), t = twist * v, f = abs(u - .5) * wide * .55; return [x + cos(turn) * o - sin(turn) * s * cos(t), y + h + f + s * sin(t), z + sin(turn) * o + cos(turn) * s * cos(t)]; }, 4, 12, {uv: (u, v) => [u, v]});
  // A vessel of clear glass with water in it. Only its skin is here; the shader works out what one sees through it. `inside`: it stands in the cold room, with the bright wall behind it.
  const vessel = (mist, x, y, z, profile, water, inside = 0, sides = 20) => { mist.stuff('glass'); mist.weight = water; mist.map = () => [inside, 0]; mist.at([x, y, z], () => { mist.lathe(profile, sides); const w = water - y; let i = 1; while (profile[i][1] < w) i++; const [a, b] = [profile[i - 1], profile[i]], r = a[0] + (b[0] - a[0]) * (w - a[1]) / (b[1] - a[1]); mist.map = () => [inside, 1]; mist.lathe([[r, w], [0, w]], sides); const [R1, H1] = profile.at(-1); mist.lathe([[R1, H1], [R1 * .93, H1]], sides); if (!inside) mist.lathe([[R1 * .90, .020], [0, .016]], sides); }); mist.map = null; mist.weight = 0; };
  // A bucket of cut flowers of one kind: a dome of heads over their leaves. In the front row the buckets are clear, and the stems stand in water.
  function bucket(room, mist, R, x, y, z, {heads = 0, colour, r = .064, tall = .52, spread = .20, leaves = 13, size = 1, tint = '#8f989b', clear = false}) {
    const h = .30 * size, w = .125 * size, wall = [[w * .78, 0], [w, h], [w * 1.06, h], [w * 1.06, h + .012]], level = h * .62;
    if (clear) { vessel(mist, x, y, z, [[w * .74, .004], ...wall], y + level, 1); room.stuff('metal', '#8f989b'); room.at([x, y, z], () => room.lathe([[w * 1.07, h + .002], [w * 1.07, h + .014], [w * .98, h + .014]], 20)); }
    else { room.stuff('metal', tint); turned(room, x, y, z, [[0, 0], ...wall, [w * .92, h + .012], [w * .86, h * .8]], 16); room.stuff('wet', '#1c2a2a'); room.at([x, y, z], () => room.lathe([[w * .94, h * .8], [0, h * .8]], 12)); }
    if (!heads) { room.stuff('leaf', R.of(['#2c4a26', '#34562c', '#26432a'])); for (let i = 0; i < leaves; i++) { const a = i * 2.4 + R(); leaf(room, [x + cos(a) * w * .5, y + h * .9, z + sin(a) * w * .5], a, R.in(.50, .85), R.in(.045, .075), R.in(1.05, 1.42)); } return; }
    const place = i => { const q = sqrt((i + .5) / heads) * spread, a = i * 2.39996 + x * 3; return [q, a, [x + cos(a) * q, y + h + tall - (q / spread) ** 2.2 * min(tall * .36, .24) + R.in(-.022, .022), z + sin(a) * q]]; }, all = Array.from({length: heads}, (_, i) => place(i));
    // The stems. Water makes them look thicker and farther apart than they are, and breaks them where it ends.
    room.stuff('leaf', '#3d5a30'); all.forEach(([q, a, c], i) => { if (i % 2 && !clear) return; const k = q / spread * w * .62, m = [x + cos(a) * k, y + h, z + sin(a) * k]; room.pipe([[x + cos(a) * k * .9, y + level, z + sin(a) * k * .9], m, V.mix(m, c, .55), sub(c, [0, r * .5, 0])], .0042, 4); if (clear) room.pipe([[x + cos(a) * k * .55, y + .012, z + sin(a) * k * .6], [x + cos(a) * k * 1.22 + .006, y + level, z + sin(a) * k * .7]], .0058, 4); });
    // What is behind the leaves is only dark. The leaves themselves hang outside it, and some come up between the heads.
    room.stuff('leaf', '#0c170d'); room.at([x, y + h, z], () => room.lathe([[w * .2, tall * .16], [spread * .34, tall * .55], [spread * .60, tall - .15], [0, tall - .06]], 9)); const green = ['#26402a', '#2f4d30', '#1f3626', '#385438'];
    for (let i = 0, n = Math.round(28 + tall * 54); i < n; i++) { const a = i * 2.39996 + 1; if (sin(a) < -.6) continue; const k = .04 + .88 * R() ** .8, q = w * .5 + (spread * .74 - w * .5) * min(1, k / .7); room.stuff('leaf', R.of(green)); lobed(room, [x + cos(a) * q * .8, y + h + (tall - .10) * k, z + sin(a) * q * .8], a + R.in(-.5, .5), R.in(.09, .15), R.in(-.1, .8)); }
    for (let i = 0; i < 9; i++) { const [, a, c] = all[(i * 7 + 3) % heads]; room.stuff('leaf', R.of(green)); lobed(room, [c[0] + cos(a + 1.6) * r * .85, c[1] - r * .7, c[2] + sin(a + 1.6) * r * .85], a + R.in(-.6, .6), R.in(.10, .14), R.in(.8, 1.3)); }
    // The heads. They look out of the dome, a few of them well to the side. Those behind it need no petals of their own.
    all.forEach(([q, a, c], i) => { const k = q / spread, side = i % 5 === 2 ? 1 : .28, d = [cos(a) * k * 1.15 + R.in(-side, side), 1, sin(a) * k * 1.15 + .22 + R.in(-side, side) * .6], young = i % 11 === 7; mum(room, sin(a) * k < -.28 ? PLAIN : MUMS[i % MUMS.length], c, r * (young ? .66 : R.in(.86, 1.13)), d, shadeOf(R, colour), R() * 6); });
  }
  // ---- One lily: a bloom, a second that is only half open, and two buds, in a glass on the bench. Arches of petal lie one behind the other, three narrow ones outside and three broad ones inside. They close to a long trumpet, open late, and roll back.
  // `open` is how far it has got: 1 rolls the tips behind the mouth. The axis of the trumpet is y, its root the origin. `arc` is the length of a petal along its bend.
  const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function bloom(room, R, {arc = .345, open = 1, roll = 0, tone = '#c6cbc3'}) {
    const N = 24, at = (line, v) => { const k = min(N - 1, Math.floor(v * N)), t = v * N - k; return line[k].map((q, i) => q + (line[k + 1][i] - q) * t); };
    for (const inner of [0, 1]) for (let i = 0; i < 3; i++) {
      const a = (i * 2 + inner) * PI / 3 + roll + R.in(-.05, .05), bend = (open + R.in(-.07, .07)) * (inner ? 1.78 : 2.02), broad = arc * (inner ? .158 : .112), wave = R() * 6, lean = R.in(-.10, .10), line = [[.0075 - inner * .001, 0, .05]];
      for (let j = 1; j <= N; j++) { const v = (j - .5) / N, f = .05 + .20 * smooth(0, .45, v) + bend * smooth(.44, 1.05, v) ** 1.25, [r, h] = line[j - 1]; line.push([r + sin(f) * arc / N, h + cos(f) * arc / N, f]); }
      const er = [cos(a), 0, sin(a)], et = [-sin(a), 0, cos(a)]; room.stuff('lily', tone);
      room.sheet((u, w) => { const v = 1 - (1 - w) ** 1.45, [r, h, f] = at(line, v), x = u * 2 - 1, half = broad * (.17 + .83 * smooth(-.05, .66, v)) * (1 - max(0, (v - .60) / .40) ** 2.3) ** .62 + .0006, s = x * half, flat = r * 1.04 + .11 * smooth(.38, .85, v), e = smooth(.45, 1, abs(x)) * smooth(.42, .70, v), cup = flat * (1 - cos(s / flat)) + .0052 * e * sin(v * 25 + wave + x * 1.3) - .0016 * Math.exp(-((x / .16) ** 2)) * (1 - v * .6) - (inner ? 0 : .0016), side = flat * sin(s / flat) + lean * arc * .5 * v ** 3;
        const n = [-cos(f) * er[0], sin(f), -cos(f) * er[2]]; return [er[0] * r + et[0] * side + n[0] * cup, h + n[1] * cup, er[2] * r + et[2] * side + n[2] * cup]; }, 10, N, {uv: (u, w) => [u, 1 - (1 - w) ** 1.45]});
    }
    // Six threads with anthers that hang across them by their middle, and the pistil, which is longer, with three lobes at its end.
    const deep = arc * (.80 - .12 * open), spread = .012 + .020 * open; room.stuff('leaf', '#a9b98a');
    for (let i = 0; i < 6; i++) { const a = i * PI / 3 + roll + .3, q = spread * R.in(.8, 1.15), h = deep * R.in(.93, 1.04), tip = [cos(a) * q, h, sin(a) * q]; room.stuff('leaf', '#a9b98a').pipe([[cos(a) * .004, .02, sin(a) * .004], [cos(a) * q * .45, h * .55, sin(a) * q * .45], tip], .0017, 5);
      const g = a + R.in(-.8, .8) + 1.2, d = [cos(g) * .0135, R.in(-.005, .006), sin(g) * .0135]; room.stuff('bread', '#7c3413'); room.weight = 1; room.pipe([-1, -.8, -.3, .3, .8, 1].map(k => [tip[0] + d[0] * k, tip[1] + d[1] * k + .001 - .002 * k * k, tip[2] + d[2] * k]), v => .0044 * sqrt(max(.04, 1 - (v * 2 - 1) ** 4)), 7); room.weight = 0; }
    const end = arc * (.93 - .10 * open); room.stuff('leaf', '#b4c493').pipe([[0, .01, 0], [.001, end * .6, .002], [.006, end, -.004]], v => .0026 + .0016 * v ** 6, 7); for (let k = 0; k < 3; k++) { const a = k * 2.094; room.at([.006 + cos(a) * .0036, end - .001, -.004 + sin(a) * .0036], () => room.lathe([[0, -.005], [.0054, -.002], [.0062, .003], [.0034, .0065], [0, .007]], 8)); }
  }
  // A bud: three ribs, and green where they run.
  const bud = (room, long, thick) => { room.stuff('lily', '#b4bda0'); room.weight = 1; room.sheet((u, v) => { const a = u * 2 * PI, r = thick * (.30 + .70 * smooth(0, .62, v)) * (1 - max(0, (v - .60) / .40) ** 2.2) ** .75 * (1 + .10 * abs(cos(a * 1.5)) - .05); return [cos(-a) * r, long * v, sin(-a) * r]; }, 24, 16, {wrap: true, uv: (u, v) => [u, v]}); room.weight = 0; };
  function lily(room, mist, x, y, z) {
    const R = dice(17), P = (a, b, c) => [x + a, y + b, z + c], aim = (at, tilt, yaw, f) => room.at(at, () => room.at([0, 0, 0], f, tilt, 'x'), yaw), curve = (list, n = 14) => new THREE.CatmullRomCurve3(list.map(p => new THREE.Vector3(...p))).getPoints(n).map(p => p.toArray()), green = '#3f6230';
    // The glass is a slim cylinder with a heavy foot. In the water the stem stands a little to the side and looks thicker.
    const water = .165, stem = curve([P(.004, water, 0), P(-.006, .30, .004), P(.004, .46, 0), P(.006, .585, -.004), P(.016, .70, -.008)], 22);
    room.stuff('leaf', green); room.pipe([P(-.013, .020, .002), P(-.004, .09, .002), P(.012, water, .002)], .0072, 8); room.pipe(stem, v => .0052 - .0018 * v, 8);
    for (const [h, a, long, wide, up, t] of [[.275, 2.75, .175, .034, .95, .7], [.300, .45, .185, .036, .90, -.7], [.330, 4.1, .16, .032, 1.0, .5], [.355, 1.6, .15, .036, .75, .9], [.385, 3.45, .175, .034, .98, .8], [.415, -.35, .170, .034, .95, -.8], [.450, 2.2, .150, .032, 1.0, .7], [.480, .95, .135, .030, .85, -.7], [.515, 3.75, .135, .028, 1.05, .6], [.550, 5.6, .120, .026, 1.05, -.5], [.590, 2.7, .095, .022, 1.15, .4], [.640, .5, .075, .018, 1.1, -.4]]) { room.stuff('leaf', R.of([green, '#36572c', '#4a6e38'])); const p = stem[Math.round((h - water) / (.70 - water) * 22)]; lance(room, p, a + R.in(-.25, .25), long * R.in(.85, 1.12), wide, up + R.in(-.12, .22), t, R.in(.35, 1.15)); }
    room.stuff('leaf', '#5b7d42'); const arm = (list, r) => room.pipe(curve(list), v => r + .0022 * v ** 5, 8);
    arm([P(.006, .585, -.004), P(.036, .645, -.024), P(.070, .710, -.044), P(.076, .738, -.044), P(.052, .746, -.026)], .0036); aim(P(.052, .746, -.026), 1.42, -1.02, () => bloom(room, R, {open: 1, roll: .22}));
    arm([P(.005, .545, -.002), P(.022, .570, .004), P(.044, .584, .014), P(.058, .598, .028)], .0034); aim(P(.058, .598, .028), 1.02, .92, () => bloom(room, R, {arc: .262, open: .36, roll: .5, tone: '#c0c8b6'}));
    arm([P(.012, .67, -.006), P(.022, .745, -.012), P(.036, .800, -.016)], .0030); aim(P(.036, .800, -.016), .10, .3, () => room.at([0, 0, 0], () => bud(room, .180, .0205), -.20, 'z'));
    arm([P(.014, .69, -.008), P(.000, .745, -.030), P(-.012, .785, -.040)], .0022); aim(P(-.012, .785, -.040), -.12, 0, () => room.at([0, 0, 0], () => bud(room, .088, .0108), .30, 'z'));
    vessel(mist, x, y, z, [[0, .001], [.0395, .001], [.0420, .006], [.0410, .024], [.0400, .12], [.0412, .243], [.0430, .250]], y + water, 0, 32); mist.stuff('glass'); mist.weight = -1; mist.quad([x - .11, y + .001, z + .07], [x + .11, y + .001, z + .07], [x + .11, y + .001, z - .09], [x - .11, y + .001, z - .09]); mist.weight = 0;
  }
  // A loaf, w wide, with cuts across its crust.
  const loaf = (room, R, x, y, z, w, d, h, turn = 0) => { room.stuff('bread', R.of(['#a8672a', '#96571f', '#b57a38'])); room.at([x, y, z], () => room.sheet((u, v) => { const a = u * PI * 2, q = sin(v * PI / 2) ** .8; return [cos(a) * w / 2 * q, h * max(0, cos(v * PI / 2)) ** .7, sin(a) * d / 2 * q]; }, 12, 5, {wrap: true, uv: (u, v) => [cos(u * PI * 2) * v, 1 - v]}), turn); };
  // Dishes of the day on slips of paper. Their words are cut out of signs that the city has anyway: grilled chicken, plum wine, sushi, tempura, oden. [left, top, right, bottom on the sheet]
  const WORDS = [[.2600, .3765, .2790, .4375], [.1885, .1790, .2055, .2110], [.0480, .7130, .0625, .7388], [.1230, .7130, .1365, .7468], [.3440, .6730, .3590, .7078]];
  const slip = (room, R, x, y, z, w, h, words = WORDS) => { const [a, b, c, d] = R.of(words), t = R.in(-.018, .018), g = [w / 2, h / 2]; room.stuff('slip', R.of(['#d8c8a2', '#dccfb0', '#cdb98e'])); const at = (i, j) => [x + i * g[0] - j * g[1] * t, y + j * g[1] + i * g[0] * t, z + (j < 0 ? R.in(.002, .012) : 0)]; room.weight = 1; room.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), [[a, d], [c, d], [c, b], [a, b]]); room.weight = 0; };

  // ================ The four rooms.
  // The bar and the noodle shop have the same shell: boards on the floor, a counter from wall to wall, shelves behind it, and a door to the kitchen at the right.
  const BACK = -DEEP, EDGE = -1.80, SITS = -1.36, DOOR = [5.12, 5.98];
  function shell(room, {shelves}) {
    const q = (a, b, c, d) => room.quad(a, b, c, d), W = WIDE;
    room.stuff('floor', '#3a322b'); q([-.3, .01, 0], [W + .3, .01, 0], [W + .3, .01, BACK], [-.3, .01, BACK]);
    room.stuff('wall', '#86654a'); q([-.3, 0, BACK], [DOOR[0], 0, BACK], [DOOR[0], HIGH, BACK], [-.3, HIGH, BACK]); q([DOOR[1], 0, BACK], [W + .3, 0, BACK], [W + .3, HIGH, BACK], [DOOR[1], HIGH, BACK]); q([DOOR[0], 2.02, BACK], [DOOR[1], 2.02, BACK], [DOOR[1], HIGH, BACK], [DOOR[0], HIGH, BACK]);
    q([-.05, 0, 0], [-.05, 0, BACK], [-.05, HIGH, BACK], [-.05, HIGH, 0]); q([W + .05, 0, BACK], [W + .05, 0, 0], [W + .05, HIGH, 0], [W + .05, HIGH, BACK]);
    // Boards along the foot of the side walls, up to the height of a hand.
    room.stuff('wood', '#4a2f1b'); room.box(-.03, 0, BACK / 2, .05, 1.12, DEEP).box(W + .03, 0, BACK / 2, .05, 1.12, DEEP);
    // The ceiling is dark, with beams that run into the room.
    room.stuff('wood', '#2a1b10'); q([-.3, HIGH, BACK], [W + .3, HIGH, BACK], [W + .3, HIGH, 0], [-.3, HIGH, 0]); for (let x = .45; x < W; x += .94) room.box(x, HIGH - .15, BACK / 2, .10, .15, DEEP); room.box(W / 2, HIGH - .24, -2.95, W, .16, .12);
    // The kitchen: a second room, lit by a tube somebody cannot see, behind a short dark cloth.
    room.stuff('kitchen', '#9a978c'); q([DOOR[0] - .6, 0, BACK - 1.5], [DOOR[1] + .9, 0, BACK - 1.5], [DOOR[1] + .9, HIGH, BACK - 1.5], [DOOR[0] - .6, HIGH, BACK - 1.5]); q([DOOR[0], 0, BACK], [DOOR[0], 0, BACK - 1.5], [DOOR[0], 2.1, BACK - 1.5], [DOOR[0], 2.1, BACK]);
    room.stuff('metal', '#8b8e90').box(DOOR[0] + .75, 0, BACK - 1.2, .9, .86, .5).box(DOOR[0] + .62, 1.42, BACK - 1.36, .8, .03, .26); for (const [x, r] of [[.40, .07], [.58, .055], [.78, .08]]) turned(room, DOOR[0] + x, 1.45, BACK - 1.36, [[0, 0], [r, 0], [r, .11], [r * .9, .11], [0, .1]], 12);
    room.stuff('wood', '#3b2414'); for (const x of DOOR) room.box(x, 0, BACK + .02, .08, 2.08, .10); room.box((DOOR[0] + DOOR[1]) / 2, 2.02, BACK + .02, .94, .09, .10);
    room.stuff('cloth', '#1b45b4'); for (const k of [0, 1]) for (const flip of [false, true]) room.sheet((u, v) => [DOOR[0] + .05 + k * .40 + u * (.375 - .03 * v), 1.98 - v * (.42 + .015 * sin(u * 9 + k)), BACK + .055 + sin(u * PI * 5 + k * 2) * .040 * (.3 + v)], 24, 3, {flip: !flip, uv: () => [9, 9]});
    // The counter: one thick board of light wood, polished by sleeves, on dark planks. A second, narrow board behind it is where the plates are handed over.
    room.stuff('slab', '#b07a42'); for (let x = 0; x < W; x += .164) room.box(x + .082, TOP - .055, EDGE - .27, .1641, .055, .54, {open: 'lr'}); for (let x = 0; x < W; x += .164) room.box(x + .082, TOP + .12, EDGE - .66, .1641, .03, .26, {open: 'lr'});
    room.stuff('wood', '#4b2e1a'); room.box(W / 2, TOP - .055, EDGE - .53, W, .175, .02); for (let x = 0; x < W; x += .205) room.box(x + .1025, .10, EDGE - .20, .199, TOP - .155, .03, {open: 'lr'}); room.box(W / 2, 0, EDGE - .235, W, .10, .03); room.stuff('dark', '#080604').box(W / 2, 0, EDGE - .218, W, TOP - .06, .004);
    room.stuff('metal', '#8a6a3a'); room.pipe([[0, .215, EDGE - .02], [W, .215, EDGE - .02]], .017, 8); for (let x = .5; x < W; x += 1.1) room.pipe([[x, .215, EDGE - .02], [x, .215, EDGE - .19]], .010, 6);
    // The shelves: a dark case with a board of light under every shelf.
    const [a, b] = shelves, m = (a + b) / 2, w = b - a; room.stuff('wood', '#93683f'); for (let x = a; x < b - .01; x += w / 28) q([x + .003, .9, BACK + .012], [x + w / 28, .9, BACK + .012], [x + w / 28, 2.15, BACK + .012], [x + .003, 2.15, BACK + .012]); room.stuff('wood', '#2c1a0f'); room.box(m, .0, BACK + .20, w, .90, .40); for (const y of [.90, 1.22, 1.68, 2.14]) room.box(m, y, BACK + .165, w, .032, .33); for (let k = 0; k <= 3; k++) room.box(a + w * k / 3, .9, BACK + .16, .035, 1.27, .32);
  }
  const mirrorPose = pose => ({...pose, side: -(pose.side ?? 0), twist: -(pose.twist ?? 0), left: [-pose.right[0], pose.right[1], pose.right[2]], right: [-pose.left[0], pose.left[1], pose.left[2]], head: {...pose.head, yaw: -(pose.head?.yaw ?? 0), roll: -(pose.head?.roll ?? 0)}});
  const SHIRT = '#d8d4c8';
  const GUESTS = {
    // Bent over his glass, both arms on the wood, in the coat he has not taken off.
    tired: {lean: .34, hunch: .055, side: .04, head: {pitch: .34, yaw: .12, colour: '#1b1a1b'}, left: [-.20, TOP + .035, -.56], right: [.13, TOP + .035, -.60], coat: {colour: '#2b2c30', hem: .50, wide: 1.06, sleeve: 1.12, collars: [['#25262a', .52, .078, .021, .55, .35]], outL: 1.1, outR: .8}},
    // She has turned to him and rests on one elbow.
    talks: {lean: .16, side: .10, twist: .42, broad: .88, size: .95, head: {yaw: .40, pitch: .04, roll: .12, hair: 'bob', colour: '#1a1110'}, left: [-.02, TOP + .035, -.52], right: [.24, TOP + .035, -.50], coat: {colour: '#8d6d4a', hem: .55, wide: 1.02, folds: 1.2, collars: [['#5d3a2c', .535, .070, .027, .5, .15]], outL: .9, outR: 1.3}, skin: '#cf9d7c'},
    // He listens. One elbow is on the wood, and he holds his beer beside his chin.
    listens: {lean: .10, side: -.05, twist: -.24, head: {yaw: -.48, pitch: .02, roll: -.05, colour: '#0e0c0c'}, left: [-.23, TOP + .035, -.52], right: [.30, TOP + .27, -.32], coat: {colour: '#20263a', collars: [[SHIRT, .545, .058, .011, .42, .25], ['#1c2133', .515, .076, .015, .5, .45]], outL: .9, outR: .5}},
    // His jacket is off. The lamp is right above him.
    shirt: {lean: .24, hunch: .035, side: -.03, head: {pitch: .26, yaw: -.10, colour: '#2c2826', nape: .060}, left: [-.16, TOP + .035, -.55], right: [.19, TOP + .035, -.52], coat: {colour: '#c9c8c2', folds: 1.1, wide: .98, tucked: true, collars: [['#dad8d0', .540, .061, .012, .42, .28]], outL: .8, outR: 1.1}},
    // Upright, with wet shoulders, somebody who has just come in.
    fresh: {lean: .05, side: .02, twist: .12, broad: .9, size: .97, head: {yaw: .22, pitch: .10, hair: 'tail', colour: '#120d0c'}, left: [-.17, TOP + .035, -.50], right: [.15, TOP + .035, -.53], coat: {colour: '#3a4034', hem: .56, wide: 1.08, sleeve: 1.15, hood: '#343a2f', outL: .7, outR: .7}, skin: '#cf9d7c'},
  };
  const seat = (room, x, who, name, turn = 0, more = {}, flip = false) => { const pose = {...GUESTS[name], ...more, coat: {...GUESTS[name].coat, ...more.coat}}; return person(room, {...flip ? mirrorPose(pose) : pose, place: {x, z: SITS, turn}, who}); };
  // Behind the counter somebody works: bowed over the pot, one hand on the ladle and the other on the rim.
  const keeper = (room, x, z, who, more = {}) => person(room, {place: {x, z, turn: PI + (more.turn ?? 0)}, stands: .98, lean: .20, hunch: .02, twist: -.10, who, stir: true, head: {pitch: .36, yaw: -.12, cloth: true, colour: '#d6d2c6', slope: .012, nape: .045, wide: [.088, .104, .104]}, left: [-.24, 1.20, -.37], right: [.20, 1.44, -.40], skin: '#b98463', coat: {colour: '#39435a', sleeve: 1.08, collars: [['#d2cec2', .535, .064, .012, .45, .3], ['#2d364b', .505, .080, .014, .5, .5]], outL: 1.1, outR: 1.5}, ...more});
  function pot(room, x, y, z, r, h, colour = '#8a8d8f') { room.stuff('metal', colour); turned(room, x, y, z, round([[0, 0], [r * .92, 0], [r, .02], [r, h], [r * 1.05, h], [r * 1.05, h + .012], [r * .96, h + .012], [r * .95, h * .8], [0, h * .78]], 0), 24); for (const s of [-1, 1]) room.pipe([[x + s * r, y + h * .7, z - .05], [x + s * (r + .04), y + h * .72, z - .03], [x + s * (r + .04), y + h * .72, z + .03], [x + s * r, y + h * .7, z + .05]], .008, 5); }
  const ladle = (room, who, x, y, z) => { room.owner = who; room.weight = 1; room.stuff('metal', '#b9bcbd'); room.pipe([[x, y + .22, z + .04], [x + .01, y + .02, z], [x + .012, y - .06, z - .005]], .006, 6); room.at([x + .012, y - .10, z - .01], () => room.lathe([[0, 0], [.035, .012], [.045, .045], [.040, .045], [0, .015]], 12)); room.owner = 0; room.weight = 0; };
  // Steam: some sheets that stand across the look, one behind the other. What moves on them is worked out in the shader.
  const steam = (room, x, y, z, w, h, seed) => { room.stuff('steam'); for (let k = 0; k < 3; k++) { room.weight = (seed + k * .37) % 1; const d = z + (k - 1) * .09, o = (k - 1) * .05; room.quad([x + o - w, y, d], [x + o + w, y, d], [x + o + w, y + h, d], [x + o - w, y + h, d], [[-1, 0], [1, 0], [1, 1], [-1, 1]]); } room.weight = 0; };

  // Four bare walls, a floor and a ceiling: a shop that has closed, before anything stands in it.
  function bare(room, {floor, wall, ceiling, high = HIGH}) {
    const q = (a, b, c, d) => room.quad(a, b, c, d), W = WIDE; room.stuff(...floor); q([-.3, .01, 0], [W + .3, .01, 0], [W + .3, .01, BACK], [-.3, .01, BACK]); room.stuff('wall', wall); q([-.3, 0, BACK], [W + .3, 0, BACK], [W + .3, high, BACK], [-.3, high, BACK]);
    q([-.05, 0, 0], [-.05, 0, BACK], [-.05, high, BACK], [-.05, high, 0]); q([W + .05, 0, BACK], [W + .05, 0, 0], [W + .05, high, 0], [W + .05, high, BACK]); room.stuff('wall', ceiling); q([-.3, high, BACK], [W + .3, high, BACK], [W + .3, high, 0], [-.3, high, 0]);
  }

  // Nobody ever stands close before the other shops, so their people are made of larger pieces and are there sooner.
  const COARSE = {yorimichi: 1.14, mikazuki: 1.5, komugi: 1.4};
  // What lights a room. `lamps`: where each is, how strong, whether it shines down (0) or out of the room (1), and how wide, from a shade (0) to a bare tube (1). `bounce`: how high the thing under the lamps is that throws
  // their light back, and how much of it. `soft`: two corners of the large quiet light at the back, and its strength. `hue`: a colour that goes over the colour of the lamps, and how far. `adapt`: how far the eye is not used to that colour.
  const BAR = {lamps: ROW.map(x => [x, HANG - .01, ABOVE, 1, 0, 0]), bounce: [1.05, .085], soft: [[.4, 1.65, -3.75], [4.4, 1.65, -3.75], .98], niche: 1};
  const COLD = {x: [.70, 4.55], y: [.14, 2.46], z: [-2.20, -3.72]};
  const LIGHTS = {
    yorimichi: BAR, mikazuki: BAR,
    ichirin: {lamps: [[1.35, 2.36, -2.42, .62, 0, 1], [2.62, 2.36, -2.42, .62, 0, 1], [3.90, 2.36, -2.42, .62, 0, 1], [5.46, 2.92, -.55, 1.25, 0, 0]], bounce: [.20, .05], soft: [[COLD.x[0], COLD.y[0], COLD.z[0]], [COLD.x[1], COLD.y[1], COLD.z[0]], 1.5], hue: [[.26, .74, 1], .85], adapt: .8},
    komugi: {lamps: [[1.86, HANG - .01, -2.46, .80, 0, 0], [3.45, 1.02, -3.18, 1.5, 1, 1], [5.25, HANG - .01, -2.10, .42, 0, 0]], bounce: [.90, .10], soft: [[2.72, .52, -3.24], [4.18, 1.50, -3.24], 1.5], adapt: .95},
  };
  const PLACES = {
    yorimichi(room, mist) {
      const R = dice(71), PLATES = EDGE - .66; shell(room, {shelves: [.10, 4.72]}); ROW.forEach((x, i) => lamp(room, i, x, ABOVE));
      room.cast = room.i.length;
      seat(room, .84, 1, 'tired', -.05); seat(room, 2.13, 2, 'talks', -.12); seat(room, 2.80, 3, 'listens', .10); seat(room, 4.20, 4, 'shirt', .03); seat(room, 5.62, 5, 'fresh', -.10);
      keeper(room, 3.42, -3.16, 6); for (const x of [.84, 1.48, 2.13, 2.80, 3.50, 4.20, 4.90, 5.62]) stool(room, x, SITS);
      pot(room, 3.18, TOP + .10, -2.80, .19, .24); ladle(room, 6, 3.21, 1.44, -2.78);
      // What stands before each of them. An empty place is wiped clean.
      const beer = (x, z, full) => { room.stuff('bottle', '#6a3410'); room.weight = full; turned(room, x, TOP, z, BOTTLES.beer, 12); room.weight = 0; room.stuff('slip', '#d9cdb2'); room.map = () => [2, 0]; room.at([x, TOP, z], () => room.lathe([[.0372, .05], [.0372, .115]], 12)); room.map = null; };
      beer(1.34, -2.12, .5); mug(room, 1.45, TOP, -2.02, .55); beer(4.72, -2.10, .3); mug(room, 5.14, TOP, -2.0, .7); mug(room, 1.02, TOP, -2.05, .35); plate(room, .72, TOP, -2.14, .075, '#5d6a70');
      flask(room, 2.40, TOP, -2.14, '#c8c2b2'); cup(room, 2.28, TOP, -2.04, .024, .035, '#d8d2c2'); plate(room, 2.02, TOP, -2.16, .09, '#b9b2a0'); room.owner = 3; mug(room, 3.055, TOP + .215, -1.80, .78); room.owner = 0; bowl(room, 2.70, TOP, -2.16, .058, '#3b2a24');
      mug(room, 4.42, TOP, -2.02, .62); bowl(room, 4.14, TOP, -2.12, .065, '#7d3b26'); plate(room, 4.32, TOP, -2.24, .07, '#c4bca8'); cup(room, 5.76, TOP, -2.06, .030, .075, '#54655c'); flask(room, 1.66, TOP + .15, PLATES, '#4a5a58');
      for (const [x, n] of [[.45, 5], [.68, 4], [5.02, 6], [5.26, 4]]) for (let k = 0; k < n; k++) plate(room, x, TOP + .15 + k * .016, PLATES, .085 - k * .001, '#b7b0a0'); for (let k = 0; k < 5; k++) cup(room, 1.12 + k * .075, TOP + .15, PLATES + R.in(-.02, .02), .029, .07, R.of(['#8a8270', '#5b6a66', '#a39a86']));
      room.cast = [room.cast, room.i.length];
      bottles(room, R, .18, 4.62, 1.252, BACK + .17); bottles(room, R, .18, 4.62, 1.712, BACK + .17); for (let x = .22; x < 4.6; x += R.in(.085, .20)) cup(room, x, .932, BACK + .2 + R.in(-.03, .05), R.in(.028, .045), R.in(.05, .13), R.of(['#6d6657', '#8a8270', '#465450', '#59402f']));
      for (let x = .24; x < 4.7; x += R.in(.205, .235)) if (!R.yes(.13)) slip(room, R, x, 2.47 + R.in(-.02, .02), BACK + .012, .125, .40);
      // Somebody's wet coat on a hook beside the door.
      room.stuff('wood', '#3b2414').box(6.28, 1.78, BACK + .02, .42, .05, .03); const at = [6.28, 1.70, BACK + .10], hung = limb(at, [6.27, 1.02, BACK + .12], .055, .125), arm = limb([6.38, 1.60, BACK + .12], [6.43, 1.12, BACK + .13], .045, .040); room.stuff('cloth', '#2a2f3a').body((x, y, z) => max(melt(hung(x, y, z), arm(x, y, z), .04) + sin(x * 75 + sin(y * 6) * 2) * .006 * min(1, max(0, 1.7 - y) * 2), BACK + .02 - z, .98 - y), [at, [6.42, 1.0, BACK + .13]], .15, .018, {place: {x: 0, z: 0, turn: 0}, uv: () => [9, 9]});
      steam(mist, 3.18, TOP + .33, -2.78, .26, .95, .13);
    },
    // The noodle shop next door has the same counter. Two pots boil on it, bowls stand in piles, and people come alone.
    mikazuki(room, mist) {
      const [a, b, c, d] = Tokyo.signs.rect('slips'), NOODLES = Array.from({length: 6}, (_, i) => [a + (c - a) * i / 6, b, a + (c - a) * (i + 1) / 6, d]);
      const R = dice(113), PLATES = EDGE - .66; shell(room, {shelves: [.10, 4.72]}); ROW.forEach((x, i) => lamp(room, i, x, ABOVE));
      room.cast = room.i.length;
      seat(room, 1.52, 1, 'shirt', .06, {lean: .34, coat: {colour: '#a9a59b'}}); seat(room, 3.42, 2, 'tired', -.03, {coat: {colour: '#3b3128'}}, true); seat(room, 5.00, 3, 'fresh', .10, {lean: .26, head: {yaw: .05, pitch: .34, hair: 'none', colour: '#141012'}, coat: {colour: '#27303d', hood: '#222a36'}}, true); seat(room, 5.68, 4, 'listens', .06, {lean: .20, right: [.17, TOP + .035, -.52], coat: {colour: '#3c2f2a'}}, true);
      keeper(room, 2.42, -3.16, 5, {coat: {colour: '#c9c4b6', sleeve: 1.05, collars: [['#6e2219', .53, .066, .015, .5, .3]], outL: 1.1, outR: 1.5}}); for (const x of [.84, 1.52, 2.13, 2.80, 3.42, 4.30, 5.00, 5.68]) stool(room, x, SITS);
      pot(room, 2.18, TOP + .09, -2.80, .21, .26); pot(room, 2.76, TOP + .09, -2.82, .17, .22); ladle(room, 5, 2.21, 1.44, -2.78);
      for (const [x, c] of [[1.52, '#8e2a1c'], [3.40, '#c2b9a2'], [5.0, '#8e2a1c'], [5.70, '#c2b9a2']]) { bowl(room, x, TOP, -2.10, .098, c); cup(room, x + .19, TOP, -2.08, .032, .085, '#8b8b80'); }
      for (const [x, n] of [[.42, 6], [.66, 5], [.90, 6], [4.62, 5], [4.88, 4], [5.42, 6]]) for (let k = 0; k < n; k++) bowl(room, x, TOP + .15 + k * .036, PLATES, .092, k % 3 ? '#c2b9a2' : '#8e2a1c');
      room.cast = [room.cast, room.i.length];
      for (const y of [1.252, 1.712]) for (let x = .28; x < 4.6; x += R.in(.20, .27)) for (let k = 0, n = 1 + Math.floor(R() * 5); k < n; k++) bowl(room, x, y + k * .036, BACK + .18, .088, R.of(['#b5ac96', '#a9a08a', '#7d2a1e', '#5c6a6c']));
      bottles(room, R, .20, 2.2, .932, BACK + .2, 3); for (let x = .24; x < 4.7; x += R.in(.23, .28)) if (!R.yes(.1)) slip(room, R, x, 2.47 + R.in(-.02, .02), BACK + .012, .135, .40, NOODLES);
      steam(mist, 2.18, TOP + .34, -2.78, .32, 1.05, .31); steam(mist, 2.76, TOP + .3, -2.80, .24, .9, .77);
    },
    // The flower shop has closed. Behind the bench its cold room stays lit all night, a glass box full of white chrysanthemums, and one bucket of red. A single lily stands by the window: that is what the shop is called.
    ichirin(room, mist) {
      const R = dice(29), q = (a, b, c, d) => room.quad(a, b, c, d), {x: [a, b], y: [low, high], z: [front, back]} = COLD, W = WIDE;
      bare(room, {floor: ['wet', '#2b3234'], wall: '#3c4a4c', ceiling: '#1b2224'});
      // The cold room: pale walls inside, a dark wall round its glass.
      room.stuff('wall', '#8fa3ab'); q([a, low, back], [b, low, back], [b, high, back], [a, high, back]); q([a, low, front], [a, low, back], [a, high, back], [a, high, front]); q([b, low, back], [b, low, front], [b, high, front], [b, high, back]); room.stuff('wet', '#6d7678'); q([a, low, front], [b, low, front], [b, low, back], [a, low, back]);
      room.cast = room.i.length;
      room.stuff('wall', '#33403f'); room.box((a + b) / 2, high, (front + back) / 2, b - a + .16, .10, front - back + .02); q([-.05, 0, front], [a, 0, front], [a, HIGH, front], [-.05, HIGH, front]); q([b, 0, front], [b + .14, 0, front], [b + .14, HIGH, front], [b, HIGH, front]); q([b + .14, 0, back], [b + .14, 0, front], [b + .14, HIGH, front], [b + .14, HIGH, back]); q([a, high, front], [b, high, front], [b, HIGH, front], [a, HIGH, front]);
      room.stuff('metal', '#aab4b6').box((a + b) / 2, 0, front + .01, b - a + .08, low, .06).box((a + b) / 2, high - .05, front + .01, b - a + .08, .06, .05); for (let k = 0; k <= 3; k++) room.box(a + (b - a) * k / 3, low, front + .01, k % 3 ? .042 : .06, high - low, .05); for (const k of [1, 2]) room.box(a + (b - a) * k / 3 + (k > 1 ? .07 : -.07), 1.0, front + .05, .018, .42, .02);
      // The step at the back, and what stands in two rows.
      room.stuff('metal', '#9aa4a6').box((a + b) / 2, low, -3.36, b - a - .06, .46, .56);
      const white = '#cdd3ce', red = '#7a0410', row = (list, y, z) => list.forEach(([x, o]) => bucket(room, mist, R, x, y, z + R.in(-.05, .05), o));
      row([[1.04, {heads: 27, colour: white, tall: .72, spread: .29}], [1.66, {leaves: 19, size: 1.1}], [2.24, {heads: 32, colour: white, tall: .88, spread: .32}], [2.88, {heads: 28, colour: white, tall: .70, spread: .29}], [3.52, {leaves: 17}], [4.14, {heads: 28, colour: white, tall: .80, spread: .29}]], low + .46, -3.34);
      row([[.95, {heads: 24, colour: white, tall: .40, spread: .25, clear: true}], [1.56, {heads: 27, colour: white, tall: .46, spread: .27, clear: true}], [2.24, {heads: 24, colour: white, tall: .40, spread: .25, clear: true}], [2.93, {heads: 27, colour: red, tall: .47, spread: .26, r: .062, clear: true}], [3.90, {heads: 26, colour: white, tall: .42, spread: .27, clear: true}]], low, -2.66);
      // The bench, with paper on its roll and a bouquet that somebody comes for in the morning.
      room.stuff('slab', '#5b4632').box(5.62, .86, -1.60, 1.62, .05, .62); room.stuff('wood', '#2b2119').box(5.62, 0, -1.63, 1.50, .86, .50); room.stuff('slip', '#8f8c82'); room.map = () => [2, 0]; room.pipe([[4.86, .955, -1.73], [5.20, .955, -1.77]], .045, 16, true); room.map = null;
      room.at([5.88, 1.03, -1.37], () => { room.stuff('cloth', '#cfd3cd'); room.map = () => [9, 9]; for (const flip of [false, true]) room.sheet((u, v) => { const g = u * 2 * PI, r = .034 + .165 * v ** 1.3 * (1 + .12 * sin(g * 5) * v); return [-.34 + .54 * v + .03 * sin(g * 3) * v, cos(g) * r * .8 + .03, sin(g) * r]; }, 20, 5, {wrap: true, flip}); room.map = null; for (let i = 0; i < 13; i++) { const g = i * 2.4, r = .040 * sqrt(i), c = cos(-.95), k = sin(-.95), o = [.19 + R.in(-.01, .03), .04 + cos(g) * r, sin(g) * r], d = [1, .25 + cos(g) * r * 6, sin(g) * r * 6], turn = ([p, q, w]) => [p * c + w * k, q, -p * k + w * c]; mum(room, MUMS[i % 4], add([5.88, 1.03, -1.37], turn(o)), .058 * R.in(.9, 1.1), turn(d), shadeOf(R, '#d3d8d4'), R() * 6); } }, -.95);
      // One flower alone.
      const glass = new Room(); lily(room, glass, 5.42, .91, -1.45);
      room.cast = [room.cast, room.i.length];
      for (const [i, x] of [[0, 1.35], [1, 2.62], [2, 3.90]]) strip(room, i, x, high - .075, front - .16, 1.16); room.stuff('dark', '#101314'); room.at([5.34, 2.93, -.30], () => room.lathe([[.045, 0], [.045, .12], [0, .12]], 10)); strip(room, 3, 5.34, 2.925, -.30, .05);
      // The glass of the cold room is wet on its warm side, most of all along the frame.
      mist.stuff('frost'); for (let k = 0; k < 3; k++) { const l = a + (b - a) * k / 3 + .02, r = a + (b - a) * (k + 1) / 3 - .02; mist.quad([l, low, front + .004], [r, low, front + .004], [r, high - .05, front + .004], [l, high - .05, front + .004]); }
      mist.join(glass);
    },
    // The bakery is not open yet. At the front stands an empty glass counter in the dark. At the back the oven is on, and somebody has been up since three.
    komugi(room, mist) {
      const R = dice(53); bare(room, {floor: ['floor', '#40362c'], wall: '#8c6040', ceiling: '#231811'}); lamp(room, 0, 1.86, -2.46); lamp(room, 2, 5.25, -2.10);
      room.cast = room.i.length;
      person(room, {place: {x: 1.72, z: -3.08, turn: PI + .06}, stands: .98, lean: .30, hunch: .03, twist: .06, who: 1, stir: true, head: {pitch: .42, yaw: -.10, cloth: true, colour: '#dcd8cc', slope: .006, nape: .036, wide: [.092, .122, .108]}, left: [-.17, 1.0, -.50], right: [.17, 1.0, -.48], skin: '#b98463', coat: {colour: '#b9b4a6', sleeve: 1.05, collars: [['#8a3b22', .53, .064, .015, .5, .3]], outL: 1.2, outR: 1.2}});
      // The bench, dough on it, and the first loaves.
      room.stuff('slab', '#a88052').box(1.86, .85, -2.50, 2.05, .06, .66); room.stuff('wood', '#4a3422'); for (const x of [.95, 2.77]) for (const z of [-2.24, -2.76]) room.box(x, 0, z, .07, .85, .07); room.box(1.86, .24, -2.50, 1.9, .03, .56);
      room.stuff('china', '#d9d0ba'); for (const [x, z, r] of [[1.68, -2.56, .13], [1.12, -2.52, .075], [1.30, -2.40, .072], [1.10, -2.34, .070]]) room.at([x, .90, z], () => room.lathe(round([[0, r * .85], [r * .75, r * .72], [r, r * .28], [r * .86, 0]], 1).reverse(), 14)); for (const [x, z, t] of [[2.30, -2.42, .3], [2.56, -2.36, .2], [2.46, -2.62, .4]]) loaf(room, R, x, .91, z, .30, .13, .10, t);
      for (const [x, z] of [[2.16, -2.55], [1.70, -2.62]]) { room.stuff('metal', '#9a9c9c').box(x, .235 + .03, z, .42, .16, .32); }
      // The oven: three decks one above the other, and its hood.
      room.stuff('metal', '#6b6a68').box(3.45, .20, -3.62, 1.92, 1.56, .72).box(3.45, 1.76, -3.66, 1.70, .12, .62).box(3.45, 1.88, -3.72, .34, HIGH - 1.88, .30); room.stuff('dark', '#0d0b0a').box(3.45, 0, -3.62, 1.8, .20, .60); room.stuff('dark', '#15110e'); for (let k = 0; k < 3; k++) room.box(3.45, .46 + k * .40, -3.245, 1.60, .27, .03);
      room.stuff('metal', '#b9b6b0'); for (let k = 0; k < 3; k++) room.pipe([[2.80, .435 + k * .40, -3.19], [4.10, .435 + k * .40, -3.19]], .012, 6);
      // A rack on wheels, full of trays.
      const X = 5.25, Z = -2.62; room.stuff('metal', '#8f9090'); for (const x of [-.36, .36]) for (const z of [-.26, .26]) room.box(X + x, .10, Z + z, .028, 1.68, .028); for (let k = 0; k < 7; k++) { const y = .28 + k * .235; room.stuff('metal', '#7b7a78').box(X, y, Z, .72, .014, .52); if (k !== 5) for (const z of [.13, -.12]) for (let j = 0, n = k % 2 ? 3 : 4; j < n; j++) loaf(room, R, X + (j - (n - 1) / 2) * .69 / n + R.in(-.008, .008), y + .014, Z + z, .64 / n, .20, k % 2 ? .115 : .095, R.in(-.1, .1)); }
      // The counter at the front: dark wood below, and a glass box with nothing in it but one board.
      const [l, r, f, d] = [.45, 4.05, -.95, -1.50]; room.stuff('wood', '#3a2516').box((l + r) / 2, 0, (f + d) / 2, r - l, .56, f - d); room.stuff('metal', '#a08a62'); for (const x of [l + .01, (l + r) / 2, r - .01]) for (const z of [f - .01, d + .01]) room.box(x, .56, z, .020, .60, .020); for (const y of [.56, 1.15]) for (const z of [f - .01, d + .01]) room.box((l + r) / 2, y, z, r - l, .020, .020); for (const x of [l + .01, r - .01]) room.box(x, 1.15, (f + d) / 2, .020, .020, f - d); room.stuff('slab', '#6e4c2c').box((l + r) / 2, .84, d + .16, r - l - .06, .014, .26);
      room.cast = [room.cast, room.i.length];
      // What glows in the oven, with the loaves dark before it. In the shader, because nobody can see more than their backs.
      room.stuff('ember'); for (let k = 0; k < 3; k++) { room.weight = k * .3 + .1; const y = .50 + k * .40; room.quad([2.72, y, -3.225], [4.18, y, -3.225], [4.18, y + .19, -3.225], [2.72, y + .19, -3.225]); } room.weight = 0;
      mist.stuff('pane'); mist.quad([l, 1.165, f], [r, 1.165, f], [r, 1.165, d], [l, 1.165, d]); mist.quad([l, .57, f + .001], [r, .57, f + .001], [r, 1.15, f + .001], [l, 1.15, f + .001]);
    },
  };

  // ================ Light.
  const VERTEX = `${Tokyo.HEAD}in vec3 position;in vec4 normal,aTone;in vec2 uv,aWho;out vec3 vW,vRest,vN;out float vAo;out vec2 vUv;out float vWeight;flat out vec3 vTint;flat out int vMat;uniform vec3 uRoom;
void main(){
  vec3 p=position;float w=aWho.x;
  // Nobody sits quite still: a slow breath, and the head goes a little farther than the hips.
  if(w>.5){float up=clamp((p.y-.8)/.7,0.,1.);up*=sqrt(up);p.x+=.011*up*sin(uT*(.31+.07*w)+w*2.4);p.z+=.008*up*sin(uT*(.23+.05*w)+w*4.1);p.y+=.0022*up*sin(uT*1.35+w);
    float a=uT*2.1;p+=aWho.y*vec3(.052*sin(a),.012*sin(a*2.),.034*cos(a))*(.75+.25*sin(uT*.37));}
  vRest=position;vW=p;vN=normal.xyz;vAo=normal.w;vUv=uv;vWeight=aWho.y;vTint=aTone.rgb*aTone.rgb;vMat=int(aTone.w*255.+.5);gl_Position=projectionMatrix*viewMatrix*vec4(p+uRoom,1.);}`;
  // `uOut`: the lamp shines out of the room and not down.
  // What a lamp sees below it, as in a mirror ball: the whole half room in one picture. Straight down is in the middle, and the horizon is the rim.
  const CAST = `${Tokyo.HEAD}in vec3 position;uniform vec3 uFrom;uniform float uOut;void main(){vec3 d=position-uFrom;float r=length(d);d/=r;if(uOut>.5)d=vec3(d.x,-d.z,d.y);gl_Position=vec4(d.xz/(1.+max(-d.y,0.)),r/${RANGE.toFixed(1)}*2.-1.,1.);}`;
  const FRAGMENT = `${Tokyo.HEAD}uniform sampler2DArray uStuff;uniform sampler2D uSigns;uniform sampler2DShadow uCast;uniform vec3 uRoom,uPend[${LAMPS}],uGlowC[${LAMPS}],uThings[${LAMPS}],uShelf,uStreet,uKitchen,uSoftA,uSoftB;uniform vec2 uBeam[${LAMPS}],uBounce;uniform float uLow,uNiche;
in vec3 vW,vRest,vN;in float vAo;in vec2 vUv;in float vWeight;flat in vec3 vTint;flat in int vMat;out vec4 o;
#define IS(k) (vMat==k)
const vec3 OFFICE=vec3(1.,.50,.22);
bool quick=false;// Small petals and leaves cover few pixels each and have many edges, where every sample is worked out. One look at the shadows is enough for them.
float reach(int i,vec3 P){vec3 d=P-uPend[i];float r=length(d);d/=r;if(uBeam[i].x>.5)d=vec3(d.x,-d.z,d.y);vec2 u=d.xz/(1.+max(-d.y,0.))*.496+.5;u=(u+vec2(i%3,i/3))/vec2(3.,2.);float z=r/${RANGE.toFixed(1)}-.006;if(uLow>.5||quick)return texture(uCast,vec3(u,z));
  const vec2 g=vec2(.0016,.0024);return .25*(texture(uCast,vec3(u+g*vec2(.4,1.),z))+texture(uCast,vec3(u+g*vec2(-1.,.4),z))+texture(uCast,vec3(u+g*vec2(-.4,-1.),z))+texture(uCast,vec3(u+g*vec2(1.,-.4),z)));}
// Milk glass throws most of its light down and lets a little through. So there is a pool under every lamp, a soft edge on the wall, and dusk above it.
// A bare tube shines nearly everywhere.
float shade(int i,vec3 l){float to=uBeam[i].x>.5?-l.z:l.y;return mix(.055+.945*smoothstep(-.02,.42,to),.06+.94*smoothstep(-.25,.45,to),uBeam[i].y);}
float thin=0.;vec3 T;// thin: petals and leaves let through what falls on their other side, and that is T
vec3 D,S,K;// what falls on a surface, what a smooth one gives back of it, and what comes from behind it, along the look
void lamps(vec3 P,vec3 rest,vec3 N,vec3 V,float wrap,float gloss){
  D=S=K=T=vec3(0.);float bar=smoothstep(uBounce.x-.07,uBounce.x+.01,P.y);
  for(int i=0;i<${LAMPS};i++){
    if(uBeam[i].x<0.)continue;vec3 l=uPend[i]-P;float r2=dot(l,l),r=sqrt(r2);l/=r;float e=shade(i,l)/(.16+r2);if(e<.012)continue;
    float n=dot(N,l),s=n>-wrap||wrap>0.||thin>0.?reach(i,rest+N*(thin>0.&&n<0.?-.012:.012)):0.;vec3 c=uThings[i]*e*s;
    D+=c*max((n+wrap)/(1.+wrap),0.);vec3 h=normalize(l+V);float a=max(dot(N,h),0.);S+=c*pow(a,gloss)*(gloss*.02+.1)*step(0.,n);K+=c*(.35+.65*max(-dot(V,l),0.));T+=c*max(-n,0.);
    // The lit wood under a lamp is a lamp of its own. It shines into faces and up to the beams.
    vec3 q=vec3(uPend[i].x,uBounce.x,uPend[i].z)-P;float m=dot(q,q);q/=sqrt(m);D+=uThings[i]*uBounce.y*bar*max(dot(N,q)*.8+.2,0.)/(.35+m);}
  // The shelves glow. That is what a head at the counter stands out against.
  vec3 q=clamp(P,uSoftA,uSoftB)-P;float m=dot(q,q);q/=sqrt(m)+.001;D+=uShelf*.20*max(dot(N,q)+.25,0.)/(.8+m)*step(P.z,-.0);T+=uShelf*.20*max(.25-dot(N,q),0.)/(.8+m);
  // The street comes in through the window, cold and weak.
  D+=uStreet*max(N.z*.85+.15,0.)*exp(P.z*.42);}
// What something smooth and flat shows of the large light at the back: a rectangle that grows softer the farther away it is.
vec3 shown(vec3 P,vec3 r,float rough){if(r.z>-.02)return vec3(0.);float t=(uSoftA.z-P.z)/r.z;if(t<=0.)return vec3(0.);vec3 h=P+r*t;float s=.03+rough*t;vec2 e=smoothstep(-s,s,h.xy-uSoftA.xy)*smoothstep(-s,s,uSoftB.xy-h.xy);return uShelf*e.x*e.y;}
vec3 wood(vec2 p,out vec3 b){vec4 s=texture(uStuff,vec3(p/1.3,11.));b=vec3(s.ba*2.-1.,0.);return vTint*(s.r*2.)*(.82+.36*noise(p*vec2(1.7,9.)));}
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-uRoom-vW),P=vW,c=vTint;float ao=clamp(vAo,0.,1.),px=max(length(dFdx(P)),length(dFdy(P)));// At the rim of a tiny petal a sample may lie outside it, and what is worked out between its corners then runs past them.
 vec3 dusk=(uShelf*.050+uStreet*.05)*(.7+.3*N.y);
  if(IS(${kind('steam')})){// Steam: thick where it leaves the pot, torn as it climbs, and only visible in the light of a lamp.
    float t=uT*.34+vWeight*9.;vec2 q=vUv;float h=q.y,bend=(noise(vec2(h*1.6-t*.7,vWeight*31.))-.5)*1.1*h;q.x=(q.x+bend)/(.42+.55*h);vec2 f=vec2(q.x*1.9+vWeight*17.,h*3.1-t*1.7);float n=noise(f+1.3*noise(f*.9+vec2(0.,-t*.6)))*.62+noise(f*2.3+vec2(3.,-t*.9))*.38;
    float a=smoothstep(.30,.86,n)*smoothstep(1.,.15,abs(q.x))*smoothstep(0.,.10,h)*pow(max(1.-h,0.),1.15);vec3 l=vec3(0.);for(int i=0;i<${LAMPS};i++){vec3 d=uPend[i]-P;float r2=dot(d,d);if(uBeam[i].x>=0.)l+=uThings[i]*shade(i,d/sqrt(r2))/(.22+r2);}
    vec3 m=l*.55+dusk*4.;o=vec4(m/(1.+m),a*.55);return;}
  if(IS(${kind('bulb')})){c=uGlowC[int(vUv.x+.5)]*8.;o=vec4(c/(1.+c),1.);return;}
  if(IS(${kind('opal')})){// Light goes through milk glass everywhere, and most where the bulb is near.
    float up=vUv.y,f=abs(dot(N,V));c=uGlowC[int(vUv.x+.5)]*(.75+2.3*exp(-up*2.1))*(.62+.38*f);o=vec4(c/(1.+c),1.);return;}
  if(IS(${kind('ember')})){// The glass of an oven door. It is brightest low down, where the stone is, and the loaves stand before it.
    vec2 q=vec2(vUv.x*7.,vUv.y);float n=floor(q.x),x=fract(q.x)-.5,k=hash(n+vWeight*50.),h=(.52+.16*k)*sqrt(max(1.-pow(x*2.25,2.),0.)),dark=smoothstep(.07+px*3.,-.07-px*3.,q.y-h)*step(.12,k);
    c=uShelf*(1.05-.55*vUv.y)*mix(vec3(1.15,.60,.28),vec3(.20,.085,.04),dark)*smoothstep(0.,.03,min(vUv.x,1.-vUv.x))*(.94+.06*sin(uT*1.7+vWeight*20.)*sin(uT*.63+vWeight*7.));o=vec4(c/(1.+c),1.);return;}
  if(IS(${kind('frost')})){// Water that has settled on cold glass.
    vec2 e=min(vUv,1.-vUv)*vec2(1.28,2.3);float a=.05+.30*exp(-min(e.x*1.2,e.y)*9.)+.20*smoothstep(.35,.0,vUv.y)*noise(P.xy*vec2(5.,2.));c=uShelf*.55;o=vec4(c/(1.+c),a);return;}
  if(IS(${kind('pane')})){vec3 r=reflect(-V,N.y>.5?vec3(0.,1.,0.):vec3(0.,0.,1.));float f=.05+.95*pow(1.-abs(dot(N,V)),5.);c=shown(P,r,.02)*1.6+uStreet*2.;o=vec4(c/(1.+c),clamp(f*1.3,.04,.8));return;}
  if(IS(${kind('glass')})){// Clear glass with water in it, up to vWeight. What stands in it is drawn as it is; here is only what glass adds: a bright or dark rim, the lamps, and what a cylinder of water bends into the look.
    if(vWeight<0.){float q=length((vUv-.5)*vec2(2.,1.6));o=vec4(0.,0.,0.,.62*smoothstep(.95,.22,q));return;}// the dark round its foot
    vec3 d=-V;float out_=sign(dot(N,V)),face=min(abs(dot(N,V)),1.),full=smoothstep(.0015,-.0015,P.y-vWeight),f=.03+.97*pow(1.-face,5.);bool cold=vUv.x>.5;
    if(vUv.y>.5){vec3 m=cold?uShelf*.55:shown(P,reflect(d,N),.06)+uShelf*(P.y>vWeight+.02?1.1:.10);c=m*(.25+f);o=vec4(c/(1.+c),cold?.30:.42);return;}
    lamps(P,vRest,N*out_,V,0.,140.);vec3 behind=cold?uShelf*.42*(.35+.65*face):uShelf*mix(.03,.085,full),l=vec3(0.);float a=.05;
    if(full>0.&&out_>0.&&!cold){vec3 h=normalize(vec3(d.x,0.,d.z)),n=normalize(vec3(N.x,0.,N.z)),t=refract(h,n,.75);vec3 n2=n-2.*dot(n,t)*t,e=refract(t,-n2,1.333);if(dot(e,e)<.1)e=reflect(t,-n2);behind+=shown(P,normalize(vec3(e.x,d.y,e.z)),.10)*.8*full;}
    float rim=smoothstep(.52,.10,face),line=pow(max(dot(N,normalize(vec3(-.62,.05,.78))),0.),160.)*.5+pow(max(dot(N,normalize(vec3(-.93,.05,.36))),0.),60.)*.35;
    a+=full*.17+rim*(cold?.35:.30)+clamp(behind.g*.55,0.,.55)*(cold?.2:1.)*full;l=S*1.6+uShelf*line*.55+(cold?vec3(0.):OFFICE*uShelf.g*.40*pow(max(dot(N,normalize(vec3(.95,.05,.30))),0.),50.));
    float mark=smoothstep(.0045,.0010,abs(P.y-vWeight));behind+=uShelf*mark*.28;a+=mark*.25;c=behind+l/max(a,.12);o=vec4(c/(1.+c),clamp(a+l.g*.7,0.,.92)*(out_>0.?1.:.45));return;}
  float gloss=20.,shine=0.,wrap=0.;vec3 b;
  if(IS(${kind('wall')})){// Old plaster, darker where smoke has settled under the ceiling and where people have leaned.
    vec2 p=abs(N.z)>.5?P.xy:P.zy;vec4 s=texture(uStuff,vec3(p/2.3,1.));float old=noise(p*vec2(.9,.6)+4.)*.6+noise(p*vec2(3.1,1.2))*.4;c*=(s.r*2.)*(.72+.42*old);c*=mix(1.,.62,smoothstep(2.3,3.05,P.y));N=normalize(N+vec3(s.ba*2.-1.,0.)*.12);}
  else if(IS(${kind('wood')})){c=wood(abs(N.y)>.5?P.xz:abs(N.z)>.5?P.yx:P.yz,b);N=normalize(N+b*.10);gloss=26.;shine=.22;}
  else if(IS(${kind('slab')})){c=wood(abs(N.y)>.5?P.zx:P.yx*vec2(1.,.6),b);N=normalize(N+b*.03);gloss=70.;shine=.55;}
  else if(IS(${kind('floor')})){vec2 p=P.xz/.30,f=abs(fract(p)-.5);float line=smoothstep(.485,.47,max(f.x,f.y));c*=mix(.55,1.,line)*(.75+.5*noise(floor(p)*3.7))*(.8+.4*noise(P.xz*5.));gloss=44.;shine=.5*smoothstep(-2.,-.2,P.z);}
  else if(IS(${kind('cloth')})){
    // Folds that are finer than the mesh: across where cloth is pressed, and along where it hangs.
    float fine=smoothstep(.012,.003,px);vec2 q=vUv.x>5.?vRest.xy+vRest.zz:vUv;vec2 e=vec2(.008,0.);
    #define FOLD(v) (noise((v)*vec2(15.,5.)+vRest.z*4.)*.60+noise((v)*vec2(19.,33.)+9.)*.22)
    float f0=FOLD(q);vec2 g=vec2(FOLD(q+e.xy)-f0,FOLD(q+e.yx)-f0)/e.x;vec3 T=normalize(cross(vec3(0.,1.,0.),N)+1e-4);N=normalize(N-(T*g.x+cross(N,T)*g.y)*.010*fine);
    c*=.86+.28*noise(q*vec2(60.,60.));if(vUv.x<5.&&vN.z>.2)c*=1.-.45*smoothstep(.004+px*.6,.002,abs(vUv.x+.004*sin(vUv.y*9.)))*step(vUv.y,.47);wrap=.12;gloss=9.;}
  else if(IS(${kind('skin')})){wrap=.32;gloss=18.;shine=.16;c*=mix(vec3(1.),vec3(1.12,.92,.86),noise(vRest.xy*31.));}
  else if(IS(${kind('hair')})){float k=noise(vec2(vUv.x*26.,vUv.y*7.))*.6+noise(vec2(vUv.x*61.,vUv.y*11.))*.4;c*=.35+1.3*k;wrap=.1;gloss=26.;shine=.30*k*k*2.;}
  else if(IS(${kind('slip')})){if(vWeight>.5){vec3 s=texture(uSigns,vUv).rgb;float ink=smoothstep(.50,.85,s.g);c=mix(c,vec3(.030,.022,.018),ink);c*=.88+.2*noise(P.xy*vec2(9.,5.));wrap=.25;}
    else{c*=1.-.45*step(.35,noise(vec2(P.x*150.,P.y*95.)))*smoothstep(.006,.002,px)*step(.3,c.r);}}
  else if(IS(${kind('china')})){gloss=90.;shine=.8;}
  else if(IS(${kind('wet')})){vec4 s=texture(uStuff,vec3(P.xz/2.1,7.));c*=(s.r*2.)*(.7+.5*noise(P.xz*1.7));gloss=60.;shine=.6;}
  else if(IS(${kind('petal')})){// One petal of a chrysanthemum: green at its root, with a few lines along it. How dark it is between two of them is in the mesh.
    if(dot(N,V)<0.)N=-N;quick=true;c*=mix(vec3(.62,.74,.42),vec3(1.),smoothstep(.0,.62,vUv.y));c*=1.-.10*smoothstep(.004,.001,px)*(.5+.5*cos(vUv.x*25.));thin=.30;wrap=.10;}
  else if(IS(${kind('leaf')})){if(dot(N,V)<0.)N=-N;quick=true;float x=abs(vUv.x-.5);c*=.75+.5*vUv.y;c*=1.+.55*smoothstep(.07,.0,x)-.12*smoothstep(.003,.001,px)*(.5+.5*cos(x*90.));thin=.35;wrap=.15;gloss=26.;shine=.30;}
  else if(IS(${kind('lily')})){// A petal of the lily. vN looks into the trumpet. A furrow runs along its middle, which is a rib on the outside, with fine veins beside it; both only bend the light.
    float in_=sign(dot(N,V));N*=in_;float x=vUv.x*2.-1.,v=vUv.y;vec3 p1=dFdx(P),p2=dFdy(P),a=cross(p2,N),b=cross(N,p1),t=normalize(a*dFdx(vUv.x)+b*dFdy(vUv.x)+1e-6);
    if(vWeight>.5){float g=abs(cos(vUv.x*9.4248));c*=mix(vec3(.46,.58,.30),vec3(1.),smoothstep(.0,.55,1.-g)*smoothstep(.0,.35,v)*smoothstep(1.05,.8,v));thin=.25;wrap=.12;gloss=24.;shine=.12;}
    else{float f=x/.11,rib=-2.*f*exp(-f*f)*(1.-.55*v),vein=sin(x*31.+v*2.)*(1.-abs(x))*smoothstep(.0028,.0010,px)*.10;N=normalize(N+t*in_*(rib*.75+vein*1.7));
      c*=mix(vec3(.56,.74,.24),vec3(1.),smoothstep(.02,.50,v+.10*abs(x)));c*=mix(vec3(1.),vec3(.80,.90,.62),exp(-f*f*.7)*(in_>0.?.75:.55)*(1.-.75*v));
      ao*=in_>0.?mix(.20,1.,smoothstep(.10,.74,v)):mix(.80,1.,smoothstep(.7,.3,v));thin=.42+.25*smoothstep(.6,1.,abs(x));wrap=.02;gloss=18.;shine=.10;}}
  else if(IS(${kind('bread')})){// A crust: dark on the back, pale at the foot, and paler where the knife has been.
    float cut=smoothstep(.10,.03,abs(fract(vUv.x*2.2+.5)-.5))*smoothstep(.25,.6,vUv.y)*smoothstep(.012,.005,px);c=mix(c*1.55,c*.62,smoothstep(.15,.95,vUv.y))*(.82+.36*noise(P.xy*60.+P.z*31.));c=mix(c,vec3(.62,.42,.20),cut*.7);gloss=16.;shine=.16;wrap=.15;if(vWeight>.5)c=vTint*(.75+.5*noise(P.xy*900.));}
  else if(IS(${kind('metal')})){gloss=34.;shine=2.6;N=normalize(N+(noise(P.xy*vec2(40.,190.))-.5)*vec3(.0,.09,.0));c*=.42;}
  lamps(P,vRest,N,V,wrap,gloss);
  if(IS(${kind('kitchen')})){vec2 f=abs(fract(P.xy/.2)-.5);c*=mix(.72,1.,smoothstep(.49,.47,max(f.x,f.y)))*uKitchen*(.5+.6*smoothstep(.4,2.6,P.y));o=vec4(c/(1.+c),1.);return;}
  float edge=1.-clamp(dot(N,V),0.,1.);
  // The shelves have a line of light under every board. It runs down the wall behind the bottles.
  float niche=uNiche*step(P.z,${(BACK + .36).toFixed(2)})*step(.09,P.x)*step(P.x,4.73)*step(.93,P.y)*step(P.y,2.14),near=P.y<1.22?1.22-P.y:P.y<1.68?1.68-P.y:2.14-P.y;vec3 wash=uShelf*niche*(.10+.90*exp(-near*5.2));
  if(IS(${kind('bottle')})){
    // Glass with something in it. The look goes through it and finds the lit wall behind, coloured by as much liquid as lies in its way, and turned round by the lens that a full bottle is.
    float fill=smoothstep(.012,-.012,vUv.y-vWeight),face=clamp(dot(N,V),0.,1.),thick=face*mix(.25,1.,fill);vec3 tint=pow(max(c,vec3(.012)),vec3(.30+1.15*thick)),behind=uShelf*niche*(.16+.95*exp(-near*4.2))+D*.10;
    float lens=mix(1.,.45+.9*smoothstep(-.75,.55,N.x*.8+N.z*.2),fill);c=behind*tint*lens*smoothstep(.02,.34,face)*1.15+D*vTint*.10;if(vUv.y>.93)c=vTint*.4*(D+wash)+.02*D;
    float line=pow(max(dot(N,normalize(vec3(-.42,.12,.90))),0.),90.)*.8+.45*pow(max(dot(N,normalize(vec3(.52,.10,.84))),0.),110.);c+=S*.9+(K*.10+uShelf*.10)*line+uShelf*niche*.10*pow(edge,4.);o=vec4(c/(1.+c),1.);return;}
  if(IS(${kind('beer')})){float fill=smoothstep(.02,-.02,vUv.y-vWeight),face=clamp(dot(N,V),0.,1.);vec3 tint=mix(vec3(.62),pow(max(c,vec3(.02)),vec3(.28+.55*face)),fill);c=(K*.42+D*.30+dusk)*tint*mix(.62,1.,fill)+S*1.4+K*.22*pow(edge,3.);o=vec4(c/(1.+c),1.);return;}
  vec3 r=c*(D*ao+wash+dusk*ao)+S*shine*mix(vec3(.05),vec3(1.),step(1.5,shine))*(IS(${kind('metal')})?vTint*.5:vec3(1.));
  // Against the light the fuzz of wool and the ends of hair burn, and nothing else of them does.
  if(IS(${kind('cloth')})||IS(${kind('hair')}))r+=K*pow(edge,2.)*(IS(${kind('hair')})?.17:.24)*(.35+.65*sqrt(vTint))*ao;
  if(IS(${kind('petal')}))r+=c*uShelf*.30*mix(ao,1.,.25)*step(P.z,uSoftA.z);// the pale walls of the cold room fill every shadow in it
  if(thin>0.)r+=c*T*thin*mix(vec3(1.),vec3(.88,1.,.66),.8)*mix(ao,1.,.4);
  if(IS(${kind('lily')})){// The cold case stands close to its left and shines through it. From the right, through the door of the back office that no camera sees, comes a little of a warm bulb, just enough for one edge.
    vec3 q=normalize(vec3(-.80,.05,-.30));r+=c*uShelf*(max(dot(N,q),0.)*.34+max(-dot(N,q),0.)*.12);r+=mix(c,vec3(1.),.3)*OFFICE*uShelf.g*pow(edge,2.2)*smoothstep(-.05,.65,dot(N,normalize(vec3(.86,.10,-.20))))*1.5*ao;}
  if(IS(${kind('wet')})){// Water on the tiles shows the lit glass standing on its head, broken where the floor is not even.
    float w=noise(P.xz*vec2(1.3,2.6)+3.);vec3 m=reflect(-V,normalize(vec3((noise(P.xz*vec2(7.,3.))-.5)*.10,1.,(noise(P.xz*vec2(5.,9.)+7.)-.5)*.06)));r+=shown(P,m,.05)*(.03+.97*pow(1.-clamp(V.y,0.,1.),5.))*(.35+.75*w)*1.7;}
  if(IS(${kind('slab')})){// Polished wood keeps a soft picture of the shelves and the lamps.
    float f=.04+.6*pow(edge,5.);r+=(uShelf*.16+K*.10)*f*step(.5,vN.y);}
  // The air of the room: warm, and thickest under the lamps.
  vec3 d=-V;float far=length(cameraPosition-uRoom-P),in_=(cameraPosition.z-uRoom.z)/max(-d.z,.05);vec3 a=vec3(0.),e0=cameraPosition-uRoom;for(int i=0;i<${LAMPS};i++){if(uBeam[i].x<0.)continue;vec3 l=uPend[i]-e0;float t=dot(l,d);vec3 q=l-d*t;float h=length(q)+.10;a+=uGlowC[i]*(atan((far-t)/h)-atan((in_-t)/h))/h*(.25+.75*smoothstep(-.10,.45,q.y/h))*exp(-h*.8);}
  r=r*exp(-.035*max(far-in_,0.))+a*.015+uShelf*.0016*max(far-in_,0.);
  r=max(r,0.);o=vec4(r/(1.+r),1.);}`;

  // `list`: {name, at: the lower left corner of the wall, first: the number of its first window, bays, own: the colour of its lamps}
  function make(city, list) {
    const {keep, renderer, U} = city, scene = new THREE.Scene(), cast = new THREE.Scene(), eye = new THREE.Camera(); scene.matrixWorldAutoUpdate = cast.matrixWorldAutoUpdate = false;
    const v3s = n => ({value: Array.from({length: n}, () => new THREE.Vector3())}), clock = performance.now();
    const shadow = keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader: CAST, fragmentShader: 'precision highp float;out vec4 o;void main(){o=vec4(1.);}', uniforms: {uFrom: {value: new THREE.Vector3()}, uOut: {value: 0}}, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2}));
    const rooms = list.filter(o => PLACES[o.name]).map(({name, at, first, bays, own}) => {
      const {lamps, bounce, soft, niche = 0} = LIGHTS[name], solid = new Room(COARSE[name]), mist = new Room(); PLACES[name](solid, mist);
      const map = keep(new THREE.DepthTexture(TILE * 3, TILE * 2, THREE.UnsignedIntType)); map.compareFunction = THREE.LessEqualCompare; map.minFilter = map.magFilter = THREE.LinearFilter; const target = keep(new THREE.WebGLRenderTarget(TILE * 3, TILE * 2, {depthTexture: map, format: THREE.RedFormat}));
      const mine = {uT: U.uT, uStuff: U.uStuff, uSigns: U.uSigns, uCast: {value: map}, uRoom: {value: new THREE.Vector3(...at)}, uPend: v3s(LAMPS), uGlowC: v3s(LAMPS), uThings: v3s(LAMPS), uShelf: {value: new THREE.Vector3()}, uStreet: {value: new THREE.Vector3()}, uKitchen: {value: new THREE.Vector3()}, uLow: {value: 0},
        uSoftA: {value: new THREE.Vector3(...soft[0])}, uSoftB: {value: new THREE.Vector3(...soft[1])}, uBounce: {value: new THREE.Vector2(...bounce)}, uNiche: {value: niche}, uBeam: {value: Array.from({length: LAMPS}, () => new THREE.Vector2(-1, 0))}};
      lamps.forEach(([x, y, z, , out, wide], i) => { mine.uPend.value[i].set(x, y, z); mine.uBeam.value[i].set(out, wide); });
      const look = more => keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: mine, side: THREE.DoubleSide, ...more})), meshes = [[solid, look({}), 0], [mist, look({transparent: true, depthWrite: false}), 1]].map(([model, material, order]) => {
        const n = model.p.length / 3, g = keep(new THREE.BufferGeometry()), tone = new Uint8Array(n * 4), nor = new Int8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { tone[i * 4 + k] = model.e[i * 3 + k]; nor[i * 4 + k] = Math.round(model.n[i * 4 + k] * 127); } tone[i * 4 + 3] = model.m[i]; nor[i * 4 + 3] = Math.round(model.n[i * 4 + 3] * 127); }
        for (const [k, a, size, flat] of [['position', new Float32Array(model.p), 3], ['normal', nor, 4, true], ['aTone', tone, 4, true], ['uv', new Float32Array(model.u), 2], ['aWho', new Float32Array(model.who), 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, size, !!flat)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(model.i), 1));
        const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; scene.add(mesh); city.memory.rooms = (city.memory.rooms ?? 0) + n * 40 + model.i.length * 4; return mesh;
      });
      // The shadows are drawn once. Whoever moves a little takes his shadow from the place where he sits at rest, so nothing crawls over a sleeve.
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', meshes[0].geometry.attributes.position); g.setIndex(meshes[0].geometry.index); g.setDrawRange(solid.cast[0], solid.cast[1] - solid.cast[0]); const thing = new THREE.Mesh(g, shadow); thing.frustumCulled = false; thing.matrixAutoUpdate = false; cast.add(thing);
      renderer.setRenderTarget(target); renderer.clear(true, true, false); mine.uPend.value.slice(0, lamps.length).forEach((p, i) => { shadow.uniforms.uFrom.value.copy(p); shadow.uniforms.uOut.value = lamps[i][4]; shadow.uniformsNeedUpdate = true; target.viewport.set(i % 3 * TILE, Math.floor(i / 3) * TILE, TILE, TILE); renderer.setRenderTarget(target); renderer.render(cast, eye); }); cast.remove(thing); renderer.setRenderTarget(null);
      return {name, at, first, bays, own, mine, lights: LIGHTS[name], meshes, lit: false, corners: [0, 1, 2, 3].map(i => new THREE.Vector3(at[0] + (i & 1) * WIDE, i & 2 ? 4.9 : 0, at[2]))};
    });
    city.memory.rooms += rooms.length * TILE * TILE * 6 * 5;
    const X = new THREE.Vector4(), own = {}, street = new THREE.Vector3();
    // How bright each lamp is, and in which colour. The eye of a camera gets used to a warm lamp, so what it lights keeps more of its own colour than the lamp itself shows.
    function light() {
      const strength = U.uGlow.value.y; let lit = 0;
      // The street has the colour of its lanterns.
      street.set(0, 0, 0); U.uAir.value.forEach((a, i) => { if (a.w > 0) { street.add(U.uAirC.value[i]); lit += max(...U.uAirC.value[i].toArray()); } }); if (lit > 0) street.multiplyScalar(1 / lit); const w = U.uWindow.value.w; U.uWindow.value.set(street.x, street.y, street.z, w); street.multiplyScalar(.02).addScaledVector(U.uFill.value, 1.6);
      for (const r of rooms) {
        const {uGlowC, uThings, uShelf, uStreet, uKitchen} = r.mine, {lamps, soft, hue, adapt = 1.05} = r.lights, sum = [0, 0, 0]; r.lit = false;
        lamps.forEach(([, , , power], i) => { const c = uGlowC.value[i], id = r.first + min(r.bays - 1, Math.floor(r.mine.uPend.value[i].x / WIDE * r.bays)), level = city.lamps[id] / 255, tone = city.tone(id), most = max(...r.own), k = strength * level * power, plain = (tone ?? r.own).map(v => tone ? v * most : v), top = max(...plain, 1e-4), own = hue ? plain.map((v, j) => v + (hue[0][j] * top - v) * hue[1]) : plain; if (level > .004) r.lit = true; c.set(...own).multiplyScalar(k * .62); const seen = own.map(v => (v / top) ** adapt * top * k); uThings.value[i].set(...seen).multiplyScalar(3.6); seen.forEach((v, j) => { sum[j] += v / lamps.length; }); });
        uShelf.value.set(...sum).multiplyScalar(soft[2]); const grey = max(...sum); uKitchen.value.set(grey * .62, grey * .56, grey * .40); uStreet.value.copy(street);
      }
    }
    // Draws the rooms that a camera sees into a picture as large as the one they will stand in. `low`: for the mirror in the street, where nobody finds a soft edge.
    function draw(camera, to, w, h, samples, low = false) {
      const frame = [1, 1, -1, -1]; let any = false, widest = 0;
      for (const r of rooms) {
        const box = [1, 1, -1, -1]; let front = 0; for (const c of r.corners) { X.set(c.x, c.y, c.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); if (X.w <= .05) continue; front++; const x = X.x / X.w, y = X.y / X.w; box[0] = min(box[0], x); box[1] = min(box[1], y); box[2] = max(box[2], x); box[3] = max(box[3], y); }
        const seen = r.lit && front === 4 && box[2] > -1 && box[3] > -1 && box[0] < 1 && box[1] < 1; for (const m of r.meshes) m.visible = seen; r.mine.uLow.value = low ? 1 : 0; if (!seen) continue; any = true; widest = max(widest, box[2] - box[0]); frame[0] = min(frame[0], box[0]); frame[1] = min(frame[1], box[1]); frame[2] = max(frame[2], box[2]); frame[3] = max(frame[3], box[3]);
      }
      to.value.w = any ? 1 : 0; if (!any) return;
      // The street blurs what it mirrors. A room narrower than a fifth of the picture keeps everything it shows there with a quarter of the pixels.
      const small = low && widest < .44; if (small) { w >>= 1; h >>= 1; samples = 0; } const slot = small ? 'small' : low ? 'low' : 'full';
      let t = own[slot]; if (!t || t.width !== w || t.height !== h) { t?.dispose(); t = own[slot] = new THREE.WebGLRenderTarget(w, h, {type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); city.memory[`rooms ${slot}`] = w * h * (4 + 8 * samples); }
      const a = [0, 1].map(k => Math.max(0, Math.floor((frame[k] * .5 + .5) * [w, h][k]) - 24)), b = [0, 1].map(k => Math.min([w, h][k], Math.ceil((frame[k + 2] * .5 + .5) * [w, h][k]) + 24)); t.scissorTest = true; t.scissor.set(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      renderer.setRenderTarget(t); renderer.setClearColor(0, 1); renderer.clear(true, true, false); renderer.render(scene, camera); renderer.setClearColor(0, 0); U.uInside.value = t.texture;
    }
    return {light, draw, took: performance.now() - clock, rooms, free() { for (const t of Object.values(own)) t.dispose(); }};
  }
  return {make, names: Object.keys(PLACES)};
})();
