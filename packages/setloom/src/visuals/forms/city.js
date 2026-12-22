/* SPDX-License-Identifier: AGPL-3.0-only */
// In each tower the floors are pitch and the columns are the bar, so a melody can be read in its windows.
// Units: ground at y = 0, up is negative.
(function () {
  const {n, box, rand, ease, present} = Loom.pen;
  const SPAN = 1840, HOLD = 3.4, CELL = 21, STOREY = 28;
  // Steps from a lamp going out to a lamp just lit, close enough together to read as a fade.
  const STEPS = 8;
  // Roof outlines: [across 0-1, down from the top].
  const ROOFS = [
    [[0, 0], [1, 0]],
    [[0, 66], [0.14, 66], [0.14, 34], [0.3, 34], [0.3, 0], [0.7, 0], [0.7, 34], [0.86, 34], [0.86, 66], [1, 66]],
    [[0, 48], [1, 0]],
    [[0, 26], [0.12, 26], [0.12, 0], [0.62, 0], [0.62, 26], [1, 26]],
    [[0, 118], [0.18, 118], [0.18, 84], [0.36, 84], [0.44, 40], [0.48, 40], [0.49, 0], [0.51, 0], [0.52, 40], [0.56, 40], [0.64, 84], [0.82, 84], [0.82, 118], [1, 118]],
    [[0, 0], [0.08, 0], [0.08, 14], [0.92, 14], [0.92, 0], [1, 0]],
    Array.from({length: 21}, (_, i) => [0.5 - 0.5 * Math.cos(Math.PI * i / 20), 52 - 52 * Math.sin(Math.PI * i / 20)]),
  ];
  const skyline = x => 0.40 + 0.60 * Math.exp(-(((x + 250) / 270) ** 2)) + 0.24 * Math.exp(-(((x - 520) / 190) ** 2));

  const plans = new WeakMap();
  function plan(sound) {
    if (plans.has(sound)) return plans.get(sound);
    const heard = sound.notes.map((notes, part) => [part, notes.length]).filter(([, count]) => count).sort((a, b) => b[1] - a[1]).map(([part]) => part);
    const cut = Math.ceil(heard.length * 0.55);
    const rows = [heard.slice(0, cut), heard.slice(cut)].map((parts, near) => {
      parts.sort((a, b) => rand(a + 40 * near) - rand(b + 40 * near));
      const share = parts.map(p => 0.72 + 0.6 * rand(p + 9)), whole = share.reduce((a, b) => a + b, 0);
      let x = -SPAN / 2;
      return parts.map((part, i) => {
        const slot = SPAN * share[i] / whole, w = slot * (near ? 0.74 : 1.004), left = x + (slot - w) / 2, mid = x + slot / 2;
        x += slot;
        const tall = near ? 90 + 190 * rand(part + 3) * (0.6 + 0.4 * skyline(mid)) : 560 * skyline(mid) * (0.72 + 0.34 * rand(part + 5));
        const roof = ROOFS[near ? [0, 3, 5, 2, 0][Math.floor(rand(part + 7) * 5)] : tall > 380 ? [1, 4, 6, 4][Math.floor(rand(part + 7) * 4)] : Math.floor(rand(part + 7) * 7)];
        const depth = Math.max(roof[0][1], roof.at(-1)[1]), cols = Math.max(2, Math.floor((w - 12) / CELL));
        return {part, left, w, tall, roof, depth, cols, pad: (w - cols * CELL + 9) / 2, floors: Math.max(2, Math.floor((tall - depth - 18) / STOREY))};
      });
    });
    plans.set(sound, rows);
    return rows;
  }
  const profile = (b, h) => b.roof.map(([u, v]) => [b.left + u * b.w, Math.min(0, v - h)]);
  const wall = (b, h) => `M${n(b.left)} 0${profile(b, h).map(([x, y]) => `L${n(x)} ${n(y)}`).join('')}L${n(b.left + b.w)} 0Z`;
  const roofAt = (b, h, u) => { const i = b.roof.findIndex(([v]) => v > u), [a, c] = b.roof[i - 1], [e, f] = b.roof[i]; return Math.min(0, c + (f - c) * (u - a) / (e - a) - h); };
  // The face turned away from the light.
  const side = (b, h) => {
    const u = 0.63 + 0.14 * rand(b.part + 31), x = b.left + u * b.w;
    return `M${n(x)} 0V${n(roofAt(b, h, u))}${profile(b, h).filter(p => p[0] > x).map(p => `L${n(p[0])} ${n(p[1])}`).join('')}L${n(b.left + b.w)} 0Z`;
  };
  const pane = (b, h, col, floor) => { const y = b.depth + 16 + floor * STOREY - h; return y > -26 ? '' : box(b.left + b.pad + col * CELL, y, 12, 17); };

  // Towers share a hue by neighbourhood on the ring: parts of one family sit close together.
  const HUES = 8, hueOf = (sound, part) => Math.floor(part / sound.score.parts.length * HUES), tint = k => (k + 0.5) / HUES;
  const dark = () => Array.from({length: HUES}, () => Array(STEPS).fill(''));
  const lamps = (glow, role, extra) => glow.flatMap((steps, k) => steps.map((d, i) => ({d, role, tier: 1, tint: tint(k), o: ((i + 1) / STEPS) ** 0.7, ...extra}))).filter(p => p.d);
  function lit(sound, b, h, t, glow) {
    const notes = sound.notes[b.part], beat = sound.score.bpm / 60, seen = new Set();
    for (let i = sound.after(notes, t) - 1; i >= 0 && t - notes[i][0] < HOLD + notes[i][1]; i--) {
      const [start, long, , velocity] = notes[i], age = Math.max(0, t - start - long), step = Math.round(start * beat * 4) % 16;
      const top = Math.min(b.floors, 12), pitch = sound.place(b.part, notes[i]);
      const col = Math.floor(step / 16 * b.cols), floor = pitch === null ? Math.floor(rand(step * 3 + b.part) * top) : Math.round((1 - pitch) * (top - 1)), key = col * 99 + floor;
      if (seen.has(key)) continue;
      seen.add(key);
      const level = Math.round(STEPS * Math.exp(-age * 1.25) * (0.62 + velocity / 300) * sound.weight[b.part]);
      if (level > 0) glow[hueOf(sound, b.part)][Math.min(STEPS, level) - 1] += pane(b, h, col, floor);
    }
  }
  // The upper edge of everything that stands, as one line.
  function edge(towers) {
    const roofs = towers.map(({b, h}) => profile(b, h)), xs = [...new Set(roofs.flat().map(p => p[0]))].sort((a, b) => a - b), line = [];
    const top = x => {
      let y = 0;
      for (const r of roofs) for (let i = 1; i < r.length && x > r[0][0]; i++) if (x < r[i][0]) { const [a, c] = r[i - 1], [e, f] = r[i]; y = Math.min(y, c + (f - c) * (x - a) / (e - a)); break; }
      return y;
    };
    for (const x of xs) for (const y of [top(x - 0.02), top(x + 0.02)]) if (!line.length || Math.abs(line.at(-1)[1] - y) > 0.05 || x - line.at(-1)[0] > 1) line.push([x, y]);
    return `M${line.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`;
  }
  const HAZE = (() => {
    let x = -SPAN / 2, d = '';
    for (let i = 0; x < SPAN / 2; i++) { const w = 44 + 70 * rand(i + 70), h = (150 + 330 * rand(i + 90)) * (0.35 + 0.65 * skyline(x + 90)); d += box(x, -h, w + 0.6, h); x += w; }
    return d;
  })();

  function stand(sound, t, scale) {
    return plan(sound).map(row => row.map(b => {
      const small = scale === 1 ? b : {...b, tall: b.tall * scale, floors: Math.max(2, Math.floor((b.tall * scale - b.depth - 18) / STOREY))};
      return {b: small, h: Math.max(b.depth + 40, small.tall * (0.30 + 0.70 * ease(0.01, 0.15, present(sound, b.part, t))))};
    }));
  }
  Loom.forms.city = {
    about: 'A skyline with one tower for each part of the song. A tower rises when its part comes in and sinks when it leaves, and every note lights a window.',
    box: [1640, 640], fill: [1.06, 0.98], at: 0.5, ground: 0,
    shots: [{}, {size: [1.6, 1.45], x: 0.36, sun: {at: 0.74, size: 0.8}}, {size: 1.15, x: [0.46, 0.54], sun: {at: 0.34, size: 1.3}}],
    draw({sound, t}) {
      const rows = stand(sound, t, 1), out = [{d: 'M-1000 0H1000', role: 'ground', tier: 1}, {d: HAZE, role: 'far', tier: 2}];
      rows.forEach((row, near) => {
        const glow = dark();
        for (const {b, h} of row) lit(sound, b, h, t, glow);
        for (let k = 0; k < HUES; k++) { const d = row.filter(({b}) => hueOf(sound, b.part) === k).map(({b, h}) => wall(b, h)).join(''); if (d) out.push({d, role: near ? 'mass' : 'body', tier: 1, tint: tint(k)}); }
        // Night falls on the walls, more on the far side, so that the windows carry the light.
        const veil = near ? 'shade' : 'dusk';
        out.push({d: row.map(({b, h}) => wall(b, h)).join(''), role: veil, tier: 2, o: 1}, {d: row.map(({b, h}) => side(b, h)).join(''), role: veil, tier: 2, o: near ? 0.5 : 0.7});
        out.push({d: row.map(({b, h}) => Array.from({length: b.cols * b.floors}, (_, i) => pane(b, h, i % b.cols, Math.floor(i / b.cols))).join('')).join(''), role: 'pane', tier: 3});
        out.push(...lamps(glow, 'light', {small: true}));
      });
      out.push({d: edge(rows.flat()), role: 'contour', tier: 1});
      return out;
    },
    // The same city seen from far away, behind another figure.
    far({sound, t}) {
      const towers = stand(sound, t, 0.66).flat(), glow = dark();
      for (const {b, h} of towers) lit(sound, b, h, t, glow);
      return [{d: towers.map(({b, h}) => wall(b, h)).join(''), role: 'far', tier: 1}, {d: edge(towers), role: 'farline', tier: 1}, ...lamps(glow, 'lamp')];
    },
  };
})();
