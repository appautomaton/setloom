/* SPDX-License-Identifier: AGPL-3.0-only */
// A peacock seen from the front with its train raised. Units: ground at y = 0, up is negative.
(function () {
  const {n, circle, cut, leaf, ease, rand} = Loom.pen;
  const FROM = [0, -168], REACH = 560, TAU = Math.PI * 2;
  // Rows of eyes from the rim inward: how many feathers, how far out, and how large an eye is.
  const ROWS = [[25, 0.905, 31], [24, 0.735, 27], [19, 0.575, 23], [14, 0.425, 19], [9, 0.295, 15]];
  // `k` runs from one side of the fan to the other, 0-1.
  const spread = open => k => -Math.PI / 2 + (k - 0.5) * open;
  const polar = (r, a) => [FROM[0] + r * Math.cos(a), FROM[1] + r * Math.sin(a)], join = p => p.map(n).join(' ');

  // Neck and breast are one shape. The head looks to the left.
  const BIRD = 'M-72 -168C-82 -240 -46 -282 -28 -330C-17 -362 -20 -392 -23 -416C-27 -452 2 -470 27 -457C47 -446 48 -420 40 -398C30 -356 36 -314 50 -270C68 -222 82 -196 72 -142C62 -84 30 -58 0 -58C-36 -58 -66 -94 -72 -168Z';
  const LEFT_WING = 'M-58 -214C-104 -204 -128 -160 -122 -118C-117 -88 -96 -66 -66 -62C-76 -96 -78 -160 -58 -214Z', RIGHT_WING = 'M58 -214C104 -204 128 -160 122 -118C117 -88 96 -66 66 -62C76 -96 78 -160 58 -214Z';
  // Scales on the breast, smaller toward the throat.
  const scales = Array.from({length: 9}, (_, r) => { const y = -98 - r * 23, w = 60 - 4.6 * r, count = 5 - (r >> 2), step = 2 * w / count; return Array.from({length: count + r % 2 - 1}, (_, i) => { const x = -w + step * (i + (r % 2 ? 0.5 : 1)) - (r % 2 ? 0 : step / 2) + (r % 2 ? 0 : step / 2), k = step * 0.46; return Math.abs(x) + k < w + 8 ? `M${n(x - k)} ${n(y - 6)}Q${n(x)} ${n(y + 12)} ${n(x + k)} ${n(y - 6)}` : ''; }).join(''); }).join('');

  Loom.forms.peacock = {
    kin: 'flamingo', about: 'A peacock with its train raised. The fan opens as the song fills up and shivers on the kick, and every eye on it belongs to a part and lights up when that part plays.',
    box: [1190, 762], fill: [0.96, 0.98], at: 0.5, ground: 0,
    shots: [{}, {size: [1.7, 1.55], x: 0.70, sun: {at: 0.22, size: 0.7, high: 0.1}}, {size: [0.46, 0.52], x: 0.32, sun: {at: 0.62, size: 1.3}}],
    draw({sound, t, bars = 0, kick = 0, lean = 0, full = 0.6}) {
      const open = Math.PI * (0.86 + 0.32 * ease(0, 0.8, full)), at = spread(open), sway = 0.018 * Math.sin(bars * TAU / 4), parts = sound.notes.map((notes, part) => part).filter(part => sound.notes[part].length);
      // The shiver runs from the middle outward.
      const turn = (k, row) => at(k) + sway + 0.007 * kick * Math.sin(k * 60 + row * 2 + bars * 50), feathers = [];
      ROWS.forEach(([count, far, size], row) => { for (let i = 0; i < count; i++) { const k = (i + 0.5) / count; feathers.push({k, row, a: turn(k, row), r: REACH * far * (1 - 0.03 * Math.cos((k - 0.5) * 5)), size, part: parts[(i * 5 + row * 3) % Math.max(1, parts.length)]}); } });
      // The rim is a row of round tips.
      const count = ROWS[0][0], valley = i => polar(REACH * (i === 0 || i === count ? 0.90 : 0.955), turn(i / count, 0)), tip = i => { const a = turn((i + 0.5) / count, 0), w = open / count * 0.52, r = REACH * 1.065; return [polar(r, a - w), polar(r, a + w)]; };
      const FAN = `M${join(FROM)}L${join(valley(0))}${Array.from({length: count}, (_, i) => `C${tip(i).map(join).join(' ')} ${join(valley(i + 1))}`).join('')}Z`;
      const eye = ({a, r, size}, k, long = 1.28, out = 0) => { const [x, y] = polar(r + out * size, a), c = Math.cos(a), s = Math.sin(a), p = (u, v) => `${n(x + (u * c - v * s) * size * k)} ${n(y + (u * s + v * c) * size * k)}`; return `M${p(-1.15 * long, 0)}C${p(-0.6 * long, -0.75)} ${p(0.05, -1)} ${p(0.5, -0.82)}C${p(1.15, -0.5)} ${p(1.15, 0.5)} ${p(0.5, 0.82)}C${p(0.05, 1)} ${p(-0.6 * long, 0.75)} ${p(-1.15 * long, 0)}Z`; };
      const all = make => feathers.map(make).join('');
      const HUES = 14, halo = Array.from({length: HUES}, () => '');
      for (const f of feathers) halo[Math.min(HUES - 1, Math.floor(f.k * HUES))] += eye(f, 1);
      const stems = feathers.map(f => `M${join(polar(70, f.a))}L${join(polar(f.r - f.size * 1.4, f.a))}`).join(''), folds = Array.from({length: count - 1}, (_, i) => `M${join(valley(i + 1))}L${join(polar(REACH * 0.80, turn((i + 1) / count, 0)))}`).join('');
      const barbs = feathers.filter(f => f.row < 3).map(f => [0.26, 0.5, 0.74].map(q => { const r = f.r - f.size * (1.5 + q * 2.4); return [-1, 1].map(s => `M${join(polar(r, f.a))}L${join(polar(r + 11, f.a + s * 8 / f.r * 1.7))}`).join(''); }).join('')).join('');
      const nod = 0.05 * Math.sin(bars * TAU / 4 + 1) + 0.03 * lean, head = [Math.cos(nod), Math.sin(nod), -Math.sin(nod), Math.cos(nod), -60 * Math.sin(nod), 60 * (1 - Math.cos(nod))];
      const crest = [-0.9, -0.52, -0.14, 0.24, 0.62].map(a => [14 + 50 * Math.sin(a), -458 - 50 * Math.cos(a)]), light = new Map();
      for (const f of feathers) light.set(f.part, (light.get(f.part) || '') + eye(f, 0.34, 0.8, 0.22));
      return [
        {d: 'M-620 0H620', role: 'ground', tier: 1},
        {d: FAN, role: 'body', tier: 1}, {d: FAN, role: 'contour', hide: BIRD + LEFT_WING + RIGHT_WING, tier: 1},
        // The train is thinner toward the rim, where the sky comes through, and dark where the feathers begin.
        {d: `M${join(polar(300, turn(0, 1)))}${Array.from({length: 12}, (_, i) => `L${join(polar(300 + 12 * (i % 2), turn((i + 1) / 12, 1)))}`).join('')}L${join(FROM)}Z`, role: 'dusk', tier: 2, o: 0.45},
        {d: folds, role: 'seam', tier: 2}, {d: stems, role: 'line', tier: 2}, {d: barbs, role: 'line', tier: 3},
        ...halo.map((d, i) => ({d, role: 'accent', matte: true, tint: (i + 0.5) / HUES * 0.8 + 0.1, tier: 2})), {d: all(f => eye(f, 1)), role: 'contour', fine: true, tier: 1, tube: ''},
        {d: all(f => eye(f, 0.72, 1.1, 0.10)), role: 'mass', tint: 0.46, flat: true, tier: 2, tube: '', o: 0.95}, {d: all(f => eye(f, 0.50, 0.9, 0.16)), role: 'dark', flat: true, tier: 2, tube: ''},
        ...[...light].map(([part, d]) => ({d, role: 'light', small: true, tint: part / sound.score.parts.length, tier: 1, o: 0.16 + 0.84 * sound.level(part, t)})),
        // Feet, then the bird itself.
        {d: 'M-24 -66L-28 -4M-28 -4L-52 4M-28 -4L-30 8M-28 -4L-8 4', role: 'limb', tier: 2}, {d: 'M24 -66L28 -4M28 -4L52 4M28 -4L30 8M28 -4L8 4', role: 'limb', tier: 2},
        {d: LEFT_WING + RIGHT_WING, role: 'dark', tier: 2}, {d: [0, 1, 2, 3].map(i => `M${-116 + i * 9} ${-150 + i * 26}L${-74 + i * 2} ${-168 + i * 28}M${116 - i * 9} ${-150 + i * 26}L${74 - i * 2} ${-168 + i * 28}`).join(''), role: 'line', tier: 2}, {d: LEFT_WING + RIGHT_WING, role: 'contour', fine: true, tier: 1},
        ...[
          {d: crest.map(([x, y]) => `M12 -456L${n(x)} ${n(y)}`).join(''), role: 'thread', tier: 1}, {d: crest.map(([x, y]) => circle(x, y, 6)).join(''), role: 'accent', small: true, tint: 0.62, tier: 1},
          {d: BIRD, role: 'mass', tint: 0.56, tier: 1}, {d: 'M72 -142C62 -84 30 -58 0 -58C-20 -58 -40 -70 -54 -92C-10 -78 34 -112 42 -176C48 -226 22 -280 18 -330C16 -372 34 -410 27 -457C47 -446 48 -420 40 -398C30 -356 36 -314 50 -270C68 -222 82 -196 72 -142Z', role: 'shade', flat: true, tier: 2, o: 0.6},
          {d: scales, role: 'seam', tier: 2}, {d: scales, role: 'contour', fine: true, tier: 1}, {d: BIRD, role: 'contour', tier: 1},
          {d: 'M-22 -436C-40 -434 -56 -424 -66 -410C-50 -412 -34 -408 -20 -408Z', role: 'accent', matte: true, tint: 0.14, tier: 1}, {d: 'M-16 -442C-6 -450 10 -450 20 -442C10 -440 -4 -438 -16 -442ZM-14 -412C-4 -406 10 -408 18 -416C8 -418 -4 -418 -14 -412Z', role: 'ledge', flat: true, tier: 2}, {d: circle(0, -428, 5.2), role: 'figure', tier: 1},
        ].map(p => ({...p, m: head})),
      ];
    },
  };
})();
