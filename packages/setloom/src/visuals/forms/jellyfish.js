/* SPDX-License-Identifier: AGPL-3.0-only */
// Units: horizon at y = 0, up is negative.
(function () {
  const {n, through, ribbon, rand} = Loom.pen;
  const TAU = Math.PI * 2, THREADS = 15, LAPPETS = 9;
  const chosen = new WeakMap();
  const parts = sound => {
    if (!chosen.has(sound)) chosen.set(sound, sound.notes.map((x, part) => [part, x.length]).filter(([, count]) => count > 12).sort((a, b) => b[1] - a[1]).slice(0, THREADS).map(([part]) => part).sort((a, b) => rand(a + 2) - rand(b + 2)));
    return chosen.get(sound);
  };
  Loom.forms.jellyfish = {
    about: 'A jellyfish adrift above the horizon. The bell closes on the beat, and each note runs down the thread of its part.',
    box: [760, 586], fill: [0.95, 0.96], at: 0.47, ground: 0, floats: true, middle: 330,
    shots: [{}, {size: [1.7, 1.9], x: 0.70, sun: {at: 0.26, size: 0.7, high: 0.08}}, {size: 0.5, x: 0.28, sun: {at: 0.64, size: 1.25}}],
    draw({sound, t, kick = 0, lean = 0}) {
      const beat = t * sound.score.bpm / 60, q = (beat / 2) % 1;
      // Close quickly, open slowly.
      const close = (1 - Math.exp(-q * 16)) * Math.exp(-q * 3.6) * (1 - q ** 4) * 1.35 * (0.75 + 0.25 * kick) + 0.04 * Math.sin(beat * TAU / 16);
      const lift = -26 * Math.sin(Math.PI * Math.min(1, q * 1.15)) - 14 * Math.sin(beat * TAU / 32);
      const R = 226 * (1 - 0.18 * close), tall = 206 * (1 + 0.16 * close), y = -326 + lift, tilt = 0.10 * Math.sin(beat * TAU / 32 + 1) + 0.03 * lean;
      const m = [Math.cos(tilt), Math.sin(tilt), -Math.sin(tilt), Math.cos(tilt), 0, y];
      // The rim is a shallow ellipse seen from below, so its far side lies lower than the near one and the bell shows its inside.
      const rim = u => [-R * Math.cos(Math.PI * u), 32 * Math.sin(Math.PI * u) * (1 - 0.5 * close)], near = u => [rim(u)[0], -34 * Math.sin(Math.PI * u) * (1 - 0.5 * close)];
      const dome = `M${n(-R)} 0C${n(-R * 1.17)} ${n(-tall * 0.66)} ${n(-R * 0.66)} ${n(-tall)} 0 ${n(-tall)}C${n(R * 0.66)} ${n(-tall)} ${n(R * 1.17)} ${n(-tall * 0.66)} ${n(R)} 0`;
      // A frill of lappets along one side of the rim, from right to left.
      const frill = (side, count, long) => Array.from({length: count}, (_, k) => {
        const i = count - k, u = (i - 0.5) / count, a = side(u), b = side((i - 1) / count), drop = (long + 0.3 * long * Math.sin(beat * TAU / 8 + i)) * (0.4 + 0.6 * Math.sin(Math.PI * u));
        return `Q${n(a[0] * 1.02)} ${n(a[1] + drop)} ${n(b[0])} ${n(b[1])}`;
      }).join('');
      const hem = frill(near, LAPPETS, 34), back = frill(rim, LAPPETS + 2, 22), inner = `M${n(R)} 0${hem}${Array.from({length: 12}, (_, i) => `L${rim((i + 1) / 12).map(n).join(' ')}`).join('')}Z`;
      // Others, further down in the dark, each closing in its own time.
      const out = [[-344, -392, 0.20, 0.3], [330, -214, 0.13, 0.62], [286, -500, 0.09, 0.05]].map(([x, h, k, late]) => {
        const p = (beat / 2 + late) % 1, shut = (1 - Math.exp(-p * 16)) * Math.exp(-p * 3.6) * (1 - p ** 4) * 1.35, r = 220 * (1 - 0.2 * shut), up = 210 * (1 + 0.16 * shut);
        const hang = [-0.72, -0.4, -0.12, 0.2, 0.5, 0.78].map((q, i) => ribbon([0, 1, 2, 3].map(j => [q * r * (1 - 0.1 * j) + 14 * j * Math.sin(j * 1.3 - beat * TAU / 8 + i + late * 9), 90 * j]), [15, 11, 8, 3])).join('');
        return {d: `M${n(-r)} 8C${n(-r * 1.16)} ${n(-up * 0.66)} ${n(-r * 0.66)} ${n(-up)} 0 ${n(-up)}C${n(r * 0.66)} ${n(-up)} ${n(r * 1.16)} ${n(-up * 0.66)} ${n(r)} 8Q0 46 ${n(-r)} 8Z${hang}`, role: 'far', tier: 1, m: [k, 0, 0, k, x + 10 * Math.sin(beat * TAU / 48 + late * 9), h + lift * 0.5 - 16 * shut]};
      });

      parts(sound).forEach((part, i, all) => {
        const u = (i + 0.5) / all.length, [x0, y0] = rim(u), long = 268 + 90 * rand(i + 11), level = sound.level(part, t), line = [];
        const notes = sound.notes[part], plucks = [];
        for (let j = sound.after(notes, t) - 1; j >= 0 && t - notes[j][0] < 0.95 && plucks.length < 6; j--) plucks.push(t - notes[j][0]);
        for (let k = 0; k <= 16; k++) {
          const s = k / 16, run = plucks.reduce((sum, age) => sum + Math.exp(-(((s + 0.18 - age * 1.5) / 0.10) ** 2)) * Math.exp(-age * 0.9), 0) * Math.sin(Math.PI * Math.min(1, s * 1.6 + 0.02)) * (0.4 + 0.6 * level);
          line.push([x0 * (1 - 0.18 * s) + (6 + 34 * s) * Math.sin(s * 4.2 - beat * TAU / 8 + i * 0.55) + 26 * run * (i % 2 ? 1 : -1), y0 + 12 + long * s - 34 * close * s * (1 - s * 0.4)]);
        }
        out.push({d: through(line), role: 'thread', tint: part / sound.score.parts.length, tier: i % 3 === 1 ? 1 : 2, m, o: 0.45 + 0.55 * level * sound.weight[part]});
      });

      // Four frilled arms follow the bell a moment later. The outer two hang behind it, and the inner two come out of its opening.
      const arms = [0, 1, 2, 3].map(i => {
        const left = [], right = [], inside = i === 1 || i === 2, from = (i - 1.5) * 30, top = inside ? near(0.5)[1] + 20 : 6, long = 242 - top + 46 * rand(i + 3);
        for (let k = 0; k <= 12; k++) {
          const s = k / 12, x = from * (inside ? 0.5 + s : 1 + 0.5 * s) + (8 + 44 * s) * Math.sin(s * 3.6 - beat * TAU / 8 + i * 0.9), wide = (17 * (1 - s) ** 0.7 + 1.5) * (1 + 0.32 * Math.sin(k * 2.3 + i)) * (inside ? Math.min(1, 0.3 + 4 * s) : 1);
          left.push([x - wide, top + long * s - 22 * close * s]);
          right.unshift([x + wide, top + long * s - 22 * close * s]);
        }
        return {d: through([...left, ...right], true), left};
      }), front = [arms[1], arms[2]], tint = i => 0.12 + i * 0.22;
      for (const i of [0, 3]) out.push({d: arms[i].d, role: 'body', tint: tint(i), tier: 2, m});
      out.push({d: `${dome}${back}Z`, role: 'body', tier: 1, m});
      out.push({d: `M${n(-R)} 0C${n(-R * 1.17)} ${n(-tall * 0.66)} ${n(-R * 0.66)} ${n(-tall)} 0 ${n(-tall)}C${n(-R * 0.46)} ${n(-tall * 0.92)} ${n(-R * 0.84)} ${n(-tall * 0.56)} ${n(-R * 0.66)} 22Z`, role: 'dusk', tier: 2, m, o: 0.5});
      out.push({d: `M${n(R * 0.50)} ${n(-tall * 0.86)}C${n(R * 0.90)} ${n(-tall * 0.66)} ${n(R * 1.04)} ${n(-tall * 0.36)} ${n(R * 0.95)} -14C${n(R * 0.93)} ${n(-tall * 0.40)} ${n(R * 0.78)} ${n(-tall * 0.66)} ${n(R * 0.50)} ${n(-tall * 0.86)}Z`, role: 'glint', tier: 3, m, o: 2.2});
      // Ribs follow the bell from crown to hem.
      const rib = u => { const [x, h] = near(u), k = x / R; return [[k * 20, -tall * 0.99], [k * R * 0.78, -tall * 0.95], [k * R * 1.14, -tall * 0.5], [x, h]]; };
      const along = (u, s) => { const [a, b, c, e] = rib(u), q = 1 - s; return [0, 1].map(j => q * q * q * a[j] + 3 * q * q * s * b[j] + 3 * q * s * s * c[j] + s * s * s * e[j]); };
      const seams = Array.from({length: LAPPETS - 1}, (_, i) => { const [a, b, c, e] = rib((i + 1) / LAPPETS).map(p => p.map(n).join(' ')); return `M${a}C${b} ${c} ${e}`; });
      out.push({d: seams.join(''), role: 'seam', tier: 2, m}, {d: seams.filter((_, i) => i % 3 === 1).join(''), role: 'contour', fine: true, tier: 1, m});
      // Lanterns between the ribs. The voice fills them.
      const voice = Math.max(0, Math.min(1, (lean + 1) / 2)), foot = 0.46 + 0.30 * voice;
      out.push(...Array.from({length: LAPPETS}, (_, i) => {
        const u = (i + 0.5) / LAPPETS, side = dir => Array.from({length: 9}, (_, k) => along(u + dir * 0.30 / LAPPETS * Math.sin(Math.PI * k / 8) ** 0.8, 0.20 + (foot - 0.20) * k / 8));
        return {d: through([...side(-1), ...side(1).reverse().slice(1, -1)], true), role: 'accent', tint: i / LAPPETS, tier: 2, m, o: 0.35 + 0.65 * voice};
      }));
      const hide = front.map(arm => arm.d).join('');
      out.push({d: inner, role: 'dark', tube: `M${n(R)} 0${hem}`, tier: 2, m, o: 0.8}, ...front.map(({d}, i) => ({d, role: 'mass', tint: tint(i + 1), tier: 1, m})));
      out.push({d: `M${n(R)} 0${back}`, role: 'contour', fine: true, tier: 1, m, hide}, ...front.map(({left}) => ({d: through(left), role: 'contour', fine: true, tier: 1, m})), {d: dome + hem, role: 'contour', tier: 1, m});
      return out;
    },
  };
})();
