/* SPDX-License-Identifier: AGPL-3.0-only */
// Whales. Each outline is redrawn along a spine in every frame. Units: horizon at y = 0, up is negative. They swim to the left.
(function () {
  const {n, circle, bar: rod, bust, blob, ribbon, leaf, through, rand, ease} = Loom.pen;
  const TAU = Math.PI * 2, LONG = 900;
  const curve = (xs, ys) => s => {
    let i = 0;
    while (i < xs.length - 2 && s > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], k = Math.max(0, Math.min(1, (s - xs[i]) / h)), m = j => j <= 0 || j >= xs.length - 1 ? 0 : (ys[j + 1] - ys[j - 1]) / (xs[j + 1] - xs[j - 1]);
    return (2 * k ** 3 - 3 * k * k + 1) * ys[i] + (k ** 3 - 2 * k * k + k) * h * m(i) + (3 * k * k - 2 * k ** 3) * ys[i + 1] + (k ** 3 - k * k) * h * m(i + 1);
  };
  // A body around a spine. `at(s, off)` is a point beside it, `s` from the head at 0 to the tail at 1 and `off` toward the belly, and `run` a row of them.
  const along = (spine, e = 0.01) => {
    const at = (s, off = 0) => {
      const [x, y] = spine(s), [a, b] = spine(s - e), [c, d] = spine(s + e), k = Math.hypot(c - a, d - b) || 1;
      return [x - (d - b) / k * off, y + (c - a) / k * off];
    };
    return {at, run: (from, to, count, off) => Array.from({length: count + 1}, (_, i) => { const s = from + (to - from) * i / count; return at(s, off(s)); })};
  };
  const join = p => p.map(n).join(' '), place = (x, y, a, k = 1, squash = 1) => [k * Math.cos(a), k * Math.sin(a), -k * squash * Math.sin(a), k * squash * Math.cos(a), x, y];
  const moved = (m, points) => points.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  // Tail flukes as a continuation of a line that arrives along the back. They tilt against the stroke, so they open and close as the tail passes level.
  const BEND = [[14, -14, 42, -34, 66, -92], [76, -124, 108, -150, 146, -160], [128, -122, 118, -72, 92, -10], [116, 38, 122, 78, 142, 112], [104, 106, 78, 86, 64, 60], [42, 28, 14, 13, -22, 9]];
  function flukes(at, swing, size = 1) {
    const tail = at(1), before = at(0.96), m = place(...tail, Math.atan2(tail[1] - before[1], tail[0] - before[0]) + 0.3 * swing, size), open = 0.72 + 0.28 * Math.abs(swing);
    return BEND.map(c => 'C' + moved(m, [0, 2, 4].map(i => [c[i], c[i + 1] * (Math.abs(c[i + 1]) > 20 ? open : 1)])).map(join).join(' ')).join('');
  }
  // The parts of the song as spots on a flank.
  const spots = ({sound, t}, at, off, [from, to], size = 1) => sound.notes.flatMap((notes, part) => {
    if (!notes.length) return [];
    const s = from + (to - from) * rand(part + 21), level = sound.level(part, t), {strike} = sound.touch(part, t);
    return [{d: circle(...at(s, off(s, rand(part + 57))), (1.8 + 2.6 * level + 4.5 * strike * level) * size), role: 'accent', tint: part / sound.score.parts.length, tier: 2, o: 0.22 + 0.78 * level}];
  });
  // Somebody has rowed out to see it. Everything about the size of the animal is said by this boat.
  function boat({sound, t, kick = 0}, x) {
    const wave = t * sound.score.bpm / 480, rock = 0.05 * Math.sin(wave * TAU * 2), m = [Math.cos(rock), Math.sin(rock), -Math.sin(rock), Math.cos(rock), x + 30 * Math.sin(wave * 0.35), 3 + 1.6 * Math.sin(wave * TAU * 2 + 1)];
    return [{d: 'M-34 -9C-20 -6 18 -6 32 -10C28 1 18 5 0 5C-18 5 -30 1 -34 -9Z' + bust([[-13, -6], [-12.4, -15], [-9, -20], [-4.6, -19], [-2, -13], [2, -6]]) + circle(-5.6, -24, 3.7, 4.2) + rod(-7, -17, 5, -21, 1.3) + rod(5, -21, 20, -7, 0.8) + rod(25, -9, 25, -35, 0.7) + rod(25, -35, 31, -36, 0.6), role: 'dark', tier: 2, tube: 'M-34 -9H32C28 1 18 5 0 5C-18 5 -30 1 -34 -9ZM25 -9V-35H31', m}, {d: circle(31, -31, 3.6), role: 'light', small: true, tint: 0.10, tier: 1, o: 0.7 + 0.3 * kick, m}];
  }
  // Rings that open on the water around `x`, one for each beat of the bar.
  const rings = (t, bpm, x, wide) => Array.from({length: 4}, (_, j) => { const q = (t * bpm / 240 + j / 4) % 1, w = wide * (0.5 + 1.1 * q); return {d: `M${n(x - w)} ${n(5 + 40 * q)}Q${n(x)} ${n(12 + 62 * q)} ${n(x + w)} ${n(5 + 40 * q)}`, role: 'air', tier: 2, o: 0.9 * Math.sin(Math.PI * q)}; });

  const S = [0, 0.03, 0.10, 0.22, 0.36, 0.52, 0.70, 0.86, 1];
  const back = curve(S, [4, 20, 36, 56, 70, 66, 42, 20, 11]), belly = curve(S, [6, 34, 74, 110, 112, 78, 38, 17, 10]), lip = curve([0, 0.08, 0.18, 0.26], [6, 10, 26, 24]);

  Loom.forms.whale = {
    about: 'A humpback crossing the sky. One slow wave runs down its spine every two bars, and the spots on its flank are the parts of the song. A rowing boat waits below.',
    box: [1240, 640], fill: [0.94, 0.94], at: 0.5, ground: 0, floats: true, middle: 330,
    shots: [{}, {size: [2, 1.8], x: [1.02, 0.82], sun: {at: 0.24, size: 0.6, high: 0.16}}, {size: 0.42, x: [0.38, 0.30], sun: {at: 0.64, size: 1.25}}],
    draw({sound, t, kick = 0}) {
      const bar = t * sound.score.bpm / 240, wave = bar / 2, y0 = -372 - 20 * Math.sin(wave * TAU * 0.5);
      const spine = s => [-LONG * 0.53 + LONG * s, y0 + 5 * Math.sin(wave * TAU + 0.6) * (1 - s) + 78 * Math.max(0, s) ** 2.1 * Math.sin(TAU * (0.42 * s - wave)) - 26 * s * s];
      const {at, run} = along(spine);
      const top = [run(0, 0.625, 17, s => -back(s)), run(0.69, 0.97, 9, s => -back(s))], under = run(0.92, 0, 25, belly);
      const FLUKES = flukes(at, 1.8 * 0.55 * Math.cos(TAU * (0.42 - wave)) / 0.99);
      // Back, flukes and belly are one line, so no material can show a joint.
      const r1 = top[1][0], [t0, t1] = [at(0.672, -back(0.672) - 34), at(0.655, -back(0.655) - 22)];
      const HOOK = `Q${join(t1)} ${join(t0)}Q${join(at(0.668, -back(0.668) - 8))} ${join(r1)}`;
      const HULL = through(top[0]) + HOOK + through(top[1], false, 'L') + FLUKES + through(under, false, 'L') + 'Z';
      const [fx, fy] = at(0.30, 74), beat = 0.30 * Math.sin(wave * TAU + 0.9);
      const FIN = 'M-34 -8C-20 40 6 96 52 146C84 180 124 204 164 214C172 200 160 188 156 176C142 168 140 154 128 146C116 138 116 122 104 112C92 100 90 84 78 68C62 46 50 22 38 2C28 -22 -26 -30 -34 -8Z';
      const chin = run(0.004, 0.5, 18, s => s < 0.26 ? lip(s) : 24 + (belly(s) - 24) * ((s - 0.26) / 0.24) ** 1.5), throat = run(0.5, 0.004, 18, belly);
      const pleats = [0.2, 0.4, 0.6, 0.8].map((k, i) => through(run(0.03 + 0.012 * i, 0.44 - 0.035 * Math.abs(i - 1), 12, s => { const a = s < 0.26 ? lip(s) : 24 + (belly(s) - 24) * ((s - 0.26) / 0.24) ** 1.5; return a + (belly(s) - a) * k; })));
      const far = place(fx + 58, fy - 16, beat * 0.7 - 0.55, 0.74), near = place(fx, fy, beat);
      // The pencil lifts where the near fin passes in front.
      const hide = `M${Loom.lines.apply(near, Loom.lines.flatten(FIN))[0].points.map(join).join('L')}Z`;
      const out = [
        {d: FIN, role: 'dark', tier: 2, m: far},
        {d: HULL, role: 'body', tier: 1},
        // The underside is in shade, and the sky lies along the back.
        {d: through([...run(0.20, 0.93, 16, s => belly(s) * 0.30), ...run(0.93, 0.20, 16, belly)], true), role: 'dusk', tier: 2, o: 0.5},
        {d: through([...run(0.05, 0.60, 14, s => -back(s) * 0.94), ...run(0.60, 0.05, 14, s => -back(s) * (0.94 - 0.24 * Math.sin(Math.PI * (s - 0.05) / 0.55)))], true), role: 'glint', tier: 3, o: 1.8},
        {d: through([...chin, ...throat], true), role: 'ledge', flat: true, tier: 2},
        {d: pleats.join(''), role: 'seam', tier: 2}, {d: pleats.join(''), role: 'contour', fine: true, hide, tier: 1},
        {d: through(chin.slice(0, 10)), role: 'seam', tier: 2}, {d: through(chin.slice(0, 13)), role: 'contour', fine: true, hide, tier: 1},
        {d: circle(...at(0.215, 6), 4.6, 4), role: 'dark', flat: true, tier: 2}, {d: circle(...at(0.215, 6), 4.6, 4), role: 'figure', tier: 1},
      ];
      out.push(...spots({sound, t}, at, (s, side) => -back(s) * 0.82 + (back(s) + belly(s) * 0.18) * side, [0.24, 0.90]));
      out.push({d: FIN, role: 'mass', tier: 1, m: near},
        {d: 'M-34 -8C-20 40 6 96 52 146C84 180 124 204 164 214C122 188 94 164 68 132C36 92 12 50 -6 0Z', role: 'shade', flat: true, tier: 2, m: near, o: 0.8}, {d: [[42, 8], [56, 30], [72, 54], [88, 74], [104, 94], [122, 124]].map(([x, y]) => circle(x - 7, y + 4, 3.4)).join(''), role: 'ledge', flat: true, tier: 3, m: near, o: 0.8},
         {d: HULL, role: 'contour', hide, tier: 1}, {d: FIN, role: 'contour', tier: 1, m: near});
      out.push(...boat({sound, t, kick}, -286));
      return out;
    },
  };

  // ---- Its kin

  const far = {size: 0.42, x: [0.36, 0.30], sun: {at: 0.64, size: 1.25}};

  // Sperm whales sleep upright, like standing stones. The big one drifts nearest, and the others hang behind it.
  const headBack = curve([-0.03, -0.012, 0.03, 0.14, 0.30, 0.42, 0.56, 0.70, 0.86, 1], [32, 60, 74, 80, 78, 75, 66, 47, 24, 13]);
  const headBelly = curve([-0.03, -0.012, 0.03, 0.14, 0.27, 0.40, 0.56, 0.70, 0.86, 1], [22, 40, 45, 40, 66, 90, 82, 52, 23, 12]);
  function sleeper(m, bar, phase, kick) {
    const sway = 0.05 * Math.sin(bar * TAU / 4 + phase), spine = s => { const a = Math.PI / 2 - 0.10 + sway - 0.16 * s, k = 570 * s; return [k * Math.cos(a) + 16 * Math.sin(TAU * (0.5 * s - bar / 4) + phase) * s * s, k * Math.sin(a)]; };
    const {at, run} = along(spine), ridge = s => headBack(s) + (s > 0.60 && s < 0.90 ? 5 * Math.abs(Math.sin((s - 0.60) * Math.PI / 0.05)) * (0.90 - s) / 0.30 + 15 * Math.exp(-(((s - 0.615) / 0.018) ** 2)) : 0);
    const HULL = through(run(-0.03, 0.97, 64, s => -ridge(s))) + flukes(at, 0.7 + 0.2 * Math.sin(bar * TAU / 4 + phase), 0.82) + through(run(0.93, -0.03, 32, headBelly), false, 'L') + 'Z';
    const jaw = [...run(0.265, 0.035, 10, s => 42 + 12 * ((s - 0.035) / 0.23)), ...run(0.03, 0.30, 11, s => 54 + 24 * ((s - 0.03) / 0.27) ** 0.8)];
    return {at, run, HULL, JAW: through(jaw, true), m, ridge};
  }
  Loom.forms['sperm-whale'] = {
    kin: 'whale', about: 'Sperm whales asleep, upright in the sky like standing stones. They sway once in four bars, and the parts of the song run down the flank of the nearest.',
    box: [860, 720], fill: [0.94, 0.96], at: 0.46, ground: 0, floats: true, middle: 350,
    shots: [{}, {size: [1.7, 1.55], x: 0.66, sun: {at: 0.22, size: 0.7, high: 0.1}}, {size: [0.5, 0.56], x: 0.30, sun: {at: 0.62, size: 1.25}}],
    draw(motion) {
      const {sound, t, kick = 0} = motion, bar = t * sound.score.bpm / 240, lift = y => y - 8 * Math.sin(bar * TAU / 4), out = [];
      // Two more sleep further off, and a calf lies along its mother.
      for (const [x, y, k, phase, turn] of [[-330, -560, 0.62, 2, 1], [330, -640, 0.74, 4, -1]]) {
        const w = sleeper([k * turn, 0, 0, k, x, lift(y)], bar, phase, kick);
        out.push({d: w.HULL, role: 'mass', tint: 0.70 + 0.05 * phase, tier: 1, m: w.m, o: 0.86}, {d: through([...w.run(0.05, 0.90, 14, s => headBelly(s) * 0.25), ...w.run(0.90, 0.05, 14, headBelly)], true), role: 'shade', flat: true, tier: 2, m: w.m, o: 0.7},
          {d: w.HULL, role: 'contour', fine: true, tier: 1, m: w.m, o: 0.8});
      }
      const near = sleeper([1, 0, 0, 1, 6, lift(-706)], bar, 0, kick), {at, run, HULL, JAW, m} = near;
      const wrinkles = [0.16, 0.40, 0.64, 0.86].map((k, i) => through(run(0.40 + 0.05 * (i % 2), 0.84 - 0.09 * i, 26, s => -near.ridge(s) * 0.72 + (near.ridge(s) * 0.72 + headBelly(s) * 0.62) * k + 1.3 * Math.sin(s * 60 + i * 2.1)))).join('');
      const FIN = 'M-22 -10C-30 22 -22 62 2 88C18 100 38 96 40 78C44 50 36 18 22 -6C12 -20 -14 -22 -22 -10Z', fin = place(...at(0.335, 44), 0.18 + 0.10 * Math.sin(bar * TAU / 4 + 1));
      out.push({d: JAW, role: 'ledge', tier: 2, m}, {d: JAW, role: 'contour', fine: true, tier: 1, m}, {d: HULL, role: 'body', tier: 1, m},
        {d: through([...run(0.02, 0.92, 22, s => headBelly(s) * 0.18), ...run(0.92, 0.02, 22, headBelly)], true), role: 'dusk', tier: 2, m, o: 0.5},
        {d: through([...run(0.01, 0.58, 16, s => -headBack(s) * 0.93), ...run(0.58, 0.01, 16, s => -headBack(s) * (0.93 - 0.30 * Math.sin(Math.PI * (s - 0.01) / 0.57)))], true), role: 'glint', tier: 3, m, o: 1.9},
        // The whole front of the head is one great case, and old squid have written on it.
        {d: through([at(0.315, -66), at(0.335, -30), at(0.325, 8), at(0.29, 40)]) + through(run(0.05, 0.20, 5, s => 20 + 30 * (s - 0.05))), role: 'seam', tier: 2, m}, {d: wrinkles, role: 'seam', tier: 2, m, o: 0.8},
        {d: [[0.06, -30], [0.10, -8], [0.15, -38], [0.19, -14], [0.23, -44]].map(([s, off], i) => circle(...at(s, off), 5 + i % 3 * 2) ).join(''), role: 'line', tier: 3, m}, {d: wrinkles, role: 'contour', fine: true, tier: 1, m, o: 0.6},
        {d: circle(...at(0.292, 26), 4.2, 4.8), role: 'dark', flat: true, tier: 2, m}, {d: circle(...at(0.292, 26), 4.2, 4.8), role: 'figure', tier: 1, m});
      out.push(...spots(motion, at, (s, side) => -near.ridge(s) * 0.70 + (near.ridge(s) * 0.70 + headBelly(s) * 0.2) * side, [0.34, 0.90], 1.1).map(p => ({...p, m})));
      const fm = Loom.lines && [fin[0], fin[1], fin[2], fin[3], fin[4] + m[4], fin[5] + m[5]];
      out.push({d: FIN, role: 'mass', tier: 1, m: fm}, {d: 'M22 -6C36 18 44 50 40 78C38 96 18 100 2 88C24 84 30 40 22 -6Z', role: 'shade', flat: true, tier: 2, m: fm, o: 0.8}, {d: HULL, role: 'contour', tier: 1, m}, {d: FIN, role: 'contour', tier: 1, m: fm});
      // What breath they keep goes up in single bubbles.
      const [hx, hy] = at(-0.03, -30);
      out.push({d: Array.from({length: 7}, (_, i) => { const q = (bar / 4 + i / 7) % 1; return circle(hx + m[4] - 24 + 14 * Math.sin(q * 9 + i), hy + m[5] - 6 - 60 * q, (1.5 + 3.4 * q) * (1 - ease(0.8, 1, q)) + 0.1); }).join(''), role: 'ledge', flat: true, small: true, tier: 2, o: 0.8}, ...boat(motion, -210));
      return out;
    },
  };

  // An orca and her calf. The white is what makes them, so it is drawn as carefully as the outline.
  const oBack = curve([0, 0.02, 0.08, 0.18, 0.32, 0.50, 0.68, 0.86, 1], [3, 15, 34, 55, 70, 68, 45, 20, 12]), oBelly = curve([0, 0.02, 0.08, 0.18, 0.32, 0.50, 0.68, 0.86, 1], [5, 16, 34, 56, 74, 76, 50, 19, 11]);
  const PADDLE = 'M-30 -14C-44 26 -40 78 -8 122C14 148 46 150 56 126C66 94 54 40 34 2C22 -22 -20 -32 -30 -14Z';
  function orca(long, wave, x0, y0, tall) {
    const spine = s => [x0 + long * s, y0 + 6 * Math.sin(wave * TAU + 0.6) * (1 - s) + 0.082 * long * s ** 2 * Math.sin(TAU * (0.42 * s - wave)) - 0.10 * long * Math.sin(Math.PI * s) + 0.03 * long * s];
    const k = long / 760, b = s => oBack(s) * k, u = s => oBelly(s) * k, {at, run} = along(spine), h = tall * k, up = (s, more) => join(at(s, -b(s) - more * h));
    const FIN = `C${up(0.40, 0.18)} ${up(0.445, 0.80)} ${up(0.485, 1)}C${up(0.475, 0.62)} ${up(0.485, 0.20)} ${join(at(0.535, -b(0.535)))}`;
    const HULL = through(run(0, 0.365, 14, s => -b(s))) + FIN + through(run(0.535, 0.97, 13, s => -b(s)), false, 'L') + flukes(at, 0.95 * Math.cos(TAU * (0.42 - wave)), 0.80 * k) + through(run(0.92, 0, 25, u), false, 'L') + 'Z';
    const patch = (s, off, long_, wide, a) => { const [x, y] = at(s, off * k), [p, q] = at(s + 0.02, off * k), turn = Math.atan2(q - y, p - x) + a, c = Math.cos(turn), z = Math.sin(turn); return blob([[-1, 0.1], [-0.5, -0.8], [0.3, -0.9], [1, -0.1], [0.4, 0.75], [-0.5, 0.7]].map(([i, j]) => [x + (i * long_ * c - j * wide * z) * k, y + (i * long_ * z + j * wide * c) * k])); };
    // White from the chin to the belly, with one wave of it thrown up along the flank.
    const under = [...run(0.006, 0.16, 7, s => (7 + 60 * s) * k), ...run(0.20, 0.44, 7, s => u(s) * (0.50 + 0.9 * (s - 0.2))), at(0.53, u(0.53) * 0.60), at(0.62, u(0.62) * 0.05), at(0.71, -u(0.71) * 0.12), at(0.685, u(0.685) * 0.38), at(0.70, u(0.70) * 0.80), ...run(0.72, 0.01, 22, s => u(s) * 0.995)];
    return {at, run, HULL, WHITE: through(under, true), EYE: patch(0.155, -13, 30, 12, -0.16), SADDLE: through([at(0.545, -b(0.545) * 0.96), at(0.60, -b(0.6) * 0.95), at(0.665, -b(0.665) * 0.9), at(0.63, -b(0.63) * 0.45), at(0.575, -b(0.575) * 0.30), at(0.54, -b(0.54) * 0.55)], true), MOUTH: through(run(0.004, 0.115, 6, s => (6 + 105 * s) * k)), b, u, k};
  }
  Loom.forms.orca = {
    kin: 'whale', about: 'An orca with her calf at her side. They rise and fall together, one wave in two bars, and the parts of the song light up along her back.',
    box: [1080, 640], fill: [0.92, 0.92], at: 0.5, ground: 0, floats: true, middle: 330,
    shots: [{}, {size: [1.75, 1.6], x: [0.86, 0.74], sun: {at: 0.24, size: 0.7, high: 0.1}}, far],
    draw(motion) {
      const {sound, t} = motion, wave = t * sound.score.bpm / 480, rise = 22 * Math.sin(wave * TAU * 0.5), out = [];
      const animal = (w, main, phase) => {
        const {at, k} = w, beat = 0.24 * Math.sin((wave + phase) * TAU + 0.9), near = place(...at(0.275, 40 * k), beat - 0.42, 0.90 * k), back = place(...at(0.315, 38 * k), beat * 0.7 - 0.86, 0.66 * k);
        const hide = `M${moved(near, Loom.lines.flatten(PADDLE)[0].points).map(join).join('L')}Z`;
        return [
          {d: PADDLE, role: 'dark', tier: 2, m: back}, {d: w.HULL, role: main ? 'body' : 'mass', tint: main ? undefined : 0.72, tier: 1},
          {d: through([...w.run(0.25, 0.93, 16, s => w.u(s) * 0.30), ...w.run(0.93, 0.25, 16, w.u)], true), role: main ? 'dusk' : 'shade', flat: true, tier: 2, o: 0.5},
          {d: through([...w.run(0.04, 0.36, 9, s => -w.b(s) * 0.92), ...w.run(0.36, 0.04, 9, s => -w.b(s) * (0.92 - 0.30 * Math.sin(Math.PI * (s - 0.04) / 0.32)))], true), role: 'glint', tier: 3, o: 1.9},
          {d: w.SADDLE, role: 'ledge', flat: true, tier: 2, o: 0.45}, {d: w.WHITE, role: 'ledge', flat: true, tier: 1}, {d: w.EYE, role: 'ledge', flat: true, tier: 1},
          {d: w.WHITE + w.EYE + w.SADDLE, role: 'contour', fine: true, hide, tier: 1}, {d: w.MOUTH, role: 'seam', tier: 2}, {d: w.MOUTH, role: 'contour', fine: true, tier: 1},
          {d: circle(...at(0.118, -3 * k), 3.6 * k, 4.2 * k), role: 'figure', tier: 1},
          ...(main ? spots(motion, at, (s, side) => -w.b(s) * (0.86 - 0.62 * side), [0.20, 0.90]) : []),
          {d: PADDLE, role: main ? 'body' : 'mass', tint: main ? undefined : 0.72, tier: 1, m: near}, {d: PADDLE, role: 'seam', tier: 2, m: near}, {d: 'M34 2C54 40 66 94 56 126C46 150 14 148 -8 122C28 116 40 60 34 2Z', role: 'shade', flat: true, tier: 2, m: near, o: 0.8},
          {d: w.HULL, role: 'contour', hide, fine: !main, tier: 1}, {d: PADDLE, role: 'contour', fine: !main, tier: 1, m: near},
        ];
      };
      out.push(...animal(orca(300, wave + 0.16, -196, -150 - rise * 0.8, 84), false, 0.16), ...animal(orca(800, wave, -440, -366 - rise, 146), true, 0), ...boat(motion, -390));
      return out;
    },
  };

  // Narwhals arch over the water, one after another. Their tusks are the longest lines in the library.
  const nBack = curve([0, 0.015, 0.06, 0.12, 0.20, 0.34, 0.52, 0.70, 0.87, 1], [10, 34, 52, 53, 58, 70, 66, 44, 20, 10]), nBelly = curve([0, 0.015, 0.06, 0.12, 0.20, 0.34, 0.52, 0.70, 0.87, 1], [6, 18, 28, 38, 56, 74, 70, 42, 17, 9]);
  function narwhal(long, wave, x0, y0, arch) {
    // From the tail in the air to the head going down: an arc with the stroke running through it.
    const spine = s => { const a = Math.PI * (0.22 + 0.54 * s); return [x0 - long * 0.60 * Math.cos(a), y0 - arch * Math.sin(a) + 0.055 * long * s * s * Math.sin(TAU * (0.42 * s - wave))]; };
    const {at, run} = along(spine), k = long / 640, b = s => nBack(s) * k, u = s => nBelly(s) * k;
    const HULL = through(run(0, 0.97, 30, s => -b(s) - 4 * k * Math.exp(-(((s - 0.58) / 0.08) ** 2)))) + flukes(at, 0.95 * Math.cos(TAU * (0.42 - wave)), 0.66 * k) + through(run(0.92, 0, 25, u), false, 'L') + 'Z';
    const from = at(0.012, 0), [hx, hy] = at(0.05, 0), a = Math.atan2(from[1] - hy, from[0] - hx) - 0.02, tusk = 0.44 * long, point = (q, side) => [from[0] + tusk * q * Math.cos(a) - side * 5.6 * k * (1 - 0.86 * q) * Math.sin(a), from[1] + tusk * q * Math.sin(a) + side * 5.6 * k * (1 - 0.86 * q) * Math.cos(a)];
    return {at, run, HULL, b, u, k, TUSK: `M${join(point(0, -1))}L${join(point(1, -1))}L${join(point(1, 1))}L${join(point(0, 1))}Z`, TWIST: Array.from({length: 17}, (_, i) => `M${join(point(0.03 + i * 0.054, -1))}L${join(point(0.055 + i * 0.054, 1))}`).join(''), ROD: `M${join(point(0, 0))}L${join(point(1, 0))}`};
  }
  const FLIPPER = 'M-16 -8C-26 16 -20 48 2 66C16 78 30 74 24 60C32 50 34 20 20 0C12 -14 -10 -18 -16 -8Z';
  Loom.forms.narwhal = {
    kin: 'whale', about: 'Three narwhals arching over the water, one behind another. Each spot on the nearest is a part of the song, and drops fall from them on the beat.',
    box: [1180, 620], fill: [0.94, 0.90], at: 0.54, ground: 0, floats: true, middle: 280,
    shots: [{}, {size: [1.6, 1.5], x: [0.92, 0.80], sun: {at: 0.26, size: 0.7, high: 0.08}}, {...far, x: [0.40, 0.34]}],
    draw(motion) {
      const {sound, t, kick = 0} = motion, wave = t * sound.score.bpm / 480, out = [];
      const animal = (w, main, tint) => {
        const {at, k} = w, near = place(...at(0.27, 36 * k), 0.5 + 0.22 * Math.sin(wave * TAU + 0.9), k), marks = Array.from({length: main ? 60 : 26}, (_, i) => { const s = 0.10 + 0.82 * rand(i + 3), side = rand(i * 3.1) ** 1.6; return circle(...at(s, -w.b(s) * (0.88 - 1.1 * side)), (1.6 + 4.4 * rand(i * 7.7)) * k * (1 - 0.5 * side), (1.2 + 2.8 * rand(i * 5.3)) * k * (1 - 0.5 * side)); }).join('');
        return [
          {d: w.TUSK, tube: w.ROD, role: 'ledge', tier: 1}, {d: w.TWIST, role: 'seam', tier: 2}, {d: w.TUSK, role: 'contour', fine: true, tier: 1},
          {d: w.HULL, role: main ? 'body' : 'mass', tint: main ? undefined : tint, tier: 1}, {d: through([...w.run(0.10, 0.93, 16, s => w.u(s) * 0.30), ...w.run(0.93, 0.10, 16, w.u)], true), role: 'ledge', flat: true, tier: 2, o: 0.5},
          {d: through([...w.run(0.15, 0.93, 16, s => w.u(s) * 0.62), ...w.run(0.93, 0.15, 16, w.u)], true), role: main ? 'dusk' : 'shade', flat: true, tier: 2, o: 0.42},
          {d: marks, role: 'dark', flat: true, small: true, tier: 2, tube: '', o: 0.62}, {d: marks, role: 'contour', fine: true, tier: 1, o: 0.7},
          {d: through(w.run(0.004, 0.07, 5, s => (5 + 90 * s) * k)), role: 'seam', tier: 2}, {d: circle(...at(0.095, 4 * k), 3.2 * k), role: 'figure', tier: 1},
          ...(main ? spots(motion, at, (s, side) => -w.b(s) * (0.80 - 0.9 * side), [0.16, 0.90]) : []),
          {d: FLIPPER, role: main ? 'mass' : 'dark', tint: main ? undefined : tint, tier: 1, m: near}, {d: w.HULL, role: 'contour', fine: !main, tier: 1}, {d: FLIPPER, role: 'contour', fine: !main, tier: 1, m: near},
        ];
      };
      const bob = q => 16 * Math.sin((wave * 0.5 + q) * TAU), packs = [[320, 0.30, 400, 10, 210, false, 0.80], [440, 0.16, 190, -10, 300, false, 0.68], [690, 0, -90, 50, 470, true]];
      for (const [long, phase, x, y, arch, main, tint] of packs) out.push(...animal(narwhal(long, wave + phase, x, y - bob(phase), arch), main, tint));
      // Water runs off them.
      out.push({d: Array.from({length: 18}, (_, i) => { const q = (wave * 2 + rand(i)) % 1, x = -330 + 640 * rand(i + 9); return circle(x, -150 + 40 * rand(i + 4) + 150 * q * q, 2.6 * (1 - q) + 0.8, 4 * (1 - q) + 1); }).join(''), role: 'ledge', flat: true, small: true, tier: 2, o: 0.85}, ...rings(t, sound.score.bpm, -60, 260), ...boat(motion, -430));
      return out;
    },
  };

  // The leap. Only what is above the water is drawn, and the splash hides where it comes from.
  const WING = 'M-30 -12C-26 34 -4 92 40 142C76 182 122 210 168 222C178 206 166 192 160 180C146 172 144 158 130 150C118 140 118 124 104 114C90 102 90 84 76 68C60 46 50 20 36 0C24 -22 -28 -34 -30 -12Z';
  Loom.forms['whale-leap'] = {
    kin: 'whale', about: 'A humpback leaping clear of the water with its fins thrown wide. It hangs in the air and leans on the bars, and every note throws a drop from the splash.',
    box: [900, 740], fill: [0.94, 0.97], at: 0.5, ground: 0, middle: 0,
    shots: [{}, {size: [1.5, 1.38], x: 0.72, sun: {at: 0.26, size: 0.8, high: 0.06}}, {size: 0.5, x: [0.32, 0.28], sun: {at: 0.62, size: 1.25}}],
    draw(motion) {
      const {sound, t, kick = 0} = motion, bars = t * sound.score.bpm / 240, lean = 0.05 * Math.sin(bars * TAU / 4), up = 18 * Math.sin(bars * TAU / 4 + 1);
      const spine = s => { const a = 0.94 + lean + 0.78 * s, k = 960 * s; return [-190 + k * Math.cos(a) + 60 * s * s, -640 - up + k * Math.sin(a) * 0.93]; }, {at, run} = along(spine);
      // Where the back and the belly meet the water.
      const wet = off => { let s = 0.4; while (at(s, off(s))[1] < 10 && s < 1) s += 0.004; return s; }, b = s => back(s) * 1.12, u = s => belly(s) * 1.10, end = wet(s => -b(s)), low = wet(u);
      const HULL = through(run(0, end, 22, s => -b(s))) + `L${join(at(low, u(low)))}` + through(run(low, 0, 22, u), false, 'L') + 'Z', flap = 0.10 * Math.sin(bars * TAU / 2);
      const near = place(...at(0.27, 64), -0.62 + flap, 1.22), other = place(...at(0.25, -40), 2.10 - flap, 1.0, -1), l = s => (s < 0.26 ? lip(s) : 24 + (belly(s) - 24) * ((s - 0.26) / 0.24) ** 1.4) * 1.1;
      const deep = Math.min(0.54, low), chin = run(0.004, deep, 18, l), throat = run(deep, 0.004, 18, u), pleats = [0.14, 0.28, 0.42, 0.56, 0.70, 0.84].map((k, i) => through(run(0.03 + 0.008 * i, deep - 0.02 * Math.abs(i - 2.5), 14, s => l(s) + (u(s) - l(s)) * k))).join('');
      const hide = `M${moved(near, Loom.lines.flatten(WING)[0].points).map(join).join('L')}Z`, x0 = (at(end, -b(end))[0] + at(low, u(low))[0]) / 2;
      // Sheets of water stand up around it and fall outward, drops first.
      const sheet = (wide, high, seed, from = 0) => blob([[x0 - wide, 12], ...Array.from({length: 27}, (_, i) => { const q = i / 26, side = q * 2 - 1, tall = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.abs(side) * 1.25)), h = high * tall * (i % 2 ? 0.45 + 1.0 * rand(i * 3.3 + seed) ** 1.5 : 0.16 + 0.14 * rand(i + seed)) * (1 + 0.14 * kick + 0.08 * Math.sin(bars * TAU + i * 1.9 + seed)); return [x0 + side * wide * (1 + (i % 2 ? 0.16 * h / high : 0)), from - h]; }), [x0 + wide, 12], [x0, 26]]);
      const thrown = sound.notes.flatMap((notes, part) => notes.length ? notes.slice(Math.max(0, sound.after(notes, t) - 2), sound.after(notes, t)).map(([start, , , force], i) => { const age = t - start, r = rand(start * 7.7 + part), dir = r * 2 - 1, v = 330 + 260 * rand(start + part * 3), y = -v * age + 330 * age * age; return age < 2.2 && y < 6 ? {d: circle(x0 + dir * (120 + 190 * age), y - 26, (2.4 + 5.6 * force / 127) * (1 - 0.25 * age)), role: 'accent', tint: part / sound.score.parts.length, tier: 2, small: true, o: 1 - 0.3 * age} : null; }).filter(Boolean) : []);
      return [
        {d: sheet(262, 200, 3), role: 'mass', tint: 0.60, tier: 2, o: 0.85}, {d: WING, role: 'dark', tier: 2, m: other}, {d: WING, role: 'contour', fine: true, tier: 1, m: other},
        {d: HULL, role: 'body', tier: 1}, {d: through([...run(0.18, low, 16, s => u(s) * 0.30), ...run(low, 0.18, 16, u)], true), role: 'dusk', tier: 2, o: 0.45},
        {d: through([...run(0.04, end * 0.96, 14, s => -b(s) * 0.93), ...run(end * 0.96, 0.04, 14, s => -b(s) * (0.93 - 0.26 * Math.sin(Math.PI * s / end)))], true), role: 'glint', tier: 3, o: 1.9},
        {d: through([...chin, ...throat], true), role: 'ledge', flat: true, tier: 2}, {d: pleats, role: 'seam', tier: 2}, {d: pleats, role: 'contour', fine: true, hide, tier: 1}, {d: through(chin.slice(0, 10)), role: 'seam', tier: 2}, {d: through(chin), role: 'contour', fine: true, hide, tier: 1},
        {d: [0.05, 0.085, 0.12, 0.155, 0.19].map((s, i) => circle(...at(s, -b(s) * (0.55 - 0.05 * i)), 4.4)).join('') + [0.04, 0.075, 0.11].map(s => circle(...at(s, l(s) + 9), 3.6)).join(''), role: 'seam', tier: 2}, {d: circle(...at(0.215, 8), 5.2, 4.6), role: 'figure', tier: 1},
        ...spots(motion, at, (s, side) => -b(s) * 0.80 + b(s) * 0.86 * side, [0.24, end * 0.92], 1.2),
        {d: WING, role: 'mass', tier: 1, m: near}, {d: 'M-30 -12C-26 34 -4 92 40 142C76 182 122 210 168 222C126 196 96 170 70 136C36 94 14 50 -4 0Z', role: 'shade', flat: true, tier: 2, m: near, o: 0.8}, {d: [[44, 12], [58, 34], [74, 58], [90, 80], [106, 102], [126, 132]].map(([x, y]) => circle(x - 9, y + 2, 3.6)).join(''), role: 'ledge', flat: true, tier: 3, m: near, o: 0.8},
        {d: HULL.slice(0, -1).split('L')[0], role: 'contour', hide, tier: 1}, {d: through(run(low, 0, 22, u)), role: 'contour', hide, tier: 1}, {d: WING, role: 'contour', tier: 1, m: near},
        {d: sheet(290, 150, 11), role: 'ledge', tier: 1}, {d: sheet(290, 150, 11), role: 'contour', fine: true, tier: 1}, {d: sheet(240, 74, 23), role: 'mass', tint: 0.56, tier: 2, o: 0.7}, ...thrown, ...rings(t, sound.score.bpm, x0, 380), ...boat(motion, 392),
      ];
    },
  };

  // The dive. Two flukes as wide as a house stand over the water for a moment that lasts.
  Loom.forms['whale-tail'] = {
    kin: 'whale', about: 'The tail of a diving whale, standing over the water with a rowing boat below it. The tips bend with the bars, and every note runs off the edge as a drop.',
    box: [1060, 640], fill: [0.90, 0.92], at: 0.5, ground: 0,
    shots: [{}, {size: [1.6, 1.45], x: 0.70, sun: {at: 0.28, size: 0.9}}, {size: 0.44, x: [0.32, 0.36], sun: {at: 0.60, size: 1.3}}],
    draw(motion) {
      const {sound, t, kick = 0, lean = 0} = motion, bars = t * sound.score.bpm / 240, tilt = 0.035 * Math.sin(bars * TAU / 4) + 0.02 * lean;
      const curl = side => 0.10 * Math.sin(bars * TAU / 4 + side * 0.7) + 0.03 * kick;
      // One half, from the notch in the middle to the tip and back along the front edge. `side` mirrors it, and the tip curls more than the root.
      const bend = side => (x, y) => { const q = Math.min(1, x / 500), a = curl(side) * q * q * 1.6, u = x * Math.cos(a), v = y - 520 * Math.sin(a) * q; return [side * u * Math.cos(tilt) - (v + 60) * Math.sin(tilt), side * u * Math.sin(tilt) + (v + 60) * Math.cos(tilt) - 60]; };
      const half = side => { const p = bend(side), q = (...c) => c.reduce((s, v, i) => i % 2 ? [...s, join(p(c[i - 1], v))] : s, []).join(' ');
        return {
          rear: `C${q(18, -446, 40, -474, 74, -482)}C${q(150, -498, 214, -478, 280, -500)}C${q(352, -524, 420, -574, 492, -612)}`,
          front: `C${q(500, -560, 474, -484, 420, -430)}C${q(350, -362, 250, -330, 168, -292)}C${q(110, -262, 78, -214, 70, -150)}C${q(64, -96, 72, -40, 96, 14)}`,
          ribs: [[60, -440, 150, -430, 260, -440, 380, -500], [56, -400, 140, -380, 230, -384, 330, -430], [48, -350, 110, -330, 170, -330, 240, -354]].map(([a, b, ...c]) => `M${join(p(a, b))}C${q(...c)}`).join(''),
          shade: `M${join(p(492, -612))}C${q(500, -560, 474, -484, 420, -430)}C${q(350, -362, 250, -330, 168, -292)}C${q(110, -262, 78, -214, 70, -150)}C${q(64, -96, 72, -40, 96, 14)}L${join(p(52, 14))}C${q(36, -60, 34, -150, 62, -220)}C${q(110, -320, 240, -366, 330, -420)}C${q(400, -464, 450, -530, 492, -612)}Z`,
          lip: `M${join(p(74, -482))}C${q(150, -498, 214, -478, 280, -500)}C${q(352, -524, 420, -574, 492, -612)}C${q(420, -556, 356, -498, 282, -476)}C${q(214, -456, 150, -476, 74, -482)}Z`,
          edge: q2 => p(74 + 418 * q2, -482 - 18 * Math.sin(q2 * 3) - 112 * q2 ** 2.4), patch: (x, y) => p(x, y),
        }; };
      const [l, r] = [half(-1), half(1)], notch = join(bend(1)(0, -420)), foot = [join(bend(-1)(96, 14)), join(bend(1)(96, 14))];
      const back = d => { const c = d.split('C').slice(1).map(s => s.split(' ').reduce((a, v, i) => { i % 2 ? a.at(-1).push(v) : a.push([v]); return a; }, [])); let out = ''; for (let i = c.length - 1; i >= 0; i--) out += `C${c[i][1].join(' ')} ${c[i][0].join(' ')} ${i ? c[i - 1][2].join(' ') : '\u0000'}`; return out; };
      const leftUp = back(l.rear + l.front).replace('\u0000', notch), HULL = `M${foot[0]}${leftUp}${r.rear}${r.front}Z`, OPEN = `M${foot[0]}${leftUp}${r.rear}${r.front}`;
      // The white marks by which one whale is told from another, a pair for each part of the song.
      const marks = sound.notes.flatMap((notes, part) => { if (!notes.length) return []; const h = [l, r][part % 2], q = rand(part + 5), level = sound.level(part, t), x = 90 + 300 * q, y = -372 - 74 * q - 60 * rand(part + 11) * (1 - 0.4 * q), [cx, cy] = h.patch(x, y), k = 5 + 9 * rand(part + 17) + 9 * level;
        return [{d: blob([[-1, 0], [-0.4, -0.7], [0.5, -0.5], [1, 0.2], [0.2, 0.7], [-0.6, 0.6]].map(([i, j], n_) => [cx + i * k * (1 + 0.4 * rand(part + n_)), cy + j * k * 0.8])), role: 'accent', flat: true, tint: part / sound.score.parts.length, tier: 2, o: 0.25 + 0.75 * level}]; });
      // Water leaves the rear edge in threads, and a struck note lets go of a heavy drop.
      const threads = [l, r].flatMap((h, i) => Array.from({length: 13}, (_, j) => { const q = (j + 0.5) / 13, [x, y] = h.edge(q), long = 24 + 78 * rand(j * 3 + i) * (0.6 + 0.4 * Math.sin(bars * TAU / 2 + j)); return `M${n(x)} ${n(y + 4)}Q${n(x + 2)} ${n(y + long * 0.5)} ${n(x)} ${n(y + long)}`; }));
      const drops = sound.notes.flatMap((notes, part) => notes.slice(Math.max(0, sound.after(notes, t) - 2), sound.after(notes, t)).flatMap(([start, , , force]) => { const age = t - start, h = [l, r][part % 2], [x, y] = h.edge(0.08 + 0.88 * rand(start * 3.1 + part)), fall = y + 60 + 260 * age * age, k = 2.4 + 4 * force / 127; return age < 1.9 && fall < -4 ? [{d: `M${n(x)} ${n(fall - 3.2 * k)}C${n(x + 0.6 * k)} ${n(fall - 1.4 * k)} ${n(x + k)} ${n(fall - 0.6 * k)} ${n(x + k)} ${n(fall)}A${n(k)} ${n(k)} 0 1 1 ${n(x - k)} ${n(fall)}C${n(x - k)} ${n(fall - 0.6 * k)} ${n(x - 0.6 * k)} ${n(fall - 1.4 * k)} ${n(x)} ${n(fall - 3.2 * k)}Z`, role: 'light', small: true, tint: part / sound.score.parts.length, tier: 1}] : []; }));
      const foam = (wide, high, seed) => blob([[-wide, 14], ...Array.from({length: 11}, (_, i) => [(-1 + i / 5) * wide * 0.96, -high * (i % 2 ? 1 : 0.35) * (0.6 + 0.5 * rand(i + seed)) * (1 - 0.6 * Math.abs(-1 + i / 5) ** 2) * (1 + 0.12 * Math.sin(bars * TAU + i + seed))]), [wide, 14], [0, 26]]);
      return [
        {d: HULL, role: 'body', tier: 1}, {d: l.shade, role: 'dusk', tier: 2, o: 0.30}, {d: r.shade, role: 'dusk', tier: 2, o: 0.55},
        {d: l.lip + r.lip, role: 'ledge', flat: true, tier: 2, o: 0.9}, {d: l.ribs + r.ribs, role: 'seam', tier: 2}, {d: l.ribs + r.ribs, role: 'contour', fine: true, tier: 1}, ...marks, {d: `M${notch}C${join(bend(1)(-4, -330))} ${join(bend(1)(2, -180))} ${join(bend(1)(0, 0))}`, role: 'seam', tier: 2}, {d: OPEN, role: 'contour', tier: 1},
        {d: threads.join(''), role: 'thread', tier: 2, o: 0.6}, ...drops, {d: foam(190, 40, 3), role: 'ledge', tier: 1}, {d: foam(190, 40, 3), role: 'contour', fine: true, tier: 1}, {d: foam(140, 20, 9), role: 'mass', tint: 0.56, tier: 2, o: 0.7},
        ...rings(t, sound.score.bpm, 0, 300), ...boat(motion, -268),
      ];
    },
  };
})();
