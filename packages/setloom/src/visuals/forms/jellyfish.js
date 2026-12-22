/* SPDX-License-Identifier: AGPL-3.0-only */
// Units: horizon at y = 0, up is negative. The animal has a frame of its own, with the opening of its bell at y = 0.
(function () {
  const {n, through, ribbon, rand} = Loom.pen, TAU = Math.PI * 2, THREADS = 15;
  const chosen = new WeakMap();
  const parts = sound => {
    if (!chosen.has(sound)) chosen.set(sound, sound.notes.map((x, part) => [part, x.length]).filter(([, count]) => count > 12).sort((a, b) => b[1] - a[1]).slice(0, THREADS).map(([part]) => part).sort((a, b) => rand(a + 2) - rand(b + 2)));
    return chosen.get(sound);
  };
  // Close quickly, open slowly. `q` is how much of the stroke is over, 0-1.
  const stroke = q => (1 - Math.exp(-q * 16)) * Math.exp(-q * 3.6) * (1 - q ** 4) * 1.35;
  // The bell is a soft hood that draws in at its rim. A wave runs along the rim, so no two moments have the same edge.
  function bell(R, tall, beat, waves = 11) {
    const rim = (u, near) => { const x = -Math.cos(Math.PI * u), s = Math.sin(Math.PI * u); return [x * R * 0.90, (near ? 40 : -20) * s + 5 * s * Math.sin(u * waves * Math.PI + beat * TAU / 4 + (near ? 0 : 2))]; };
    const edge = near => Array.from({length: 23}, (_, i) => rim(i / 22, near)), hood = [[-R * 0.90, 0], [-R * 1.02, -tall * 0.22], [-R * 0.97, -tall * 0.52], [-R * 0.70, -tall * 0.84], [-R * 0.28, -tall * 0.985], [0, -tall], [R * 0.28, -tall * 0.985], [R * 0.70, -tall * 0.84], [R * 0.97, -tall * 0.52], [R * 1.02, -tall * 0.22], [R * 0.90, 0]];
    return {rim, hood, dome: through(hood), near: edge(true), far: edge(false)};
  }
  Loom.forms.jellyfish = {
    about: 'A jellyfish swimming across the sky with its veils behind it. The bell closes on the beat, and each note runs down the thread of its part.',
    box: [900, 640], fill: [0.95, 0.98], at: 0.52, ground: 0, floats: true, middle: 380,
    shots: [{}, {size: [1.5, 1.65], x: 0.60, sun: {at: 0.24, size: 0.7, high: 0.08}}, {size: [0.46, 0.52], x: [0.26, 0.32], sun: {at: 0.64, size: 1.25}}],
    draw({sound, t, kick = 0, lean = 0}) {
      const beat = t * sound.score.bpm / 60, close = stroke((beat / 2) % 1) * (0.75 + 0.25 * kick) + 0.04 * Math.sin(beat * TAU / 16);
      const push = Math.sin(Math.PI * Math.min(1, ((beat / 2) % 1) * 1.15)), R = 176 * (1 - 0.20 * close), tall = 214 * (1 + 0.14 * close), tilt = 0.62 + 0.07 * Math.sin(beat * TAU / 32 + 1) + 0.03 * lean;
      const x = 96 + 16 * push + 12 * Math.sin(beat * TAU / 64), y = -408 - 20 * push - 12 * Math.sin(beat * TAU / 32), m = [Math.cos(tilt), Math.sin(tilt), -Math.sin(tilt), Math.cos(tilt), x, y];
      const voice = Math.max(0, Math.min(1, (lean + 1) / 2)), {rim, dome, hood, near, far} = bell(R, tall, beat);
      // Everything that hangs from the bell trails behind it and sinks a little, and each stroke runs down it as a slow wave.
      const trail = (from, long, i, sway) => Array.from({length: 13}, (_, k) => { const s = k / 12; return [from * (1 - 0.35 * s) - 150 * s * s + sway * (0.15 + s) * Math.sin(s * 5.2 - beat * TAU / 8 + i * 1.3), 10 + long * s - 40 * close * s * (1 - s * 0.4)]; });

      // Others, further down in the dark, each closing in its own time.
      const out = [[-356, -470, 0.24, 0.3, 0.5], [352, -196, 0.17, 0.62, 0.8], [-60, -596, 0.11, 0.05, 0.3]].map(([x, h, k, late, a]) => {
        const shut = stroke((beat / 2 + late) % 1), other = bell(200 * (1 - 0.2 * shut), 230 * (1 + 0.14 * shut), beat + late * 9), hang = [-0.62, -0.3, 0, 0.32, 0.64].map((q, i) => ribbon([0, 1, 2, 3].map(j => [q * 190 * (1 - 0.12 * j) - 24 * j * j * 0.5 + 16 * j * Math.sin(j * 1.3 - beat * TAU / 8 + i + late * 9), 20 + 118 * j]), [20, 15, 10, 3])).join('');
        return {d: `${other.dome}${through([...other.near].reverse(), false, 'L')}Z${hang}`, role: 'far', tier: 1, m: [k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), x + 14 * Math.sin(beat * TAU / 48 + late * 9), h - 18 * shut]};
      });

      parts(sound).forEach((part, i, all) => {
        const u = (i + 0.5) / all.length, [x0, y0] = rim(u, i % 2), long = 380 + 130 * rand(i + 11), level = sound.level(part, t), notes = sound.notes[part], plucks = [];
        for (let j = sound.after(notes, t) - 1; j >= 0 && t - notes[j][0] < 0.95 && plucks.length < 6; j--) plucks.push(t - notes[j][0]);
        const line = Array.from({length: 19}, (_, k) => {
          const s = k / 18, run = plucks.reduce((sum, age) => sum + Math.exp(-(((s + 0.18 - age * 1.5) / 0.10) ** 2)) * Math.exp(-age * 0.9), 0) * Math.sin(Math.PI * Math.min(1, s * 1.6 + 0.02)) * (0.4 + 0.6 * level);
          return [x0 * (1 - 0.25 * s) - 190 * s * s + (6 + 40 * s) * Math.sin(s * 4.6 - beat * TAU / 8 + i * 0.55) + 26 * run * (i % 2 ? 1 : -1), y0 + long * s - 44 * close * s * (1 - s * 0.4)];
        });
        out.push({d: through(line), role: 'thread', tint: part / sound.score.parts.length, tier: i % 3 === 1 ? 1 : 2, m, o: 0.45 + 0.55 * level * sound.weight[part]});
      });

      // Four veils, ruffled along one side. The outer two hang behind the bell, and the inner two come out of its opening.
      const veils = [-92, -30, 34, 88].map((from, i) => {
        const inside = i === 1 || i === 2, spine = trail(from * (inside ? 0.8 : 1), 330 + 70 * rand(i + 3), i, 34), wide = s => (inside ? 25 : 19) * Math.sin(Math.PI * Math.min(1, 0.10 + s * 0.92)) ** 0.55 * (1 - 0.45 * s) + 1.5;
        const side = (dir, ruffle) => spine.flatMap(([a, b], k) => [0, 0.5].filter(h => k < 12 || !h).map(h => { const [c, d] = spine[Math.min(12, k + 1)], s = (k + h) / 12; return [a + (c - a) * h + dir * wide(s) * (1 + ruffle * Math.sin((k + h) * 3.4 + i * 2 - beat * TAU / 4)), b + (d - b) * h]; }));
        const left = side(-1, 0.42), right = side(1, 0.12);
        return {d: through([...left, ...right.reverse()], true), left, fold: through(spine.slice(1))};
      }), tint = i => 0.12 + i * 0.22;
      for (const i of [0, 3]) out.push({d: veils[i].d, role: 'body', tint: tint(i), tier: 2, m, tube: through(veils[i].left)});
      const front = [1, 2].map(i => ({...veils[i], tint: tint(i)})), hide = front.map(veil => veil.d).join('');
      out.push({d: `${dome}${through([...far].reverse(), false, 'L')}Z`, role: 'body', tier: 1, m, tube: dome + through(near)});
      // The side away from the light is in shade, and light comes through the crown.
      out.push({d: `${through(hood.slice(0, 6))}${through([[0, -tall], [-R * 0.42, -tall * 0.86], [-R * 0.70, -tall * 0.50], [-R * 0.66, -tall * 0.14], [-R * 0.60, 6]], false, 'L')}Z`, role: 'dusk', tier: 2, m, o: 0.5});
      out.push({d: through([[R * 0.30, -tall * 0.93], [R * 0.68, -tall * 0.78], [R * 0.90, -tall * 0.46], [R * 0.93, -tall * 0.18], [R * 0.80, -tall * 0.44], [R * 0.60, -tall * 0.72]], true), role: 'glint', tier: 3, m, o: 2.6});
      // Inside the crown lie four rings, as in a moon jelly. The voice fills them with light.
      [-0.45, -0.16, 0.16, 0.45].forEach((u, i) => {
        const cx = u * R, cy = -tall * (0.62 - 0.32 * u * u), wide = 22 - 14 * Math.abs(u), high = 27 - 6 * Math.abs(u), ring = (k, turn) => Array.from({length: 11}, (_, j) => { const a = turn * (0.35 + j / 10 * 5.6) + Math.PI / 2; return [cx + k * wide * Math.cos(a), cy + k * high * Math.sin(a)]; });
        out.push({d: `${through(ring(1, 1))}${through(ring(0.52, 1).reverse(), false, 'L')}Z`, role: 'accent', tint: 0.08 + i * 0.09, small: true, tier: 1, m, o: 0.40 + 0.60 * voice});
      });
      // The near rim, with the dark of the opening under it.
      out.push({d: `${through(far)}${through([...near].reverse(), false, 'L')}Z`, role: 'dark', tube: '', tier: 2, m, o: 0.85});
      out.push(...front.map(({d, left, tint}) => ({d, role: 'mass', tint, tier: 1, m, tube: through(left)})), {d: front.map(veil => veil.fold).join(''), role: 'seam', tier: 3, m});
      out.push({d: through(far), role: 'contour', fine: true, tier: 1, m, hide}, ...veils.map(({left}, i) => ({d: through(left), role: 'contour', fine: true, tier: 1, m, ...(i % 3 === 0 && {hide})})), {d: dome + through(near), role: 'contour', tier: 1, m});
      return out;
    },
  };
})();
