/* SPDX-License-Identifier: AGPL-3.0-only */
// The ground floors along the hill at night, for somebody who walks past them: rolled shutters with a box over each, doors in their recesses, a few places that are still open, and what stands on the pavement.
// By day these floors are walls of facade.js, and they stay as they are. In a city of the night those walls are taken out, and what `frontages` in layout.js says is modelled in their place.
//
// Every place here is given by three numbers in metres: u along the street, from the lower corner of a house uphill; y above the foot of that house; o out of its wall, over the pavement.
Tokyo.frontage = (() => {
  const {V, rgb, Model} = Tokyo, {sin, cos, PI, min, max, floor, ceil, abs, hypot} = Math, Q = PI / 2, TOP = 3.6;
  // The own colours of the lamps, in linear light: a bulb, a cold tube, a red bulb, and the warm white of a kitchen. A style can lay another over each.
  const TILLS = {bulb: [1, .56, .22], tube: [.72, .95, 1], red: [1, .05, .025], kitchen: [1, .70, .38]}, TILL = Object.keys(TILLS);

  // ================ One house. It collects what is to be modelled by stuff, colour and lamp, so that a house takes few entries in the list of pieces.
  class House {
    constructor(site, {h, left, edge, shop}) {
      this.city = site.city; this.h = h; this.left = left; this.edge = edge; this.shop = shop; this.long = h.d; this.turn = left ? Q : -Q; this.heaps = new Map(); this.lights = [];
      this.born = h.born; this.take = max(h.step, 1e-3); this.after = h.born + h.step * 2; this.count = 0;
    }
    x(u) { return this.left ? u : this.long - u; }
    // The pavement at u, which climbs while the house stands level.
    ground(u) { return Tokyo.scene.hill(this.h.z - u) + .14 - this.h.y; }
    world(u, y, o) { return [this.edge + (this.left ? o : -o), this.h.y + y, this.h.z - u]; }
    of(stuff, tint = '#ffffff', {lamp = 0, room = null} = {}) {
      const key = `${stuff} ${tint} ${lamp} ${room?.id ?? ''}`; if (!this.heaps.has(key)) this.heaps.set(key, {stuff, tint, lamp, room, make: []});
      return new Pen(this, this.heaps.get(key).make);
    }
    // A lamp with a number of its own, that goes on with the shop of this house.
    lamp(key, u, y, more = {}) { const {lamp} = this.city.build({at: [0, -9, 0], lamp: true}, () => {}); return this.told(lamp, key, u, y, more); }
    told(lamp, key, u, y, {level = 1} = {}) { const [x, Y, z] = this.world(u, y, 0); this.lights.push({ids: [lamp], level, at: null, kind: 'till', key, x, y: Y, z, group: 15, built: this.h.done, after: this.shop}); return lamp; }
    // What comes out of an opening. A lamp of more than one and a half square metres would also light the wall it lies in, as a sign does, so a large one is told as a smaller and brighter one.
    shine(lamp, [u, y, o], [w, h], tint, power, more = {}) { const area = min(w * h, 1.45); this.city.spot({at: this.world(u, y, o), turn: this.turn, half: [w / 2, h / 2, .06], rgb: tint, lamp, power: power * max(1, w * h / 1.45), area, ...more}); }
    put(name, u, y, o, {turn = 0, ...more} = {}) { return this.city.put(name, {at: this.world(u, y, o), turn: this.turn + turn, born: this.after, ...more}); }
    done() {
      const {city, h, edge, turn, born, take} = this, at = this.left ? [edge, h.y, h.z] : [edge, h.y, h.z - this.long];
      for (const {stuff, tint, lamp, room, make} of this.heaps.values()) city.build({at, turn, tint, born, take, grow: 'y', lamp}, m => { const from = m.p.length / 3; m.of(stuff); for (const f of make) f(m); if (room) bake(m, from, room); });
      return this.lights;
    }
  }
  // What a heap can be made of.
  class Pen {
    constructor(house, make) { this.house = house; this.make = make; }
    raw(f) { this.make.push(f); return this; }
    // Stands on y, its middle at u and o.
    box(u, y, o, w, h, d, more) { const x = this.house.x(u); return this.raw(m => m.box(x, y, o, w, h, d, more)); }
    pipe(points, r, sides = 6, caps = false) { const p = points.map(([u, y, o]) => [this.house.x(u), y, o]); return this.raw(m => m.pipe(p, r, sides, caps)); }
    bar(a, b, w, h) { const [p, q] = [a, b].map(([u, y, o]) => [this.house.x(u), y, o]); return this.raw(m => m.bar(p, q, w, h, [0, 1, 0], true)); }
    // Something round about an upright axis, or about one that comes out of the wall.
    round(u, y, o, profile, sides = 14, out = false) { const x = this.house.x(u); return this.raw(m => m.at([x, y, o], () => m.lathe(profile, sides), out ? Q : 0, 'x')); }
    // Four corners in the order round the face. `to` says roughly which way it looks, in u, y and o, so nobody has to think about left and right. `mark` are the three numbers that a corner carries for the shader.
    // With `step` it is cut into pieces no longer than that.
    face(corners, to, {uv = null, ao = [1, 1, 1, 1], mark = null, step = 0} = {}) {
      const {house} = this, p = corners.map(([u, y, o]) => [house.x(u), y, o]), n = [house.left ? to[0] : -to[0], to[1], to[2]]; let t = uv ?? corners.map(([u, y]) => [u, y - house.ground(u)]);
      if (V.dot(V.cross(V.sub(p[1], p[0]), V.sub(p[3], p[0])), n) < 0) { p.reverse(); t = [...t].reverse(); ao = [...ao].reverse(); }
      const a = step ? max(1, ceil(hypot(...V.sub(p[1], p[0])) / step)) : 1, b = step ? max(1, ceil(hypot(...V.sub(p[3], p[0])) / step)) : 1, lay = (q, i, j) => q[0].map((_, k) => (q[0][k] * (1 - i) + q[1][k] * i) * (1 - j) + (q[3][k] * (1 - i) + q[2][k] * i) * j);
      return this.raw(m => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const c = [[i / a, j / b], [(i + 1) / a, j / b], [(i + 1) / a, (j + 1) / b], [i / a, (j + 1) / b]]; m.quad(...c.map(([x, y]) => lay(p, x, y)), c.map(([x, y]) => lay(t, x, y)), c.map(([x, y]) => lay(ao.map(v => [v]), x, y)[0])); if (mark) m.e.splice(-12, 12, ...mark, ...mark, ...mark, ...mark); } });
    }
    // A picture of the sheet, or a part of it, upright and with the look `to`.
    picture(u, y, o, w, h, [a, b, c, d], to = [0, 0, 1]) {
      const {house} = this, x = house.x(u), side = abs(to[0]) > .5, turn = side ? (house.left ? to[0] : -to[0]) * Q : 0;
      return this.raw(m => m.at([x, y, o], () => m.panel(0, 0, 0, w, h, [a, b, c, d]), turn));
    }
  }

  // ================ Rooms. All that lies in one is lit once, when it is built, and its lamp only says how much of that is there. A corner carries how much light it gets, and how far behind the glass it lies.
  let rooms = 0;
  const room = (lamp, till, lamps, {glass = null, fog = 0, dusk = .10} = {}) => ({id: ++rooms, lamp, till: TILL.indexOf(till), lamps, glass, fog, dusk});
  function bake(m, from, {till, lamps, glass, fog, dusk, burns, x}) {
    for (let i = from; i < m.p.length / 3; i++) {
      const [px, py, pz] = m.p.slice(i * 3, i * 3 + 3), [nx, ny, nz, ao] = m.n.slice(i * 4, i * 4 + 4); let e = dusk * (.8 + .2 * ny);
      if (burns) e = burns; else for (const [lx, ly, lz, k] of lamps) { const a = lx - px, b = ly - py, c = lz - pz, r2 = a * a + b * b + c * c, r = Math.sqrt(r2) + 1e-6; e += k * max(0, (nx * a + ny * b + nz * c) / r * .85 + .15) / (.12 + r2); }
      m.u[i * 2] = e * ao; m.u[i * 2 + 1] = glass === null ? 0 : max(0, glass - pz); m.e.splice(i * 3, 3, Math.round(fog * 255), till * 16 + (burns ? 1 : 0), 1);
    }
  }
  const burning = (r, burns) => ({...r, id: `${r.id} ${burns}`, burns});

  // Somebody who stands in a room, seen from the street: the figure of walkers.js without its umbrella. The hand that would hold it holds a glass.
  function person(H, r, u, y, o, turn, {woman = false, coat = '#23262e', size = 1} = {}) {
    const f = Tokyo.walkers.body(woman), c = cos(turn), s = sin(turn), x = H.x(u), TINT = [coat, '#16171a', '#85583f', '#0d0b0b', '#77797a', '#fff', '#101010', '#241f1c'];
    for (let what = 0; what < TINT.length; what++) {
      const map = new Map(), faces = []; for (let i = 0; i < f.i.length; i += 3) if (f.m[f.i[i]] === what) faces.push(f.i[i], f.i[i + 1], f.i[i + 2]); if (!faces.length) continue;
      H.of('inside', TINT[what], {lamp: r.lamp, room: r}).raw(m => { for (const i of faces) { if (!map.has(i)) { const [a, b, d] = f.p.slice(i * 3, i * 3 + 3).map(v => v * size), [e, g, h, ao] = f.n.slice(i * 4, i * 4 + 4); map.set(i, m.vertex([x + a * c + d * s, y + b, o - a * s + d * c], [e * c + h * s, g, -e * s + h * c], [0, 0], ao)); } m.i.push(map.get(i)); } });
    }
  }

  // ================ Walls.
  // The front of one unit with its holes, each [from, to, sill, lintel, how deep]. `out` is how far the whole unit stands before the house, or behind it.
  function wall(H, {u0, u1, out = 0, skin = 'mortar', wall: tint = '#8a867c', top = TOP}, holes = []) {
    const w = H.of(skin, tint), dark = w, low = min(H.ground(u0), H.ground(u1)) - .25;
    const part = (a, b, c, d) => { if (b - a > .004 && d - c > .004) w.face([[a, c, out], [b, c, out], [b, d, out], [a, d, out]], [0, 0, 1], {ao: [.72, .72, 1, 1]}); };
    let u = u0; for (const [a, b, c, d, deep] of holes) {
      part(u, a, low, top); part(a, b, low, c); part(a, b, d, top); u = b; const back = out - deep, ao = [.45, 1, 1, .45];
      dark.face([[a, c, back], [a, c, out], [a, d, out], [a, d, back]], [1, 0, 0], {ao}).face([[b, c, back], [b, c, out], [b, d, out], [b, d, back]], [-1, 0, 0], {ao});
      dark.face([[a, d, back], [a, d, out], [b, d, out], [b, d, back]], [0, -1, 0], {ao: [.35, .6, .6, .35]}).face([[a, c, back], [a, c, out], [b, c, out], [b, c, back]], [0, 1, 0], {ao});
    }
    part(u, u1, low, top);
    // Its two ends, which show where the neighbour stands farther back, and what closes it to the house above.
    for (const [v, s] of [[u0, -1], [u1, 1]]) w.face([[v, low, -1], [v, low, out], [v, top, out], [v, top, -1]], [s, 0, 0], {ao: [.6, .8, 1, .8]});
    if (out < 0) w.face([[u0, top, out], [u1, top, out], [u1, top, .01], [u0, top, .01]], [0, -1, 0], {ao: [.35, .35, .7, .7]});
    if (out > 0) { H.of('zinc').box((u0 + u1) / 2, top - .02, out / 2, u1 - u0 + .04, .05, out + .05); }
    // The ground runs on into the recess, a finger under the pavement.
    H.of('cast', '#77746c').face([[u0, H.ground(u0) - .012, -1.2], [u1, H.ground(u1) - .012, -1.2], [u1, H.ground(u1) - .012, .6], [u0, H.ground(u0) - .012, .6]], [0, 1, 0]);
  }

  // A roof of sheet metal over a front, with its gutter and the pipe that leads down from it.
  function lean(H, {u0, u1, out = 0}, y, {deep = .8, tint = '#6d716c', drop = .26, pipe = true} = {}) {
    const a = u0 + .02, b = u1 - .02, o = out + deep;
    H.of('rib', tint).face([[a, y, out], [b, y, out], [b, y - drop, o], [a, y - drop, o]], [0, 1, .3]); H.of('dark').face([[a, y - .03, out], [b, y - .03, out], [b, y - drop - .03, o], [a, y - drop - .03, o]], [0, -1, 0]);
    H.of('steelpaint', tint).box((a + b) / 2, y - drop - .09, o, b - a, .11, .04).box(a, y - drop - .05, (out + o) / 2, .03, .05, deep).box(b, y - drop - .05, (out + o) / 2, .03, .05, deep);
    for (let u = a + .15; u < b; u += 1.1) H.of('zinc').bar([u, y - .42, out + .02], [u, y - drop - .05, o - .12], .03, .03);
    if (pipe) H.of('steelpaint', '#8f8b80').pipe([[b - .06, y - drop - .06, o - .02], [b - .06, y - drop - .16, o - .06], [b - .06, y - drop - .34, out + .08], [b - .06, H.ground(b) + .05, out + .07]], .032, 7);
  }
  // A cloth that has been rolled in for the night, on its two arms.
  function rolled(H, {u0, u1, out = 0}, y, tint) {
    const a = u0 + .18, b = u1 - .18; H.of('steelpaint', tint).pipe([[a, y, out + .13], [b, y, out + .13]], .075, 10, true).box((a + b) / 2, y + .05, out + .11, b - a + .06, .06, .24, {soft: .01}); H.of('zinc'); for (const u of [a, b]) H.of('zinc').box(u, y - .10, out + .09, .05, .22, .18);
  }
  // The name over a front: a picture of the sheet on a board. `lit`: the number of a lamp.
  function board(H, {u0, u1, out = 0}, name, y, {wide = .86, most = .72, lit = 0, at = .5} = {}) {
    const [W, T] = Tokyo.signs.size(name), w = min((u1 - u0) * wide, most * W / T), h = w * T / W, u = u0 + (u1 - u0) * at;
    H.of('steelpaint', '#6d6f6e').box(u, y - .03, out + .06, w + .07, h + .06, .12); H.of(lit ? 'box' : 'print', '#ffffff', {lamp: lit}).picture(u, y, out + .124, w, h, Tokyo.signs.rect(name)); return [u, y, w, h];
  }

  // ================ What a unit can be. Each gets its two ends, the line of the pavement and what the table says.
  const KINDS = {
    // A shop that has closed. `many`: how many shutters lie side by side, with a post between them.
    shut(H, o) {
      const {u0, u1, out = 0, tint = '#7f8583', box = tint, many = 1, deep = .20, high = 2.35, pier = .16} = o, a = u0 + pier, b = u1 - pier, c = max(H.ground(u0), H.ground(u1)) + .03, d = min(c + high, TOP - (o.board ? .66 : .40)), back = out - deep, mid = (a + b) / 2;
      wall(H, o, [[a, b, c, d, deep]]);
      const steel = H.of('zinc'), wide = (b - a) / many;
      for (let i = 0; i < many; i++) {
        const p = a + wide * i + (i ? .035 : 0), q = a + wide * (i + 1) - (i < many - 1 ? .035 : 0), w = q - p, k = (floor(H.h.z * -7.3) + ++H.count * 5) % 61;
        H.of('slats', tint).face([[p, c, back], [q, c, back], [q, d, back], [p, d, back]], [0, 0, 1], {uv: [[k * 16, 0], [k * 16 + w, 0], [k * 16 + w, d - c], [k * 16, d - c]], mark: [Math.round(w * 40), Math.round((d - c) * 80), 1], ao: [.85, .85, .7, .7]});
        // The bar along its lower edge, with the lock in the middle and a handle on each side of it.
        steel.box((p + q) / 2, c, back + .018, w, .075, .036); H.of('dark').box((p + q) / 2, c + .30, back + .008, .11, .055, .016); for (const s of [-1, 1]) H.of('zinc').box((p + q) / 2 + s * .28, c + .095, back + .02, .13, .022, .03);
        for (const v of [p, q]) steel.box(v, c, back + .03, .05, d - c, .06);
      }
      for (let i = 1; i < many; i++) H.of('steelpaint', '#6b6d6c').box(a + wide * i, c, back + .05, .07, d - c, .10);
      if (box) H.of('steelpaint', box).box(mid, d - .05, out + .09, b - a + .14, .36, .27, {soft: .014}).box(mid, d - .075, out + .20, b - a + .14, .03, .05);
      const y = d + (box ? .36 : .06);
      if (o.board) board(H, o, o.board, y, o); if (o.lean) lean(H, o, o.lean === true ? TOP - .05 : o.lean, o.roof); if (o.awning) rolled(H, o, y + .10, o.awning);
      if (o.paper) { const [name, at, up] = o.paper, [W, T] = Tokyo.signs.size(name), h = .46; H.of('print').picture(a + (b - a) * at, c + up, back + .028, h * W / T, h, Tokyo.signs.rect(name)); }
    },
    // A door to the rooms above, or to a shop too small for a window. `glow`: its pane of ribbed glass is lit from within.
    door(H, o) {
      const {u0, u1, out = 0, deep = .45, tint = '#4d5552', leaf = .88, high = 2.05} = o, mid = u0 + (u1 - u0) * (o.at ?? .5), a = mid - leaf / 2 - .03, b = mid + leaf / 2 + .03, c = max(H.ground(a), H.ground(b)) + .12, d = min(c + high, TOP - .3), back = out - deep;
      wall(H, o, [[a, b, c, d, deep]]);
      H.of('steelpaint', tint).box(mid, c, back + .02, leaf, d - c - .03, .045); const f = H.of('zinc'); f.box(a + .015, c, back + .03, .035, d - c, .07).box(b - .015, c, back + .03, .035, d - c, .07).box(mid, d - .035, back + .03, leaf, .035, .07);
      if (o.pane) { H.of('black').box(mid, c + 1.05, back + .044, .30, .70, .006); H.of('glass').box(mid, c + 1.08, back + .046, .24, .64, .008); }
      if (o.glow) { const lamp = H.lamp('door', mid, c + 1), r = room(lamp, o.glow, []); H.of('inside', '#e6d9c4', {lamp, room: burning(r, .95)}).box(mid, c + .86, back + .046, leaf - .24, d - c - 1.02, .006); f.box(mid, c + .86, back + .052, .02, d - c - 1.02, .01).box(mid, c + 1.35, back + .052, leaf - .24, .02, .01); H.shine(lamp, [mid, c + 1.4, back + .10], [leaf - .24, d - c - 1.0], TILLS[o.glow], 7); }
      f.box(mid + leaf * .38, c + .98, back + .06, .025, .13, .03).box(mid, c + .02, back + .046, leaf - .06, .16, .004);
      H.of('cast', '#8b887f').box(mid, min(H.ground(a), H.ground(b)) - .1, out + .14, leaf + .30, c - min(H.ground(a), H.ground(b)) + .1, .36, {soft: .015});
      if (o.roof !== false) H.of('grey').box(mid, d + .10, out + .26, leaf + .34, .06, .54).box(mid, d + .02, out + .51, leaf + .34, .10, .03);
      // Letter boxes for everybody who lives above, on the cheek that one sees from below, or beside the door.
      if (o.mail) { const u = b + .22; for (let i = 0; i < o.mail; i++) { H.of('alu').box(u + i % 2 * .27, c + .92 + floor(i / 2) * .16, out + .06, .25, .145, .12); H.of('dark').box(u + i % 2 * .27, c + 1.01 + floor(i / 2) * .16, out + .122, .18, .018, .004); } }
      if (o.plate) { const [W, T] = Tokyo.signs.size(o.plate), h = W > T ? .20 : .62; H.of('print').picture(a - .22, c + 1.25, out + .012, h * W / T, h, Tokyo.signs.rect(o.plate)); }
      if (o.lit) {// A bulb in a glass that somebody leaves on over the door.
        const lamp = H.lamp('door', mid, d), r = room(lamp, o.lit, []); H.of('inside', '#ffffff', {lamp, room: burning(r, 5)}).round(mid, d - .13, out + .20, [[0, 0], [.045, .015], [.06, .05], [.055, .10], [.03, .125], [0, .13]], 10);
        H.shine(lamp, [mid, d - .08, out + .20], [.12, .10], TILLS[o.lit], 14, {way: [0, -1, 0], area: .5});
      }
      if (o.lean) lean(H, o, TOP - .05, o.lean);
    },
    // A piece of wall with a window high up behind bars, and what a wall in a side street has to carry.
    blank(H, o) {
      const {u0, u1, out = 0} = o, mid = (u0 + u1) / 2, y = max(H.ground(u0), H.ground(u1)) + 1.45, w = min(.9, (u1 - u0) * .5);
      wall(H, o, o.window ? [[mid - w / 2, mid + w / 2, y, y + .75, .10]] : []);
      if (o.window) { H.of('glass').box(mid, y, out - .098, w, .75, .01); const f = H.of('alu'); f.box(mid, y + .35, out - .085, .03, .4, .02).box(mid, y, out - .08, w, .04, .03).box(mid, y + .71, out - .08, w, .04, .03); for (let i = 0; i <= 6; i++) f.box(mid - w / 2 + w * i / 6, y - .03, out + .035, .014, .81, .014); f.box(mid, y + .02, out + .035, w, .02, .016).box(mid, y + .68, out + .035, w, .02, .016); }
    },
    // Panes without a shutter, and nobody behind them. `glow`: somebody is still up, and light comes through the paper that hangs in them.
    panes(H, o) {
      const {u0, u1, out = 0, many = 3, deep = .10, frame = '#3b3e40'} = o, a = u0 + .14, b = u1 - .14, c = max(H.ground(u0), H.ground(u1)) + .30, d = min(c + 2.05, TOP - (o.board ? .66 : .42)), back = out - deep; wall(H, o, [[a, b, c, d, deep]]);
      if (o.glow) { const lamp = H.lamp('door', (a + b) / 2, c + 1), r = room(lamp, o.glow, []); H.of('inside', '#e8d8bc', {lamp, room: burning(r, .55)}).face([[a, c, back], [b, c, back], [b, d, back], [a, d, back]], [0, 0, 1]); H.shine(lamp, [(a + b) / 2, (c + d) / 2, out + .05], [b - a, d - c], TILLS[o.glow], 4); }
      else H.of('glass').face([[a, c, back], [b, c, back], [b, d, back], [a, d, back]], [0, 0, 1]);
      const f = H.of('steelpaint', frame); for (let i = 0; i <= many; i++) f.box(a + (b - a) * i / many, c, back + .025, .05, d - c, .06); for (const y of [c, d - .05, c + 1.62]) f.box((a + b) / 2, y, back + .025, b - a, .05, .06);
      if (o.board) board(H, o, o.board, d + .10, o); if (o.lean) lean(H, o, TOP - .05, o.roof); if (o.awning) rolled(H, o, d + .20, o.awning);
    },
    // A machine that sells drinks, in a niche made for it.
    vend(H, o) {
      const {u0, u1, out = 0, part = 'vendB'} = o, a = u0 + .10, b = u1 - .10, c = max(H.ground(u0), H.ground(u1)) + .02, d = min(c + 2.12, TOP - .3), u = a + .62; wall(H, o, [[a, b, c, d, .62]]);
      H.of('mortar', '#5f5c56').face([[a, c, out - .62], [b, c, out - .62], [b, d, out - .62], [a, d, out - .62]], [0, 0, 1]);
      const {lamp} = H.put(part, u, c, out - .60, {lamp: true}); H.told(lamp, 'vending', u, c + 1); H.shine(lamp, [u, c + 1.1, out + .16], [.96, 1.5], [.80, .95, 1], 3.4);
      if (b - u > .9) { H.of('steelpaint', '#5a6a70').box(u + .80, c, out - .30, .34, .82, .36, {soft: .02}); H.of('dark').round(u + .80, c + .66, out - .118, [[.07, 0], [.07, .006], [0, .006]], 12, true); }
    },
    // ---- The four that are still open.
    // Three people stand at a board behind a pane that their breath has covered. Under the pane is wood, and at the lower end the door.
    bar(H, o) {
      const {u0, u1, out = 0} = o, c = max(H.ground(u0), H.ground(u1)) + .05, d = min(c + 2.12, TOP - .55), door = [u0 + .14, u0 + .96], pane = [u0 + 1.06, u1 - .14], sill = c + .80, r0 = .09, deep = 2.1, till = 'bulb', lamp = H.lamp('bar', (u0 + u1) / 2, c + 1);
      wall(H, {...o, skin: 'boards', wall: '#5a4230'}, [[...door, c, d, r0], [...pane, sill, d, r0]]);
      const glass = out - r0, X = u => H.x(u), lamps = [.30, .60, .90].map(k => [X(u0 + (u1 - u0) * k), c + 1.86, out - .72, 5.2]), r = room(lamp, till, lamps, {glass, fog: .42, dusk: .30}), clear = {...r, id: r.id + ' clear', glass: null}, paint = tint => H.of('inside', tint, {lamp, room: r});
      const A = u0 + .1, B = u1 - .1, back = out - deep, step = .35;
      paint('#8a6a48').face([[A, c, back], [B, c, back], [B, d, back], [A, d, back]], [0, 0, 1], {step}).face([[B, c, back], [B, c, glass], [B, d, glass], [B, d, back]], [-1, 0, 0], {step}).face([[A, c, back], [A, c, glass], [A, d, glass], [A, d, back]], [1, 0, 0], {step});
      paint('#4a3524').face([[A, d, back], [B, d, back], [B, d, glass], [A, d, glass]], [0, -1, 0], {step}); paint('#4b443c').face([[A, c, back], [B, c, back], [B, c, glass], [A, c, glass]], [0, 1, 0], {step});
      paint('#a87a48').box((pane[0] + pane[1]) / 2, c + 1.0, glass - .14, pane[1] - pane[0], .045, .22);
      // Somebody who comes up the street looks at the upper end of the room, so the bottles stand there. On the back wall is one more board of them, and slips with the dishes of the day.
      for (const y of [1.12, 1.46, 1.80]) { paint('#5b3d26').box(B - .11, c + y, glass - .85, .20, .03, 1.5); for (let i = 0, z = .16; z < 1.5; i++, z += .088 + .06 * (i * 5 % 4 === 0)) paint(['#3d5a30', '#7b4418', '#a8772e', '#c9c2a8', '#5a2a1c'][(i * 3 + y * 10 | 0) % 5]).round(B - .11, c + y + .03, glass - z, [[.034, 0], [.034, .15], [.013, .19], [.013, .25]], 6); }
      paint('#5b3d26').box((A + B) / 2, c + 1.3, back + .11, B - A - .3, .03, .2); for (let i = 0, u = A + .3; u < B - .3; i++, u += .13 + .08 * (i * 7 % 3 === 0)) paint(['#3d5a30', '#6b3a16', '#8a5a22', '#b8b29c'][i * 5 % 7 % 4]).round(u, c + 1.33, back + .10, [[.034, 0], [.034, .15], [.013, .20], [.013, .26]], 5);
      for (let i = 0; i < 9; i++) if (i % 4 !== 3) paint('#d8c8a2').box(A + .35 + i * (B - A - .7) / 8, c + 1.88 - .03 * (i % 3), back + .012, .10, .26, .006);
      const bulb = H.of('inside', '#ffffff', {lamp, room: burning(r, 4.2)}); for (const [x, y, z] of lamps) { const u = H.left ? x : H.long - x; bulb.round(u, y, z, [[0, 0], [.04, .012], [.055, .05], [.04, .09], [0, .10]], 9); paint('#2a1c12').round(u, y + .085, z, [[.15, 0], [.05, .07], [.02, .08], [0, .08]], 12).pipe([[u, y + .15, z], [u, d, z]], .006, 4); }
      const w = pane[1] - pane[0]; person(H, r, pane[0] + w * .44, c, glass - .42, -.3, {coat: '#2b2f3a'}); person(H, r, pane[0] + w * .67, c, glass - .40, .5, {woman: true, coat: '#8a6a48', size: .95}); person(H, r, pane[0] + w * .90, c, glass - .44, -.45, {coat: '#3c423e'});
      for (const k of [.36, .52, .80]) paint('#d9b05a').round(pane[0] + w * k, c + 1.045, glass - .12, [[.032, 0], [.036, .12], [0, .12]], 9);
      // The frame of the pane, and a sliding door of thin wood with paper behind it.
      const wood = H.of('wood'); for (const u of [pane[0], pane[0] + w / 2, pane[1]]) wood.box(u, sill, glass + .02, .055, d - sill, .06); for (const y of [sill, d - .05]) wood.box((pane[0] + pane[1]) / 2, y, glass + .02, w, .055, .06);
      H.of('inside', '#d8b98a', {lamp, room: {...burning(clear, .75)}}).face([[door[0], c + .30, glass], [door[1], c + .30, glass], [door[1], d, glass], [door[0], d, glass]], [0, 0, 1]); wood.box((door[0] + door[1]) / 2, c, glass + .01, .82, .32, .03); for (let i = 0; i <= 5; i++) wood.box(door[0] + .82 * i / 5, c, glass + .02, i % 5 ? .02 : .05, d - c, .035); for (let y = .62; y < d - c; y += .36) wood.box((door[0] + door[1]) / 2, c + y, glass + .02, .82, .018, .03);
      lean(H, o, TOP - .12, {deep: .62, tint: '#4c4a44', drop: .20, pipe: false}); H.of('steelpaint', '#3a2f28').box((u0 + u1) / 2, d + .04, out + .03, u1 - u0 - .1, .10, .06);
      H.shine(lamp, [(pane[0] + pane[1]) / 2, (sill + d) / 2, out + .05], [w, d - sill], TILLS.bulb, 9); H.shine(lamp, [(door[0] + door[1]) / 2, c + 1.1, out + .05], [.8, 1.7], TILLS.bulb, 5);
      const hook = [u0 + 1.02, d + .32, out + .40], paper = Tokyo.signs.lantern(H.city, 'chochin', {at: H.world(...hook), h: .58, born: H.after, seed: 3}); H.told(paper.lamp, 'bar', hook[0], hook[1], {level: .9});
    },
    // Machines with round doors, for everybody whose own is broken. Nobody is there; one of them turns.
    laundry(H, o) {
      const {u0, u1, out = 0} = o, c = max(H.ground(u0), H.ground(u1)) + .04, d = min(c + 2.35, TOP - .5), a = u0 + .16, b = u1 - .16, r0 = .10, deep = 2.6, glass = out - r0, back = out - deep, till = 'tube', lamp = H.lamp('laundry', (u0 + u1) / 2, c + 1), step = .5;
      wall(H, o, [[a, b, c, d, r0]]);
      const lamps = [.7, 1.7].flatMap(z => [.2, .5, .8].map(k => [H.x(a + (b - a) * k), d - .12, out - z, 1.05])), r = room(lamp, till, lamps, {glass, fog: .07, dusk: .30}), paint = tint => H.of('inside', tint, {lamp, room: r});
      paint('#b9bcb8').face([[a, c, back], [b, c, back], [b, d, back], [a, d, back]], [0, 0, 1], {step}).face([[b, c, back], [b, c, glass], [b, d, glass], [b, d, back]], [-1, 0, 0], {step}).face([[a, c, back], [a, c, glass], [a, d, glass], [a, d, back]], [1, 0, 0], {step});
      paint('#a9aca8').face([[a, d, back], [b, d, back], [b, d, glass], [a, d, glass]], [0, -1, 0], {step}); paint('#6d7473').face([[a, c, back], [b, c, back], [b, c, glass], [a, c, glass]], [0, 1, 0], {step});
      const tube = H.of('inside', '#ffffff', {lamp, room: burning(r, 3.4)}); for (const z of [.7, 1.7]) { tube.box((a + b) / 2, d - .07, out - z, (b - a) * .74, .03, .05); paint('#c9ccc9').box((a + b) / 2, d - .04, out - z, (b - a) * .8, .04, .14); }
      // One machine: its white body, the ring of its door, the dark glass that bulges out of it, and the panel over it. `to` 0 looks into the street, 1 down along it.
      const machine = (u, y, z, to, k) => {
        const w = .66, t = .90, sides = to ? 22 : 10, body = paint('#c6c9c6'), at = (x, up, off) => to ? [u - off, y + up, z + x] : [u + x, y + up, z + off];
        if (to) body.box(u + .30, y, z, .60, t - .015, w - .02, {soft: .012}); else body.box(u, y, z - .30, w - .02, t - .015, .60);
        const turn = f => m => m.at(((p) => [H.x(p[0]), p[1], p[2]])(at(0, .40, 0)), () => m.at([0, 0, 0], f, Q, 'x'), to ? (H.left ? -Q : Q) : 0);
        paint('#7f8587').raw(turn(m => m.lathe([[.245, 0], [.245, .035], [.205, .05], [.20, .02]], sides))); paint('#1b2226').raw(turn(m => m.lathe([[.20, .02], [.13, .058], [0, .072]], sides)));
        paint(['#6f8794', '#a25a4a', '#8d8f7a'][k % 3]).raw(turn(m => m.at([.02, .0, .06], () => m.lathe([[.13, .054], [.08, .073], [0, .077]], 11))));
        const [pu, py, pz] = at(0, .73, .004); paint('#59636a').box(pu, py, pz, to ? .012 : w - .10, .10, to ? w - .10 : .012); const [lu, ly, lz] = at(.18, .765, .012); H.of('inside', k % 3 ? '#38c06a' : '#d8401f', {lamp, room: burning(r, 1.4)}).box(lu, ly, lz, .03, .02, .03);
      };
      for (let i = 0; i < 3; i++) for (const y of [.10, 1.02]) machine(b - .62, c + y, glass - .52 - i * .67, 1, i + (y > 1 ? 1 : 0)); for (let u = a + .4; u < b - 1.1; u += .67) for (const y of [.10, 1.02]) machine(u, c + y, back + .62, 0, floor(u * 3)); paint('#8b8f8d').box((a + b) / 2, c, back + .3, b - a, .10, .56);
      // A bench, a basket that somebody left, and a board with the rules.
      paint('#7a8a90').box(a + 1.0, c + .40, glass - .75, 1.3, .04, .36); for (const u of [a + .45, a + 1.55]) paint('#8b8f8d').box(u, c, glass - .75, .04, .40, .30); paint('#4f8fa8').box(a + 1.35, c + .44, glass - .75, .42, .24, .30, {soft: .03}); paint('#e2e2da').box(b - .30, c + 1.98, glass - .40, .012, .18, .40);
      const f = H.of('alu'), n = 4; for (let i = 0; i <= n; i++) f.box(a + (b - a) * i / n, c, glass + .02 + (i === 2 ? .03 : 0), .05, d - c, .05); for (const y of [c, d - .05]) f.box((a + b) / 2, y, glass + .02, b - a, .06, .05); f.box(a + (b - a) * .45, c + .85, glass + .06, .02, .34, .03);
      H.of('steelpaint', '#8b9290').box((a + b) / 2, d + .03, out + .10, b - a + .2, .30, .22, {soft: .012}); H.shine(lamp, [(a + b) / 2, (c + d) / 2, out + .05], [b - a, d - c], TILLS.tube, 3);
      upright(H, 'コインランドリー', u0 + .10, 3.86, {cell: .245, ink: '#123a5c', key: 'laundry', out});
    },
    // A stairway down to a room with music. One sees a red bulb over it, and the light that comes up.
    club(H, o) {
      const {u0, u1, out = 0} = o, mid = (u0 + u1) / 2, a = mid - .72, b = mid + .72, c = H.ground(mid) + .04, d = min(c + 2.40, TOP - .35), deep = 3.4, lamp = H.lamp('club', mid, c + 1), step = .3, low = c - 2.0;
      wall(H, {...o, skin: 'mortar', wall: o.wall ?? '#2e2d2f'}, [[a, b, c, d, .02]]);
      const lamps = [[H.x(mid), c - .75, out - 1.1, 4.5]], r = room(lamp, 'red', lamps, {dusk: .02}), warm = {...r, id: r.id + ' warm', till: 0}, paint = tint => H.of('inside', tint, {lamp, room: warm}), red = H.of('inside', '#ffffff', {lamp, room: burning(r, 6)});
      paint('#a0604a').face([[a, low, out - deep], [a, low, out - .02], [a, d, out - .02], [a, d, out - deep]], [1, 0, 0], {step}).face([[b, low, out - deep], [b, low, out - .02], [b, d, out - .02], [b, d, out - deep]], [-1, 0, 0], {step}).face([[a, low, out - deep], [b, low, out - deep], [b, d, out - deep], [a, d, out - deep]], [0, 0, 1], {step});
      paint('#4a4540').face([[a, d, out - deep], [b, d, out - deep], [b, d, out], [a, d, out]], [0, -1, 0], {step}); for (let i = 0; i < 10; i++) paint('#7d776d').box(mid, c - .20 * (i + 1), out - .34 - i * .29, b - a, .20, .30);
      paint('#6b2f28').pipe([[b - .07, c + .86, out - .3], [b - .07, c - 1.1, out - 3.0]], .022, 8); H.of('print', '#ffffff', {lamp: 0}).picture(b - .012, c + 1.05, out - .75, .62, .62 * 1.2 / 2.7, Tokyo.signs.rect('posters'), [-1, 0, 0]);
      // The bulb hangs in a cage on the lintel.
      red.round(mid, d + .10, out + .16, [[0, 0], [.05, .02], [.068, .07], [.055, .13], [.03, .16], [0, .165]], 12); H.of('dark').box(mid, d + .26, out + .10, .10, .06, .22); for (let i = 0; i < 5; i++) { const t = i / 5 * PI * 2; H.of('dark').pipe([[mid + cos(t) * .085, d + .27, out + .16 + sin(t) * .085], [mid + cos(t) * .09, d + .12, out + .16 + sin(t) * .09], [mid + cos(t) * .03, d + .07, out + .16 + sin(t) * .03]], .005, 4); }
      strokes(H, 'B1', a - .30, c + 1.55, out + .03, .15, '#b8b2a4');
      H.shine(lamp, [mid, d + .17, out + .18], [.14, .14], TILLS.red, 14, {round: true, area: .5}); H.shine(lamp, [mid, c + .9, out + .05], [1.3, 1.6], [1, .30, .10], 6);
    },
    // Noodles that one eats standing, all night: no door, a cloth, a counter and two backs before it.
    noodles(H, o) {
      const {u0, u1, out = 0} = o, c = max(H.ground(u0), H.ground(u1)) + .03, d = min(c + 2.35, TOP - .62), a = u0 + .14, b = u1 - .14, deep = 2.6, back = out - deep, lamp = H.lamp('noodles', (u0 + u1) / 2, c + 1), step = .5;
      wall(H, {...o, skin: 'boards', wall: '#4b3a2c'}, [[a, b, c, d, .03]]);
      const lamps = [.2, .5, .8].map(k => [H.x(a + (b - a) * k), d - .15, out - 1.35, 1.5]), r = room(lamp, 'kitchen', lamps, {dusk: .14}), paint = tint => H.of('inside', tint, {lamp, room: r});
      paint('#b7a88c').face([[a, c, back], [b, c, back], [b, d, back], [a, d, back]], [0, 0, 1], {step}).face([[b, c, back], [b, c, out], [b, d, out], [b, d, back]], [-1, 0, 0], {step}).face([[a, c, back], [a, c, out], [a, d, out], [a, d, back]], [1, 0, 0], {step});
      paint('#6d5f4c').face([[a, d, back], [b, d, back], [b, d, out], [a, d, out]], [0, -1, 0], {step}); paint('#4d4a45').face([[a, c, back], [b, c, back], [b, c, out], [a, c, out]], [0, 1, 0], {step});
      paint('#a87a48').box((a + b) / 2, c + .98, out - .62, b - a, .05, .36); paint('#5b3d26').box((a + b) / 2, c, out - .72, b - a, .98, .05); paint('#8e9294').box((a + b) / 2, c, back + .35, b - a, .86, .6);
      const w = b - a; for (const k of [.28, .55]) paint('#a4a8aa').round(a + w * k, c + .86, back + .38, [[.20, 0], [.21, .30], [.19, .30], [0, .26]], 18); for (let i = 0; i < 12; i++) if (i % 5) paint('#d8c8a2').box(a + .2 + i * (w - .4) / 11, d - .42, back + .012, .11, .30, .006);
      const tube = H.of('inside', '#ffffff', {lamp, room: burning(r, 3.6)}); tube.box((a + b) / 2, d - .06, out - 1.35, w * .8, .03, .05);
      person(H, r, a + w * .62, c + .02, back + .85, .2, {coat: '#d6d2c6'}); person(H, r, a + w * .34, c, out - .18, PI + .1, {coat: '#30343c'}); person(H, r, a + w * .74, c, out - .16, PI - .2, {coat: '#6a5440', woman: true, size: .95}); for (const k of [.34, .74]) paint('#8e2a1c').round(a + w * k, c + 1.03, out - .56, [[.04, 0], [.085, .07], [.08, .07], [0, .04]], 12);
      const [, , W] = board(H, o, 'minazuki', d + .14, {wide: .9, most: .50}); for (const k of [-.32, 0, .32]) { H.of('dark').pipe([[(u0 + u1) / 2 + W * k, d + .70, out + .12], [(u0 + u1) / 2 + W * k, d + .82, out + .30], [(u0 + u1) / 2 + W * k, d + .74, out + .44]], .012, 5).box((u0 + u1) / 2 + W * k, d + .68, out + .46, .16, .07, .10); } H.shine(lamp, [(u0 + u1) / 2, d + .72, out + .46], [W, .05], TILLS.kitchen, 5, {way: [0, -.85, 0], area: .3});
      const cloth = Tokyo.signs.noren(H.city, 'norensoba', {at: H.world((a + b) / 2, d - .06, out + .02), turn: H.turn, w: min(w * .9, 1.85), born: H.after, seed: 5}); H.told(cloth.lamp, 'noodles', (a + b) / 2, d, {level: .7});
      H.shine(lamp, [(a + b) / 2, (c + d) / 2 + .1, out + .05], [w, d - c - .3], TILLS.kitchen, 8);
    },
  };

  // ================ Words that are not on the sheet, drawn with the strokes of neon.js: cut out of plastic, dark on a light box.
  function strokes(H, text, u, y, o, size, tint, along = 0) {
    const r = size * .045, pen = H.of('gloss', tint), x = H.x(u); for (const [i, letter] of [...text].entries()) for (const line of Tokyo.neon.GLYPHS[letter]) {
      const p = Tokyo.neon.stroke(line).map(([a, b]) => [(a / 100 - .5) * size * .9, (b / 100 - .5) * size * .9]);
      pen.raw(m => m.at([x, y, o], () => { for (let k = 1; k < p.length; k++) { const [a, b] = p[k - 1], [c, d] = p[k], l = hypot(c - a, d - b) || 1, s = [-(d - b) / l * r, (c - a) / l * r], e = [(c - a) / l * r * .6, (d - b) / l * r * .6], dx = along ? 0 : i * size, dy = along ? -i * size : 0; m.quad([a - e[0] - s[0] + dx, b - e[1] - s[1] + dy, 0], [c + e[0] - s[0] + dx, d + e[1] - s[1] + dy, 0], [c + e[0] + s[0] + dx, d + e[1] + s[1] + dy, 0], [a - e[0] + s[0] + dx, b - e[1] + s[1] + dy, 0]); } }, along * Q));
    }
  }
  // White paper of the sheet, for a light box without a picture.
  const WHITE = [.3362, .4890, .3390, .4960];
  // A narrow light box that stands out of the wall, with a word from above to below on both sides. y is its upper edge.
  function upright(H, text, u, y, {cell = .26, ink = '#1a1a1a', key, out = 0, foot = null, level = .9}) {
    const n = [...text].length, w = cell * 1.32, h = n * cell + cell * .5, o = out + .16 + w / 2, lamp = H.lamp(key, u, y, {level});
    H.of('gloss', '#b9bcba').box(u, y - h, o, .13, h, w); H.of('box', '#ffffff', {lamp}).picture(u + .067, y - h + .02, o, w - .04, h - .04, WHITE, [1, 0, 0]).picture(u - .067, y - h + .02, o, w - .04, h - .04, WHITE, [-1, 0, 0]);
    for (const s of [1, -1]) strokes(H, text.replaceAll('ー', '|'), u + s * .070, y - cell * .75, o, cell, ink, H.left ? s : -s);
    if (foot === null) H.of('zinc').box(u, y - .30, out + .08, .04, .04, .2).box(u, y - h + .25, out + .08, .04, .04, .2);
    H.city.spot({at: H.world(u, y - h / 2, o), turn: H.turn + Q, half: [w / 2, h / 2, .07], both: true, rgb: [.55, .60, .60], lamp, power: 1.2, paper: true, area: max(.5, w * h)}); return lamp;
  }

  // ================ What stands on the pavement or hangs on a wall, by house: [name, u, how far out, more].
  const THINGS = {
    // A sign on wheels that somebody pushes out at six and back at three.
    wheels(H, u, o, {text, ink = '#a3201a', key = 'bar'}) {
      const g = H.ground(u), n = [...text].length, cell = .30, h = n * cell + .15; H.of('dark').box(u, g + .05, o, .34, .07, .40, {soft: .01}); for (const s of [-1, 1]) for (const k of [-1, 1]) H.of('rubber').box(u + s * .13, g, o + k * .15, .035, .06, .05);
      upright(H, text, u, g + .14 + h, {cell, ink, key, out: o - .16 - cell * .66, foot: true});
    },
    umbrellas(H, u, o) {// Four of them in a stand, one clear, one white, two dark.
      const g = H.ground(u), z = H.of('zinc'); for (const y of [.10, .46]) for (const [a, b] of [[[-.2, -.09], [.2, -.09]], [[.2, -.09], [.2, .09]], [[.2, .09], [-.2, .09]], [[-.2, .09], [-.2, -.09]]]) z.bar([u + a[0], g + y, o + a[1]], [u + b[0], g + y, o + b[1]], .014, .014); for (const [x, q] of [[-.2, -.09], [.2, -.09], [.2, .09], [-.2, .09]]) z.box(u + x, g, o + q, .016, .47, .016); H.of('dark').box(u, g + .02, o, .38, .02, .17);
      for (const [x, q, tint, t] of [[-.14, .03, '#c9d0d2', .06], [-.04, -.03, '#e4e4de', -.04], [.06, .02, '#1b1f2a', .05], [.15, -.02, '#23211f', -.07]]) { const top = [u + x + t, g + .86, o + q * .5]; H.of('gloss', tint).pipe([[u + x, g + .06, o + q], [u + x + t * .3, g + .30, o + q], [u + x + t * .85, g + .74, o + q * .5]], k => .010 + .030 * sin(PI * min(1, k * 1.05)) ** .8, 7); H.of('dark').pipe([[u + x + t * .8, g + .72, o + q * .5], top, [top[0] + .03, top[1] + .03, top[2]], [top[0] + .05, top[1], top[2]]], .009, 5); }
    },
    crates(H, u, o, {many = 3, tint = '#8a3a22'}) { const g = H.ground(u); for (let i = 0; i < many; i++) { const y = g + i * .29, t = i % 2 ? .015 : -.01; H.of('steelpaint', tint).box(u + t, y, o, .46, .27, .33, {soft: .012}); H.of('dark').box(u + t, y + .235, o, .40, .037, .27); for (const s of [-1, 1]) H.of('dark').box(u + t, y + .15, o + s * .166, .16, .05, .004); } },
    bike(H, u, o, {tint = '#2f4a3c', turn = 0}) { H.put('bike', u, H.ground(u) + .035, o, {tint, turn: turn + (H.left ? .08 : PI + .06), seed: u}); },
    cone(H, u, o) { H.put('cone', u, H.ground(u), o); },
    // The outdoor unit of an air conditioner over a front, with the hose it drips through. Under the hose the wall is never dry.
    cooler(H, u, o, {y = 2.72, low = false}) { const g = H.ground(u); if (low) { H.put('ac', u, g, o - .1); return; } H.put('acwall', u, y, o); H.of('steelpaint', '#b9b4a6').pipe([[u - .34, y + .05, o + .10], [u - .56, y - .10, o + .05], [u - .56, g + .10, o + .04], [u - .58, g + .04, o + .12]], .013, 5); H.of('steelpaint', '#a8a496').box(u + .47, y + .45, o + .035, .07, max(.3, TOP - y - .1), .06); },
    meters(H, u, o, {many = 2}) { for (let i = 0; i < many; i++) H.put('meter', u + i * .27, H.ground(u) + 1.25, o); H.of('steelpaint', '#77766f').pipe([[u + many * .27, H.ground(u), o + .05], [u + many * .27, TOP, o + .05]], .028, 6); },
    gas(H, u, o) { H.put('gas', u, H.ground(u) + .1, o); },
    pipe(H, u, o, {r = .045, tint = '#8f8b80', high = TOP}) { const g = H.ground(u), p = H.of('steelpaint', tint); p.pipe([[u, high, o + .08], [u, g + .14, o + .08], [u, g + .05, o + .16]], r, 8); for (let y = g + .6; y < high; y += 1.3) H.of('zinc').box(u, y, o + .05, r * 2.8, .03, .10); },
    vent(H, u, o, {y = 2.6}) { H.put('vent', u, y, o); },
    planter(H, u, o, {tall = .5}) { const g = H.ground(u), R = Tokyo.dice(floor(u * 31)); H.of('cast', '#6e5646').round(u, g, o, [[.11, 0], [.15, .24], [.16, .25], [.14, .25], [.13, .21], [0, .21]], 12); H.of('gloss', '#1c3020').raw(m => { for (let i = 0; i < 26; i++) { const a = R() * PI * 2, l = R.in(.12, .24), y = g + .22 + R() * tall, r = R.in(.02, .14), c = [H.x(u) + cos(a) * r, y, o + sin(a) * r], d = [cos(a) * l, R.in(-.02, .10), sin(a) * l], s = [-sin(a) * .035, .01, cos(a) * .035]; for (const k of [1, -1]) m.quad(c, V.add(V.add(c, V.mul(d, .5)), V.mul(s, k)), V.add(c, d), V.add(V.add(c, V.mul(d, .5)), V.mul(s, -k))); } }); },
  };

  // ================ The kerb. By day its stones are only a line of paint on the road, because nobody stands in it. Here they get a height, and the rain of the whole hill runs along them.
  function kerbs({city, rolled}, {from, to, drains}) {
    const {hill, bend, RISE} = Tokyo.scene, LONG = 6, SLOPE = Math.atan(RISE);
    for (const [x, s] of [[6.08, 1], [16.92, -1]]) for (let z = from; z > to; z -= LONG) {
      const at = [0, 0, z], born = rolled(z), point = (o, y, q) => [x + s * o + bend(q), hill(q) + y, q - z], strip = (m, a, b, n) => { for (let i = 0; i < n; i++) { const p = z - LONG * i / n, q = z - LONG * (i + 1) / n, c = [point(...a, p), point(...b, p), point(...b, q), point(...a, q)], t = [[a[0], -p], [b[0], -p], [b[0], -q], [a[0], -q]]; s > 0 ? m.quad(...c, t) : m.quad(...[...c].reverse(), [...t].reverse()); } };
      city.build({at, tint: '#8f8c84', born, take: .5, grow: 'z'}, m => { m.of('cast'); strip(m, [0, .155], [.035, .0], 3); m.of('grey'); for (let i = 0; i < LONG; i++) { const q = z - i - .5, k = [point(.0, .158, q + .006), point(.040, .0, q + .006), point(.040, .0, q - .006), point(.0, .158, q - .006)]; m.quad(...s > 0 ? k : k.reverse()); } });
      city.build({at, born, take: .5, grow: 'z'}, m => strip(m.of('runnel'), [.036, .010], [.17, .008], 3));
    }
    for (const [side, z] of drains) { const x = side === 'left' ? 6.27 : 16.73; city.build({at: [x + bend(z), hill(z) + .012, z], tint: '#77756f', born: rolled(z)}, m => m.at([0, 0, 0], () => m.at([0, 0, 0], q => Tokyo.parts.drain.make(q), Q), SLOPE, 'x')); }
  }

  // ================ The whole hill. `houses`: what scene.js knows of every house along the street: {h, left, edge, shop}, from near to far on each side.
  function make(site, houses) {
    const {city, layout: {frontages: F}} = site, lights = [], place = {left: 0, right: 0};
    for (const house of houses) {
      const {h, left} = house, side = left ? 'left' : 'right', k = place[side]++, known = F[side][k], {units, things = []} = known ?? F.others[(k * 3 + (left ? 0 : 2)) % F.others.length], {front, left: a, right: b} = h.tiers[0];
      // The walls of the day go: the one along the street altogether, and the one that looks down the hill, of which one sees a strip where the street bends, gets shutters instead of panes.
      const street = left ? b : a, at = first => city.walls.findIndex(w => w.b[2] === first); city.walls.splice(at(street.first), 1); const end = city.walls[at(front.first)]; end.s[2] = Tokyo.facade.pages.indexOf('shutters'); end.u.splice(0, 3, ...rgb('#6f7874'));
      city.spots = city.spots.filter(s => s.lamp !== street.first);
      const H = new House(site, house), all = units.reduce((sum, [, w]) => sum + w, 0), scale = H.long / all; let u = 0; const ends = [];
      // Farther up on the left the street bends, and a roof over a front would look round the corner of the next house.
      for (const [kind, w, more = {}] of units) { const o = {...more, u0: u, u1: u + w * scale}; if (!known && left) o.lean = false; ends.push(o); KINDS[kind](H, o); u = o.u1; }
      // A thing stands at a share of the way through its unit. What hangs on the wall goes with it where the unit stands back.
      for (const [name, unit, share, out, more = {}] of things) { const {u0, u1, out: stands = 0} = ends[unit]; THINGS[name](H, u0 + (u1 - u0) * share, out < .2 ? out + stands : out, more); }
      lights.push(...H.done());
    }
    if (F.kerbs) kerbs(site, F.kerbs);
    return lights;
  }

  // ================ Shaders. city.js puts them into the program that draws everything but cars and walls.
  const NIGHT = `
const vec3 TILL[${TILL.length}]=vec3[${TILL.length}](${TILL.map(k => `vec3(${TILLS[k].map(v => v.toFixed(3))})`)});
// ---- A wall that has stood in the street for fifty years. vUv.y is how high a place lies above the pavement: there the rain splashes, and there it is wet.
vec3 oldFront(vec3 P,vec3 N,vec3 V,vec3 c,vec4 b,vec4 see,float ao){
  vec3 q=abs(vO);bool side=q.x>q.y&&q.x>q.z,flat_=q.y>q.z&&!side;vec2 t=side?vL.zy:flat_?vL.xz:vL.xy;vec4 s=stuff(vec3(t/b.z,b.y));float relief=texelFetch(uTable,ivec2(vMat,2),0).x;
  c*=s.r*2.;if(b.y>1.5&&b.y<4.5)c=mix(c,vec3(dot(c,GREY))*.62+.01,s.g*.7);
  vec4 rain=stuff(vec3(t.x/2.3+.37,t.y/6.1,14.));float up=vUv.y+.30*(noise(t*vec2(1.9,3.))-.5),big=noise(t*vec2(.5,.35)+vW.z*.21);
  c*=.80+.36*big;c*=1.-(flat_?0.:.55)*rain.g*(.35+.65*rain.b);float foot=flat_?0.:smoothstep(.62,.06,up);c*=1.-.52*foot;
  vec3 X=normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5)),U=vec3(0.,1.,0.);vec2 lean=(s.ba*2.-1.)*relief*.5;N=normalize(N+(flat_?vec3(lean.x,0.,lean.y):X*lean.x+U*lean.y));
  return light(P,N,V,c,mix(.80,.34,max(foot,.5*rain.g)*uWet),0.,ao,0.,see);}
// ---- A rolled shutter. vUv are metres on it from its lower left corner, and the whole number of sixteens before them says which one it is. Its slats are eight centimetres high; from far away they turn into an even tone.
float dented(vec2 p,vec2 size,vec4 r){
  vec2 a=(p-vec2(size.x*(.2+.6*r.x),.45+.6*r.y))*vec2(2.6,4.2),b=(p-vec2(size.x*r.w,.9+.9*r.z))*vec2(5.,8.);
  return noise(p*vec2(.8,1.6)+r.xy*40.)*.5+exp(-dot(a,a))*.55*step(.35,r.z)+exp(-dot(b,b))*.30;}
vec3 slats(vec3 P,vec3 N,vec3 V,vec3 c,vec4 see,float ao){
  float which=floor(vUv.x/16.);vec2 p=vec2(vUv.x-which*16.,vUv.y),size=vec2(vLamp2.x*255./40.,vLamp2.y*255./80.),w=max(fwidth(p),vec2(1e-4));vec4 r=hash4(vec2(which*3.7+1.,which*1.3+5.));
  float a=p.y/.080,fine=smoothstep(.60,.22,w.y/.080),wave=sin(a*6.2832),gap=smoothstep(.80,1.,cos(a*6.2832));
  vec2 e=vec2(.09,0.);float d0=dented(p,size,r);vec2 bent=vec2(dented(p+e.xy,size,r)-d0,dented(p+e.yx,size,r)-d0)/e.x;
  vec4 s=stuff(vec3(p/2.1+r.xy,12.)),rain=stuff(vec3(p.x/1.7+r.z,p.y/5.+r.w,14.));float edge=min(p.x,size.x-p.x);
  c*=(.62+.76*s.r)*(.82+.30*noise(p*vec2(.9,2.3)+r.zw*20.));c*=1.-.40*rain.g*(.4+.6*rain.b);
  // Rust: along the bar at the foot, where the slats run in their rails, and where somebody has kicked it.
  float old=noise(p*vec2(3.1,5.)+r.xy*30.)*.6+noise(p*vec2(11.,17.))*.4,where=exp(-p.y*3.4)*(.45+.75*r.x)+exp(-edge*13.)*.40+exp(-dot((p-vec2(size.x*.5,.32))*3.,(p-vec2(size.x*.5,.32))*3.))*.25;
  float rust=smoothstep(.62,.95,old*.62+where*.75);c=mix(c,vec3(.105,.043,.020)*(.6+.9*s.r),rust*.85);c*=1.-.35*exp(-p.y*5.);
  c*=1.-.62*gap*fine-.10*(1.-fine);
  vec3 X=normalize(cross(vec3(0.,1.,0.),N));N=normalize(N+vec3(0.,1.,0.)*(wave*.62*fine-bent.y*.20)-X*bent.x*.26);
  float wet=uWet*clamp(.25+.75*smoothstep(1.1,.1,p.y)+.4*rain.g,0.,1.);return light(P,N,V,c,mix(.58,.30,wet),.12,ao,0.,see);}
// ---- What lies in a lit room. vUv.x is the light that reaches a place, worked out when the room was built, and vUv.y how far behind the glass it lies. The look comes back through the pane, so breath and drops lie where they belong.
vec3 indoors_(vec3 P,vec3 N,vec3 V){
  int k=int(vLamp2.y*255.+.5);bool burns=(k&1)==1;vec4 mine=lampAt(vLamp.x);vec3 L=toned(TILL[k>>4],mine.rgb)*mine.a*uGlow.y,c=vTint.rgb;
#ifdef MIRROR
  return c*L*vUv.x*(burns?1.2:.75);
#else
  if(!burns)c*=.95+.10*noise(vL.xy*vec2(5.,3.)+vL.z*4.);vec3 seen=c*L*vUv.x*(burns?1.:.80);
  if(vUv.y>0.){
    float side=abs(V.x),t=vUv.y/max(side,.06);vec3 G=P+V*t;vec2 g=vec2(G.z,G.y);float fog=vLamp2.x,px=max(length(fwidth(g)),1e-4);
    // Where water ran down it has wiped the breath away. A run is a finger wide, so from afar only a paler tone is left of it.
    float column=floor(g.x/.17),h=hash(column*1.7+3.),run=smoothstep(.040,.012,abs(fract(g.x/.17)-.5-.25*(h-.5)+.05*sin(g.y*7.+h*30.)))*step(.55,h)*smoothstep(.06,.02,px);
    float low=noise(g*vec2(1.6,2.1))*.5+noise(g*vec2(4.3,3.7)+9.)*.2,f=clamp(fog*(1.15-.5*low)*(1.-.65*run),0.,.92);
    seen=mix(seen,L*mix(.24,.52,low),f);
    vec3 out_=vec3(sign(cameraPosition.x-P.x),0.,0.),r=reflect(-V,out_);float fres=.04+.96*pow(1.-side,5.);gather(G+out_*.3+r*9.,-r);vec3 there=gC;gather(G+out_*.3+r*20.,-r);seen=seen*(1.-fres)+(there+gC)*.022*fres+uHor*.4*fres;}
  return seen;
#endif
}
// ---- Water along the kerb. It comes down the hill at the pace of somebody walking, a finger deep, and shakes whatever it mirrors.
vec3 runnel(vec3 P,vec3 V,vec4 see){
  vec2 p=vUv;float px=max(fwidth(p.y),1e-4),run=uT*1.25,a=noise(vec2(p.x*24.,p.y*2.6-run*2.6))-.5,b=noise(vec2(p.x*47.+3.,p.y*6.1-run*7.))-.5,near=smoothstep(.12,.02,px);vec2 u=gl_FragCoord.xy/uView;
  vec3 c=vec3(.030)*dome(vec3(0.,1.,0.),see,1.);float f=.02+.98*pow(1.-clamp(V.y,0.,1.),5.);
#ifndef MIRROR
  c+=mirror(u+vec2(a*.006,b*.010)*near,mix(1.,.25,near),1.)*f*(.75+.9*b*near)*uWet;
#endif
  return c;}
`;
  // The branches of `main` in city.js. 18 a wall, 19 a shutter, 20 what lies in a room, 21 water along the kerb.
  const EARLY = 'if(does>19.5&&does<20.5){o=vec4(film(air(indoors_(vW,N,V),vW)),over(vW));return;}';
  const DRAW = 'if(does>17.5){vec3 k=does>20.5?runnel(vW,V,see):does>18.5?slats(vW,N,V,c*vTint.rgb,see,ao):oldFront(vW,N,V,c*vTint.rgb,b,see,ao);o=vec4(film(air(k,vW)),over(vW));return;}';
  return {make, NIGHT, EARLY, DRAW, KINDS, THINGS, TILLS};
})();
