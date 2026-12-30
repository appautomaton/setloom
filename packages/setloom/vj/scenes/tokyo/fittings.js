/* SPDX-License-Identifier: AGPL-3.0-only */
// What is screwed to the walls of a Japanese street: air conditioners with their pipes in plastic ducts, vents, meters, rain pipes, awnings, steel stairs, railings.
// Every part has its back at z = 0, against the wall, and looks towards +z.
(() => {
  const {part, V} = Tokyo, TAU = Math.PI * 2;
  // A grille of rings and spokes before a fan. Rings catch the light, the hole behind them is dark.
  const fan = (m, x, y, z, r, rings = 4) => m.at([x, y, z], () => { m.of('black'); const k = 20, c = m.vertex([0, 0, -.015], [0, 0, 1]), o = Array.from({length: k + 1}, (_, i) => m.vertex([Math.cos(i / k * TAU) * r, Math.sin(i / k * TAU) * r, -.015], [0, 0, 1])); for (let i = 0; i < k; i++) m.i.push(c, o[i], o[i + 1]);
    m.of('grey'); for (let j = 1; j <= rings; j++) { const R = r * j / rings, w = .007; const a = []; for (let i = 0; i <= k; i++) { const t = i / k * TAU, q = [Math.cos(t), Math.sin(t)]; a.push(m.vertex([q[0] * (R - w), q[1] * (R - w), .012], [-q[0] * .4, -q[1] * .4, .9]), m.vertex([q[0] * (R + w), q[1] * (R + w), .012], [q[0] * .4, q[1] * .4, .9])); } for (let i = 0; i < k; i++) m.i.push(a[i * 2], a[i * 2 + 1], a[i * 2 + 3], a[i * 2], a[i * 2 + 3], a[i * 2 + 2]); }
    for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; m.bar([0, 0, .010], [Math.cos(t) * r, Math.sin(t) * r, .010], .009, .006, [0, 0, 1]); } m.of('ivory').at([0, 0, .014], () => m.lathe([[0, .02], [r * .16, .015], [r * .18, 0]], 10), Math.PI / 2, 'x'); });
  // The outdoor unit of a room air conditioner, 80 by 55 cm, on two rubber feet.
  part('ac', m => { m.of('ivory').box(0, .06, .20, .80, .55, .28, {soft: .014}); m.of('dark').box(-.09, .085, .3425, .50, .50, .004, {open: 'b'}); m.of('ivory'); fan(m, -.09, .335, .352, .225); m.of('ivory').box(.30, .10, .345, .14, .46, .01); m.of('grey').box(.30, .30, .353, .09, .012, .006); m.of('ivory').box(.415, .16, .20, .05, .20, .15); m.of('dark').box(-.28, 0, .20, .10, .06, .30).box(.28, 0, .20, .10, .06, .30);
    m.of('ivory'); for (let i = 0; i < 9; i++) m.box(0, .608 + 0 * i, .09 + i * .026, .70, .004, .010); });
  // The same on a steel bracket on the wall, with its duct going up.
  part('acwall', m => { parts('ac')(m); m.of('zinc'); for (const x of [-.28, .28]) { m.bar([x, -.01, 0], [x, -.01, .42], .035); m.bar([x, -.36, .01], [x, -.02, .38], .03); m.bar([x, -.38, .01], [x, .02, .01], .035); } });
  // A large unit that serves a whole floor: two fans that blow to the front.
  part('actall', m => { m.of('ivory').box(0, .08, .24, .92, 1.56, .36, {soft: .016}); for (const y of [.48, 1.20]) { m.of('dark').box(-.08, y - .33, .4225, .68, .66, .004, {open: 'b'}); fan(m, -.08, y, .432, .30, 5); } m.of('ivory').box(.37, .12, .425, .15, 1.46, .012); m.of('dark').box(-.34, 0, .24, .10, .08, .40).box(.34, 0, .24, .10, .08, .40); });
  // On roofs: the cabinets of a central plant, which blow upwards.
  part('acroof', m => { m.of('zinc').box(0, 0, 0, 1.24, .14, .80); m.of('ivory').box(0, .14, 0, 1.22, 1.50, .76, {soft: .02}); m.of('dark'); for (const z of [.383]) m.box(0, .62, z, 1.10, .96, .004); m.of('grey'); for (let i = 0; i < 17; i++) m.box(0, .64 + i * .056, .388, 1.10, .010, .008); for (let i = 0; i < 6; i++) m.box(-.55 + i * .22, .62, .388, .012, .96, .010); m.of('ivory').box(0, .16, .384, 1.16, .42, .01);
    for (const x of [-.30, .30]) m.at([x, 1.64, 0], () => { m.of('ivory').lathe([[.29, 0], [.27, .16], [.255, .16], [.25, .02], [0, .02]], 16); m.of('dark').lathe([[.25, .10], [0, .10]], 14); m.of('grey'); for (let i = 0; i < 8; i++) m.bar([-.26 + i * .074, .15, -.24 * Math.sqrt(1 - ((i - 3.5) / 3.6) ** 2)], [-.26 + i * .074, .15, .24 * Math.sqrt(1 - ((i - 3.5) / 3.6) ** 2)], .008, .012); }); });
  part('vent', m => { m.of('zinc').box(0, -.10, .02, .20, .20, .04); m.at([0, 0, .03], () => m.sheet((u, v) => { const a = u * Math.PI, r = .09; return [Math.cos(a) * r, Math.sin(a) * r * (1 - v * .15) - v * .0, v * .12]; }, 8, 2)); m.of('dark').box(0, -.075, .045, .15, .07, .02); });
  part('hood', m => { m.of('steel').box(0, -.22, .02, .46, .44, .04).push([[-.21, -.22], [.21, -.22], [.21, .20], [-.21, .20]].map(p => p), .04, .30, {ends: 'front'}); m.of('dark').box(0, -.225, .17, .40, .01, .24); });
  part('meter', m => { m.of('grey').box(0, 0, .06, .20, .32, .12, {soft: .012}); m.of('glass').box(0, .15, .122, .13, .11, .006); m.of('zinc').pipe([[0, 0, .05], [0, -.5, .05]], .016, 5).pipe([[-.05, .32, .05], [-.05, .9, .05]], .016, 5); });
  part('gas', m => { m.of('ivory').box(0, .35, .14, .24, .26, .16, {soft: .02}); m.of('dark').box(0, .47, .222, .14, .06, .004); m.of('ivory').pipe([[-.08, 0, .10], [-.08, .70, .10], [-.08, .78, .10], [0, .82, .10], [.08, .78, .10], [.08, 0, .10]], .021, 6); });
  part('panelbox', m => { m.of('ivory').box(0, 0, .11, .62, .86, .22, {soft: .01}); m.of('dark').box(0, .05, .2215, .56, .006, .002).box(.24, .40, .2215, .03, .10, .01); });
  // One floor of an outer steel stair: two flights with a landing, one metre wide each. It is stretched to the floor.
  part('flight', m => { const W = 2.5, D = 1.15, y = .5; m.of('steelpaint'); for (const s of [0, 1]) m.box(-W / 2 + .55 + s * (W - 1.1), s * y - .03, D * .5 + .05, 1.1, .05, D * 1.0);
    for (const [a, b, z] of [[[-W / 2 + 1.0, 0], [W / 2 - 1.0, y], D * .78], [[W / 2 - 1.0, y], [-W / 2 + 1.0, 1], D * .30]]) { for (const e of [-.24, .24]) m.bar([a[0], a[1], z + e], [b[0], b[1], z + e], .03, .055); for (let i = 0; i < 8; i++) { const k = (i + .5) / 8; m.box(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, z, .20, .010, .46); } }
    for (const [a, b, z] of [[[-W / 2 + .02, .0], [-W / 2 + 1.0, .0], D + .02], [[-W / 2 + 1.0, 0], [W / 2 - 1.0, y], D + .02], [[W / 2 - 1.0, y], [W / 2 - .02, y], D + .02]]) { for (const h of [.11, .22, .335]) m.bar([a[0], a[1] + h, z], [b[0], b[1] + h, z], h > .3 ? .045 : .022, h > .3 ? .014 : .008); const n = Math.round((b[0] - a[0]) / .16); for (let i = 0; i <= n; i++) { const k = i / n, x = a[0] + (b[0] - a[0]) * k, Y = a[1] + (b[1] - a[1]) * k; m.bar([x, Y, z], [x, Y + .335, z], .016, .016); } }
    for (const x of [-W / 2 + .02, W / 2 - .02]) { m.box(x, 0, D + .02, .10, 1, .10); m.box(x, 0, .06, .10, 1, .10); for (const h of [.11, .22, .335]) m.bar([x, h + (x > 0 ? y : 0), .05], [x, h + (x > 0 ? y : 0), D], .03, .010); } }, 'y');
  // A railing before a window, as wide as its size says.
  part('windowrail', m => { m.of('alu'); for (const y of [.10, .52]) m.box(0, y, .13, 1, .035, .035); for (let i = 0; i <= 10; i++) m.box(-.49 + i * .098, .10, .13, .012, .44, .016); for (const x of [-.49, .49]) m.box(x, .48, .06, .02, .03, .13); }, 'x');
  // A steel balcony rail, one metre wide, to be stretched.
  part('rail', m => { m.of('steelpaint').box(0, 1.06, 0, 1, .05, .06).box(0, .10, 0, 1, .035, .04); for (let i = 0; i < 9; i++) m.box(-.44 + i * .11, .10, 0, .016, .96, .016); }, 'x');
  const parts = name => m => Tokyo.parts[name].make(m);

  // ---- Pieces whose length depends on the place. All take {at, turn, born} of a spot on a wall.
  const fit = {};
  // A rain pipe with its clamps. It comes from the gutter and turns into the ground.
  fit.pipe = (city, o, h, {r = .045, tint = '#b8b4a8', stuff = 'paint'} = {}) => city.build({...o, tint, take: .5, grow: 'y'}, m => { m.of(stuff).pipe([[0, 0, .10], [0, h, .10]], r, 7); m.of('zinc'); for (let y = 1; y < h; y += 1.8) m.box(0, y, .07, r * 2.7, .035, .13); m.of(stuff).pipe([[0, h - .02, .10], [0, h + .08, .06], [0, h + .16, -.04]], r * 1.05, 7); });
  // The plastic duct that hides the pipes of an air conditioner: flat, pale, with a joint every two metres.
  fit.duct = (city, o, h, {side = 0, tint = '#d8d2c2'} = {}) => city.build({...o, tint, take: .4, grow: 'y'}, m => { m.of('paint').box(0, 0, .032, .075, h, .062); for (let y = 2; y < h; y += 2) m.box(0, y, .034, .085, .05, .068); if (side) m.box(side / 2, h - .04, .032, Math.abs(side), .075, .062); });
  // Several cables and thin pipes side by side.
  fit.cables = (city, o, h, n = 3) => city.build({...o, take: .5, grow: 'y'}, m => { for (let i = 0; i < n; i++) m.of(i % 2 ? 'dark' : 'grey').box(i * .045, 0, .02, .022, h - i * .3, .022); });
  // The exhaust of a kitchen climbs the whole wall and ends above the roof.
  fit.exhaust = (city, o, h, w = .42) => city.build({...o, take: .6, grow: 'y'}, m => { m.of('zinc').box(0, 0, .12 + w / 2, w, h, w); for (let y = .9; y < h; y += .95) m.box(0, y, .12 + w / 2, w + .06, .035, w + .06); for (let y = 1.4; y < h - 1; y += 2.85) { m.of('zinc').box(-w / 2 - .02, y, .08, .04, .04, .3).box(w / 2 + .02, y, .08, .04, .04, .3); } m.at([0, h, .12 + w / 2], () => { m.of('zinc').box(0, 0, 0, w * 1.5, .5, w * 1.4, {soft: .03}); m.pipe([[0, .3, 0], [0, .9, 0], [.0, 1.05, .10], [0, 1.1, .34]], w * .42, 10); }); });
  // The same awning after closing time: most of the cloth lies on its roller under a hood, the rest hangs a little loose between that and the front bar, and the two arms are folded beneath it.
  function wound(m, w, out, drop, stripe) {
    const lanes = Math.round(w / .32), f = x => x * w - w / 2, low = -.09 - drop;
    m.of('zinc').box(0, -.02, .10, w + .10, .035, .24).box(0, -.02, .01, w + .06, .14, .02); m.of('paint').pipe([[-w / 2, -.09, .10], [w / 2, -.09, .10]], .062, 10, true);
    for (let i = 0; i < lanes; i++) {
      m.of(stripe && i % 2 ? 'white' : 'paint'); const a = f(i / lanes), b = f((i + 1) / lanes), sag = .010 + .012 * Math.abs(Math.sin(i * 2.3));
      for (const flip of [false, true]) {
        if (drop > .02) m.sheet((u, v) => [a + (b - a) * u, -.06 - drop * v - sag * Math.sin(v * Math.PI), .10 + (out - .10) * v], 2, 4, {flip});
        m.sheet((u, v) => [a + (b - a) * u, low + .03 - (.17 + .010 * Math.sin((i + u) * 1.9)) * v, out + .035 + .012 * Math.sin((i + u) * 2.6) * v], 3, 2, {flip});
      }
    }
    m.of('zinc').box(0, low + .015, out + .015, w, .04, .035); if (drop > .02) for (const s of [-1, 1]) m.bar([s * (w / 2 - .06), -.10, .06], [s * (w / 2 - .06), low + .03, out], .028);
  }
  // An awning of cloth on a frame, with a valance that hangs down. Its colour is the tint, and `stripe` gives every second lane a paler one. `shut`: how far it is wound up at night, from 0 to 1.
  fit.awning = (city, o, w, {out = 1.1, drop = .55, tint = '#7e2f28', stripe = false, shut = null} = {}) => city.build({...o, tint, take: .4, grow: 'z'}, m => { const lanes = Math.round(w / .32), f = x => x * w - w / 2; for (let i = 0; i < lanes; i++) { m.of(stripe && i % 2 ? 'white' : 'paint'); const a = f(i / lanes), b = f((i + 1) / lanes), s = .012; m.sheet((u, v) => [a + (b - a) * u, -drop * v - s * Math.sin(v * Math.PI) * (1 + Math.sin(u * Math.PI)), .02 + out * v], 1, 4); m.quad([a, -drop - .20 - (i % 2) * .012, out + .02], [b, -drop - .20 - (i % 2) * .012, out + .02], [b, -drop, out + .02], [a, -drop, out + .02]); m.quad([b, -drop - .2, out + .012], [a, -drop - .2, out + .012], [a, -drop, out + .012], [b, -drop, out + .012]); } m.of('zinc'); for (const x of [-w / 2 + .03, w / 2 - .03]) m.bar([x, -drop, .02], [x, -drop - .02, out], .025); m.of('paint'); for (const s of [-1, 1]) { const x = s * w / 2, a = [x, 0, .02], b = [x, -drop, out], c = [x, -drop, .02], i = [a, b, c].map(p => m.vertex(p, [s, 0, 0])); s > 0 ? m.i.push(i[0], i[1], i[2]) : m.i.push(i[0], i[2], i[1]); } }, shut === null ? undefined : m => wound(m, w, .10 + (out - .10) * (1 - shut), drop * (1 - shut), stripe));
  // A canopy of steel and concrete over a door.
  fit.canopy = (city, o, w, {out = 1.2, tint = '#c9c5ba'} = {}) => city.build({...o, tint, take: .4, grow: 'z'}, m => { m.of('paint').box(0, 0, out / 2, w, .18, out); m.of('alu').box(0, .15, out / 2, w + .04, .04, out + .04); m.of('lamp').box(0, -.012, out * .5, .5, .012, .12); });
  Tokyo.fit = fit;

  // ---- What a front and its sides usually carry. It takes a house from Tokyo.house and hangs these things where they belong.
  Tokyo.dress = (city, h, {ac = .5, pipes = 1, seed = h.x * 7.7 + h.z, exhaust = 0, stairs = null, balconies = true, sides = true, ducts = true} = {}) => {
    const R = Tokyo.dice(Math.round(Math.abs(seed) * 100) + 5), at = (side, u, v, off) => ({...h.spot(side, u, v, off), born: h.when(v) + .25, seed: R()});
    for (const t of h.tiers) {
      const {front, floor, page} = t, y0 = t.y - h.y, x0 = t.x - h.x;
      if (page.nook && page.nook[4] > 1 && balconies) { // Flats: an air conditioner on every balcony, the plate between two of them, and a drain.
        for (let j = 0; j < t.floors; j++) for (let i = 0; i < front.bays; i++) { const u = x0 + front.margin + i * front.bay, v = y0 + j * floor; if (R.yes(.85)) city.put('ac', {...at('front', u + front.bay - .75 - page.nook[2], v + .10, t.set ?? 0), at: V.add(h.spot('front', u + front.bay - .75, v + page.nook[5] + .02).at, [0, 0, -.62]), size: .95}); }
        for (let i = 0; i <= front.bays; i++) fit.pipe(city, {...at('front', x0 + front.margin + i * front.bay + (i ? -.12 : .12), y0, -.12), born: h.ready ?? h.done}, t.h - .1, {r: .038, tint: '#cfcabd'});
      }
      if (!sides) continue;
      for (const side of ['left', 'right']) { const wall = t[side]; const dSide = t.d; for (let j = 0; j < t.floors; j++) if (R.yes(ac)) { const u = 1 + R() * (dSide - 2.4), v = y0 + j * floor + .7, s = side === 'left' ? dSide - u : u; const p = at(side, side === 'left' ? h.d - s : s, v); city.put('acwall', {...p}); if (ducts) fit.duct(city, {...p, at: V.add(p.at, V.mul(side === 'left' ? [0, 0, 1] : [0, 0, -1], .5))}, R.in(1.0, 1.9)); } }
    }
    if (pipes && sides) { const len = h.top - h.y; for (const side of ['left', 'right']) for (let i = 0; i < pipes; i++) { const s = side === 'left' ? h.d - .35 - i * 3.4 : .35 + i * 3.4; fit.pipe(city, {...at(side, s, 0), born: h.ready ?? h.done}, len - .15, {r: R.in(.04, .06), tint: R.of(['#b8b4a8', '#a7a398', '#8d8a82'])}); if (R.yes(.6)) fit.cables(city, {...at(side, s + (side === 'left' ? -.35 : .35), 0), born: h.ready ?? h.done}, len * R.in(.5, .95), R.yes(.5) ? 2 : 4); } }
    if (exhaust) fit.exhaust(city, {...at(exhaust, exhaust === 'left' ? h.d - 2.2 : 2.2, 2.6), born: h.ready ?? h.done}, h.top - h.y - 2.0);
    if (stairs) { const t = h.tiers.at(-1), n = h.floors - 1, f = t.floor; for (let j = 0; j < n; j++) city.put('flight', {...h.spot(stairs, stairs === 'left' ? h.d - 2.2 : 2.2, h.tiers[0].h + j * f), size: [1, f, 1], tint: '#8c9a94', born: h.born + (j + 1.5) * h.step, take: .3, seed: j}); }
    return h;
  };
})();
