/* SPDX-License-Identifier: AGPL-3.0-only */
// The lie of the land: a valley floor at y = 1 with a brook at y = 0, a knoll at the near end from which the picture is taken, meadows that climb in steps to both sides, and the ridges
// behind. Everything that stands somewhere asks this file how high the ground is there. Metres. The picture looks towards -z.
globalThis.Land = (() => {
  const {lattice, clamp, mix, ease, V} = Tree, BOX = {x: -96, z: -236, w: 192, d: 256}, NX = 480, NZ = 640, CELL = .4, a = lattice(51), b = lattice(52), c = lattice(53), rough = (n, x, z, s) => n(x / s + 90, z / s + 90) - .5;
  // The brook, from the knoll upwards into the depth: [x, z, half its width].
  const BROOK = [[-19, 26, 2.6], [-14.5, 6, 2.6], [-11.4, -10, 2.7], [-8.6, -22, 2.9], [-5.4, -33, 3.0], [-.6, -43, 3.3], [2.6, -54, 3.9], [.2, -66, 3.8], [-8.5, -78, 3.6], [-17, -92, 3.9], [-18, -110, 4.0], [-9, -130, 4.2], [4, -154, 4.4], [9, -184, 4.4], [2, -216, 4.4], [-8, -250, 4.4]];

  function survey() {
    const line = Tree.curve(BROOK.map(([x, z, r]) => [x, 0, z, r]), 1), many = NX * NZ, edge = new Float32Array(many).fill(40), inner = new Float32Array(many), along = new Float32Array(many), high = new Float32Array(many), wild = new Uint8Array(many * 4), rise = new Float32Array(many), way = new Float32Array(many * 2), at = (i, j) => [BOX.x + (i + .5) * CELL, BOX.z + (j + .5) * CELL];
    // How far every place is from the water, below zero in it, and whether it lies on the inside of a bend, where gravel stays.
    line.forEach((o, k) => { const [x, , z] = o.p, R = 24, l = line[Math.max(0, k - 5)], n = line[Math.min(line.length - 1, k + 5)], turn = V.cross(l.t, n.t)[1]; for (let j = Math.max(0, Math.floor((z - R - BOX.z) / CELL)); j < Math.min(NZ, (z + R - BOX.z) / CELL); j++) for (let i = Math.max(0, Math.floor((x - R - BOX.x) / CELL)); i < Math.min(NX, (x + R - BOX.x) / CELL); i++) { const [px, pz] = at(i, j), d = Math.hypot(px - x, pz - z) - o.r, q = j * NX + i; if (d < edge[q]) { edge[q] = d; along[q] = o.s; way[q * 2] = o.t[0]; way[q * 2 + 1] = o.t[2]; const side = o.t[0] * (pz - z) - o.t[2] * (px - x); inner[q] = clamp(-side * turn * 2.4 / o.r); } } });
    const step = h => { const t = h / 1.9, i = Math.floor(t), f = t - i; return (i + ease((f - .50) / .42)) * 1.9; };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const [x, z] = at(i, j), q = j * NX + i, d = -z, e = edge[q] + rough(a, x, z, 2.6) * 1.1 + rough(b, x, z, .9) * .35, slow = rough(a, x, z, 26), mid = rough(b, x, z, 9), fine = rough(c, x, z, 2.2);
      // The knoll, the floor that rises a little with the depth, and the slopes of both sides.
      let h = 1.05 + .008 * Math.max(0, d - 60) + slow * .9 + mid * .35; h += 4.25 * ease((z + 39 - .22 * x + slow * 10) / 41);
      const left = Math.max(0, -x - 27 - .06 * d + slow * 16), right = Math.max(0, x - 21 - .10 * Math.max(0, d - 60) + slow * 14), climb = .085 * left + .0022 * left * left + .095 * right + .0028 * right * right; const up = mix(climb, step(climb + rough(a, x, z, 40) * 1.6), .72 * ease((d - 30) / 40)); h += up; rise[q] = up;
      // A bank falls to the water, steep on the outside of a bend and flat with gravel on the inside.
      const flat = inner[q] * (.6 + .8 * a(x / 7 + 5, z / 7 + 5)), bank = e < 0 ? Math.max(-1.1, e * mix(.42, .16, flat) - .06) : .02 + mix(.62, .10, clamp(flat)) * e + .035 * e * e, k = .5, m = Math.max(k - Math.abs(h - bank), 0) / k; h = Math.min(h, bank) - m * m * k * .25; h += fine * .10 * ease((e - .3) / 2);
      high[q] = h; edge[q] = e;
    }
    // What grows where: how tall, how many seed heads, how red they are, and where the rain has pressed the grass down. On the steep part of a step nobody mows, so it stands tall and dark there.
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const [x, z] = at(i, j), q = j * NX + i, slope = Math.hypot(high[q + (i < NX - 1 ? 1 : 0)] - high[q - (i ? 1 : 0)], (high[q + (j < NZ - 1 ? NX : 0)] - high[q - (j ? NX : 0)])) / (2 * CELL), n = rough(a, x, z, 11) + .5, m = rough(b, x, z, 4.2) + .5, f = rough(c, x, z, 1.7) + .5, steep = ease((slope - .16) / .22) * ease((edge[q] - 1.5) / 3), tall = clamp(.10 + .95 * ease((n * .55 + m * .30 + f * .15 - .34) / .30) * .8 + .55 * steep), head = ease((rough(c, x + 40, z, 13) * .62 + rough(a, x + 9, z + 30, 3.4) * .38 + .5 - .47) / .16) * (1 - .8 * steep), laid = ease((rough(b, x + 70, z, 6.5) * .66 + rough(c, x, z + 50, 2.4) * .34 + .5 - .605) / .07) * (1 - steep) * ease((edge[q] - 1) / 2); wild.set([tall * 255, head * 255, 255 * ease((rough(b, x + 21, z + 63, 16) + .5 - .40) / .25), laid * 255], q * 4); }
    const read = (f, x, z) => { const u = clamp((x - BOX.x) / CELL - .5, 0, NX - 1.001), v = clamp((z - BOX.z) / CELL - .5, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), q = j * NX + i, s = u - i, t = v - j; return mix(mix(f[q], f[q + 1], s), mix(f[q + NX], f[q + NX + 1], s), t); }, height = (x, z) => read(high, x, z);
    const half = THREE.DataUtils.toHalfFloat, data = new Uint16Array(many * 4); for (let q = 0; q < many; q++) { data[q * 4] = half(high[q]); data[q * 4 + 1] = half(edge[q]); data[q * 4 + 2] = half(inner[q]); data[q * 4 + 3] = half(Math.atan2(way[q * 2 + 1], way[q * 2])); }
    const map = new THREE.DataTexture(data, NX, NZ, THREE.RGBAFormat, THREE.HalfFloatType); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
    const growth = new THREE.DataTexture(wild, NX, NZ, THREE.RGBAFormat, THREE.UnsignedByteType); growth.minFilter = growth.magFilter = THREE.LinearFilter; growth.needsUpdate = true;
    return {line, growth, rise, along: q => along[q], edgeAt: q => edge[q], wild: (x, z) => { const i = clamp(Math.floor((x - BOX.x) / CELL), 0, NX - 1), j = clamp(Math.floor((z - BOX.z) / CELL), 0, NZ - 1), q = (j * NX + i) * 4; return [wild[q] / 255, wild[q + 1] / 255, wild[q + 2] / 255, wild[q + 3] / 255]; }, NX, NZ, CELL, height, edge: (x, z) => read(edge, x, z), inner: (x, z) => read(inner, x, z), map, normal: (x, z, s = .5) => V.norm([height(x - s, z) - height(x + s, z), 2 * s, height(x, z - s) - height(x, z + s)])};
  }

  // The ground as a mesh: rows that lie closer the nearer they are to where the picture is taken.
  function mesh(land, {rows = 250, columns = 260, near = 1.2, far = 236} = {}) {
    const p = [], n = [], f = []; for (let j = 0; j <= rows; j++) { const d = near * (far / near) ** (j / rows), wide = Math.min(95.5, 7 + d * .86); for (let i = 0; i <= columns; i++) { const u = i / columns * 2 - 1, x = clamp(wide * (u * .55 + .45 * u ** 3), -95.5, 95.5), z = 8 - d; p.push(x, land.height(x, z), z); n.push(...land.normal(x, z)); if (i < columns && j < rows) { const k = j * (columns + 1) + i; f.push(k, k + 1, k + columns + 1, k + 1, k + columns + 2, k + columns + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(f), 1)); return g;
  }

  // The ridges. `crest` is how high one stands above the horizon in the direction `az` (degrees, right is positive), as a tangent. `far` is where its crest is.
  const bump = (x, at, wide) => Math.exp(-(((x - at) / wide) ** 2)), wave = (n, az, s, seed) => n(az / s + seed, seed) - .5;
  const RIDGES = [
    {far: 7600, foot: .5, crest: az => .082 + .066 * bump(az, -6.5, 6.5) + .046 * bump(az, -17, 7) + .018 * bump(az, 12, 9) - .034 * Math.abs(wave(a, az, 5.2, 3)) - .020 * Math.abs(wave(b, az, 2.3, 5)) + .005 * wave(c, az, .8, 8)},
    {far: 3100, foot: .5, crest: az => .050 + .052 * bump(az, -13, 11) + .024 * bump(az, 26, 12) + .020 * wave(b, az, 7, 11) + .010 * wave(a, az, 2.4, 2) + .003 * wave(c, az, .6, 1)},
    {far: 1300, foot: .5, crest: az => .010 + .066 * bump(az, 23, 13) + .062 * bump(az, -19, 11) + .014 * wave(a, az, 8, 17) + .008 * wave(b, az, 2.2, 21)},
    {far: 560, foot: .26, crest: az => -.012 + .078 * bump(az, -32, 14) + .070 * bump(az, 36, 15) + .014 * wave(b, az, 9, 31) + .006 * wave(a, az, 2.5, 23)}];
  function ridge({far, foot, crest}, eye, {columns = 360, rows = 34, wide = 60} = {}) {
    const p = [], n = [], f = [], P = [], relief = far * .020, at = (i, j) => P[clamp(j, 0, rows) * (columns + 1) + clamp(i, 0, columns)];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) { const az = (i / columns * 2 - 1) * wide, u = j / rows, k = Math.min(1, u / .86), rise = k ** 1.5 * (1 - .35 * k) / .65, over = Math.max(0, u - .86) / .14, r = far * mix(foot, 1, u), y = mix(far < 700 ? -3 : 3, eye[1] + Math.max(crest(az), -.01) * far * .93, rise) - over * over * far * .02, A = az * Math.PI / 180, x = Math.sin(A) * r, z = -Math.cos(A) * r, gully = Math.abs(a(az / 60 * 26 * (far > 2000 ? 1.4 : 1) + u * 2.2 + 40, u * 2.4 + 9) - .5) * 2; P.push([x, y + relief * (gully - .4) * Math.sin(Math.min(1, u * 1.12) * Math.PI) + relief * .30 * (b(az / 1.3 + 90, u * 9 + 3) - .5) * Math.sin(Math.min(1, u * 1.1) * Math.PI), z]); }
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) { p.push(...at(i, j)); const m = V.norm(V.cross(V.sub(at(i + 1, j), at(i - 1, j)), V.sub(at(i, j + 1), at(i, j - 1)))); n.push(...(m[1] < 0 ? m.map(v => -v) : m)); if (i < columns && j < rows) { const k = j * (columns + 1) + i; f.push(k, k + 1, k + columns + 1, k + 1, k + columns + 2, k + columns + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(f), 1));
    // A place on the ridge, u across and v up, both from 0 to 1.
    return {g, far, spot: (u, v) => { const x = u * columns, y = v * rows, i = Math.min(columns - 1, Math.floor(x)), j = Math.min(rows - 1, Math.floor(y)), s = x - i, t = y - j; return [0, 1, 2].map(k => mix(mix(at(i, j)[k], at(i + 1, j)[k], s), mix(at(i, j + 1)[k], at(i + 1, j + 1)[k], s), t)); }};
  }
  return {BOX, BROOK, survey, mesh, RIDGES, ridge};
})();
