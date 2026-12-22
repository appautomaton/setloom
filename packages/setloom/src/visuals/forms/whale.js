/* SPDX-License-Identifier: AGPL-3.0-only */
// The whole outline is redrawn along the spine in every frame. Units: horizon at y = 0, up is negative. It swims to the left.
(function () {
  const {n, circle, bar: rod, bust, through, rand} = Loom.pen;
  const TAU = Math.PI * 2, LONG = 900;
  const curve = (xs, ys) => s => {
    let i = 0;
    while (i < xs.length - 2 && s > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], k = Math.max(0, Math.min(1, (s - xs[i]) / h)), m = j => j <= 0 || j >= xs.length - 1 ? 0 : (ys[j + 1] - ys[j - 1]) / (xs[j + 1] - xs[j - 1]);
    return (2 * k ** 3 - 3 * k * k + 1) * ys[i] + (k ** 3 - 2 * k * k + k) * h * m(i) + (3 * k * k - 2 * k ** 3) * ys[i + 1] + (k ** 3 - k * k) * h * m(i + 1);
  };
  const S = [0, 0.03, 0.10, 0.22, 0.36, 0.52, 0.70, 0.86, 1];
  const back = curve(S, [4, 20, 36, 56, 70, 66, 42, 20, 11]), belly = curve(S, [6, 34, 74, 110, 112, 78, 38, 17, 10]), lip = curve([0, 0.08, 0.18, 0.26], [6, 10, 26, 24]);

  Loom.forms.whale = {
    about: 'A humpback crossing the sky. One slow wave runs down its spine every two bars, and the spots on its flank are the parts of the song. A rowing boat waits below.',
    box: [1240, 640], fill: [0.94, 0.94], at: 0.5, ground: 0, floats: true, middle: 330,
    shots: [{}, {size: [2, 1.8], x: [1.02, 0.82], sun: {at: 0.24, size: 0.6, high: 0.16}}, {size: 0.42, x: [0.38, 0.30], sun: {at: 0.64, size: 1.25}}],
    draw({sound, t, kick = 0}) {
      const bar = t * sound.score.bpm / 240, wave = bar / 2, y0 = -372 - 20 * Math.sin(wave * TAU * 0.5);
      const spine = s => [-LONG * 0.53 + LONG * s, y0 + 5 * Math.sin(wave * TAU + 0.6) * (1 - s) + 78 * Math.max(0, s) ** 2.1 * Math.sin(TAU * (0.42 * s - wave)) - 26 * s * s];
      const at = (s, off) => {
        const [x, y] = spine(s), [a, b] = spine(s - 0.01), [c, d] = spine(s + 0.01), k = Math.hypot(c - a, d - b);
        return [x - (d - b) / k * off, y + (c - a) / k * off];
      };
      const run = (from, to, count, off) => Array.from({length: count + 1}, (_, i) => { const s = from + (to - from) * i / count; return at(s, off(s)); });
      const top = [run(0, 0.625, 17, s => -back(s)), run(0.69, 0.97, 9, s => -back(s))], under = run(0.92, 0, 25, belly);
      const tail = at(1, 0), before = at(0.96, 0), heading = Math.atan2(tail[1] - before[1], tail[0] - before[0]);
      const place = (x, y, a, k = 1, squash = 1) => [k * Math.cos(a), k * Math.sin(a), -k * squash * Math.sin(a), k * squash * Math.cos(a), x, y];
      // The flukes tilt against the stroke, so they open and close as the tail passes level.
      const pitch = 0.55 * Math.cos(TAU * (0.42 - wave)), flukes = place(...tail, heading + pitch * 0.55), open = 0.72 + 0.28 * Math.abs(Math.cos(TAU * (0.42 - wave)));
      const bend = [[14, -14, 42, -34, 66, -92], [76, -124, 108, -150, 146, -160], [128, -122, 118, -72, 92, -10], [116, 38, 122, 78, 142, 112], [104, 106, 78, 86, 64, 60], [42, 28, 14, 13, -22, 9]];
      const FLUKES = bend.map(c => 'C' + [0, 2, 4].map(i => { const x = c[i], y = c[i + 1] * (Math.abs(c[i + 1]) > 20 ? open : 1); return `${n(flukes[0] * x + flukes[2] * y + flukes[4])} ${n(flukes[1] * x + flukes[3] * y + flukes[5])}`; }).join(' ')).join('');
      // Back, flukes and belly are one line, so no material can show a joint.
      const r1 = top[1][0], [t0, t1] = [at(0.672, -back(0.672) - 34), at(0.655, -back(0.655) - 22)], join = p => p.map(n).join(' ');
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
      sound.notes.forEach((notes, part) => {
        if (!notes.length) return;
        const s = 0.24 + 0.66 * rand(part + 21), side = rand(part + 57), level = sound.level(part, t), {strike} = sound.touch(part, t);
        out.push({d: circle(...at(s, -back(s) * 0.82 + (back(s) + belly(s) * 0.18) * side), 1.8 + 2.6 * level + 4.5 * strike * level), role: 'accent', tint: part / sound.score.parts.length, tier: 2, o: 0.22 + 0.78 * level});
      });
      out.push({d: FIN, role: 'mass', tier: 1, m: near},
        {d: 'M-34 -8C-20 40 6 96 52 146C84 180 124 204 164 214C122 188 94 164 68 132C36 92 12 50 -6 0Z', role: 'shade', flat: true, tier: 2, m: near, o: 0.8}, {d: [[42, 8], [56, 30], [72, 54], [88, 74], [104, 94], [122, 124]].map(([x, y]) => circle(x - 7, y + 4, 3.4)).join(''), role: 'ledge', flat: true, tier: 3, m: near, o: 0.8},
         {d: HULL, role: 'contour', hide, tier: 1}, {d: FIN, role: 'contour', tier: 1, m: near});
      // Somebody has rowed out to see it. Everything about the size of the animal is said by this boat.
      const rock = 0.05 * Math.sin(wave * TAU * 2), boat = [Math.cos(rock), Math.sin(rock), -Math.sin(rock), Math.cos(rock), -286 + 30 * Math.sin(wave * 0.35), 3 + 1.6 * Math.sin(wave * TAU * 2 + 1)];
      out.push({d: 'M-34 -9C-20 -6 18 -6 32 -10C28 1 18 5 0 5C-18 5 -30 1 -34 -9Z' + bust([[-13, -6], [-12.4, -15], [-9, -20], [-4.6, -19], [-2, -13], [2, -6]]) + circle(-5.6, -24, 3.7, 4.2) + rod(-7, -17, 5, -21, 1.3) + rod(5, -21, 20, -7, 0.8) + rod(25, -9, 25, -35, 0.7) + rod(25, -35, 31, -36, 0.6), role: 'dark', tier: 2, tube: 'M-34 -9H32C28 1 18 5 0 5C-18 5 -30 1 -34 -9ZM25 -9V-35H31', m: boat}, {d: circle(31, -31, 3.6), role: 'light', small: true, tint: 0.10, tier: 1, o: 0.7 + 0.3 * kick, m: boat});
      return out;
    },
  };
})();
