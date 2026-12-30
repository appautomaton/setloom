/* SPDX-License-Identifier: AGPL-3.0-only */
// Turns a plan into functions of the second: where the camera is, how light it is, mist and rain, and when trains and cars pass. cues.ts says what a plan can hold.
// Without a plan everything has always stood there and nothing moves.
Tokyo.EVER = -1e6;

// A list of strokes that is handed out one by one. When none is left, the last one is counted on in sixteenths.
Tokyo.queue = (list, bar) => {
  let i = 0;
  return {list, left: () => list.length - i, next: () => i < list.length ? list[i++] : (list.at(-1) ?? 0) + (++i - list.length) * bar / 16};
};

// How the scene asks a plan. A cue that nobody has given was always there.
Tokyo.cues = ({cues = {}, bar = 0} = {}) => {
  const find = name => name.split('.').reduce((o, k) => o?.[k], cues), always = {list: [], left: () => 0, next: () => Tokyo.EVER};
  const after = (list, t) => list.find(s => s >= t - 1e-3) ?? t;
  return {
    bar, beat: bar / 4, find, after, has: name => find(name) !== undefined, time: (name, otherwise = Tokyo.EVER) => find(name) ?? otherwise,
    queue: name => find(name) ? Tokyo.queue(find(name), bar) : always,
  };
};

// The camera begins before one lamp and goes back and up, always with the same angle of view: how high the picture is where the houses stand, its middle, and the eye.
// The numbers in front run from 0, the lamp, to 1, the whole city.
Tokyo.WAY = (() => {
  const {curve} = Curve, all = (points, how) => curve({at: points.map(([k, v]) => [k / 172.5, v]), ...how}), LENS = 156 / 42.5;
  const tall = all([
    [0, 8.1], [4, 8.4], [8, 9.3], [16, 12.4], [24, 15.6], [32, 18.4], [48, 21.8], [64, 24.8], [80, 27.4], [96, 29.0], [120, 32.2], [136, 35.6], [152, 38.8], [164, 41.2], [172.5, 42.5],
  ], {log: true});
  const x = all([[0, -11.4], [8, -10.2], [16, -6.5], [24, -2.6], [32, .6], [48, 3.6], [64, 4.9], [100, 5.0], [124, 4.4], [152, 3.2], [172.5, 2.6]]);
  const y = all([[0, 3.9], [8, 4.4], [16, 5.8], [24, 7.2], [32, 8.6], [48, 10.1], [64, 11.0], [96, 11.6], [120, 12.1], [152, 13.1], [172.5, 13.6]]);
  const eyeX = all([[0, -9.4], [16, -4], [32, 3], [48, 7], [64, 9.2], [96, 10.6], [172.5, 11.5]]), z = all([[0, 3], [24, 0], [48, -6]]);
  const eyeY = all([[0, 3.3], [8, 4.1], [16, 5.6], [24, 7.4], [32, 9.2], [48, 12.2], [64, 14.6], [96, 17], [120, 18.6], [152, 20.3], [172.5, 21]]);
  return {LENS, at: k => ({eye: [eyeX(k), eyeY(k), z(k) + tall(k) * LENS], at: [x(k), y(k), z(k)], tall: tall(k)})};
})();

// The cars. `up` climbs the street, `down` comes from the bend, `right` and `left` stay on the avenue. `stop` is where one comes to rest.
Tokyo.CARS = {
  blackTaxi: {part: 'taxi', tint: '#23262c', way: 'right', lane: 8.4, stop: -15.5},
  greyVan: {part: 'van', tint: '#aeb1b3', way: 'up', lane: 8.6, stop: -20},
  greyKei: {part: 'kei', tint: '#5d6b78', way: 'up', lane: 8.7, stop: -74},
  yellowTaxi: {part: 'taxi', tint: '#d9a021', way: 'down', lane: 14.4, stop: -96},
  whiteVan: {part: 'van', tint: '#d9d9d3', way: 'right', lane: 8.8},
  redKei: {part: 'kei', tint: '#b5432e', way: 'left', lane: 25.6},
  bus: {part: 'bus', tint: '#e0dac8', way: 'left', lane: 25.8, size: 2.1},
  greenKei: {part: 'kei', tint: '#8fa6a3', way: 'down', lane: 14.6},
};

