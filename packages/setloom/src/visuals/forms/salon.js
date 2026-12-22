/* SPDX-License-Identifier: AGPL-3.0-only */
// A tall room in an old flat, with water over its floor. Three arched windows are cut out of the wall, so whatever backdrop
// stands behind it is the view: the moon, the sea, a city. Nobody is in it.
// Units: the water at y = 0, up is negative, one unit is a thousandth of the frame's height.
(function () {
  const {n, box, through, ribbon, present, about, rand} = Loom.pen, TAU = Math.PI * 2;
  const HALF = 161, CENTRES = [-510, 0, 510], WIDE = 1700, TOP = -1500, SPRING = 364, ROD = -558, TIE = -132;
  const sum = (list, make) => list.map(make).join('');
  const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];

  // Everything that never moves.
  const WALL = (() => {
    const RAYS = [-60, -30, 30, 60].map(d => d * Math.PI / 180), ROWS = [-16, -132, -248];
    // An opening winds against everything else, and that cuts it out of the wall.
    const arch = (x, r) => `M${x - r} 0V${-SPRING}A${r} ${r} 0 0 1 ${x + r} ${-SPRING}V0`, holes = sum(CENTRES, x => arch(x, HALF) + 'Z');
    const band = (x, r, w) => `M${x - r - w} 0V${-SPRING}A${r + w} ${r + w} 0 0 1 ${x + r + w} ${-SPRING}V0H${x + r}V${-SPRING}A${r} ${r} 0 0 0 ${x - r} ${-SPRING}V0Z`;
    const ray = (x, a, from, to, w) => { const [s, c] = [Math.sin(a), -Math.cos(a)], p = (r, k) => `${n(x + s * r - c * k)} ${n(-SPRING + c * r + s * k)}`; return `M${p(from, w)}L${p(to, w)}L${p(to, -w)}L${p(from, -w)}Z`; };
    const frame = x => box(x - 7, -SPRING - HALF, 14, SPRING + HALF) + box(x - HALF, -SPRING - 5, HALF * 2, 10) + sum(ROWS, y => box(x - HALF, y - 2.4, HALF * 2, 4.8)) + sum([-84, 84], k => box(x + k - 2.4, -SPRING, 4.8, SPRING))
      + sum(RAYS, a => ray(x, a, 66, HALF, 2.2)) + `M${x + 68} ${-SPRING}A68 68 0 0 0 ${x - 68} ${-SPRING}H${x - 63}A63 63 0 0 1 ${x + 63} ${-SPRING}Z`;
    const bars = sum(CENTRES, x => `M${x} 0V${-SPRING - HALF}M${x - HALF} ${-SPRING}H${x + HALF}` + sum(ROWS, y => `M${x - HALF} ${y}H${x + HALF}`) + sum([-84, 84], k => `M${x + k} 0V${-SPRING}`)
      + sum(RAYS, a => `M${n(x + Math.sin(a) * 66)} ${n(-SPRING - Math.cos(a) * 66)}L${n(x + Math.sin(a) * HALF)} ${n(-SPRING - Math.cos(a) * HALF)}`) + `M${x - 66} ${-SPRING}A66 66 0 0 1 ${x + 66} ${-SPRING}`);
    // Panels stand between the windows and beyond them, and a cornice closes the wall.
    const panel = (x, k) => { const w = Math.abs(x) > 900 ? 74 : 28; return box(x - w + k, -502 + k, (w - k) * 2, 456 - k * 2); }, piers = [-1020, -765, -255, 255, 765, 1020], whole = box(-WIDE, TOP, WIDE * 2, -TOP);
    return [
      {d: whole + holes + sum(CENTRES, frame), role: 'body', tier: 1, tube: whole + holes},
      {d: '', role: 'line', tier: 2, tube: bars},
      {d: sum(CENTRES, x => arch(x, HALF)), role: 'contour', tier: 1, tube: ''}, {d: bars, role: 'contour', tier: 2, tube: '', fine: true},
      {d: sum(CENTRES, x => band(x, HALF + 12, 15)), role: 'ledge', tier: 1, tube: sum(CENTRES, x => arch(x, HALF + 22)), flat: true}, {d: sum(CENTRES, x => arch(x, HALF + 27)), role: 'contour', tier: 2, tube: '', fine: true},
      {d: sum(piers, x => panel(x, 0) + panel(x, 9)), role: 'seam', tier: 2, tube: sum(piers, x => panel(x, 0)), flat: true}, {d: sum(piers, x => panel(x, 0)), role: 'contour', tier: 2, tube: '', fine: true},
      {d: sum([[-624, 9], [-606, 4], [-588, 14]], ([y, h]) => box(-WIDE, y, WIDE * 2, h)), role: 'ledge', tier: 1, tube: `M${-WIDE} -600H${WIDE}`, flat: true}, {d: `M${-WIDE} -574H${WIDE}M${-WIDE} -612H${WIDE}`, role: 'contour', tier: 2, tube: '', fine: true},
    ];
  })();

  // A curtain falls from its rod, is gathered at the tie and opens again below it. `blow` lifts the free end into the room.
  function curtain(x, side, blow, phase) {
    const rows = [0, 0.16, 0.34, 0.52, 0.68, 0.80, 1], span = TIE - ROD, foot = -TIE;
    const at = k => {   // From the outer edge, k = 0, to the inner, k = 1.
      const high = rows.map(u => { const inner = 74 + 6 * u + 84 * u ** 2.6 + 5 * Math.sin(phase + u * 4) * (1 - u); return [x + side * (216 + (inner - 216) * k), ROD + span * u]; });
      const low = [0.18, 0.45, 0.72, 1].map(u => { const spread = 1 - (1 - u) ** 2, inner = 158 - (30 + 78 * blow) * spread - 9 * Math.sin(phase * 1.3 + u * 3) * u; return [x + side * (214 + (inner - 214) * k), TIE + foot * u - blow * 34 * u * u * k]; });
      return [...high, ...low];
    };
    const edge = at(1), back = at(0).reverse(), hem = [0.8, 0.6, 0.4, 0.2].map((k, i) => { const [a, b] = at(k).at(-1); return [a, b + (i % 2 ? 5 : -7)]; });
    const strip = (a, b) => through(at(a)) + through(at(b).reverse(), false, 'L') + 'Z';
    return {
      shape: through(edge) + through([edge.at(-1), ...hem, back[0]], false, 'L') + through(back, false, 'L') + 'Z',
      folds: sum([0.24, 0.48, 0.74], k => through(at(k))), shade: strip(0.10, 0.26) + strip(0.54, 0.68), tie: box(x + side * 187 - 33, TIE - 6, 66, 11),
    };
  }

  // The chandelier has a flame for each of the busiest parts. Its arms reach out in two rings, seen a little from below.
  const HUB = -372, TIERS = [[172, -392, 0], [98, -466, 0.5]], MOST = 18;
  const lamps = count => { const low = Math.ceil(count * 0.62); return [low, count - low].flatMap((many, tier) => Array.from({length: many}, (_, i) => { const [r, y, turn] = TIERS[tier], a = (i + 0.5 + turn) / many * TAU; return {x: r * Math.cos(a), y: y + r * 0.13 * Math.sin(a), near: Math.sin(a), tier}; })).sort((a, b) => a.near - b.near); };
  const reach = ({x, y, tier}) => { const from = tier ? HUB - 84 : HUB; return [[0, from], [x * 0.30, from + 26], [x * 0.72, y + 44], [x, y]]; };
  const STEM = `M-1.6 ${TOP}H1.6V-520C5 -512 5 -500 2 -492C9 -480 12 -462 5 -448C2 -438 3 -424 8 -414C16 -402 17 -382 9 -368C5 -358 3 -352 0 -340C-3 -352 -5 -358 -9 -368C-17 -382 -16 -402 -8 -414C-3 -424 -2 -438 -5 -448C-12 -462 -9 -480 -2 -492C-5 -500 -5 -512 -1.6 -520Z`;
  const FLAME = 'M0 -19C7 -9 7 -1 0 2C-7 -1 -7 -9 0 -19Z', hung = new WeakMap();
  function chandelier(sound) {
    if (!hung.has(sound)) {
      const count = Math.min(MOST, sound.notes.length), all = lamps(count);
      const who = sound.notes.map((list, i) => [list.length, i]).sort((x, y) => y[0] - x[0]).slice(0, count).map(([, i]) => i).sort((x, y) => x - y);
      hung.set(sound, {who, all, arms: sum(all, l => ribbon(reach(l), [2.6, 2.2, 1.9, 2.4])), wires: sum(all, l => through(reach(l))) + `M0 ${TOP}V-340`, cups: sum(all, ({x, y}) => box(x - 7, y - 2, 14, 4) + box(x - 3, y - 20, 6, 19))});
    }
    return hung.get(sound);
  }

  // Once the last full moment of the song is over it is morning, and birds go by outside. A beat of a wing is two strokes.
  function birds(ebb, bars) {
    const flight = ebb * 26;
    return ebb && sum(Array.from({length: 15}, (_, i) => i), i => {
      const k = flight * (0.055 + 0.03 * rand(i + 5)) - 0.11 * i;
      if (k < 0 || k > 1.2) return '';
      const x = -1000 + 1900 * k, y = -300 - 330 * rand(i + 31) + 22 * Math.sin(k * 9 + i), a = 11 + 9 * rand(i + 77), w = a * 0.7 * Math.sin(bars * 11 * (0.8 + 0.4 * rand(i + 9)) + i * 2);
      return `M${n(x - a)} ${n(y - w)}Q${n(x - a * 0.4)} ${n(y - a * 0.4 - w * 0.4)} ${n(x)} ${n(y)}Q${n(x + a * 0.4)} ${n(y - a * 0.4 - w * 0.4)} ${n(x + a)} ${n(y - w)}Q${n(x + a * 0.35)} ${n(y - a * 0.1 - w * 0.4)} ${n(x)} ${n(y + a * 0.2)}Q${n(x - a * 0.35)} ${n(y - a * 0.1 - w * 0.4)} ${n(x - a)} ${n(y - w)}Z`;
    });
  }

  Loom.forms.salon = {
    about: 'A tall flooded room with the backdrop in its three arched windows. The curtains blow with the voice, and the chandelier has a flame for each part.',
    box: [1, 735], fill: [1, 1], at: 0.5, ground: 0,
    shots: [{size: [1, 1.10]}, {size: [1.7, 1.5], x: 0.18}, {size: [1.9, 1.7], sun: {at: 0.55, size: 1}}],
    draw({sound, t, bars, kick, voice = [], ebb = 0, aspect = 16 / 9, frame: {size = 1, x: middle = 0.5} = {}}) {
      const out = [], put = (d, role, tier, more) => out.push({d, role, tier, ...more}), pen = (d, tier, more) => put(d, 'contour', tier, {tube: '', ...more});
      // `stars` has somebody on its hill, far to the left. Nobody is seen from this room, so a nearer hill stands there, whatever the shot.
      const hill = -462 * aspect, flock = birds(ebb, bars);
      put(`M${n(hill - 300)} 0C${n(hill - 160)} -70 ${n(hill - 90)} -104 ${n(hill)} -104C${n(hill + 110)} -104 ${n(hill + 190)} -40 ${n(hill + 330)} 0Z`, 'figure', 1, {m: [1 / size, 0, 0, 1 / size, (0.5 - middle) * aspect * 1000 / size, 0]});
      if (flock) put(flock, 'figure', 1, {small: true});
      put(sum(CENTRES, x => box(x - HALF, -23, HALF * 2, 6)), 'dark', 2, {tube: ''});
      out.push(...WALL);

      const wind = Math.min(1, 0.14 + 0.62 * Math.max(0, ...voice.map(v => present(sound, v, t))) + 0.08 * kick);
      CENTRES.forEach((x, i) => [-1, 1].forEach((side, k) => {
        const c = curtain(x, side, wind * (0.55 + 0.45 * Math.sin(bars * Math.PI / 4 + i * 1.7 + k * 2.1)), bars * Math.PI / 2 + i * 2 + k), tint = ((i * 2 + k) / 6 + 0.08) % 1;
        put(c.shape, 'accent', 1, {tint, matte: true}); put(c.shade, 'shade', 2, {o: 0.7, flat: true, tube: ''}); put(c.folds, 'line', 2, {flat: true, tint});
        put(c.tie, 'ledge', 2, {flat: true, tube: ''}); pen(c.shape, 1, {fine: true}); pen(c.folds, 2, {fine: true});
      }));

      const {who, all, arms, wires, cups} = chandelier(sound), m = about(0, TOP, 0.010 * Math.sin(bars * Math.PI / 2));
      for (const d of [STEM, arms, cups]) put(d, 'figure', 1, {m, tube: ''});
      put('', 'thread', 1, {m, tube: wires});
      all.forEach(({x, y}, i) => {
        const lit = Math.min(1, 0.42 + 0.58 * sound.level(who[i], t) + 0.3 * sound.touch(who[i], t).strike), s = 0.75 + 0.5 * lit;
        put(FLAME, 'light', 1, {m: times(m, [s, 0, 0, s, x, y - 20]), o: lit, tint: i / all.length, small: true});
      });
      return out;
    },
  };
})();
