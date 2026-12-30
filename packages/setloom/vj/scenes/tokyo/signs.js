/* SPDX-License-Identifier: AGPL-3.0-only */
// Signs. Their pictures lie together in signs/sheet.js. Here they get a body: the box of a light sign with its depth and brackets, the frame of a board, the cabinet of a screen, a cloth on a rod.
Tokyo.signs = (() => {
  const {part} = Tokyo, at = name => { const p = globalThis.TOKYO_SHEET?.places[name]; if (!p) throw new Error(`There is no sign called ${name}`); return p; };
  let image = null;
  // The picture has to be unpacked before the city is made.
  const load = async () => { if (image) return; image = new Image(); image.src = TOKYO_SHEET.image; await image.decode(); };
  const texture = most => { let from = image; if (most && most < image.width) { from = document.createElement('canvas'); from.width = from.height = most; const g = from.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, most, most); } const t = new THREE.Texture(from); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; return t; };
  const rect = name => at(name).slice(0, 4), size = name => at(name).slice(4, 6), stuff = name => at(name)[6];
  const names = () => Object.keys(TOKYO_SHEET.places);
  // The colour that a sign throws on its surroundings: the mean of its picture, in light and not in the numbers of a screen.
  let small = null; const means = {}, LOOK = 1024;
  const mean = name => { if (means[name]) return means[name]; if (!small) { const c = document.createElement('canvas'); c.width = c.height = LOOK; const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, LOOK, LOOK); small = g; } const [a, b, c, d] = rect(name), x = Math.round(a * LOOK), y = Math.round(b * LOOK), w = Math.max(1, Math.round((c - a) * LOOK)), h = Math.max(1, Math.round((d - b) * LOOK)), p = small.getImageData(x, y, w, h).data, s = [0, 0, 0]; for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) s[k] += (p[i + k] / 255) ** 2.2; return means[name] = s.map(v => v / (w * h)); };
  // Tells the city that this sign shines. `z` is how far its middle stands before the wall.
  const shine = (city, o, name, {at: p, turn = 0, w, h, d, z, both = false, side = 0, glow = 1}) => { if (!city.spot) return o; const c = Math.cos(turn), s = Math.sin(turn); city.spot({at: [p[0] + s * z, p[1] + h / 2, p[2] + c * z], turn: turn + side, half: [w / 2, h / 2, d / 2], both, rgb: mean(name), lamp: o.lamp, power: glow * 1.5, paper: true, area: Math.max(1.6, w * h)}); return o; };
  // Cuts a strip out of a picture: a and b go from 0 to 1.
  const strip = ([u0, v0, u1, v1], a, b) => [u0 + (u1 - u0) * a, v0, u0 + (u1 - u0) * b, v1];

  // A sign that lies flat on a wall or stands on a roof. at: the middle of its lower edge. `h` or `w` changes its size and keeps its shape. Its lamp has a number, so that a note can light it.
  function board(city, name, {at: p, turn = 0, w, h, deep, born, tint = '#c3c6c7', lights = false, take = .35, seed = 0, panels = null}) {
    const [W, H] = size(name), k = w ? w / W : h ? h / H : 1, m = stuff(name), sw = W * k, sh = H * k, d = deep ?? (m === 'led' ? .42 : m === 'box' ? .24 : .07), r = rect(name);
    const o = city.build({at: p, turn, tint, born, take, grow: 'z', lamp: true, seed}, q => {
      if (m === 'led') { q.of('dark').box(0, -.16, d / 2, sw + .32, sh + .32, d); if (!panels) q.of('led').panel(0, 0, d + .012, sw, sh, r); q.of('dark'); for (const s of [-1, 1]) q.box(s * (sw / 2 + .10), -.16, d, .12, sh + .32, .10); q.box(0, sh + .02, d, sw + .32, .12, .16).box(0, -.16, d, sw + .32, .12, .10); }
      else if (m === 'box') { q.of('gloss').box(0, -.05, d / 2, sw + .10, sh + .10, d); if (!panels) q.of('box').panel(0, 0, d + .004, sw, sh, r); q.of('gloss'); const e = .045; q.box(0, -.05, d + .008, sw + .10, e, .03).box(0, sh + .005, d + .008, sw + .10, e, .03).box(-sw / 2 - .028, -.05, d + .008, e, sh + .10, .03).box(sw / 2 + .028, -.05, d + .008, e, sh + .10, .03); }
      else { q.of('steelpaint').box(0, -.02, d / 2, sw + .04, sh + .04, d); if (!panels) q.of('print').panel(0, 0, d + .003, sw, sh, r); else { q.of('zinc'); for (let i = 0; i <= panels[0] * 2; i++) q.box((i / panels[0] / 2 - .5) * (sw - .06), .02, d - .004, .05, sh - .04, .012); for (let i = 0; i <= panels[1]; i++) q.box(0, .02 + (sh - .09) * i / panels[1], d - .002, sw, .05, .012); } }
      if (lights) { const n = Math.max(2, Math.round(sw / 1.8)); for (let i = 0; i < n; i++) { const x = -sw / 2 + sw * (i + .5) / n, y = sh + .10; q.of('zinc').pipe([[x, y - .1, d], [x, y + .22, d + .25], [x, y + .20, d + .85]], .022, 5); q.of('dark').box(x, y + .08, d + .92, .34, .13, .22, {soft: .02}); q.of('lamp').box(x, y + .072, d + .92, .28, .01, .16); } }
    });
    // The picture in pieces, from the upper left to the lower right. Each has its own second and comes down from its upper edge.
    if (panels) { const [cols, rows, when] = panels, c = Math.cos(turn), s = Math.sin(turn), z = d + (m === 'led' ? .012 : m === 'box' ? .004 : .012), a = sw / cols, b = sh / rows; for (let i = 0; i < cols * rows; i++) { const x = (i % cols + .5) * a - sw / 2, j = Math.floor(i / cols), u = k => r[0] + (r[2] - r[0]) * k / cols, v = k => r[1] + (r[3] - r[1]) * k / rows; city.build({at: [p[0] + x * c + z * s, p[1] + sh - j * b, p[2] - x * s + z * c], turn, tint, born: when[i], take: .4, grow: 'y', lamp: o.lamp, seed}, q => q.of(m === 'led' ? 'led' : m === 'box' ? 'box' : 'print').panel(0, -b, 0, a, b, [u(i % cols), v(j), u(i % cols + 1), v(j + 1)])); } }
    shine(city, o, name, {at: p, turn, w: sw, h: sh, d, z: d / 2, glow: m === 'print' ? (lights ? .8 : .0) : 1}); return {...o, name, w: sw, h: sh};
  }
  // A sign that stands out from a wall, so that people in the street can read it. It has a picture on both sides. at: where its lower inner corner touches the wall, turn: the wall.
  function blade(city, name, {at: p, turn = 0, h, w, gap = .22, born, tint = '#c3c6c7', take = .4, seed = 0}) {
    const [W, H] = size(name), k = w ? w / W : h ? h / H : 1, sw = W * k, sh = H * k, d = .26, r = rect(name);
    const o = city.build({at: p, turn, tint, born, take, grow: 'z', lamp: true, seed}, q => {
      const z = gap + sw / 2; q.of('gloss').box(0, -.05, z, d, sh + .10, sw + .10); for (const s of [1, -1]) q.at([0, 0, z], () => { q.of(stuff(name) === 'print' ? 'print' : 'box').panel(0, 0, d / 2 + .004, sw, sh, r); q.of('gloss'); const e = .04; q.box(0, -.05, d / 2 + .006, sw + .1, e, .025).box(0, sh + .01, d / 2 + .006, sw + .1, e, .025).box(-sw / 2 - .03, -.05, d / 2 + .006, e, sh + .1, .025).box(sw / 2 + .03, -.05, d / 2 + .006, e, sh + .1, .025); }, s * Math.PI / 2);
      q.of('zinc'); for (let i = 0, n = Math.max(2, Math.round(sh / 1.8)); i < n; i++) { const y = sh * (i + .5) / n; q.box(0, y, gap / 2, .07, .07, gap + .04); q.box(0, y - .09, .012, .20, .25, .024); } }); shine(city, o, name, {at: p, turn, w: sw, h: sh, d, z: gap + sw / 2, both: true, side: Math.PI / 2}); return {...o, name, w: sw, h: sh};
  }
  // The same cloth as it hangs at night, when somebody may stand close before it: gathered by its loops, with folds that open towards a hem that lies double. The last number of a corner tells city.js that it is cloth.
  function draped(q, {r, sw, sh, strips, seed}) {
    const R = Tokyo.dice(seed * 100 + 7), {sin, PI} = Math; q.of('wood').pipe([[-sw / 2 - .12, .012, .06], [sw / 2 + .12, .012, .06]], .015, 10, true); const cloth = q.p.length / 3; q.of('print');
    for (let i = 0; i < strips; i++) {
      const a = i / strips, b = (i + 1) / strips, c = strip(r, a, b), x0 = -sw / 2 + sw * a, wide = sw / strips, lean = R.in(-.02, .035), turn = R.in(-.10, .10), [p, s, k] = [R() * 6, R() * 6, R.in(.8, 1.2)];
      // Three loops hold it. Between them the edge sags a little, and there the folds begin.
      const z = (u, v) => .062 + (.3 + .7 * v) * (.034 * k * sin(u * PI * 4 + p + .5 * v) + .013 * sin(u * PI * 9 + s - v)) * Math.min(1, .15 + v * 1.8) + turn * (u - .5) * v * .5 + lean * v * v, y = (u, v) => -v * sh - .010 * sin(u * PI * 2) ** 2 * (1 - v) + (.006 * sin(u * PI * 4 + p) + .010 * (u - .5) * k * turn * 10) * v;
      for (const flip of [true, false]) { const from = q.p.length / 3; q.sheet((u, v) => [x0 + .004 + (wide - .008) * (u + .012 * sin(u * PI * 4 + p) * v), y(u, v), z(u, v) + (flip ? 0 : -.003)], 36, 12, {flip, uv: (u, v) => [c[0] + (c[2] - c[0]) * u, c[1] + (c[3] - c[1]) * v]}); for (let n = from; n < q.p.length / 3; n++) q.e.splice(n * 3, 3, 0, Math.round(255 * (1 - Math.floor((n - from) / 37) / 12)), 254); }
      for (const u of [.06, .5, .94]) q.sheet((g, v) => [x0 + wide * u + (g - .5) * .045, .012 + .022 * sin(v * PI * 1.5 - .4), .06 + .022 * Math.cos(v * PI * 1.5 - .4)], 1, 6, {uv: () => [c[0] + .001, c[1] + .001]});
    }
    for (let n = cloth; n < q.p.length / 3; n++) if (!q.e[n * 3 + 2]) q.e.splice(n * 3, 3, 0, 150, 254);
  }
  // A cloth before a door: strips that hang from a bamboo rod, each a little curved.
  function noren(city, name, {at: p, turn = 0, w, born, gone, strips = 4, seed = 0}) {
    const [W, H] = size(name), k = w ? w / W : 1, sw = W * k, sh = H * k, r = rect(name), R = Tokyo.dice(seed * 100 + 3);
    return {...city.build({at: p, turn, born, gone, take: .4, grow: 'y', lamp: true}, q => { q.of('wood').pipe([[-sw / 2 - .12, 0, .06], [sw / 2 + .12, 0, .06]], .018, 6, true); q.of('print'); for (let i = 0; i < strips; i++) { const a = i / strips, b = (i + 1) / strips, c = strip(r, a, b), x0 = -sw / 2 + sw * a + .008, x1 = -sw / 2 + sw * b - .008, bow = R.in(.02, .055), lean = R.in(-.04, .05), skew = R.in(-.03, .03); for (const f of [false, true]) q.sheet((u, v) => [x0 + (x1 - x0) * u + skew * v * v * .5, -v * sh + Math.sin(u * Math.PI) * .008 * v, .06 + Math.sin(u * Math.PI * 1.5 + i) * bow * v + lean * v * v + (f ? -.004 : 0)], 6, 5, {flip: !f, uv: (u, v) => [c[0] + (c[2] - c[0]) * u, c[1] + (c[3] - c[1]) * v]}); } }, q => draped(q, {r, sw, sh, strips, seed})), name, w: sw, h: sh};
  }
  // A paper lantern on its hook. at: the hook. It shines to all sides.
  function lantern(city, name, {at: p, h = .72, born, seed = 0}) {
    const r = rect(name), R = h * .34, o = city.build({at: p, born, take: .3, grow: 'y', lamp: true, turn: .26 + .15 * Math.sin(seed * 5)}, q => { q.of('dark').pipe([[0, 0, 0], [0, -.14, 0]], .008, 4); q.of('box').sheet((u, v) => { const a = (u - .25) * Math.PI * 2, k = R * (.60 + .40 * Math.sin(Math.PI * Math.min(1, Math.max(0, v))) ** .55); return [Math.sin(a) * k, -.18 - h * (1 - v), Math.cos(a) * k]; }, 20, 10, {wrap: false, uv: (u, v) => [r[0] + (r[2] - r[0]) * u, r[3] + (r[1] - r[3]) * v]}); for (let n = q.p.length / 3 - 21 * 11, i = 0; i < 21 * 11; i++) q.e.splice((n + i) * 3, 3, 0, Math.round(Math.floor(i / 21) * 25.5), 255); q.of('dark'); for (const y of [-.18, -.18 - h - .05]) q.at([0, y, 0], () => q.lathe([[R * .62, 0], [R * .62, .05], [0, .05]], 14)); });
    if (city.spot) city.spot({at: [p[0], p[1] - .18 - h / 2, p[2]], half: [R, h / 2, R], both: true, rgb: mean(name).map(v => v * 1.6), lamp: o.lamp, power: 1.8, area: .9}); return o;
  }
  return {load, lantern, texture, mean, rect, size, stuff, names, strip, board, blade, noren};
})();
