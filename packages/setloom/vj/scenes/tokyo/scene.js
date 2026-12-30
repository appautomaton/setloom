/* SPDX-License-Identifier: AGPL-3.0-only */
// Tokyo, the scene: a side street that climbs a hill behind an elevated railway, seen from a footbridge at ten past six in the evening.
// It was composed first and is not there when the song begins. What stands where comes from layout.js and one seed.
// When it comes is asked of the plan of a creation, by the names in cues.ts. Metres; x to the right, y up, z towards the camera.
//
// The order counts everywhere in this file: every throw of the dice and every lamp, wall and piece depends on how many came before it.
Tokyo.scene = (() => {
  const {dice, EVER} = Tokyo, Q = Math.PI / 2, NEVER = 1e7, VIEW = {eye: [11.5, 21, 150], at: [2.6, 13.6, -6], tall: 42.5};

  // The ground. The street lies between two x around its axis, climbs from FOOT to END, and turns to the right on its way.
  // It is not part of a layout, because play.js drives the cars over it without knowing one.
  const STREET = [4, 19], AXIS = 11.5, RISE = .08, FOOT = -25, END = -236;
  const hill = z => Math.max(0, FOOT - z) * RISE, bend = z => 27 * Math.max(0, (-70 - z) / 166) ** 2;
  // The railway: how high its deck and its rails lie, how deep it is, and the z of its two tracks.
  const DECK = 6.4, TRACK = DECK + .5, DEEP = 8.8, NEAR = -2.5, FAR = -6.3;

  // The colour of lamps, as facade.js has it: 0 is a bulb, 1 a white tube.
  const BULB = [1, .60, .27], CREAM = [1, .80, .55], TUBE = [.84, .95, 1.08], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const heat = t => t < .5 ? mix(BULB, CREAM, t * 2) : mix(CREAM, TUBE, t * 2 - 1);

  // ================ Lamps. Each is written down with its place, and gets the second in which it goes on at the end, when all of them are known.
  function light(site, ids, level, more = {}) {
    const lamp = {ids: [].concat(ids), level, at: null, kind: 'lamp', x: 0, y: 0, z: 0, group: 15, ...more};
    site.lights.push(lamp); return lamp;
  }

  // Somebody is at home. A wall gives the number of its first window; whole rooms are lit, and offices floor by floor.
  // A dark room in a front is kept as a spare.
  // `base` is the number of its first floor in the house, `face` what all its lamps have in common.
  function windows(site, wall, style, share, {floors = 0, low = .45, high = 1, rows = []}, base, face) {
    const {R, G} = site, room = Math.max(1, {...Tokyo.facade.PLAIN, ...Tokyo.facade.BOOK[style]}.room[0]);
    for (let f = 0; f < wall.floors; f++) {
      const whole = rows.includes(f + base) || R.yes(floors), line = [];
      for (let b = 0; b < wall.bays; b += room) {
        const on = R.yes(whole ? .88 : share); if (!on && face.face !== 'front') continue;
        const level = on ? low + (high - low) * R() ** 1.4 : .62, along = (b + room / 2) * wall.bay;
        const ids = Array.from({length: Math.min(room, wall.bays - b)}, (_, i) => wall.first + f * wall.bays + b + i);
        const lamp = {
          ...face, w: room * wall.bay, h: wall.floor, kind: whole ? 'row' : 'room', floor: f + base, group: on ? Math.floor(G() * 6) : 15,
          x: face.x + Math.cos(face.turn) * along, y: face.y + (f + .5) * wall.floor, z: face.z - Math.sin(face.turn) * along,
          built: face.ready((f + base) / face.high * face.tall),
        };
        if (on) line.push(light(site, ids, level, lamp)); else site.spare.push({ids, level, at: null, ...lamp});
      }
      if (whole) for (const lamp of line) lamp.line = line;
    }
  }

  // All the windows of a house. On its sides fewer people are at home than in front.
  function people(site, h, share, how = {}, key = '') {
    let base = 0;
    for (const t of h.tiers) {
      const first = base; base += t.floors; if (t.style === 'front' || t.style === 'shutters') continue;
      const side = t.side ?? 'side', common = {key, ready: h.when, high: h.floors, tall: h.top - h.y, y: t.y};
      windows(site, t.front, t.style, share, how, first, {...common, x: t.x, z: t.z, turn: 0, face: 'front'});
      windows(site, t.left, t.leftStyle ?? side, share * .8, how, first, {...common, x: t.x, z: t.z - t.d, turn: -Q, face: 'left'});
      windows(site, t.right, t.rightStyle ?? side, share * .8, how, first, {...common, x: t.x + t.w, z: t.z, turn: Q, face: 'right'});
    }
  }

  // A shop that is open: its rooms are lit, and it shines on the pavement before it. `wall` is what city.wall gave; how white its lamps are stands in its seed.
  function openShop(site, wall, {at: [x, y, z], turn = 0, w, h, level = 1, power, key}) {
    const [low, high] = Tokyo.facade.BOOK.front.warm, rgb = heat(low + (high - low) * (wall.seed * 3 % 1));
    const at = [x + Math.sin(turn) * .05, y + h / 2 + .1, z + Math.cos(turn) * .05];
    site.city.spot({at, turn, half: [w / 2, h / 2, .1], rgb, lamp: wall.first, power});
    return light(site, Array.from({length: wall.bays}, (_, i) => wall.first + i), level, {kind: 'shop', key, x, y, z});
  }

  function streetLamp(site, x, y, z, {kind, size = 1, power = 420, turn = 0, born = EVER}) {
    const {lamp} = site.city.put('lamp', {at: [x, y, z], turn, tint: '#5f6a67', born, take: 1.1, lamp: true, size});
    const at = [x + Math.sin(turn) * 1.5 * size, y + 7.05 * size, z + Math.cos(turn) * 1.5 * size];
    site.city.spot({at, turn, half: [.14, .02, .25], way: [0, -1, 0], area: 1, rgb: heat(.45), lamp, power});
    return light(site, lamp, 1, {kind, x, y, z});
  }

  // The number of a lamp that is not a thing of its own: its body lies under the ground.
  const hiddenLamp = site => site.city.put('manhole', {at: [0, -9, 0], lamp: true}).lamp;

  // ================ Houses.
  const sided = tier => ({...tier, leftStyle: tier.left, rightStyle: tier.right});

  // A scaffold before one wall of a house, for as long as it is built.
  function scaffold(site, h, side, seed, deep = h.d) {
    const {x, y, z, w, born, step, floors} = h, tall = h.top - y;
    const at = {front: [x, y, z], right: [x + w, y, z], left: [x, y, z - deep]}[side], turn = {front: 0, right: Q, left: -Q}[side];
    site.scaffolds.push(Tokyo.works.scaffold({at, turn, w: side === 'front' ? w : deep, h: tall, floor: tall / floors, born, step, floors, seed}));
  }

  // A house of the layout, or one like it. `built` is its first second and the seconds for a floor; without it, it has always stood there.
  function house(site, key, {x, w, d, z, tiers, people: share, lamps, scaffold: sides = [], dress = {}, roof = {}, built, y = hill(z), ...more}) {
    const {city} = site, [born, step] = built ?? [EVER, 0];
    const h = Tokyo.house.make(city, {at: [x, y, z], w, d, tiers: tiers.map(sided), seed: x * 3.1 + z, born, step, ...more});
    if (dress) Tokyo.dress(city, h, dress);
    if (roof) Tokyo.roof.furnish(city, h, roof);
    people(site, h, share, lamps, key);
    if (built) for (const side of sides) scaffold(site, h, side, x * .13 % 1);
    h.free = born + step * (h.floors + 7);   // The second in which its scaffold is gone.
    h.key = key;
    return h;
  }

  // A picture hides what is behind it, and it is a lamp.
  function board(site, name, [x, y, z], o, at = [x, y, z]) {
    const b = Tokyo.signs.board(site.city, name, {at, ...o});
    site.pictures.push([x - b.w / 2, y, z, x + b.w / 2, y + b.h, z + .4]);
    return b;
  }

  // When a picture is put up: piece by piece, and every piece has a note of its own. That begins when the scaffold is gone.
  // The frame comes first, half a bar before.
  function pasting({cues}, h, name, [columns, rows]) {
    const strokes = cues.find(`born.pictures.${name}`); if (!strokes) return {born: EVER};
    const next = Tokyo.queue(strokes.filter(t => t >= h.free - 1e-3 && t < h.free + 16 * cues.bar), cues.bar);
    const when = Array.from({length: columns * rows}, () => next.next());
    return {born: Math.max(h.free, when[0] - cues.beat * 2), panels: [columns, rows, when]};
  }

  function wallPicture(site, h, name, across, up, pieces, size) {
    const x = h.x + across, y = h.y + up, z = h.z;
    const {lamp} = board(site, name, [x, y, z], {seed: 0, take: .6, ...pasting(site, h, name, pieces), ...size}, [x, y, z + .02]);
    light(site, lamp, 1, {kind: 'sign', key: name, x, y, z});
  }

  function roofSign(site, h, name, across, w, legs, lights) {
    const [W, H] = Tokyo.signs.size(name), born = site.born(`pictures.${name}`), x = h.x + across, y = h.top, z = h.z - 1.2;
    Tokyo.roof.frame(site.city, {at: [x, y, z], w: w * .96, h: H * w / W * .96, foot: legs, born: born - 1.2});
    const {lamp} = board(site, name, [x, y + legs, z], {w, born, lights}, [x, y + legs, z + .02]);
    light(site, lamp, 1, {kind: 'sign', key: name, x, y, z});
  }

  // Houses with a name, one after the other, and then what hangs on their walls and stands on their roofs.
  function namedHouses(site, table) {
    const {pictures, roofSigns} = site.layout, houses = {};
    for (const [key, plan] of Object.entries(table)) houses[key] = house(site, key, {...plan, built: site.cues.find(`born.houses.${key}`)});
    for (const [key, ...picture] of pictures) if (houses[key]) wallPicture(site, houses[key], ...picture);
    for (const [key, ...sign] of roofSigns) if (houses[key]) roofSign(site, houses[key], ...sign);
  }

  // ================ The avenue. The ground and the first lamp are all there is when the song begins.
  function ground({city, layout}) {
    for (const [stuff, tint, [x0, z0, x1, z1], y] of layout.ground) {
      if (stuff === 'kerb') Tokyo.street.kerb(city, [x0, z0], [x1, z1]); else Tokyo.street.field(city, stuff, tint, [x0, z0, x1, z1], y);
    }
    city.block(-90, -1, -400, 90, -.2, 60);
  }

  const things = ({city, born}, table) => { for (const [part, cue, at, more] of table) city.put(part, {at, born: born(cue), ...more}); };

  // The railing, piece by piece outwards from the lamp, and then the few things around it.
  function besideTheLamp(site) {
    const {city, layout, queue} = site, {from, to, gaps, middle} = layout.railing.left, bells = queue('railing'), lids = queue('lids'), xs = [];
    for (let x = from; x <= to; x += 2) if (!gaps.includes(x)) xs.push(x);
    for (const x of xs.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))) city.put('guard', {at: [x, .15, 3.3], born: bells.next(), take: .7});
    things(site, layout.atTheLamp);
    for (const [x, z] of layout.lids) city.put('manhole', {at: [x, .005, z], born: lids.next()});
  }

  // Poles and their wires, two more lamps, and the railing at the right. Every second stroke sets a pole.
  function poles(site) {
    const {city, layout, queue} = site, strokes = queue('poles'), thread = queue('cables'), {from, to} = layout.railing.right;
    for (const x of layout.poles) { strokes.next(); city.put('pole', {at: [x, .1, 2.9], born: strokes.next(), take: .9}); }
    for (const [a, b, seed] of layout.cables) { thread.next(); Tokyo.street.wires(city, [a, .1, 2.9], [b, .1, 2.9], {seed, born: thread.next()}); }
    for (const x of layout.avenueLamps) streetLamp(site, x, .15, 3.1, {born: strokes.next(), kind: 'avenue'});
    for (let x = from; x <= to; x += 2) city.put('guard', {at: [x, .15, 3.3], born: strokes.next(), take: .5});
  }

  function vending(site) {
    const {city, layout, queue} = site, strokes = queue('vending');
    for (const [name, x] of layout.vending) {
      const {lamp} = city.put(name, {at: [x, .15, -1.05], born: strokes.next(), lamp: true});
      light(site, lamp, 1, {kind: 'vend', key: name, x, y: 1, z: -1});
      city.spot({at: [x, 1.15, -.55], half: [.48, .8, .05], rgb: [.92, .95, .95], lamp});
    }
  }

  function parked({city, layout, queue}) {
    const strokes = queue('parked');
    for (const [x, n, seed] of layout.parked) Tokyo.street.bikes(city, {at: [x, .15, .6], n, seed, born: strokes.next()});
  }

  function signals(site) {
    const {city, layout, queue} = site, strokes = queue('signals');
    for (const [x, turn, key] of layout.signals) {
      const {lamp} = city.put('signal', {at: [x, .15, 2.9], turn, tint: '#8f9793', born: strokes.next(), take: .9, lamp: true});
      light(site, lamp, 1, {kind: 'signal', key, x, y: 5, z: 3});
      if (key === 'front') city.spot({at: [x + 2.31, 5.71, 3.2], half: [.13, .13, .05], rgb: [.08, .95, .70], lamp, power: 14, area: .3});
    }
  }

  function trees(site) {
    things(site, site.layout.trees);
    const {lamp: [x, y, z], at, way} = site.layout.glint, lamp = hiddenLamp(site);
    light(site, lamp, 1, {kind: 'avenue', x, y, z});
    site.city.spot({at, half: [.2, .1, .2], way, area: 1, rgb: heat(.35), lamp, power: 60});
  }

  // Each stroke paints one stripe, first of the crossing before the street and then of the one over the avenue.
  function paint({city, layout, born, queue}) {
    const roll = queue('crossing');
    for (const [count, [x0, z0, x1, z1], [dx, dz]] of layout.crossings) for (let i = 0; i < count; i++) {
      const stripe = [x0 + i * dx, z0 + i * dz, x1 + i * dx, z1 + i * dz];
      Tokyo.street.field(city, 'mark', '#e9e8e2', stripe, .02, {born: roll.next(), take: .25});
    }
    for (const [where, more] of layout.lines) Tokyo.street.line(city, where, {born: born('lines'), ...more});
  }

  // ================ The railway.
  // Where an arch is: the x at which it begins, and the name of the beam that lies on it. They are counted from left to right, over the street.
  function arch({viaduct: {bay, left, right}}, i) {
    const j = i - left.bays;
    return j < 0 ? {x: left.from + i * bay, beam: `left beam ${i}`} : {x: right.from + j * bay, beam: `right beam ${j}`};
  }

  // Each stroke sets one column or one beam, in the order of the layout, or the bridge. Gives the second of every piece by its name.
  function viaduct({city, layout, cues, queue}) {
    const {bay, order, piers, bridge, ...rows} = layout.viaduct, kick = queue('viaduct'), when = {}, place = {y: DECK, z0: 0, deep: DEEP};
    for (const piece of order) when[piece] = kick.next();
    // rail.frames asks for columns, beams, and what is laid on a beam. That comes a beat later.
    const second = side => (i, kind) => kind === 0 ? when[`${side} column ${i}`] : when[`${side} beam ${i}`] + (kind === 2 ? cues.beat : 0);
    for (const side of ['left', 'right']) {
      const {from, bays} = rows[side];
      Tokyo.rail.frames(city, {...place, x0: from, x1: from + bays * bay, bay, when: second(side), take: .9});
    }
    for (const side of ['left', 'right']) Tokyo.rail.pier(city, {...place, x: piers[side], born: when[`${side} pier`], way: side === 'left' ? 1 : -1});
    Tokyo.rail.girder(city, {...place, x0: bridge[0], x1: bridge[1], born: when.bridge, tint: '#5f7369'});
    city.block(rows.left.from, DECK - 1, -DEEP, rows.right.from + rows.right.bays * bay, DECK, 0);
    return when;
  }

  // What only a city of the night has behind the bridge, where somebody walks past: the two house walls at the corner stand on concrete from the same boards as the piers, with what is fixed to such a wall,
  // and each gutter under the bridge has its grating. It throws no dice and hangs no lamp, so nothing else changes its place.
  function corner({city}, beams) {
    if (!Tokyo.rail.dark(city)) return;
    for (const [x, way, z0, z1] of [[STREET[0], 1, -16.5, -28.9], [STREET[1], -1, -16.0, -29.3]]) city.build({at: [x, 0, 0], born: beams.bridge, take: .7, grow: 'y'}, m => {
      const mid = (z0 + z1) / 2, long = z0 - z1, out = k => way * k;
      m.of('raw').box(out(.03), 0, mid, .06, 3.30, long, {soft: .015}).box(out(.07), 3.30, mid, .16, .10, long + .1, {soft: .02}).box(out(.09), 0, mid, .10, .34, long, {soft: .02});
      const pipe = (z, r) => { m.of('iron').pipe([[out(.10 + r), .12, z], [out(.10 + r), 6.6, z]], r, 9); for (let y = .6; y < 6.4; y += .9) m.box(out(.08 + r), y, z, r * 2 + .04, .035, r * 2 + .05); };
      if (way > 0) {// A door that is never used, under a sheet of steel.
        const z = -22.3; pipe(-17.6, .045); m.of('iron').box(out(.09), .16, z, .08, 2.12, 1.06); m.of('dark').box(out(.10), .20, z, .09, 2.02, .92); m.of('zinc').box(out(.17), 1.10, z + .36, .05, .13, .03); m.of('raw').box(out(.28), 0, z, .44, .16, 1.24, {soft: .02}); m.of('iron').box(out(.32), 2.42, z, .56, .03, 1.30).box(out(.58), 2.36, z, .02, .09, 1.30);
      } else {// The grille of a machine room, and a drain from the roof.
        const z = -20.4; pipe(-17.2, .055); pipe(-26.5, .045); m.of('iron').box(out(.10), 1.62, z, .10, .06, 1.42).box(out(.10), 2.42, z, .10, .06, 1.42); for (const e of [-.68, .68]) m.box(out(.10), 1.62, z + e, .10, .86, .06); m.of('black').box(out(.065), 1.66, z, .02, .78, 1.34); m.of('iron'); for (let i = 0; i < 8; i++) m.bar([out(.10), 1.72 + i * .092, z - .66], [out(.10), 1.72 + i * .092, z + .66], .075, .010, [way * .5, 1, 0]);
      }
    });
    for (const z of [-2.2, -6.6]) for (const x of [5.12, 17.88]) city.put('drain', {at: [x, .004, z], turn: Q, size: [1, 1, .8], tint: '#77756f', born: beams.bridge});
  }

  function rails({city, layout, queue}) {
    const [from, to] = layout.viaduct.rails, strokes = queue('track');
    const next = () => strokes.left() > 0 ? strokes.next() : strokes.list.at(-1) ?? EVER;
    for (let x = from; x <= to; x += 5) for (const z of [NEAR, FAR]) city.put('track', {at: [x, TRACK, z], born: next(), take: .4});
  }

  function masts({city, layout, born, queue}) {
    const {masts, wires} = layout.viaduct, strokes = queue('masts'), across = [...masts].sort((a, b) => a - b), xs = [wires[0], ...across, wires[1]];
    for (const x of masts) Tokyo.rail.gantry(city, {x, y: TRACK, z0: -.55, z1: -8.25, foot: .45, born: strokes.next()});
    for (const z of [NEAR, FAR]) {
      for (const x of across) city.put('arm', {at: [x, TRACK, z], born: born('arms')});
      Tokyo.rail.wires(city, {xs, y: TRACK, z, born: born('wires')});
    }
  }

  // The walls that close the arches. In the morning all shops are behind shutters, and each opens at an hour of its own. An arch without a shop never opens.
  // What is sold and how white the lamps are stands in the seed of the wall.
  function arches({city, layout, cues, born, time, queue}, beams) {
    const strokes = queue('arches'), shutters = cues.has('born.opens'), arcade = [], w = layout.viaduct.bay - .84;
    const shops = Object.fromEntries(Object.entries(layout.shops).map(([name, shop]) => [shop.arch, {name, ...shop}]));
    for (const i of layout.archOrder) {
      const [style, tint, tint2] = layout.arches[i], {x: from, beam} = arch(layout, i), x = from + .42, shop = shops[i];
      const start = Math.max(strokes.next(), beams[beam] + cues.beat), seed = shop ? (shop.goods + Math.min(.98, shop.white)) / 3 : i * .37 % 1;
      const opens = shutters ? shop ? born(`opens.${shop.name}`) : NEVER : 0, shuts = shop ? time(`born.shuts.${shop.name}`, NEVER) : NEVER;
      const wall = city.wall({
        at: [x, 0, -1.25], w, h: 5.42, floor: 5.42, style, tint, tint2, bays: style === 'under' ? 1 : 3, seed,
        born: start, step: 1.5, falls: true, opens, shuts, room: shop ? {name: shop.name, own: heat(.10 + .45 * shop.white).map(v => v * 1.25)} : null,
      });
      arcade[i] = {x: x + w / 2, w, wall};
    }
    return arcade;
  }

  // A shop under an arch: its rooms, its name over the door, and a cloth or an awning that comes out when it opens.
  function shops(site, arcade) {
    const {city, layout, born, time, queue} = site, strokes = queue('boards');
    for (const [name, {arch: i, w, y, power, cloth, awning, stripe}] of Object.entries(layout.shops)) {
      const {x, w: wide, wall} = arcade[i], opens = born(`opens.${name}`), at = [x, y, -1.2];
      openShop(site, wall, {at: [x, .1, -1.2], w: wide - .3, h: 3.0, power, key: name});
      const {lamp: sign} = Tokyo.signs.board(city, name, {at, w, born: strokes.next()}); light(site, sign, 1, {kind: 'sign', key: name, x, y, z: -1.2});
      if (awning) city.above(sign);
      if (cloth) {
        const [picture, across, width] = cloth, gone = time(`born.shuts.${name}`, NEVER) - .6;
        const {lamp} = Tokyo.signs.noren(city, picture, {at: [x + across, 2.5, -1.12], w: width, born: opens + 2.6, gone, seed: i});
        light(site, lamp, .9, {kind: 'cloth', key: name});
      }
      if (awning) Tokyo.fit.awning(city, {at: [x, 3.1, -1.2], born: opens + 2.2}, wide - .8, {tint: awning, stripe, out: 1.1, drop: .5, shut: stripe ? .55 : 1});
    }
  }

  function lanterns(site, arcade) {
    const {arch: i, count, from, step} = site.layout.lanterns, {x} = arcade[i], strokes = site.queue('lanterns');
    for (let k = 0; k < count; k++) {
      const {lamp} = Tokyo.signs.lantern(site.city, 'chochin', {at: [x + from + k * step, 3.62, -.72], h: .74, born: strokes.next(), seed: k});
      light(site, lamp, .8 + .2 * site.R(), {kind: 'paper', key: k, x, y: 3.2, z: -.7});
    }
  }

  // The small things: a pipe at every column, and a box or a meter with its cables, by turns.
  function fittings({city, layout, queue}, arcade) {
    const strokes = queue('fittings'), {columns, coolers} = layout.fittings;
    for (const i of columns) {
      const {x} = arch(layout, i);
      Tokyo.fit.pipe(city, {at: [x + .22, .15, -.16], seed: i, born: strokes.next()}, DECK - 1.2, {r: .055, tint: '#8f9490'});
      if (i % 2) { city.put('panelbox', {at: [x - .05, 1.1, -.17], born: strokes.next(), tint: '#c9c5ba'}); continue; }
      city.put('meter', {at: [x - .20, 1.5, -.17], born: strokes.next()});
      Tokyo.fit.cables(city, {at: [x - .34, 1.9, -.17], seed: i, born: strokes.next()}, 3.2, 3);
    }
    for (const i of coolers) city.put('acwall', {at: [arcade[i].x + arcade[i].w / 2 - 1.2, 3.9, -1.2], born: strokes.next()});
  }

  // ================ The street. It turns to the right as it climbs, so the houses on its left show their faces one behind the other.
  // The hill itself: bare plots, on which the houses will stand. They lie there from the beginning, in the mist.
  function plots(city) {
    city.build({at: [0, 0, 0], tint: '#8f8a7e'}, m => {
      m.of('cast');
      for (let i = 0; i < 40; i++) {
        const z = -16 - i * 6, back = z - 6, y = hill(z) - .12, up = hill(back) - .12;
        m.quad([-70, y, z], [100, y, z], [100, up, back], [-70, up, back]);
      }
    });
  }

  // A strip along the street, in pieces that follow its climb and its bend. `every`: only one piece in so many is there.
  function lane(city, rolled, [stuff, tint, a, b, z0, z1, y, [long, every] = [6, 1]]) {
    const n = Math.ceil((z0 - z1) / long), at = k => z0 + (z1 - z0) * k / n;
    for (let i = 0; i < n; i += every) {
      const from = at(i), to = at(i + 1);
      city.build({at: [0, 0, from], tint, born: rolled(from), take: .5, grow: 'z', seed: a}, m => {
        m.of(stuff);
        for (let j = 0; j < 3; j++) {
          const p = from + (to - from) * j / 3, q = from + (to - from) * (j + 1) / 3, corner = (x, z) => [x + bend(z), hill(z) + y, z - from];
          m.quad(corner(a, p), corner(b, p), corner(b, q), corner(a, q));
        }
      });
    }
  }

  // The asphalt rolls uphill, and with it comes all that lies on it. Then the land behind the hill.
  function road(site) {
    const {city, layout, born, queue} = site, {list} = queue('road'), last = list.length - 1;
    const rolled = z => list[Math.min(last, Math.max(0, Math.floor((z + 16) / (END + 16) * list.length)))] ?? EVER;
    for (const strip of layout.lanes) lane(city, rolled, strip); site.rolled = rolled;
    // A camera of the night comes close to the lids, so there they lie as steep as the road. By day they lie level, and nobody sees it.
    for (const [x, z] of layout.streetLids) {
      const lid = {at: [x + bend(z), hill(z) + .012, z], size: 1.15, born: rolled(z) + .3};
      if (city.light === 'night') city.build(lid, m => m.at([0, 0, 0], q => Tokyo.parts.manhole.make(q), Math.atan(RISE), 'x')); else city.put('manhole', lid);
    }
    Tokyo.street.field(city, 'cast', '#5b5c5b', [-400, city.light === 'night' ? -540 : -760, 420, -60], -1.4, {born: born('land'), rise: z => Math.min(hill(z), 15)});
  }

  // A lamp every seventeen metres, left and right by turns.
  function streetLamps(site) {
    const strokes = site.queue('streetLamps');
    for (let z = -26, side = -1; z > END; z -= 17, side = -side) {
      streetLamp(site, AXIS + bend(z) + side * 5.8, hill(z) + .1, z, {kind: 'street', turn: -side * Q, born: strokes.next(), power: 620, size: .74});
    }
  }

  // Both sides of the street, first the left (-1) and then the right (1), from near to far until it ends.
  function streetHouses(site) {
    for (const side of [-1, 1]) for (let z = -30.4, k = 0; z > END + 8; k++) z -= streetHouse(site, side, k, z);
  }

  // One house. It looks at the street with its side and at the camera with its front. Gives how deep it is.
  function streetHouse(site, side, k, z) {
    const {city, layout: {streetHouses: {styles, tints}, paints}, R, cues} = site, left = side < 0, i = left ? k : k + 1, w = 13;
    const deep = R.in(9, 14), mid = z - deep * .5, edge = STREET[left ? 0 : 1] + bend(mid), x = left ? edge - w : edge, y = hill(mid) - .3;
    const style = styles[(i * 2 + (left ? 0 : 3)) % styles.length], tint = tints[(i * 3 + (left ? 0 : 4)) % tints.length];
    const tall = left ? R.in(8, 14) * (z < -140 ? .55 : 1) : R.in(10, 19), floors = Math.max(1, Math.round(tall / Tokyo.facade.BOOK[style].floor));
    // They begin one after the other from near to far, each on a stroke, and those on the right half a bar later.
    const row = cues.find('born.street'), due = row && row.from + (-30.4 - z) / 206 * (row.to - row.from) + (left ? 0 : .5 * cues.bar);
    const h = Tokyo.house.make(city, {
      at: [x, y, z], w, d: deep - .3, seed: z * 1.7 + side, born: row ? cues.after(row.strokes, due) : EVER, step: row ? row.floor : 0,
      tiers: [
        {style: 'front', floors: 1, tint: '#8d8880', left: 'front', right: 'front', floor: 3.6},
        {style, floors, tint, tint2: style === 'flatsBars' ? paints.flatsBars[1] : tint, left: style, right: style},
      ].map(sided),
    });
    people(site, h, .62, {low: .3}, 'street');
    if (z > -130) Tokyo.roof.furnish(city, h, {rich: .5, rail: z > -80});
    if (row && z > -150) for (const wall of ['front', left ? 'right' : 'left']) scaffold(site, h, wall, k * .37 % 1, deep);
    const place = {left, edge, y, mid, deep, turn: left ? Q : -Q};
    const shop = streetShop(site, h, place); site.street.push({h, left, edge, shop}); streetSign(site, h, k, place);
    // Nothing uses these four throws of the dice. They were for a second sign on the near houses, and without them all that comes after would look different.
    if (i > 1 && z > -110) for (let n = 0; n < 4; n++) R();
    return deep;
  }

  // On the ground floor is a shop, and most of them are open. On the left one also looks into it from the front. Gives the lamp of the shop, if there is one.
  function streetShop(site, h, {left, edge, y, mid, deep, turn}) {
    const {R} = site, {front, left: toLeft, right: toRight} = h.tiers[0];
    // Nothing uses the throw for each window either, and it stays for the same reason.
    const panes = Array.from({length: left ? front.bays : 0}, (_, i) => { R(); return front.first + i; });
    if (R.yes(.86)) {
      const at = [edge, y + .3, mid];
      const lamp = openShop(site, left ? toRight : toLeft, {at, turn, w: deep - 1, h: 2.4, level: R.in(.75, 1), power: 3.6, key: 'street'}); lamp.ids.push(...panes); return lamp;
    }
    return panes.length ? light(site, panes, .85, {kind: 'shop', key: 'street', x: edge, y: y + 1, z: h.z}) : null;
  }

  // The sign that stands out from a house comes on a stroke after the house is done. A few stay dark.
  function streetSign(site, h, k, {left, edge, y, turn}) {
    const {city, layout, R, cues} = site;
    const tall = R.in(3.6, 5.2), up = R.in(0, 1.8), works = R.yes(.92), level = R.in(.7, 1), name = layout.streetSigns[left ? 'left' : 'right'][k];
    if (!name) return;
    const size = tall * (Tokyo.signs.size(name)[1] < 4.05 ? .8 : 1), signs = cues.find('born.blades');
    const born = signs ? cues.after(signs.strokes, Math.min(signs.until, h.done + (h.z > -150 ? 7 : 3.4) * h.step)) : EVER;
    const {lamp} = Tokyo.signs.blade(city, name, {at: [edge, y + 3.9 + up, h.z - 2.2], turn, h: size, born, take: .5});
    if (works) light(site, lamp, level, {kind: 'blade', key: name, x: edge, y: y + 5, z: h.z, group: 6 + k % 8});
  }

  function streetPoles({city, layout, queue}) {
    const strokes = queue('hillPoles'), at = z => [17.6 + bend(z), hill(z), z];
    for (const z of layout.streetPoles) {
      const born = strokes.next();
      city.put('pole', {at: at(z), turn: Q, born, take: .9});
      Tokyo.street.wires(city, at(z), at(z - 29), {turn: Q, seed: z + 200, born: born + 2});
    }
  }

  // ================ The city behind. Wide and narrow, high and low, and most of it dark. It comes out of the haze one row after the other.
  // Where to try next when a house from x to x + w would stand in the way, or null when the place is free.
  // `z0` is the line of the row, `z` where the house stands.
  function blocked(x, w, z, z0, closes, avenue) {
    // As seen by the camera, no far house stands in the gap at the end of the street.
    const [, , eye] = VIEW.eye, [, , plane] = VIEW.at, near = (eye - plane) / (eye - z), seen = x => AXIS + (x - AXIS) * near;
    if (z0 < -90 && seen(x + w) > 9.6 && seen(x) < 18) return x + 3;
    // And none stands on the street or in the houses along it. At night the street goes on over the hill, as the avenue of far.js, so the rows that close the view leave it free.
    const [left, right] = STREET.map(edge => edge + bend(z0)), on = 38 - (z0 + 240) * .059;
    if (closes && avenue && x + w > on - 16 && x < on + 16) return on + 16.2;
    return !closes && x + w > left - 13.2 && x < right + 13.2 ? right + 13.4 : null;
  }

  function row(site, [name, from, to, z0, lowest, highest, {rich, spread = 6, wide = [7, 16], closes = false, scaffold}]) {
    const {R, city, layout: {paints}} = site, styles = Object.keys(paints), span = site.cues.find(`born.rows.${name}`);
    for (let x = from; x < to;) {
      const w = R.in(...wide), style = R.of(styles), z = z0 + R.in(-spread, 0), next = blocked(x, w, z, z0, closes, city.light === 'night');
      if (next !== null) { x = next; continue; }
      const tall = lowest + (highest - lowest) * R() ** 1.6, [tints, tint2] = paints[style], tint = R.of(tints);
      const floors = Math.max(3, Math.round(tall / Tokyo.facade.BOOK[style].floor)), stepped = R.yes(.3) && w > 9;
      const tiers = stepped ? [{style, floors: floors - 2, tint, tint2}, {style, floors: 2, tint, tint2, inset: 1.6}] : [{style, floors, tint, tint2}];
      // Within a row they begin in no order one could see: the golden section spreads them over its time.
      const built = span ? [span[0] + (span[1] - span[0]) * ((site.n++ * .618) % 1), span[2]] : null;
      const office = ['ribbon', 'curtain', 'curtainPale', 'metal'].includes(style), lamps = {floors: office ? .22 : 0, low: .3, high: .95};
      const h = house(site, `row${z0}`, {x, w, d: 13, z, tiers, people: .24, lamps, scaffold, dress: null, roof: null, built, y: city.light === 'night' ? Tokyo.far.lie(z) : hill(z)});
      if (rich) Tokyo.roof.furnish(city, h, {rich, rail: rich > .6, lift: R.yes(.35)});
      x += w + R.in(.2, 2.4);
    }
  }

  // The towers are the last to come, floor by floor and already lit. Gives their red lamps and the cranes that build them.
  function towers(site) {
    const {city, layout, cues, time} = site, born = cues.find('born.towers'), long = time('born.towerTake', 0), reds = [], cranes = [];
    for (const [i, [x, z, w, d, tall, style, tint, tint2, crane]] of layout.towers.entries()) {
      const f = Tokyo.facade.BOOK[style].floor, floors = Math.round(tall / f), start = born?.[i] ?? EVER, step = long / floors, flats = style === 'towerFlats';
      const tier = sided({style, floors, tint, tint2, left: style, right: style});
      const t = Tokyo.house.make(city, {at: [x - w / 2, 0, z], w, d, rim: 4, seed: x + z, born: start, step, tiers: [tier]});
      people(site, t, flats ? .3 : .16, {floors: flats ? 0 : .28, low: .4}, 'tower');
      city.build({at: [x, t.top, z - d / 2], tint, born: t.done, take: .4, grow: 'y', seed: x}, m => {
        m.of('cast').box(-w * .08, 0, 0, w * .56, 7, d * .5).box(w * .22, 0, 2, w * .16, 10, d * .3);
      });
      for (const side of [-1, 1]) {
        const at = [x + side * w * .46, t.top + 4, z];
        const {lamp} = city.build({at, born: t.done, take: .3, lamp: true}, m => m.of('tail').box(0, 0, 0, 1.3, 1.3, 1.3));
        reds.push(light(site, lamp, 1, {kind: 'red', x, y: t.top, z, built: t.done + .5}));
      }
      if (born && crane) cranes.push({x: x + w * .1, z: z - d * .5, floors, f, born: start, step, scale: 1.25});
    }
    return {reds, cranes};
  }

  // The post of the crane in the town. The part has none, because on a tower one does not see it.
  function cranePost(city, {fixed, from, to}) {
    city.build({at: [0, 0, 0], run: 13, born: from, gone: to, take: 1.4, grow: 'y'}, m => {
      const r = .55, top = -6 * .62; m.of('amber');
      for (const [x, z] of [[-r, -r], [r, -r], [r, r], [-r, r]]) m.bar([x, -fixed, z], [x, top, z], .14);
      for (let y = -fixed; y < top - 1; y += 1.5) m.bar([-r, y, r], [r, y + 1.5, r], .08).bar([r, y, r], [r, y + 1.5, -r], .08);
    });
  }

  // play.js turns the cranes: the first is run 13, and so on. The one behind the first row stands before those on the towers in the list.
  function cranes({city, layout, cues}, onTowers) {
    const span = cues.find('born.crane'), all = [...span ? [{...layout.crane, from: span[0], to: span[1]}] : [], ...onTowers];
    all.forEach((c, i) => city.put('crane', {
      at: [0, 0, 0], run: 13 + i, size: c.scale ?? .62, born: c.from ?? c.born - 1.5, gone: c.to ?? c.born + c.step * c.floors + 9, take: 1.4,
    }));
    if (span) cranePost(city, all[0]);
    return all;
  }

  // ================ What only a night has: neon, and the city behind the city. They come last and take no throw of the dice, so no other hour can tell that they are here.
  // A sign on a house hangs there as soon as its scaffold is gone, and one along the hill as soon as the house behind it stands.
  function neon(site) {
    const {city, layout, cues} = site; if (city.light !== 'night' || !layout.neon) return;
    const {lights, boxes} = Tokyo.neon.hang(city, layout.neon, (name, {house: key, side, x, z, up, out = 0, roof = false}, {w, h: tall}) => {
      const told = cues.find(`born.neon.${name}`);
      if (key) {
        const h = city.houses.find(q => q.key === key), born = told ?? h.free;
        if (roof) Tokyo.roof.frame(city, {at: [h.x + x + w / 2, h.top, h.z + out - .3], w: w * .98, h: tall, foot: up, born: born - 1.2, tint: '#4d5355', walk: w > 3});
        return {at: [h.x + x, (roof ? h.top : h.y) + up, h.z + out], born};
      }
      const left = side === 'left', edge = STREET[left ? 0 : 1] + bend(z), h = city.houses.find(q => z < q.z && z > q.z - q.d && Math.abs((left ? q.x + q.w : q.x) - edge) < 2);
      return {at: [left ? edge + .4 : edge - .4 - w, hill(z) + up, z], born: told ?? (h ? h.done : EVER)};
    });
    site.lights.push(...lights); site.pictures.push(...boxes);
  }

  // The ground floors along the hill, as somebody sees them who walks past, and what lies on the pavement before them. They take the place of the walls that the day has there, and grow and light up with their houses.
  function frontages(site) {
    const {city, layout, rolled} = site; if (city.light !== 'night' || !layout.frontages || !Tokyo.frontage) return;
    site.lights.push(...Tokyo.frontage.make(site, site.street)); for (const strip of layout.frontages.lanes ?? []) lane(city, rolled, strip);
  }

  // ================ What moves. Traffic keeps to the left: up the hill one sees tail lamps, down the hill headlamps.
  const cars = ({city, story}) => (story?.cars ?? []).map((car, index) => {
    // A plan that is never anything but night has no use for the bodies of the day. The number stays taken, because every lamp after it counts.
    const run = 5 + index, o = {at: [0, 0, 0], run, tint: car.tint, seed: 0, lamp: true}, {lamp} = city.light === 'night' ? city.build(o, () => {}) : city.put(car.part, o);
    return {...car, run, lamp, index};
  });

  // The planes that mirror when they are wet, the avenue and the street: height, rise and where that begins, corners, and which parts are left out.
  function mirrors(city) {
    const [left, right] = STREET, small = ['ac', 'acroof', 'tank', 'trough', 'aerial'];
    const avenue = [[-50, 0, 3.6], [50, 0, 3.6], [50, 0, 60], [-50, 0, 60], [left, 0, FOOT], [right, 0, FOOT]];
    const street = [[left, 0, FOOT], [right, 0, FOOT], [left, hill(END), END], [right + 27, hill(END), END]];
    city.slopes = [
      [0, 0, 0, avenue, ['treeNear', 'track', ...small, 'lift', 'crane', 'halo', 'far']],
      [0, RISE, FOOT, street, ['treeB', 'treeD', 'treeNear', 'bike', 'track', 'car', 'carcab', 'cartail', 'nightcar', 'nightcab', 'nighttail', 'bus', ...small, 'acwall', 'lift', 'crane', 'halo', 'far']],
    ];
  }

  // One train on each track. Without a story the near one stands on the bridge and the far one is away. Gives the numbers of their headlamps.
  function trains(site) {
    const {city, story} = site, heads = [hiddenLamp(site), hiddenLamp(site)];
    Tokyo.rail.train(city, {cars: 5, y: TRACK, z: NEAR, at: story?.train(0) ?? (() => -6.9), lamp: heads[0]});
    Tokyo.rail.train(city, {cars: 5, y: TRACK, z: FAR, dir: -1, run: 2, tint: '#2f6f8c', at: story?.train(1) ?? (() => 900), lamp: heads[1]});
    return heads;
  }

  // People come with the rain, none of them nearer than the first houses of the street. A plan that doesn't name them has none.
  const walkers = ({layout, cues, time}) => layout.people.filter(([name]) => cues.has(`people.${name}`)).map(([name, long, where, gait, tint]) => {
    const from = time(`people.${name}`);
    return [where, [from, from + long, ...gait], tint];
  });

  // What stands in the way of a look: the viaduct with its train, and the pictures on the walls. The houses are in city.houses.
  function obstacles({layout: {viaduct: {bay, left, right}}, cues, pictures}) {
    const [x0, x1] = STREET, end = right.from + right.bays * bay, top = DECK + .6, resting = cues.find('trains.rest')?.hides ?? 1e9;
    return [
      [left.from, 0, -DEEP, x0, top, -1.3], [x0, DECK - 1.4, -DEEP, x1, top, -1.3], [x1, 0, -DEEP, end, top, -1.3],
      [left.from, TRACK, NEAR - 1.4, x0, TRACK + 3.7, NEAR + 1.4, resting], ...pictures,
    ];
  }

  // ================ The whole street. `story` is what Tokyo.story made of a plan. Without one everything has always stood there.
  function make(city, {story = null, layout = Tokyo.LAYOUT, seed = 7} = {}) {
    const cues = story?.cues ?? Tokyo.cues(), {time} = cues;
    // What every function here works on. R is the dice for what stands there, G the one for which windows answer the music together,
    // and n counts the houses in the rows behind.
    const site = {
      city, layout, story, cues, time, born: name => time(`born.${name}`), queue: name => cues.queue(`born.${name}`),
      R: dice(seed), G: dice(seed + 90), n: 0, lights: [], spare: [], pictures: [], scaffolds: [], street: [],
    };

    const first = streetLamp(site, ...layout.firstLamp, {kind: 'first'});
    ground(site); besideTheLamp(site);
    namedHouses(site, layout.houses); namedHouses(site, layout.housesBehind);

    const beams = viaduct(site); corner(site, beams); rails(site); masts(site);
    const arcade = arches(site, beams); shops(site, arcade); lanterns(site, arcade); fittings(site, arcade);
    poles(site); vending(site); parked(site); signals(site); trees(site); paint(site);

    plots(city); road(site); streetLamps(site); streetHouses(site); streetPoles(site);
    for (const line of layout.rows) row(site, line);
    const {reds, cranes: onTowers} = towers(site), allCranes = cranes(site, onTowers);

    neon(site); frontages(site);
    const far = city.light === 'night' && layout.far ? Tokyo.far.build(city, layout, cues) : null;
    const traffic = cars(site); mirrors(city);
    const heads = trains(site), folk = walkers(site), rain = time('drops', 0), {lights, spare, scaffolds} = site;
    if (scaffolds.length || folk.length || rain) Tokyo.works.make(city, {scaffolds, people: folk, rain});
    // At night cars and people have bodies of their own, see traffic.js and walkers.js.
    if (city.light === 'night' || (cues.find('hours') ?? []).some(([t]) => story.hour(t).night)) { Tokyo.traffic.make(city, traffic, story?.drive); Tokyo.walkers.make(city, folk); }

    return {
      lights, spare, hides: obstacles(site), first, cars: traffic, cranes: allCranes, heads, reds, folk, far,
    };
  }
  return {make, VIEW, hill, bend, STREET, AXIS, RISE, FOOT, END};
})();
