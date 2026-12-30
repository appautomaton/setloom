/* SPDX-License-Identifier: AGPL-3.0-only */
// Puts plan and city together: gives every lamp its second, and says for any second where the camera is, how light it is, what drives, and which lamps are on. A picture depends on nothing but the second.
Tokyo.play = (() => {
  const {hill, bend, RISE, FOOT, AXIS} = Tokyo.scene, {clamp} = Curve, hash = i => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

  // ---- What can be seen from where the camera is at a second: nothing outside the picture, and nothing behind a house that already stands, the viaduct or a sign.
  // Gives how many pixels it has in a picture 1080 high, or null.
  function sight(city, scene, story) {
    const walls = city.houses.flatMap(h => h.tiers.map(q => [q.x, q.y, q.z - q.d, q.x + q.w, q.y + q.h, q.z, q.born]));
    const boxes = [...walls, ...scene.hides.map(h => h.length > 6 ? h : [...h, -1e9])];
    return (t, x, y, z, {w = 1, h = 1} = {}) => {
      const camera = story.camera(t), {eye: [ex, ey, ez], turn = 0, tilt = 0} = camera, c = Math.cos(turn), s = Math.sin(turn), ct = Math.cos(tilt), st = Math.sin(tilt);
      // To the right, up and into the depth, as the camera has them.
      const into = (x, y, z) => { const e = x - ex, f = y - ey, g = z - ez, back = e * s + g * c; return [e * c - g * s, f * ct + back * st, f * st - back * ct]; };
      const [px, py, d] = into(x, y, z), [ax, ay, reach] = into(...camera.at), k = reach / d;
      if (d < 1 || Math.abs(px * k - ax) > camera.tall * .885 || Math.abs(py * k - ay) > camera.tall * .5) return null;
      const dx = x - ex, dy = y - ey, dz = z + .25 - ez;
      for (const [x0, y0, z0, x1, y1, z1, born] of boxes) {
        if (born > t || z1 < z + .3) continue;
        let a = 0, b = .999;
        for (const [o, v, lo, hi] of [[ex, dx, x0, x1], [ey, dy, y0, y1], [ez, dz, z0, z1]]) {
          const p = (lo - o) / (v || 1e-9), q = (hi - o) / (v || 1e-9); a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
        }
        if (a < b) return null;
      }
      const size = k / camera.tall * 1080; return w * size * h * size;
    };
  }

  // ---- One stroke, one lamp. The lists of the plan are handed out here, each to its own kind of lamp and in an order the eye can follow.
  function assign(city, scene, story) {
    const {lights} = scene, C = story.cues, strokes = name => C.find(`lit.${name}`) ?? [], hand = name => Tokyo.queue(strokes(name), C.bar), given = name => C.has(`lit.${name}`);
    const all = f => lights.filter(f), of = (kind, key) => all(l => l.kind === kind && l.key === key), front = l => l.face === 'front', far = (a, b) => b.z - a.z;
    const room = key => all(l => l.key === key && l.kind !== 'sign' && front(l) && l.at === null).sort((a, b) => a.floor - b.floor || a.x - b.x);
    // Lamps that belong together go on together.
    const give = (l, t) => { for (const x of [l].flat()) if (x && x.at === null) x.at = t; };
    const first = (name, list) => { const next = hand(name); for (const l of list) if (next.left() > 0) give(l, next.next()); };

    // Some windows are kept back for the end. Each has to be seen in the finished picture, large enough to be found, and with nothing before it. Some are rooms that would have come on with the rest,
    // some would have stayed dark. The very last one is in the dark house.
    const eye = sight(city, scene, story), size = l => eye(story.end, l.x, l.y, l.z, l) ?? 0, ends = strokes('kept'), from = C.time('lit.keptFrom', -Infinity);
    const last = given('last') ? room('a1').sort((a, b) => b.x - a.x).find(l => size(l) > 0) ?? room('a1')[0] : null, late = [];
    if (ends.length) {
      const MORE = {a2: 1, b1: 1, b2: 1, b3: 1, c2: 2, 'row-94': 3}, counted = {};
      const dark = scene.spare.filter(l => /^(a2|b1|b2|b3|c2|row-36|row-60|row-94)$/.test(l.key) && size(l) > 500).sort((a, b) => hash(a.x + a.y) - hash(b.x + b.y))
        .filter(l => (counted[l.key] = (counted[l.key] ?? 0) + 1) <= (MORE[l.key] ?? 2));
      const kept = all(l => (l.kind === 'room' || l.kind === 'row') && front(l) && l !== last && l.key !== 'street' && !/^(a3|a5|c1|a4|row-94)$/.test(l.key) && l.built > from && size(l) > 90)
        .sort((a, b) => size(b) - size(a)).slice(0, Math.max(0, ends.length - dark.length));
      lights.push(...dark); late.push(...dark, ...kept);
    }
    // What is open along the hill waits for the shop of its house, see below.
    const tills = all(l => l.kind === 'till');
    for (const l of [...late, ...last ? [last] : [], ...tills]) l.at = 1e9;

    // Every neon sign has its own second. Without one it waits for `rest` like all other lamps, and never burns before it hangs. Its parts strike one after another.
    for (const [i, l] of all(l => l.kind === 'neon').entries()) l.at = Math.max(l.built + 1, C.find(`lit.neon.${l.key}`) ?? C.time('lit.rest') + hash(i + .7) * 3) + (l.step ?? 0) * .4;

    // The bar with its lanterns and its cloth is open first, then the other shops.
    const shop = name => [of('shop', name), of('sign', name)], near = all(l => l.kind === 'shop' && l.key === 'street').sort(far).slice(0, 3);
    first('paper', [...all(l => l.kind === 'paper'), [...of('shop', 'yorimichi'), ...of('cloth', 'yorimichi')], of('sign', 'yorimichi'), ...shop('mikazuki'), ...shop('komugi'), ...shop('ichirin'), ...near]);
    first('lamps', [scene.first, ...all(l => l.kind === 'avenue').sort((a, b) => a.x - b.x), ...all(l => l.kind === 'street').sort(far), ...room('c2')]);
    const signs = ['namima', 'signals', 'yukinone', 'oriha', 'vending', 'natsume', 'stackB', '|hinoko', 'hotel', '|migiwa', '|hodoku', '|isana', '|homura'];
    first('signs', signs.map(s => s === 'signals' ? all(l => l.kind === 'signal') : s === 'vending' ? all(l => l.kind === 'vend') : s[0] === '|' ? of('blade', s.slice(1)) : of('sign', s)));
    if (given('harunire')) for (const l of of('sign', 'harunire')) l.at = C.time('lit.harunire');

    // Whole floors: four in the near houses, then one line of every row behind.
    const lines = [['a5', 2], ['b1', 2], ['a5', 4], ['a5', 5]].map(([key, floor]) => all(l => l.key === key && l.kind === 'row' && front(l) && l.floor === floor)).filter(l => l.length), behind = new Set();
    for (const l of all(l => l.kind === 'row' && front(l) && /^row-(36|60|94)$/.test(l.key) && l.x > -24 && l.x < 34)) behind.add(l.line);
    first('floors', [...lines, ...behind]);

    // Strokes that come together light rooms of one house, from below to above.
    const pools = ['a3', 'c1', 'a2', 'c1', 'b1', 'c2', 'b2', 'a3', 'c2', 'c1', 'b2', 'a5', 'street', 'street']; let group = -1, before = -99, list = [];
    for (const t of strokes('rooms')) {
      if (t - before > C.bar * .5) { group++; list = room(pools[group % pools.length]); if (!list.length) list = room('street'); }
      before = t; give(list.shift(), t);
    }
    first('hill', all(l => l.key === 'street' && (l.kind === 'room' || l.kind === 'row') && front(l) && l.at === null).sort(far).slice(0, 31));
    const shops = all(l => l.kind === 'shop' && l.at === null).sort(far), blades = all(l => l.kind === 'blade' && l.at === null).sort(far);
    first('shops', Array.from({length: 12}, (_, i) => [shops[i], blades[i]]).flat().filter(Boolean));

    // The towers from below, each floor of all of them on a stroke.
    const floors = strokes('towers');
    if (floors.length) for (const l of all(l => l.key === 'tower' && l.at === null)) l.at = floors[Math.min(floors.length - 1, Math.floor(l.y / 195 * floors.length))] + hash(l.x + l.y) * .4;

    // One stroke, one more lamp that can be seen right now. They spread from the first lamp, but not quite in order. What stands behind something is asked only once.
    const seen = strokes('seen');
    if (seen.length) {
      const away = l => Math.hypot(l.x - scene.first.x, (l.y - scene.first.y) * .8, l.z - scene.first.z) * (1 + .5 * hash(l.x * 1.7 + l.y * 2.3)), order = lights.filter(l => l.at === null && l.kind !== 'red').sort((a, b) => away(a) - away(b));
      for (const t of seen) {
        const camera = story.camera(t), i = order.findIndex(l => (camera.turn || Math.abs(l.x - camera.at[0]) < camera.tall * 1.6) && (eye(t, l.x, l.y, l.z, l) ?? 0) > 40);
        if (i >= 0) order.splice(i, 1)[0].at = t;
      }
    }

    // And then everything that is still dark, in a wave that runs up the street and over the roofs. None is lit before its wall is there.
    const wave = C.time('lit.rest');
    for (const [i, l] of lights.entries()) if (l.at === null && l.kind !== 'red') {
      l.at = wave + Math.hypot((l.x - AXIS) * .8, Math.min(0, l.z + 16)) / 92 + hash(i) * .5;
      if (l.built) l.at = Math.max(l.at, l.built + 1 + hash(i + .5) * 5);
    }
    // What is open along the hill goes on with the shop that the day has in the same house, unless it has a second of its own.
    for (const l of tills) l.at = Math.max(l.built, C.find(`lit.open.${l.key}`) ?? l.after?.at ?? wave);
    // A red lamp on a tower burns as soon as the tower stands. Most of them are above the picture, so no stroke is spent on them.
    for (const l of all(l => l.kind === 'red')) l.at = Math.max(C.time('lit.red'), l.built);

    // Large and small windows take turns, near and far, left and right, so that the eye has to go looking.
    const waiting = late.sort((a, b) => hash(a.x * 1.3 + a.y) - hash(b.x * 1.3 + b.y));
    for (const t of ends) { const i = waiting.findIndex(l => l.built + 2 < t); if (i >= 0) waiting.splice(i, 1)[0].at = t; }
    for (const l of waiting) l.at = l.built + 2;
    if (last) last.at = C.time('lit.last');

    // Late at night they go out again, the farthest first. How far a lamp is away also says when a failure of the power reaches it.
    const reach = l => Math.min(1, Math.hypot(l.x - scene.first.x, l.z - scene.first.z) / 260);
    for (const [i, l] of lights.entries()) { l.far = reach(l); l.own = hash(i + .25); l.off = Infinity; }
    const leaving = lights.filter(l => l !== scene.first).sort((a, b) => b.far + b.own * .25 - a.far - a.own * .25), out = strokes('out');
    // As many go with each stroke as it takes for all of them to be gone with the last.
    if (out.length) leaving.forEach((l, i) => { l.off = out[Math.floor(i * out.length / leaving.length)] + l.own * .2; });
    return {last};
  }

  // ---- How far a lamp is on, some seconds after its stroke. A bulb is there at once, a tube stutters, a street lamp takes its time.
  const warm = a => .18 + .82 * clamp(a / 2.6) ** 1.5, bulb = a => clamp(a / .09);
  const RISES = {
    street: warm, first: warm, avenue: warm, paper: a => clamp(a / .35),
    sign: a => a > .62 ? 1 : a < .07 || a > .16 && a < .30 || a > .38 && a < .46 ? .85 : .10,
    // A tube with gas in it strikes twice, burns dull, and is warm after a second.
    neon: a => a < .05 ? .9 : a < .13 ? .05 : a < .17 ? .7 : a < .30 ? .12 : .72 + .28 * clamp((a - .3) / 1.2),
    blade: a => a > .50 ? 1 : a < .06 || a > .20 && a < .33 ? .8 : .12,
    shop: a => a > .4 ? 1 : a < .05 || a > .22 ? .9 : .25, till: a => a > .4 ? 1 : a < .05 || a > .22 ? .9 : .25,
  };

  // The first lamp burns when the song begins, a little brighter with every stroke, and goes out for the day.
  const beginning = ({swell, out = Infinity} = {}) => t => {
    if (t >= out + .5) return 0;
    let v = swell ? .62 : 1; for (const c of swell ?? []) if (t >= c) v += .38 * clamp((t - c) / .14) * Math.exp(-(t - c) / 1.4);
    return Math.min(1, v) * clamp((t + .3) / .3) * clamp((out + .5 - t) / .5) ** 1.6;
  };

  // The plan as the chosen styles have it. A style changes how it looks, not what stands where and when it comes.
  const dressed = (plan, options) => {
    const chosen = Object.values(options ?? {}).map(value => plan.styles?.[value]).filter(Boolean);
    return {...plan, cues: Object.assign({}, plan.cues, ...chosen)};
  };

  // Builds everything on a canvas. size() gives the pixels of the picture. `act` is what a creation does itself: build() before the light is worked out, draw() after the state of every second.
  async function make(canvas, plan, {size, options = {}, act = {}, over = null, samples = 4, pause = async () => {}} = {}) {
    await Tokyo.signs.load(); await pause();
    // The street is built, and the lamps are handed out, as the plan says without a style, so that a style looks the same whether one opens it or switches to it.
    const plain = Tokyo.story(plan), C = plain.cues, dark = plain.dark && Object.values(plan.styles ?? {}).every(s => Tokyo.story({...plan, cues: {...plan.cues, ...s}}).dark);
    let story = Tokyo.story(dressed(plan, options)); const city = Tokyo.city(canvas, {light: dark ? 'night' : 'day', near: 2048, mid: 1024, over: 1.5, samples, fine: 512, sheet: 3072});
    const scene = Tokyo.scene.make(city, {story: plain}), {last} = assign(city, scene, plain), {U} = city;
    act.build?.({city, scene, story, plan}); await pause(); city.finish(); await pause();
    U.uRich.value = 2;
    const lights = scene.lights, rises = lights.map(l => RISES[l.kind] ?? bulb), burning = beginning(C.find('lit.first')), headlamps = C.time('lit.cars');

    // The colour of every lamp: by its name, or else by its kind.
    let colours;
    // Several colours for one name take turns, from the nearest lamp to the farthest. Each entry of `gels` is worked out here once.
    const order = lights.map((_, i) => i).sort((a, b) => lights[b].z - lights[a].z || lights[a].x - lights[b].x || lights[a].y - lights[b].y);
    const tint = told => {
      const turns = new Map(), list = [];
      for (const i of order) {
        const l = lights[i], c = (l.key === 'street' ? null : told[l.key]) ?? told[l.kind]; if (!Array.isArray(c?.[0])) { list[i] = c; continue; }
        const n = turns.get(c) ?? 0; turns.set(c, n + 1); list[i] = c[n % c.length];
      }
      return list;
    };
    const paint = () => { const told = story.cues.find('colour') ?? {}; colours = [[-Infinity, tint(told)], ...(story.cues.find('gels') ?? []).map(([from, own]) => [from, tint({...told, ...own})])]; };
    paint();

    // How much larger it is drawn than it is shown. A small picture gets four samples for every pixel and a large one two, see city.size.
    let aspect = 16 / 9;
    const fit = () => { const [w, h] = size?.() ?? [1920, 1080]; aspect = w / h; city.size(w, h, over ?? (w * h > 1.5e6 ? 1.5 : 1.4)); };
    fit();

    // Where a car is and which way it looks, or null.
    const place = (car, t) => {
      const d = story.drive(car, t); if (d === null) return null;
      const stops = d.rest !== undefined, along = side => stops ? d.rest - side * d.d : side * d;
      if (car.way === 'right') return {x: stops ? along(1) : AXIS + d, z: car.lane, dx: 1, dz: 0};
      if (car.way === 'left') return {x: stops ? along(-1) : AXIS - d, z: car.lane, dx: -1, dz: 0};
      const s = car.way === 'up' ? -1 : 1, z = stops ? along(s) : 3.7 + s * d, lean = bend(z - .5) - bend(z + .5), long = Math.hypot(1, lean);
      return {x: car.lane + bend(z), z, dx: -s * lean / long, dz: s / long};
    };
    function drive(t) {
      const on = clamp((t - headlamps) / 1.5);
      for (const car of scene.cars) {
        const p = place(car, t), i = car.index;
        if (!p) { city.go(car.run, 0, -99, 0, 0); city.beam(i, 0, 900, 1, 0, -1); city.lamp(car.lamp, 0); continue; }
        const slope = p.z < FOOT - 1.5 ? RISE : p.z > FOOT + 1.5 ? 0 : RISE * (FOOT + 1.5 - p.z) / 3;
        city.go(car.run, p.x, hill(p.z), p.z, Math.atan2(-p.dz, p.dx), slope);
        city.lamp(car.lamp, on * clamp((t - headlamps - i * .7) * 2)); city.beam(i, p.x, p.z, p.dx, p.dz, on, car.size ?? 1);
      }
      scene.cranes.forEach((c, i) => {
        const y = c.fixed ?? clamp((t - c.born) / c.step, 0, c.floors) * c.f + 5;
        city.go(13 + i, c.x, y, c.z, .5 + 1.1 * Math.sin(t * .055 + i * 2.1) + i * 2);
      });
    }

    function air(t, camera) {
      const {mist, open} = story, h = camera.tall, foot = mist.foot(t), {x, z} = scene.first;
      U.uRain.value = story.rain(t); U.uOpenK.value = open(t); U.uNose.value = U.uShine.value;
      U.uMist.value.set(...mist.colour(t), 1 / mist.deep(t)); U.uVeil.value.set(camera.eye[2] - camera.at[2] + 3 + mist.clear(t), mist.veil(t), mist.low(t), mist.top(t));
      U.uHalo.value.set(x, 7.0, z + 1.5, .10 * burning(t)); U.uFoot.value.set(foot, 1 / (5.2 - foot * .2), .03, mist.thick(t));
      // The shadows are drawn for the part of the city one sees, so that they are as fine as the picture.
      const [middle] = camera.at; city.fine = clamp((26 - h) / 8);
      city.shade = [[middle - h * 1.05 - 7, -1, -10 - h * 1.35], [middle + h * 1.05 + 7, Math.min(46, h * 1.1 + 9), 10 + h * .85]];
    }

    function lamps(t) {
      const answer = story.answer(t), away = burning(t), current = story.current(t), hues = colours.findLast(([from]) => from <= t + 1e-6)[1];
      for (const h of scene.heads) city.lamp(h, 1); scene.far?.state(t, story);
      for (let i = 0; i < lights.length; i++) {
        const l = lights[i], a = t - l.at; let v = a <= 0 ? 0 : l.level * rises[i](a) * answer[l.group];
        if (l === scene.first) v = Math.max(v, away);
        if (l.kind === 'room' && l.key === 'c1') v = a <= 0 ? 0 : l.level * answer[14];
        if (v > 0 && l !== scene.first) v *= story.power(t, l.far, l.own) * (1 - clamp((t - l.off) / .12)) * (l.kind === 'street' ? story.running(t, l.z) : l.kind === 'neon' ? story.neon(t, l) : l.kind === 'red' && scene.far ? scene.far.blink(t, l.x) : 1);
        for (const id of l.ids) city.lamp(id, v * current, hues[i]);
      }
    }

    return {
      city, scene, last,
      get story() { return story; },
      state(t) {
        const camera = story.camera(t, aspect); city.look(camera); city.hour(story.hour(t)); air(t, camera); drive(t); lamps(t);
        act.draw?.({city, scene, story, plan, options}, t, camera);
      },
      draw(t) { t = Math.min(t, plan.duration); this.state(t); city.draw(t); },
      resize: fit, free() { city.free(true); },
      set(next) { options = next; story = Tokyo.story(dressed(plan, options)); paint(); },
    };
  }

  // ---- What is born and what goes on, for every ten seconds, and how much of it the eye can find: only what lies in the picture, has nothing before it and is at least four pixels high counts.
  function table(live, step = 10) {
    const {city, scene, story} = live, long = story.plan.duration, rows = [], eye = sight(city, scene, story), sees = (t, x, y, z, size = 1) => [0, .6, -.6].some(o => (eye(t, x + o, y, z, {w: size, h: size}) ?? 0) > 16);
    const put = (t, what, seen) => {
      const i = Math.floor(t / step); if (i < 0 || !(t <= long)) return;
      const e = (rows[i] ??= {})[what] ??= [0, 0]; e[0]++; if (seen) e[1]++;
    };
    for (const h of city.houses) for (let f = 0; f < h.floors; f++) {
      const t = h.born + h.step * f, y = h.y + (f + .7) * (h.top - h.y) / h.floors;
      put(t, 'floor', [[h.x + h.w / 2, h.z], [h.x + 1, h.z], [h.x + h.w - 1, h.z], [h.x + h.w + .3, h.z - h.d / 2], [h.x - .3, h.z - h.d / 2]].some(([x, z]) => sees(t, x, y, z, 3)));
    }
    for (const p of city.pieces) if (p[7] > -1e5) put(p[7], 'thing', sees(p[7] + .3, p[0], p[1] + .5, p[2], .8));
    for (const w of city.wires) if (w[10] > -1e5) put(w[10], 'wire', sees(w[10], w[0], w[1], w[2]));
    for (const l of scene.lights) put(l.at, l.kind, sees(l.at, l.x, l.y, l.z, .9));
    for (const side of [0, 1]) for (let t = 0; t < long; t += .5) { const a = story.train(side)(t), b = story.train(side)(t + .5); if ((a < 0) !== (b < 0) && Math.abs(a) < 200) put(t, 'train', true); }
    for (const car of scene.cars) for (const [at] of car.passes) put(at, 'car', true);
    return Array.from(rows, (r, i) => ({from: i * step, ...r}));
  }
  return {make, table, assign};
})();
