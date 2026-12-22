/* SPDX-License-Identifier: AGPL-3.0-only */
// Units: ground at y = 0, up is negative.
(function () {
  const {n, circle, box, bar, bust, rand, ease} = Loom.pen;
  const CAST = Object.keys(Loom.people);
  const casting = [[/viola|violin|bow/i, 'violinist'], [/cello|bass|weight|sub/i, 'bassist'], [/piano|upright|marimba|vibra|chord/i, 'pianist'], [/horn|brass|clarinet|trumpet/i, 'trumpeter'], [/vowel|voice|answer/i, 'couple'], [/hat|kick|keel|pulse|impact/i, 'dancer']];

  const COLS = 8, FLOORS = 4, BAY = 146, RISE = 108, BASE = 112, LEFT = -COLS * BAY / 2, TOP = -(BASE + FLOORS * RISE + 24);
  const W = 104, H = 78, across = c => LEFT + BAY * (c + 0.5), sill = f => -(BASE + f * RISE + 12);
  const homes = new WeakMap();
  function lease(sound) {
    if (homes.has(sound)) return homes.get(sound);
    const heard = sound.notes.map((x, part) => [part, x.length]).filter(([, count]) => count).sort((a, b) => b[1] - a[1]).slice(0, COLS * FLOORS).map(([part]) => part).sort((a, b) => rand(a) - rand(b));
    const list = [];
    heard.forEach((part, i) => {
      const f = Math.floor(i / COLS), c = i % COLS, {name} = sound.score.parts[part];
      // The part's own kind of neighbour if there is one, but never the same people next door.
      const near = [list[i - 1], list[i - 2], list[i - COLS], list[i - COLS + 1], list[i - COLS - 1]].map(r => r?.scene);
      const fits = who => f < FLOORS - 1 || who !== 'pianist';   // Her lamp is too tall for an arched window.
      const wish = [casting.find(([test]) => test.test(name))?.[1], ...CAST.map((_, k) => CAST[(i * 3 + k) % CAST.length])];
      list.push({part, f, x: across(c), y: sill(f), scene: wish.find(s => s && fits(s) && !near.includes(s)), flip: rand(part + 5) > 0.5 ? -1 : 1});
    });
    homes.set(sound, list);
    return list;
  }

  const each = (count, make) => Array.from({length: count}, (_, i) => make(i)).join(''), SIDES = [1, -1], both = make => SIDES.map(make).join('');
  const all = make => each(FLOORS * COLS, i => make(across(i % COLS), sill(Math.floor(i / COLS)), Math.floor(i / COLS), i % COLS));
  // The windows of the top floor are arched. `grow` draws the same opening larger, for the frame around it.
  const opening = (x, y, f, grow = 0) => f < FLOORS - 1 ? box(x - W / 2 - grow, y - H - grow, W + 2 * grow, H + grow)
    : `M${x - W / 2 - grow} ${y}H${x + W / 2 + grow}V${y - 48}A${W / 2 + grow} ${30 + grow} 0 0 0 ${x - W / 2 - grow} ${y - 48}Z`;
  const GABLE = `H-150V${TOP - 14}H-128C-112 ${TOP - 14} -104 ${TOP - 22} -96 ${TOP - 34}C-78 ${TOP - 60} -40 ${TOP - 66} 0 ${TOP - 66}C40 ${TOP - 66} 78 ${TOP - 60} 96 ${TOP - 34}C104 ${TOP - 22} 112 ${TOP - 14} 128 ${TOP - 14}H150V${TOP}`;
  const TANK = `H-452V${TOP - 80}L-410 ${TOP - 106}L-368 ${TOP - 80}V${TOP}`, EDGE = -LEFT + 12;
  const wall = roof => `M${-EDGE} 0V${TOP + 12}Q${-EDGE} ${TOP} ${12 - EDGE} ${TOP}${roof}H${EDGE - 12}Q${EDGE} ${TOP} ${EDGE} ${TOP + 12}V0`;

  // A striped awning with a scalloped hem. Every other stripe is the lighter one.
  const STRIPES = 14, awning = (x, w, odd) => each(STRIPES, i => {
    if (odd !== undefined && i % 2 !== odd) return '';
    const a = w / STRIPES, b = (w + 28) / STRIPES, [p, q, u, v] = [x + i * a, x + (i + 1) * a, x - 14 + i * b, x - 14 + (i + 1) * b];
    return `M${n(p)} -88L${n(u)} -58A${n(b / 2)} 7 0 0 0 ${n(v)} -58L${n(q)} -88Z`;
  });
  const SHOPS = [[LEFT + 26, 436], [-LEFT - 462, 436]], shop = make => SHOPS.map(([x, w]) => make(x, w)).join('');
  // Wrought iron: a rail with a belly, and a scroll in every other gap.
  const iron = (x, y, wide) => `M${x} ${y - 29}H${x + wide}M${x} ${y - 25}H${x + wide}M${x} ${y - 3}H${x + wide}` + each(Math.round(wide / 13) + 1, i => {
    const at = x + wide * i / Math.round(wide / 13);
    return `M${n(at)} ${y - 25}C${n(at + 4)} ${y - 18} ${n(at + 4)} ${y - 8} ${n(at)} ${y - 3}`;
  });
  const BALCONIES = [[0, 1, 1], [7, 1, 1], [2, 2, 2], [4, 2, 2], [0, 1, 3], [7, 1, 3]].map(([c, wide, f]) => [across(c) - 64, sill(f) + 4, BAY * wide - 18]);

  const shell = [
    // Roof: a water tank on legs, chimneys, aerials.
    {d: bar(-446, TOP, -440, TOP - 34, 2) + bar(-374, TOP, -380, TOP - 34, 2) + bar(-410, TOP, -410, TOP - 34, 2) + bar(-446, TOP - 4, -376, TOP - 32, 1) + bar(-374, TOP - 4, -444, TOP - 32, 1), role: 'dark', tier: 2, tube: ''},
    {d: `M-452 ${TOP - 32}V${TOP - 80}H-368V${TOP - 32}Z`, role: 'mass', tier: 1},
    {d: `M-460 ${TOP - 78}L-410 ${TOP - 108}L-360 ${TOP - 78}Z` + bar(-410, TOP - 106, -410, TOP - 114, 2), role: 'dark', tier: 2},
    {d: each(6, i => `M${-440 + i * 12} ${TOP - 78}V${TOP - 34}`) + `M-452 ${TOP - 44}H-368M-452 ${TOP - 66}H-368`, role: 'seam', tier: 3},
    {d: [276, 300, 450].map(x => box(x, TOP - 40, 18, 40) + box(x - 3, TOP - 42, 24, 5) + box(x + 4, TOP - 54, 10, 13)).join(''), role: 'dark', tier: 2},
    {d: `M380 ${TOP}V${TOP - 84}M362 ${TOP - 78}H398M366 ${TOP - 66}H394M370 ${TOP - 54}H390M-250 ${TOP}V${TOP - 46}M-266 ${TOP - 40}H-234`, role: 'seam', tier: 2},
    {d: wall(GABLE) + 'Z', role: 'body', tier: 1},
    {d: wall(TANK + GABLE), role: 'contour', tier: 1},
    ...Array.from({length: FLOORS}, (_, f) => ({d: box(-EDGE, -(BASE + (f + 1) * RISE), 2 * EDGE, RISE), role: 'coat', tint: 0.62 + 0.11 * f, tier: 2})),
    // Corners of dressed stone, and shade where the wall lies under something.
    {d: both(s => each(15, i => box(s > 0 ? EDGE - 26 - i % 2 * 12 : -EDGE, TOP + 24 + i * 29, 26 + i % 2 * 12, 25))), role: 'dusk', tier: 3, o: 0.26},
    {d: box(-EDGE, TOP + 9, 2 * EDGE, 13) + each(FLOORS, f => box(-EDGE, -(BASE + f * RISE) + 2, 2 * EDGE, 6)), role: 'dusk', tier: 2, o: 0.55},
    {d: box(-EDGE, TOP + 14, 26, -TOP - 14), role: 'dusk', tier: 2, o: 0.34}, {d: box(EDGE - 46, TOP + 24, 8, -TOP - 120), role: 'glint', tier: 3, o: 1.4},
    // Cornice on brackets, string courses, and a stone frame round every window.
    {d: `M${-EDGE - 12} ${TOP - 7}V${TOP + 1}H${-EDGE - 4}V${TOP + 9}H${EDGE + 4}V${TOP + 1}H${EDGE + 12}V${TOP - 7}Z`, role: 'ledge', tier: 1, tube: `M${-EDGE - 12} ${TOP}H${EDGE + 12}`},
    {d: each(43, i => box(-EDGE + 9 + i * 28, TOP + 9, 9, 10)), role: 'ledge', tier: 3, tube: ''},
    {d: each(FLOORS, f => box(-EDGE - 5, -(BASE + f * RISE + 4), 2 * EDGE + 10, 6)), role: 'ledge', tier: 1, tube: each(FLOORS, f => `M${-EDGE - 5} ${-(BASE + f * RISE + 1)}H${EDGE + 5}`)},
    {d: all((x, y, f) => opening(x, y, f, 5) + box(x - W / 2 - 9, y, W + 18, 4) + (f < FLOORS - 1 ? box(x - W / 2 - 10, y - H - 10, W + 20, 5) : '') + `M${x - 6} ${y - H - 13}L${x - 4} ${y - H + 3}H${x + 4}L${x + 6} ${y - H - 13}Z`), role: 'ledge', tier: 3, tube: ''},
    {d: all((x, y, f) => opening(x, y, f)), role: 'plane', tier: 2},
    {d: all((x, y, f, c) => { const k = 8 + (c * 5 + f * 3) % 4 * 4, at = x + ((c * 3 + f) % 5 - 2) * 9; return `M${at - k + 12} ${y - H + 8}L${at - k - 14} ${y}H${at + k - 14}L${at + k + 12} ${y - H + 8}Z`; }), role: 'glint', tier: 3, o: 0.8},
    // Curtains in the rooms where nobody is playing.
    {d: all((x, y, f, c) => both(s => (c * 7 + f * 5) % 3 ? bust([[x + s * W / 2, y - H + (f === 3 ? 34 : 0)], [x + s * (W / 2 - 20 - (c * 3 + f) % 3 * 6), y - H + (f === 3 ? 14 : 0)], [x + s * (W / 2 - 17), y - 44], [x + s * (W / 2 - 8), y - 30], [x + s * (W / 2 - 13), y - 12], [x + s * (W / 2 - 14), y], [x + s * W / 2, y]]) : '')), role: 'pane', tier: 3},
    // An oculus in the gable.
    {d: circle(0, TOP - 34, 20), role: 'ledge', tier: 2}, {d: circle(0, TOP - 34, 15.6), role: 'plane', tier: 2, tube: ''},
    // Shops and door.
    {d: shop((x, w) => box(x - 5, -64, w + 10, 64)) + 'M-58 0V-58A58 40 0 0 1 58 -58V0Z', role: 'ledge', tier: 2, tube: ''},
    {d: shop((x, w) => box(x, -60, w, 52)) + `M-46 0V-58A46 31 0 0 1 46 -58V0Z`, role: 'plane', tier: 2},
  ];
  const street = [
    {d: shop((x, w) => each(3, i => `M${n(x + w * (i + 1) / 4)} -60V-8`)), role: 'seam', tier: 2},
    {d: shop((x, w) => box(x, -8, w, 8)), role: 'dark', tier: 2, tube: ''},
    {d: 'M0 -58V0M-46 -58H46' + each(5, i => { const a = Math.PI * (i + 1) / 6; return `M0 -58L${n(46 * Math.cos(a))} ${n(-58 - 31 * Math.sin(a))}`; }) + both(s => `M${s * 8} -50H${s * 38}V-30H${s * 8}ZM${s * 8} -24H${s * 38}V-6H${s * 8}Z`), role: 'seam', tier: 3},
    {d: shop((x, w) => awning(x, w)), tube: shop((x, w) => `M${x} -88L${x - 14} -58${each(STRIPES, i => `A${n((w + 28) / STRIPES / 2)} 7 0 0 0 ${n(x - 14 + (i + 1) * (w + 28) / STRIPES)} -58`)}L${x + w} -88Z`), role: 'mass', tier: 1, tint: 0.94},
    {d: shop((x, w) => awning(x, w, 1)), role: 'ledge', tier: 2, tube: ''},
    {d: `M${-EDGE} ${TOP + 20}H${EDGE}M${-EDGE} ${-(BASE + 1)}H${EDGE}M-46 0V-58A46 31 0 0 1 46 -58V0` + shop((x, w) => `M${x} -88L${x - 14} -58${each(STRIPES, i => `A${n((w + 28) / STRIPES / 2)} 7 0 0 0 ${n(x - 14 + (i + 1) * (w + 28) / STRIPES)} -58`)}L${x + w} -88Z`), role: 'contour', fine: true, tier: 1},
  ];
  const rails = BALCONIES.map(b => iron(...b)).join(''), floorsOut = BALCONIES.map(([x, y, w]) => box(x - 4, y - 3, w + 8, 6) + [0.12, 0.5, 0.88].map(k => `M${n(x + w * k - 5)} ${y + 3}H${n(x + w * k + 5)}L${n(x + w * k)} ${y + 13}Z`).join('')).join('');
  // The café and the instrument shop stay open all night.
  const REGULARS = [['reader', 0.12], ['couple', 0.37], ['plant', 0.62], ['dreamer', 0.86], ['bassist', 0.12], ['gramophone', 0.38], ['violinist', 0.63], ['trumpeter', 0.85]];

  Loom.forms.rooms = {
    about: 'An apartment house at night. Each room belongs to one part: its light comes on while the part plays, and whoever lives there moves.',
    box: [1230, 684], fill: [0.94, 0.95], at: 0.5, ground: 0,
    shots: [{}, {size: [1.9, 1.7], x: 0.72, sun: {at: 0.12, size: 0.7, high: 0.10}}, {size: 0.5, x: 0.30, sun: {at: 0.64, size: 1.25}}],
    draw({sound, t, kick = 0}) {
      const beat = t * sound.score.bpm / 60, sway = beat * Math.PI / 2, warm = 0.66 + 0.18 * kick, out = [{d: 'M-820 0H820', role: 'ground', tier: 1}, ...shell];
      out.push({d: circle(0, TOP - 34, 13.6), role: 'light', tier: 1, small: true, tint: 0.62, o: 0.55 + 0.45 * kick}, {d: `M0 ${TOP - 50}V${TOP - 18}M-16 ${TOP - 34}H16`, role: 'seam', tier: 3});
      for (const r of lease(sound)) {
        // A lamp comes on at once and goes out slowly, so a busy part keeps its room lit instead of flashing.
        let held = 0;
        for (let k = 0; k < 14; k++) held = Math.max(held, sound.level(r.part, t - k * 0.09) * Math.exp(-k * 0.16));
        const light = ease(0.05, 0.34, held);
        if (light < 0.02) continue;
        const {strike} = sound.touch(r.part, t);
        out.push({d: opening(r.x, r.y, r.f), role: 'light', tier: 1, tint: r.part / sound.score.parts.length, o: light}, {d: Loom.people[r.scene](sway + r.part, strike), role: 'figure', tier: 1, o: light, m: [r.flip, 0, 0, 1, r.x, r.y]});
      }
      out.push({d: shop((x, w) => box(x, -60, w, 52)) + 'M-44 0V-58A44 29 0 0 1 44 -58V0Z', role: 'light', tier: 1, tint: 0.14, o: warm});
      REGULARS.forEach(([who, k], i) => { const [x, w] = SHOPS[i >> 2]; out.push({d: Loom.people[who](sway * 0.5 + i, kick * 0.5), role: 'figure', tier: 1, o: 0.94, m: [0.66, 0, 0, 0.66, x + w * k, -8]}); });
      out.push(...street, {d: floorsOut, role: 'ledge', tier: 2, tube: ''}, {d: rails, role: 'seam', tier: 2});
      // The cat goes where it likes.
      out.push({d: Loom.people.cat(sway * 0.5, kick), role: 'dark', tier: 2, tube: '', m: [0.52, 0, 0, 0.52, 204, TOP - 7]});
      return out;
    },
  };
})();
