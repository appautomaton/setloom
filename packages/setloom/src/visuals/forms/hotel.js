/* SPDX-License-Identifier: AGPL-3.0-only */
// An original drawing in the manner of the Ocean Drive hotels: everything comes in threes, corners are round,
// and each row of windows wears one long eyebrow. Units: ground at y = 0, up is negative.
(function () {
  const {n, circle, box, bar, leaf, ribbon, rand, ease} = Loom.pen;
  const SIDES = [1, -1], both = make => SIDES.map(make).join(''), each = (count, make) => Array.from({length: count}, (_, i) => make(i)).join('');
  // The same slab on either side of the middle, from `a` out to `b`.
  const slab = (s, a, b, y, h) => box(s > 0 ? a : -b, y, b - a, h);
  const ring = (x, y, r, w) => circle(x, y, r + w / 2) + `M${n(x + r - w / 2)} ${y}A${r - w / 2} ${r - w / 2} 0 1 1 ${n(x - r + w / 2)} ${y}A${r - w / 2} ${r - w / 2} 0 1 1 ${n(x + r - w / 2)} ${y}Z`;

  // Wings with round shoulders, a low step toward the middle, then a tower that narrows three times to a cap.
  const STEPS = [[104, 484, 14], [78, 542, 12], [54, 588, 10]], next = i => STEPS[i + 1]?.[0] ?? 32;
  const rise = STEPS.map(([x, y, r], i) => `V${r - y}Q${-x} ${-y} ${r - x} ${-y}H${-next(i)}`).join('');
  const fall = [...STEPS].reverse().map(([x, y, r]) => `V${-y}H${x - r}Q${x} ${-y} ${x} ${r - y}`).join('');
  const OUTLINE = `M-470 0V-348Q-470 -392 -426 -392H-236V-408H-150V-424H-104${rise}V-616C-32 -634 -18 -646 0 -648C18 -646 32 -634 32 -616${fall}V-424H150V-408H236V-392H426Q470 -392 470 -348V0`;

  const SILLS = [-112, -202, -292], HIGH = 50, BAYS = [[128, 204], [228, 304], [336, 466]];
  // The end bay turns the corner, so its panes grow narrower toward the edge.
  const corner = [0.32, 0.60, 0.82].map(k => 336 + 130 * Math.sin(k * Math.PI / 2));
  const windows = SILLS.flatMap((y, f) => BAYS.flatMap(([a, b], r) => SIDES.map((s, side) => {
    const x = s > 0 ? a : -b, w = b - a, round = r === 2, d = !round ? box(x, y - HIGH, w, HIGH) : s > 0
      ? `M${a} ${y - HIGH}V${y}H${b - 7}Q${b} ${y} ${b} ${y - 7}V${y - HIGH + 7}Q${b} ${y - HIGH} ${b - 7} ${y - HIGH}Z` : `M${-a} ${y - HIGH}H${7 - b}Q${-b} ${y - HIGH} ${-b} ${y - HIGH + 7}V${y - 7}Q${-b} ${y} ${7 - b} ${y}H${-a}Z`;
    return {d, id: f * 6 + r * 2 + side, x: s * (round ? 392 : (a + b) / 2), y, flip: s};
  })));
  const bars = both(s => SILLS.map(y => `${[146, 186, 246, 286].map(x => `M${s * x} ${y - HIGH}V${y}`).join('')}${corner.map(x => `M${n(s * x)} ${y - HIGH}V${y}`).join('')}`).join(''));
  const blinds = both(s => SILLS.map(y => BAYS.map(([a, b]) => [17, 34].map(h => `M${s * a} ${y - HIGH + h}H${s * b}`).join('')).join('')).join(''));
  // Sky in the glass, at a slant that differs from pane to pane.
  const sky = windows.map(({x, y, id, flip}) => { const at = x + flip * (id % 3 - 1) * 12, k = 7 + id % 4 * 3; return `M${n(at - k + 8)} ${y - HIGH}L${n(at - k - 12)} ${y}H${n(at + k - 12)}L${n(at + k + 8)} ${y - HIGH}Z`; }).join('');

  const brow = (s, y) => s > 0 ? `M104 ${y}V${y + 8}H484Q490 ${y + 8} 490 ${y + 4}Q490 ${y} 484 ${y}Z` : `M-104 ${y}H-484Q-490 ${y} -490 ${y + 4}Q-490 ${y + 8} -484 ${y + 8}H-104Z`;
  // Fins stand off the tower. Each has the sun on one side and a strip of shade on the other.
  const FINS = [[22, 612], [40, 580], [62, 534], [88, 476]];
  const fins = both(s => FINS.map(([x, y]) => `M${s * x - 2.6} -170V${3 - y}Q${s * x - 2.6} ${-y} ${s * x} ${-y}Q${s * x + 2.6} ${-y} ${s * x + 2.6} ${3 - y}V-170Z`).join(''));
  const hollows = both(s => FINS.map(([x, y]) => box(s * x - 10, 4 - y, 7, y - 174)).join(''));

  // The sign is bent glass in the neon look and cut letters everywhere else.
  const LETTERS = [
    [[0, 0, 0, 28], [20, 0, 20, 28], [0, 13, 20, 13]], null, [[0, 1, 20, 1], [10, 1, 10, 28]], [[1, 0, 1, 28], [1, 1, 18, 1], [1, 13, 15, 13], [1, 27, 18, 27]], [[1, 0, 1, 27], [1, 27, 18, 27]],
  ];
  const letter = i => -82 + i * 36, SIGN = LETTERS.map((strokes, i) => strokes ? strokes.map(([a, b, c, d]) => bar(letter(i) + a, b - 158, letter(i) + c, d - 158, 2.3)).join('') : ring(letter(i) + 10, -144, 12.6, 4.6)).join('');
  const TUBES = LETTERS.map((strokes, i) => strokes ? strokes.map(([a, b, c, d]) => `M${letter(i) + a} ${b - 158}L${letter(i) + c} ${d - 158}`).join('') : circle(letter(i) + 10, -144, 12.6)).join('');
  const BULBS = Array.from({length: 12}, (_, i) => circle(-104.5 + i * 19, -99.5, 2.5));
  const lounge = s => slab(s, 184, 452, -86, 62);

  const before = [
    {d: 'M-620 0H620', role: 'ground', tier: 1},
    {d: ribbon([[0, -640], [0, -690], [0, -724]], [5, 3, 0.8]), tube: 'M0 -648V-724', role: 'dark', tier: 1},
    {d: OUTLINE + 'Z', role: 'body', tier: 1},
    {d: OUTLINE, role: 'contour', tier: 1},
    {d: `M-104 0V-424${rise}V-616C-32 -634 -18 -646 0 -648C18 -646 32 -634 32 -616${fall}V0Z`, role: 'coat', tint: 0.84, tier: 2}, {d: both(s => slab(s, 104, 470, -104, 104)), role: 'coat', tint: 0.62, tier: 2},
    // The ends turn away like the side of a drum, and the tower throws its shadow along the left wing.
    {d: box(-470, -340, 34, 340), role: 'dusk', tier: 2, o: 0.62}, {d: box(-436, -390, 40, 390), role: 'dusk', tier: 2, o: 0.32}, {d: box(458, -340, 12, 340), role: 'dusk', tier: 2, o: 0.35},
    {d: `M-104 -424H-150V-408H-168L-190 -392V-104H-104Z`, role: 'dusk', tier: 2, o: 0.36},
    {d: box(428, -384, 9, 384) + box(441, -376, 4, 376), role: 'glint', tier: 3, o: 1},
    {d: both(s => SILLS.map(y => slab(s, 104, 470, y - HIGH - 8, 9)).join('') + slab(s, 170, 470, -96, 8)), role: 'dusk', tier: 2, o: 0.6},
    {d: both(s => [-386, -379, -372].map(y => slab(s, 104, 446, y, 2.6)).join('')), role: 'ledge', tier: 3},
    {d: both(s => SILLS.map(y => [212, 216, 220, 316, 320, 324].map(x => `M${s * x} ${y - HIGH}V${y}`).join('')).join('')), role: 'line', tier: 3},
    {d: windows.map(w => w.d).join(''), role: 'plane', tier: 2},
    {d: both(lounge), role: 'plane', tier: 2},
    {d: sky, role: 'glint', tier: 3, o: 0.9},
    {d: blinds, role: 'seam', tier: 3},
  ];
  const after = [
    {d: bars, role: 'seam', tier: 2},
    {d: both(s => SILLS.map(y => brow(s, y - HIGH - 16)).join('')), tube: both(s => SILLS.map(y => `M${s * 108} ${y - HIGH - 12}H${s * 488}`).join('')), role: 'ledge', tier: 1},
    {d: both(s => SILLS.map(y => slab(s, 122, 470, y, 3)).join('')), role: 'ledge', tier: 3, tube: ''},
    // Tower.
    {d: hollows, role: 'dusk', tier: 2, o: 0.55},
    {d: box(-14, -604, 28, 434), role: 'plane', tier: 2, tube: ''},
  ];
  const front = [
    {d: each(30, i => `M-14 ${-184 - i * 14}H14`), role: 'seam', tier: 3},
    {d: fins, tube: both(s => FINS.map(([x, y]) => `M${s * x} -172V${-y}`).join('')), role: 'ledge', tier: 1},
    {d: both(s => STEPS.map(([x, y], i) => slab(s, next(i), x - 3, -y, 3)).join('') + slab(s, 104, 150, -424, 3) + slab(s, 150, 236, -408, 3)) + box(-24, -652, 48, 4) + box(-15, -662, 30, 4) + box(-8, -672, 16, 4), role: 'ledge', tier: 2, tube: ''},
    // Terrace wall, steps, canopy on two thin columns.
    {d: both(s => [-19, -13, -7].map(y => slab(s, 172, 470, y, 2.4)).join('')), role: 'ledge', tier: 3},
    {d: both(s => [204, 289, 374, 432].map(x => `M${n(s * x)} -86V-24`).join('')), role: 'seam', tier: 2},
    {d: box(-56, -98, 112, 98), role: 'plane', tier: 2},
  ];
  const porch = [
    {d: 'M0 -64V0M-26 -64V0M26 -64V0M-52 -64H52' + each(9, i => { const a = Math.PI * (i + 1) / 10; return `M${n(9 * Math.cos(a))} ${n(-64 - 7 * Math.sin(a))}L${n(50 * Math.cos(a))} ${n(-64 - 31 * Math.sin(a))}`; }), role: 'seam', tier: 2},
    {d: both(s => ring(s * 82, -56, 11.4, 3.6)), role: 'ledge', tier: 2},
    {d: box(-100, -4, 200, 4) + box(-84, -8, 168, 4) + box(-68, -12, 136, 4), role: 'ledge', tier: 2, tube: ''},
    {d: both(s => box(s * 110 - 2.6, -104, 5.2, 104)), role: 'dark', tier: 2},
    {d: 'M-121 -103Q-121 -121 -103 -121H103Q121 -121 121 -103Z', role: 'ledge', tier: 1},
    {d: box(-114, -103, 228, 7), role: 'dark', tier: 2, tube: ''},
    {d: 'M-116 -112H116', role: 'seam', tier: 3},
    {d: `${both(s => SILLS.map(y => `M${s * 104} ${y - HIGH - 12}H${s * 488}`).join('') + FINS.map(([x, y]) => `M${s * x} -172V${-y}`).join('') + `M${s * 110} -103V0M${s * 52} -96V0`)}M-121 -103Q-121 -121 -103 -121H103Q121 -121 121 -103ZM-14 -172V-600M14 -172V-600`, role: 'contour', fine: true, tier: 1},
  ];
  // A pair of palms in pots at the ends of the terrace, close enough to be black.
  const potted = (x, t) => [-1.5, -1.12, -0.74, -0.36, 0.04, 0.42, 0.80, 1.18, 1.54].map((a, i) => { const q = a + 0.05 * Math.sin(t * 0.8 + i + x); return leaf(x, -60, q * 0.72, 70 - 9 * Math.abs(a) - i % 2 * 9, 6.4, 0.62 * q); }).join('') + ribbon([[x - 1, -22], [x + 1, -42], [x, -61]], [6, 4.6, 4]) + `M${x - 19} -26L${x - 14} 0H${x + 14}L${x + 19} -26Z`;

  const GUESTS = ['dreamer', 'plant', 'couple', 'violinist', 'cat', 'dancer', 'reader'], LOUNGE = [['trumpeter', 246], ['couple', 332], ['pianist', 412]];
  Loom.forms.hotel = {
    about: 'An art deco beach hotel with a finned tower and a lit sign. Other rooms light up on every beat, with their guests in them.',
    box: [1080, 724], fill: [0.9, 0.95], at: 0.46, ground: 0,
    shots: [{}, {size: [1.9, 1.7], x: 0.68, sun: {at: 0.12, size: 0.7}}, {size: 0.5, x: 0.30, sun: {at: 0.64, size: 1.25}}],
    draw({flow = 0, kick = 0, t = 0}) {
      // Each beat lights another set of rooms. A room that changes fades; it never snaps.
      const beats = flow * 16, beat = Math.floor(beats), k = ease(0, 0.3, beats - beat), on = (w, b) => rand(w.id * 3.7 + b * 1.3) < 0.44, sway = beats * Math.PI / 2;
      const sets = [['', 0], ['', 0.80 + 0.20 * kick], ['', k * 0.86], ['', (1 - k) * 0.86]], guests = [];
      for (const w of windows) {
        const set = sets[on(w, beat) ? (on(w, beat - 1) ? 1 : 2) : on(w, beat - 1) ? 3 : 0];
        set[0] += w.d;
        if (set[1] > 0.02) guests.push({d: Loom.people[GUESTS[(w.id * 3 + (w.id >> 2)) % 7]](sway * 0.5 + w.id, kick * 0.6), role: 'figure', tier: 1, o: set[1], m: [0.63 * w.flip, 0, 0, 0.63, w.x, w.y]});
      }
      const warm = 0.62 + 0.22 * kick;
      return [
        ...before,
        ...sets.slice(1).map(([d, o]) => ({d, role: 'light', tint: 0.3, tier: 1, o})), ...guests,
        {d: both(lounge), role: 'light', tint: 0.16, tier: 1, o: warm},
        ...SIDES.flatMap(s => LOUNGE.map(([who, x], i) => ({d: Loom.people[who](sway * 0.5 + i, kick), role: 'figure', tier: 1, o: 0.94, m: [0.74, 0, 0, 0.74, s * x, -24]}))),
        ...after,
        {d: box(-11, -600, 22, 428), role: 'light', tint: 0.62, tier: 1, o: 0.66 + 0.34 * kick},
        ...front,
        {d: box(-52, -94, 104, 94), role: 'light', tint: 0.16, tier: 1, o: warm},
        ...porch,
        {d: both(s => circle(s * 82, -56, 8.6)), role: 'light', tint: 0.62, tier: 2, small: true, o: warm},
        // The letters stand on a board of their own, so they can be read whatever colour the walls are.
        {d: box(-97, -165, 194, 42), role: 'plane', tier: 2, tube: ''}, {d: box(-97, -167, 194, 3), role: 'ledge', tier: 3, tube: ''},
        {d: SIGN, tube: TUBES, role: 'accent', small: true, tint: 0.92, tier: 1},
        // Two bulbs in three are lit, and the dark one runs along the canopy.
        ...[0, 1, 2].map(i => ({d: BULBS.filter((_, b) => b % 3 === i).join(''), role: 'light', tint: 0.12, small: true, tier: 2, o: (beat + i) % 3 === 0 ? 0.25 : 1})),
        {d: potted(-524, t) + potted(524, t), role: 'dark', tier: 2, tube: ''},
      ];
    },
  };
})();
