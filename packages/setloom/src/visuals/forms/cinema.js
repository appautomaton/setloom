/* SPDX-License-Identifier: AGPL-3.0-only */
// A picture palace with a tall sign and a running canopy. An original drawing. Units: ground at y = 0, up is negative.
(function () {
  const {n, box, circle, cut, bar, leaf, ease} = Loom.pen, TAU = Math.PI * 2;
  const both = make => [1, -1].map(make).join(''), each = (count, make) => Array.from({length: count}, (_, i) => make(i)).join('');
  const FRONT = 'M-430 0V-404H-372V-432H-300V-462H-226V-494H-150C-140 -540 -84 -572 0 -574C84 -572 140 -540 150 -494H226V-462H300V-432H372V-404H430V0';
  const FAN = 'M-128 -486C-120 -528 -70 -552 0 -554C70 -552 120 -528 128 -486Z', rays = each(11, i => { const a = Math.PI * (i + 1) / 12; return `M${n(20 * Math.cos(a))} ${n(-486 - 8 * Math.sin(a))}L${n(122 * Math.cos(a))} ${n(-486 - 64 * Math.sin(a))}`; });
  const wedges = Array.from({length: 12}, (_, i) => { const p = (a, r) => [r * 124 * Math.cos(a), -486 - r * 66 * Math.sin(a)], [a, b] = [i, i + 1].map(k => Math.PI * k / 12); return cut([p(a + 0.03, 0.2), p(a + 0.03, 1), p(b - 0.03, 1), p(b - 0.03, 0.2)]); });
  // Three tall windows of glass brick, with fins between them.
  const BAYS = [-92, 0, 92], bay = x => `M${x - 32} -236V-420Q${x - 32} -448 ${x} -450Q${x + 32} -448 ${x + 32} -420V-236Z`, bricks = BAYS.map(x => each(9, i => `M${x - 32} ${-256 - i * 20}H${x + 32}`) + `M${x - 11} -236V-444M${x + 11} -236V-444`).join('');
  const PIERS = both(s => [46, 138, 168, 198].map((x, i) => box(s * x - 3, -(468 - i * 8), 6, 232 - i * 8)).join('')), BANDS = both(s => [0, 1, 2, 3].map(i => box(s > 0 ? 222 : -430, -384 + i * 13, 208, 4)).join(''));
  // The sign: strokes for each letter, in a field 34 wide and 46 high.
  const LETTERS = {C: [[30, 8, 22, 1], [22, 1, 10, 1], [10, 1, 2, 10], [2, 10, 2, 36], [2, 36, 10, 45], [10, 45, 22, 45], [22, 45, 30, 38]], I: [[16, 1, 16, 45]], N: [[3, 45, 3, 1], [3, 1, 29, 45], [29, 45, 29, 1]], E: [[28, 1, 4, 1], [4, 1, 4, 45], [4, 45, 28, 45], [4, 22, 22, 22]], M: [[2, 45, 4, 1], [4, 1, 16, 28], [16, 28, 28, 1], [28, 1, 30, 45]], A: [[2, 45, 16, 1], [16, 1, 30, 45], [8, 29, 24, 29]]};
  const WORD = [...'CINEMA'], SIGN = [254, -678, 78, 420], strokes = (draw, i) => LETTERS[WORD[i]].map(([a, b, c, d]) => draw(SIGN[0] + 23 + a, SIGN[1] + 44 + i * 61 + b, SIGN[0] + 23 + c, SIGN[1] + 44 + i * 61 + d)).join('');
  const [sx, sy, sw, sh] = SIGN, BLADE = `M${sx} ${sy + 26}Q${sx} ${sy} ${sx + sw / 2} ${sy - 10}Q${sx + sw} ${sy} ${sx + sw} ${sy + 26}V${sy + sh - 20}L${sx + sw / 2} ${sy + sh + 14}L${sx} ${sy + sh - 20}Z`;
  const edge = Array.from({length: 46}, (_, i) => { const q = i / 46 * 2, y = q < 1 ? sy + 34 + (sh - 62) * q : sy + sh - 28 - (sh - 62) * (q - 1); return circle(q < 1 ? sx + 7 : sx + sw - 7, y, 3); });
  // The canopy, its board and the bulbs beneath it.
  const CANOPY = 'M-340 -226H340L356 -210V-150H-356V-210Z', BOARD = [-322, -212, 644, 50], bulbs = Array.from({length: 36}, (_, i) => circle(-346 + i * 19.77, -141, 3.6)), rim = Array.from({length: 34}, (_, i) => circle(-330 + i * 20, -219, 2.8));
  const DOORS = [-126, -42, 42, 126], posters = [-262, 262];
  const PALM = (x, t) => [-1.5, -1.1, -0.7, -0.3, 0.1, 0.5, 0.9, 1.3].map((a, i) => leaf(x, -52, a * 0.75 + 0.05 * Math.sin(t * 0.8 + i + x), 60 - 7 * Math.abs(a), 6, 0.6 * a)).join('') + `M${x - 17} -24L${x - 12} 0H${x + 12}L${x + 17} -24ZM${x - 3} -24V-54H${x + 3}V-24Z`;

  Loom.forms.cinema = {
    kin: 'hotel', about: 'A picture palace at night. The board over the doors shows the melody that is about to play, note by note, the bulbs run round the canopy, and the letters of the sign light up one after another.',
    box: [1010, 700], fill: [0.93, 0.95], at: 0.47, ground: 0,
    shots: [{}, {size: [1.8, 1.65], x: 0.40, sun: {at: 0.78, size: 0.7}}, {size: 0.5, x: 0.30, sun: {at: 0.64, size: 1.25}}],
    draw({sound, t, bars = 0, kick = 0, voice = [], flow = 0}) {
      const beats = bars * 4, beat = Math.floor(beats), k = ease(0, 0.35, beats - beat), out = [];
      // The board is the next two bars of the melody. A note is lit while it sounds, just inside the left end.
      const lead = voice.length ? voice : sound.notes.map((_, i) => i), span = 480 / sound.score.bpm, from = t - span * 0.08, [bx, by, bw, bh] = BOARD, coming = lead.flatMap(part => { const list = sound.notes[part]; return list.slice(Math.max(0, sound.after(list, from) - 6), sound.after(list, from + span)).filter(([s, long]) => s + long > from).map(note => [note, part]); });
      const pitches = lead.flatMap(part => sound.notes[part].map(note => note[2])).filter(Boolean), low = Math.min(...pitches, 127), high = Math.max(...pitches, low + 1);
      const row = ([, , pitch]) => by + bh - 12 - Math.round((((pitch || low) - low) / (high - low)) * 6) * 5.4, note = ([s, long]) => [Math.max(bx + 6, bx + 6 + (bw - 12) * (s - from) / span), Math.min(bx + bw - 6, bx + 6 + (bw - 12) * (s + Math.max(long, span * 0.02) - from) / span)];
      const marks = coming.map(([one, part]) => { const [a, b] = note(one); return b - a > 1.5 ? {now: one[0] <= t && one[0] + one[1] > t, part, d: box(a, row(one) - 2.4, b - a - 1.2, 4.8)} : null; }).filter(Boolean);
      const letter = i => { const at = (beat + (i < 0 ? 1 : 0)) % 8; return at >= 6 ? (at === 7 && beats % 1 > 0.5 ? 0.25 : 1) : i < at ? 1 : i === at ? 0.18 + 0.82 * k : 0.18; };
      out.push({d: 'M-620 0H620', role: 'ground', tier: 1}, {d: FRONT + 'Z', role: 'body', tier: 1}, {d: FRONT, role: 'contour', tier: 1, hide: BLADE},
        {d: both(s => box(s > 0 ? 222 : -430, -404, 208, 404)), role: 'coat', tint: 0.62, tier: 2}, {d: box(-206, -494, 412, 268), role: 'coat', tint: 0.86, tier: 2},
        {d: box(-430, -404, 30, 404) + box(388, -404, 42, 404), role: 'dusk', tier: 2, o: 0.5}, {d: box(-430, -150, 860, 60), role: 'dusk', tier: 2, o: 0.45},
        {d: BANDS, role: 'ledge', tier: 2}, {d: both(s => [[430, 404, 372], [372, 432, 300], [300, 462, 226], [226, 494, 150]].map(([a, y, b]) => box(s > 0 ? b : -a, -y - 3, a - b, 7)).join('')), role: 'ledge', tier: 1, tube: ''},
        // The fan over the front opens to the beat, one blade at a time from the middle.
        {d: FAN, role: 'plane', tier: 2}, ...wedges.map((d, i) => ({d, role: 'accent', matte: true, tint: 0.08 + i * 0.07, tier: 2, tube: '', o: 0.45 + 0.55 * Math.max(0, Math.sin(bars * TAU / 2 - Math.abs(i - 5.5) * 0.5))})), {d: rays, role: 'line', tier: 2}, {d: 'M-150 -494C-140 -540 -84 -572 0 -574C84 -572 140 -540 150 -494L140 -492C130 -532 80 -562 0 -564C-80 -562 -130 -532 -140 -492Z', role: 'ledge', tier: 1}, {d: FAN + rays, role: 'contour', fine: true, tier: 1},
        ...BAYS.map((x, i) => ({d: bay(x), role: 'plane', tier: 2})), ...BAYS.map((x, i) => ({d: bay(x), role: 'light', tint: 0.50 + 0.10 * i, tier: 1, o: 0.35 + 0.40 * (i === 1 ? kick : 0.5 + 0.5 * Math.sin(bars * TAU / 2 + i))})), {d: bricks, role: 'seam', tier: 2}, {d: PIERS, role: 'ledge', tier: 1},
        // Street level: doors, posters, and a pool of light under the canopy.
        {d: box(-400, -138, 800, 138), role: 'plane', tier: 2, tube: ''}, {d: box(-182, -134, 364, 134), role: 'light', tint: 0.14, tier: 1, o: 0.66 + 0.28 * kick},
        {d: DOORS.map(x => box(x - 39, -118, 78, 118)).join(''), role: 'line', tier: 2, tube: ''}, {d: DOORS.map(x => `M${x - 39} -118H${x + 39}M${x - 39} -118V0M${x + 39} -118V0M${x} -118V0M${x - 8} -60V-44M${x + 8} -60V-44`).join(''), role: 'seam', tier: 2}, {d: DOORS.flatMap(x => [x - 19, x + 19]).map(x => circle(x, -84, 11)).join(''), role: 'plane', small: true, tier: 2},
        ...posters.flatMap((x, i) => [{d: box(x - 40, -124, 80, 104), role: 'ledge', tier: 2}, {d: box(x - 34, -118, 68, 92), role: 'dark', tier: 2, tube: ''}, {d: i ? circle(x, -70, 22) + cut([[x - 34, -26], [x - 6, -60], [x + 34, -26]]) : leaf(x, -28, -0.4, 74, 16, 0.2) + leaf(x, -28, 0.1, 82, 16, 0.1) + leaf(x, -28, 0.6, 72, 16, -0.2), role: 'accent', tint: 0.02 + 0.5 * i, tier: 2, matte: true}]),
        // Two people are looking for their tickets.
        {d: Loom.people.couple(beats * Math.PI / 4, kick * 0.5), role: 'figure', tier: 1, m: [0.92, 0, 0, 0.92, -128, 0]}, {d: Loom.people.dreamer(beats * Math.PI / 5, 0), role: 'figure', tier: 1, m: [-0.88, 0, 0, 0.88, 138, 0]},
        {d: CANOPY, role: 'mass', tint: 0.94, tier: 1}, {d: box(-356, -158, 712, 10), role: 'ledge', tier: 1}, {d: box(-340, -229, 680, 5), role: 'ledge', tier: 2, tube: ''}, {d: box(bx, by, bw, bh), role: 'dark', tier: 2}, {d: CANOPY + box(bx, by, bw, bh), role: 'contour', fine: true, tier: 1},
        {d: marks.filter(m => !m.now).map(m => m.d).join(''), role: 'ledge', flat: true, small: true, tier: 1, o: 0.75}, ...[...new Set(marks.filter(m => m.now).map(m => m.part))].map(part => ({d: marks.filter(m => m.now && m.part === part).map(m => m.d).join(''), role: 'light', small: true, tint: part / sound.score.parts.length, tier: 1})));
      // One bulb in three is out, and the gap runs along the canopy and round the sign.
      const run = Math.floor(beats * 2);
      for (const i of [0, 1, 2]) out.push({d: [...bulbs, ...rim].filter((_, b) => b % 3 === i).join(''), role: 'light', tint: 0.12, small: true, tier: 1, o: (run + i) % 3 === 0 ? 0.22 : 1});
      out.push({d: box(sx - 24, sy + 90, 26, 10) + box(sx - 24, sy + sh - 90, 26, 10), role: 'dark', tier: 2}, {d: BLADE, role: 'mass', tint: 0.02, tier: 1}, {d: `M${sx + 14} ${sy + 32}Q${sx + 14} ${sy + 12} ${sx + sw / 2} ${sy + 4}Q${sx + sw - 14} ${sy + 12} ${sx + sw - 14} ${sy + 32}V${sy + sh - 28}L${sx + sw / 2} ${sy + sh - 2}L${sx + 14} ${sy + sh - 28}Z`, role: 'dark', tier: 2, tube: ''}, {d: BLADE, role: 'contour', tier: 1});
      for (const i of [0, 1, 2]) out.push({d: edge.filter((_, b) => b % 3 === i).join(''), role: 'light', tint: 0.12, small: true, tier: 2, o: (run + i) % 3 === 0 ? 0.22 : 1});
      WORD.forEach((_, i) => out.push({d: strokes((a, b, c, d) => bar(a, b, c, d, 3.4), i), tube: strokes((a, b, c, d) => `M${a} ${b}L${c} ${d}`, i), role: 'light', small: true, tint: 0.92, tier: 1, o: letter(i)}));
      out.push({d: PALM(-470, t) + PALM(478, t), role: 'dark', tier: 2, tube: ''});
      return out;
    },
  };
})();