Tokyo.story = plan => {
  const {clamp, mix, soft, curve} = Curve, {WAY} = Tokyo, C = Tokyo.cues(plan), {find, time} = C;
  // Something that changes over the song, or a value that stays when the plan does not mention it.
  const over = (name, value) => find(name) ? curve(find(name)) : () => value;
  // Between which two entries of a list a second lies, and how far it is on its way from one to the other.
  const between = (list, t) => {
    let i = 0; while (i < list.length - 2 && t > list[i + 1][0]) i++;
    const a = list[i], b = list[i + 1] ?? a;
    return [a[1], b[1], a === b ? 0 : soft((t - a[0]) / (b[0] - a[0]))];
  };

  // ---- The camera: back along the way of the scene, or from mark to mark in shots of the creation. A narrow window looks at what matters in the picture, from a little farther away.
  const way = over('way', 1), shots = find('shots')?.map(marks => ({from: marks[0][0], lanes: marks[0].slice(1).map((_, i) => curve({at: marks.map(m => [m[0], m[i + 1]]), log: !i}))}));
  const camera = (t, aspect = 16 / 9) => {
    if (!shots) return WAY.at(clamp(way(t)));
    const shot = shots.findLast(s => s.from <= t + 1e-6) ?? shots[0], [tall, x, y, z, eyeX, eyeY, lens, focus, turn = 0, tilt = 0] = shot.lanes.map(lane => lane(t));
    const narrow = soft((1.52 - aspect) / .9), high = tall * (1 + .23 * soft((1.03 - aspect) / .55));
    return {eye: [eyeX, eyeY, z + high * lens], at: [mix(x, focus, narrow), y, z], tall: high, turn: turn * Math.PI / 180, tilt: tilt * Math.PI / 180};
  };

  // ---- The day. Between two hours the light changes evenly.
  const HOURS = {...Tokyo.HOURS};
  for (const [name, {from = 'night', ...own}] of Object.entries(find('light') ?? {})) {
    if (!HOURS[from]) throw new Error(`The light "${name}" begins with "${from}", and Tokyo has no such hour. There are: ${Object.keys(HOURS).join(', ')}.`);
    HOURS[name] = {...HOURS[from], ...own};
  }
  const hours = find('hours') ?? [[0, 'day']], around = over('sun.around', 118), above = over('sun.above', 50), wet = over('wet', 0);
  for (const [, name] of hours) if (!HOURS[name]) throw new Error(`Tokyo has no hour called "${name}". There are: ${Object.keys(HOURS).join(', ')}.`);
  // It is night from the first second to the last, so nothing has to be prepared for the day.
  const dark = hours.every(([, name]) => HOURS[name].night);
  const hour = t => {
    const [p, q, k] = between(hours, t), a = HOURS[p], b = HOURS[q], light = {}, east = around(t) * Math.PI / 180, high = above(t) * Math.PI / 180;
    for (const name in a) light[name] = !k || !(name in b) ? a[name] : Array.isArray(a[name]) ? a[name].map((v, i) => mix(v, b[name][i], k)) : mix(a[name], b[name], k);
    // A night can only be mixed with another night.
    if (!a.night !== !b.night) Object.assign(light, k < .5 ? a : b);
    light.sun = [Math.cos(east) * Math.cos(high), Math.sin(high), Math.sin(east) * Math.cos(high)]; light.wet = wet(t);
    return light;
  };

  // ---- Mist: one behind the houses, and one that lies on the ground until the road is there.
  const mist = Object.fromEntries(Object.entries({clear: 700, deep: 900, veil: 0, low: 18, top: 14, foot: -190, thick: 0}).map(([k, v]) => [k, over(`mist.${k}`, v)]));
  const colours = find('mist.colour') ?? [[0, [1, 1, 1]]];
  mist.colour = t => { const [a, b, k] = between(colours, t); return a.map((v, i) => mix(v, b[i], k)); };

  // How far something is from where it stops, `left` seconds before it does, when it comes at a speed and brakes evenly.
  const stopping = (left, speed, slow) => {
    const brake = speed / slow;
    return left <= 0 ? 0 : left < brake ? .5 * slow * left * left : .5 * slow * brake * brake + (left - brake) * speed;
  };

  // ---- Trains. Where the head of a train is. The near track goes to the right and the far one to the left.
  const {near = [], far = [], rest} = find('trains') ?? {};
  const train = side => t => {
    let x = null;
    for (const [at, speed] of side ? far : near) { const d = (t - at) * speed; if (d > -170 && d < 330) x = 1.5 + d; }
    if (!side && rest) { const d = stopping(rest.stop - t, rest.speed, 1.05); if (d < 190) x = -6.9 - d; }
    return x === null ? -900 : side ? 23 - x : x;
  };

  // ---- Cars. How far along its way a car is: metres past the bridge, or the distance to its stop, or null when it is nowhere.
  const drives = find('cars') ?? {}, cars = Object.entries(Tokyo.CARS).filter(([name]) => drives[name]).map(([name, car]) => ({name, ...car, ...drives[name]}));
  for (const name in drives) if (!Tokyo.CARS[name]) throw new Error(`Tokyo has no car called "${name}". There are: ${Object.keys(Tokyo.CARS).join(', ')}.`);
  const drive = (car, t) => {
    for (const [at, speed] of car.passes) { const d = (t - at) * speed; if (Math.abs(d) < 270) return d; }
    if (car.rest) { const [at, speed] = car.rest, d = stopping(at - t, speed, 1.4); if (d < 300) return {rest: car.stop, d}; }
    return null;
  };

  // ---- Lamps that answer. Every lamp belongs to one of sixteen groups: six of rooms, eight of signs along the street, the stairwell, and one that never answers.
  const [from, to] = find('answer.span') ?? [0, 0], [begin, stop] = find('answer.fade') ?? [1, 1], strokes = name => find(`answer.${name}`) ?? [];
  const chords = strokes('rooms'), tune = strokes('blades'), bells = strokes('stairs');
  const swell = (a, rise, fall) => Math.min(1, a / rise) * Math.exp(-a / fall);
  // Every stroke that began less than `long` seconds ago.
  const lately = (list, t, long, act) => { for (let i = list.length - 1; i >= 0; i--) { const a = t - list[i]; if (a >= 0 && a < long) act(a, i); } };
  const answer = t => {
    const groups = new Float32Array(16).fill(1), on = soft((t - from) / begin) * soft((to - t) / stop);
    if (on <= 0) return groups;
    groups.fill(1 - .26 * on, 0, 6).fill(1 - .20 * on, 6, 14); groups[14] = 1 - .3 * on;
    lately(chords, t, 9, (a, i) => { const v = swell(a, .06, 1.5) * .52 * on; groups[i % 6] += v; groups[(i + 2) % 6] += v * .8; });
    lately(tune, t, 4, (a, i) => { groups[6 + i * 3 % 8] += swell(a, .04, .7) * .42 * on; });
    lately(bells, t, 4, a => { groups[14] += swell(a, .04, .5) * .4 * on; });
    return groups;
  };

  // What all lamps do together: every stroke of `sag` draws current, and once in a while the power fails. `far` is 0 at the first lamp and 1 at the last tower.
  const sag = strokes('sag'), run = strokes('run'), failures = find('dark') ?? [];
  const current = t => { let v = 1; lately(sag, t, .6, a => { v -= .22 * Math.min(1, a / .03) * Math.exp(-a / .13); }); return v; };
  const power = (t, far, own) => {
    let v = 1;
    for (const [out, back, much] of failures) {
      const gone = clamp((t - out - (1 - far) * .5 - own * .12) / .07), again = clamp((t - back - far * .45 - own * .10) / .05);
      v = Math.min(v, 1 - much * gone * (1 - again));
    }
    return v;
  };
  // A light that runs up the street at seventy metres a second. `z` is where a lamp stands.
  const running = (t, z) => {
    if (!run.length) return 1;
    let v = .72; lately(run, t, 5, a => { const d = (a * 70 + z) / 13; v += .28 * Math.exp(-d * d - a * .7); });
    return Math.min(1, v);
  };

  // Neon. Parts of a sign that light one after another take a step with every stroke of `answer.neon`, or every one and a half seconds. And only where `flicker` says so its transformer is about to fail.
  const steps = find('answer.neon'), broken = find('flicker') ?? {}, chance = (n, own) => { const x = Math.sin(n * 91.7 + own * 311.3) * 43758.5453; return x - Math.floor(x); };
  const neon = (t, {key, step, cycle}) => {
    if (step !== undefined && (steps ? steps.filter(s => s <= t).length : Math.floor(t / 1.5)) % cycle < step) return 0;
    if (!broken[key]?.some(([a, b]) => t >= a && t < b)) return 1;
    const c = chance(Math.floor(t * 21), key.length); return c < .28 ? .06 : c < .5 ? .45 : 1;
  };

  return {current, power, running, neon, far: {lamps: over('far.lamps', 1), traffic: over('far.traffic', 1)}, plan, cues: C, end: time('end', plan?.duration ?? 0), dark, camera, hour, mist, open: over('open', 1), rain: over('rain', 0), train, cars, drive, answer};
};
