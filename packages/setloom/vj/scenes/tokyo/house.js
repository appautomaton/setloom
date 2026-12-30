/* SPDX-License-Identifier: AGPL-3.0-only */
// A house is a pile of tiers with a front, two sides and a lid, and with what stands out of its walls: ledges, the rim of the roof, pipes, air conditioners.
Tokyo.house = (() => {
  const Q = Math.PI / 2, {dice, V} = Tokyo;
  // at: the left corner of the front, on the ground. w, d: how wide and how deep. tiers, from below: {style, floors, floor, tint, tint2, left, right, ledge}. cut: how much of the right corner is cut off.
  // Everything of a floor is born when that floor is there. `step` is the time a floor needs. Returns places to hang things on: spot(side, across, up).
  function make(city, {at: [x, y, z], w, d, tiers, born = -1e6, step = .11, seed = 1, rim = .7, rimTint, cut = 0, roofTint = '#8d918a', lift = true}) {
    const R = dice(seed * 977 + 13), out = {x, y, z, w, d, born, step, tiers: [], windows: []}; let h = y, floors = 0;
    for (const t of tiers) {
      const page = {...Tokyo.facade.PLAIN, ...Tokyo.facade.BOOK[t.style]}, floor = t.floor ?? page.floor, H = floor * t.floors, b = born + floors * step, set = t.inset ?? 0, common = {h: H, floor, tint: t.tint, tint2: t.tint2 ?? t.tint, born: b, step}, X = x + set, W = w - 2 * set, Z = z - set, D = d - set;
      const front = city.wall({...common, at: [X, h, Z], w: W - cut, style: t.style, seed: R(), bays: t.bays, margin: t.margin}), side = t.side ?? (page.wall === 'cast' ? 'sideCast' : page.wall === 'mortar' ? 'sideMortar' : 'side'), sideTint = {tint: t.sideTint ?? t.tint, tint2: t.sideTint2 ?? t.tint2 ?? t.tint};
      const right = city.wall({...common, ...sideTint, at: [X + W, h, Z - cut], turn: Q, w: D - cut, style: t.right ?? side, seed: R()}), left = city.wall({...common, ...sideTint, at: [X, h, Z - D], turn: -Q, w: D, style: t.left ?? side, seed: R()});
      if (cut) city.wall({...common, at: [X + W - cut, h, Z], turn: Q / 2, w: cut * Math.SQRT2, style: t.corner ?? t.style, seed: R(), bays: t.cornerBays});
      out.tiers.push({...t, y: h, h: H, floor, front, right, left, x: X, w: W - cut, z: Z, d: D, born: b, page});
      if (t.ledge) for (let i = t.ledge.from ?? 0; i <= t.floors; i += t.ledge.every ?? 1) ledge(city, {x: X, y: h + i * floor, z: Z, w: W, d: D, cut, out: t.ledge.out ?? .22, h: t.ledge.h ?? .16, tint: t.ledge.tint ?? t.tint, born: b + Math.max(0, i - .3) * step, stuff: t.ledge.stuff});
      h += H; floors += t.floors;
    }
    if (city.blocks) for (const t of out.tiers) city.block(t.x, t.y, t.z - t.d, t.x + t.w + cut, t.y + t.h, t.z);
    city.houses?.push(out); const last = out.tiers.at(-1), done = born + floors * step; out.top = h; out.done = done; out.floors = floors;
    city.wall({at: [last.x, h - last.h, last.z - .01], w: last.w + cut, h: last.h, depth: last.d - .02, lid: true, style: last.style, tint2: roofTint, seed: R(), floor: last.floor, born: last.born, step});
    if (rim > 0) { const o = {h: rim, floor: rim, style: `rim-${last.page.wall}`, tint: rimTint ?? last.tint, born: done, step: .3, y: h}, W = last.w + cut; city.wall({...o, at: [last.x, h, last.z], w: last.w, seed: R()}); city.wall({...o, at: [last.x + W, h, last.z - cut], turn: Q, w: last.d - cut, seed: R()}); city.wall({...o, at: [last.x, h, last.z - last.d], turn: -Q, w: last.d, seed: R()}); if (cut) city.wall({...o, at: [last.x + W - cut, h, last.z], turn: Q / 2, w: cut * Math.SQRT2, seed: R()}); edge(city, {x: last.x, y: h, z: last.z, w: W, d: last.d, h: rim, cut, tint: rimTint ?? last.tint, born: done}); }
    out.spot = (side, u, v, off = 0) => side === 'front' ? {at: [x + u, y + v, z + off], turn: 0} : side === 'right' ? {at: [x + w + off, y + v, z - u], turn: Q} : {at: [x - off, y + v, z - d + u], turn: -Q};
    out.lag = step * 3.4; out.when = v => born + step * Math.max(0, (v / (h - y)) * floors) + (step > 0 ? out.lag : 0); out.ready = done + out.lag;
    return out;
  }
  // The outline of a house with one cut corner, larger by o on all sides, clockwise from the left front corner.
  const outline = (w, d, cut, o) => cut ? [[-o, o], [w - cut + o * .41, o], [w + o, -cut - o * .41 + o], [w + o, -d - o], [-o, -d - o]] : [[-o, o], [w + o, o], [w + o, -d - o], [-o, -d - o]];
  function slab(m, list, inner, y0, y1) { for (let i = 0; i < list.length; i++) { const a = list[i], b = list[(i + 1) % list.length]; m.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]); if (inner) { const c = inner[i], e = inner[(i + 1) % list.length]; m.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [e[0], y1, e[1]], [c[0], y1, c[1]]); m.quad([c[0], y0, c[1]], [e[0], y0, e[1]], [b[0], y0, b[1]], [a[0], y0, a[1]]); } } }
  function ledge(city, {x, y, z, w, d, cut = 0, out, h, tint, born, stuff = 'paint'}) { return city.build({at: [x, y, z], tint, born, take: .3, grow: 'none', seed: x * .37 + y}, m => { m.of(stuff); slab(m, outline(w, d, cut, out), outline(w, d, cut, -.02), -h / 2, h / 2); }); }
  // The rim of the roof: a low wall with a cap of sheet metal.
  function edge(city, {x, y, z, w, d, h, cut, tint, born}) { city.build({at: [x, y, z], tint, born, take: .3, grow: 'y', seed: x}, m => { const a = outline(w, d, cut, 0), b = outline(w, d, cut, -.18); m.of('cast'); slab(m, [...b].reverse(), null, 0, h); m.quad([a[2][0], 0, a.at(-2)[1]], [a[0][0], 0, a.at(-1)[1]], [a[0][0], h, a.at(-1)[1]], [a[2][0], h, a.at(-2)[1]]); m.of('alu'); slab(m, outline(w, d, cut, .035), outline(w, d, cut, -.215), h - .02, h + .035); slab(m, [...outline(w, d, cut, -.215)].reverse(), null, h - .02, h + .035); }); }
  return {make, ledge, edge, outline, slab};
})();
