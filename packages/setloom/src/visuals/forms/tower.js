/* SPDX-License-Identifier: AGPL-3.0-only */
// A skyscraper of about 1930 with a crown of arches, among lower neighbours. An original drawing. Units: ground at y = 0, up is negative.
(function () {
  const {n, box, circle, cut, rand, ease} = Loom.pen, TAU = Math.PI * 2;
  const both = make => [1, -1].map(make).join(''), each = (count, make) => Array.from({length: count}, (_, i) => make(i)).join('');
  // The mass steps back three times. The crown is five fans, each narrower and standing behind the one below it.
  const STEPS = [[262, 104], [208, 232], [160, 398], [118, 600]], FANS = [[128, 596, 128], [100, 640, 146], [74, 690, 152], [50, 746, 142], [28, 800, 122]], TIP = 1060, REACH = 4000;
  const fan = ([w, y, h], k = 0) => { const a = w - k, u = h - k; return `M${-a} ${-y}C${n(-a)} ${n(-y - u * 0.62)} ${n(-a * 0.50)} ${n(-y - u * 0.94)} 0 ${n(-y - u)}C${n(a * 0.50)} ${n(-y - u * 0.94)} ${n(a)} ${n(-y - u * 0.62)} ${a} ${-y}Z`; };
  const side = s => STEPS.map(([x, y], i) => [[s * x, -(STEPS[i - 1]?.[1] ?? 0)], [s * x, -y]]).flat(), SHAFT = [...side(-1), ...side(1).reverse()].map(p => p.join(' ')).join('L');
  // Rays in every fan, with a window like a flame between each pair.
  const spot = ([w, y, h], q, r) => { const a = Math.PI * (1 - q); return [w * r * Math.cos(a), -y - h * r * Math.sin(a) ** 0.86]; };
  const flames = FANS.map((f, i) => Array.from({length: 11 - 2 * i}, (_, j) => { const count = 11 - 2 * i, q = (j + 0.5) / count, w = 0.33 / count; return cut([spot(f, q, 0.93), spot(f, q - w, 0.74), spot(f, q + w, 0.74)]); }).join('')), spokes = FANS.map((f, i) => Array.from({length: 10 - 2 * i}, (_, j) => { const q = (j + 1) / (11 - 2 * i); return `M${spot(f, q, 0.55).map(n).join(' ')}L${spot(f, q, 0.96).map(n).join(' ')}`; }).join(''));
  // Windows stand in columns between piers. Each belongs to a part of the song.
  const GAP = 30, wide = x => Math.floor((x - 12) / GAP - 0.5), floors = STEPS.map(([x, y], i) => [x, STEPS[i - 1]?.[1] ?? 0, y]);
  const cells = floors.flatMap(([x, from, y], i) => { const list = []; for (let v = from + (i ? 14 : 22); v < y - 26; v += 28) for (let k = -wide(x) - 1; k <= wide(x); k++) list.push([(k + 0.5) * GAP, -v]); return list; }).filter(([x, y]) => Math.abs(x) > 62 || y < -140);
  const pane = ([x, y], w = 7, h = 17) => box(x - w, y - h, 2 * w, h), PIERS = floors.map(([x, from, y]) => { const count = wide(x) + 1; return each(count * 2 + 1, k => { const u = (k - count) * GAP; return Math.abs(u) < 62 && y < 140 ? '' : cut([[u - 3, -from], [u - 3, -y - 6], [u, -y - 16], [u + 3, -y - 6], [u + 3, -from]]); }); }).join('');
  // Neighbours, from the far ones to the near ones, each with a small roof of its own.
  const NEAR = [[-470, -330, 430], [330, 480, 500], [-600, -430, 262], [-392, -276, 318], [276, 384, 262], [420, 600, 338]], blocks = NEAR.map(([a, b, h], i) => box(a, -h, b - a, h) + box(a + 18, -h - 16, b - a - 36, 17) + (i % 2 ? box((a + b) / 2 - 22, -h - 40, 44, 26) + box((a + b) / 2 - 1.5, -h - 96, 3, 58) : box(a + 34, -h - 30, b - a - 68, 16)));
  const near = NEAR.flatMap(([a, b, h], i) => { const columns = Math.floor((b - a - 14) / 26), left = (a + b) / 2 - (columns - 1) * 13; return Array.from({length: columns * Math.floor((h - 30) / 32)}, (_, k) => [left + (k % columns) * 26, -h + 40 + Math.floor(k / columns) * 32, i]); });

  Loom.forms.tower = {
    kin: 'hotel', about: 'A skyscraper with a crown of arches and searchlights behind it. Every window belongs to a part of the song, and the crown lights up arch by arch as the song fills up.',
    box: [1000, 1060], fill: [0.96, 0.97], at: 0.5, ground: 0,
    shots: [{}, {size: [2.1, 1.9], x: 0.66, sun: {at: 0.24, size: 0.8, high: 0.1}}, {size: [0.62, 0.68], x: 0.28, sun: {at: 0.60, size: 1.25}}],
    draw({sound, t, bars = 0, kick = 0, full = 0.6}) {
      const parts = sound.notes.map((notes, part) => part).filter(part => sound.notes[part].length), count = Math.max(1, parts.length), lit = new Map(), small = new Map();
      // Which rooms a part has changes every two bars, one after another, and no window snaps.
      const add = (map, key, d) => map.set(key, (map.get(key) || '') + d);
      cells.forEach((c, i) => { const slow = Math.floor(bars / 2 + rand(i * 1.7)), who = rand(i * 3.1 + slow * 7.7); if (who < 0.62) add(lit, parts[Math.floor(who / 0.62 * count)], pane(c)); });
      near.forEach(([x, y, house], i) => { if (rand(i * 5.3 + 2) < 0.4) add(small, house * 3 + i % 3, pane([x, y], 5.5, 12)); });
      const beam = (x, a, wide) => { const [u, v] = [x + REACH * Math.sin(a), -REACH * Math.cos(a)], c = REACH * wide * Math.cos(a), z = REACH * wide * Math.sin(a); return `M${x} -20L${n(u - c)} ${n(v - z)}L${n(u + c)} ${n(v + z)}Z`; };
      const beams = [[-430, 0.42, 0.034, 0.11], [-330, -0.10, 0.026, 0.17], [340, -0.36, 0.034, 0.13], [470, 0.14, 0.026, 0.19]].map(([x, a, w, v], i) => beam(x, a + 0.26 * Math.sin(bars * TAU * v + i * 2), w));
      const crown = FANS.map((_, i) => 0.18 + 0.82 * ease(i * 0.15, i * 0.15 + 0.25, full) * (0.78 + 0.22 * kick));
      return [
        {d: beams.join(''), role: 'glint', tier: 1, o: 0.9 + 0.5 * kick},
        {d: 'M-640 0H640', role: 'ground', tier: 1},
        ...blocks.flatMap((d, i) => [{d, role: i % 2 ? 'mass' : 'dark', tint: 0.62 + 0.06 * i, tier: i < 2 ? 2 : 1}, {d, role: 'contour', fine: true, tier: i < 2 ? 2 : 1}, {d: near.filter(c => c[2] === i).map(c => pane(c, 5.5, 12)).join(''), role: 'pane', small: true, tier: 2, tube: ''}, ...[0, 1, 2].filter(k => small.has(i * 3 + k)).map(k => ({d: small.get(i * 3 + k), role: 'light', small: true, tint: 0.16 + 0.2 * k, tier: 2, o: 0.55 + 0.22 * k * kick}))]),
        {d: `M${SHAFT}Z`, role: 'body', tier: 1}, {d: `M${SHAFT}`, role: 'contour', tier: 1},
        ...floors.slice(1).map(([x, from, y], i) => ({d: box(-x, -y, 2 * x, y - from), role: 'coat', tint: 0.60 + 0.12 * i, tier: 2})),
        {d: floors.map(([x, from, y], i) => box(x - (i ? 44 : 54), -y, i ? 44 : 54, y - from)).join(''), role: 'dusk', tier: 2, o: 0.45},
        {d: cells.map(c => pane(c)).join(''), role: 'plane', flat: true, small: true, tier: 2, tube: ''}, ...[...lit].map(([part, d]) => ({d, role: 'light', small: true, tint: part / sound.score.parts.length, tier: 1, o: 0.12 + 0.88 * sound.level(part, t)})),
        {d: PIERS, tube: both(s => [30, 90].map(x => `M${s * x} -150V-592`).join('')), role: 'ledge', small: true, tier: 2, o: 0.9},
        {d: STEPS.slice(0, 3).map(([x, y], i) => { const inside = STEPS[i + 1][0]; return both(s => box(s > 0 ? inside : -x - 4, -y - 7, x - inside + 4, 10)); }).join(''), role: 'ledge', tier: 2},
        // The crown, from the highest fan at the back to the widest in front.
        {d: cut([[-8, -905], [-3, -960], [0, -TIP], [3, -960], [8, -905]]), role: 'ledge', small: true, tier: 1}, {d: circle(0, -TIP, 6), role: 'accent', small: true, tint: 0.02, tier: 1, o: 0.35 + 0.65 * Math.max(0, Math.sin(bars * TAU / 2))},
        ...FANS.map((f, i) => [{d: fan(f), role: 'body', tier: 1, tube: ''}, {d: fan(f), role: 'coat', tint: 0.08 + 0.08 * i, tier: 2, tube: ''}, {d: fan(f), role: 'thread', tier: 2}, {d: spokes[i], role: 'line', tier: 3}, {d: flames[i], role: 'light', small: true, tint: 0.14, tier: 1, o: crown[i]}, {d: fan(f), role: 'contour', fine: true, tier: 1}]).reverse().flat(),
        {d: box(-134, -606, 268, 12), role: 'ledge', small: true, tier: 1},
        // The way in: a door as tall as a house, with its own small arch. Someone is always just arriving.
        {d: 'M-58 0V-70C-58 -112 -24 -130 0 -134C24 -130 58 -112 58 -70V0Z', role: 'ledge', tier: 2}, {d: 'M-46 0V-66C-46 -100 -20 -116 0 -120C20 -116 46 -100 46 -66V0Z', role: 'plane', tier: 2}, {d: 'M-46 0V-66C-46 -100 -20 -116 0 -120C20 -116 46 -100 46 -66V0Z', role: 'light', tint: 0.16, tier: 1, o: 0.75 + 0.25 * kick},
        {d: 'M-23 0V-104M0 0V-120M23 0V-104M-46 -58H46' + each(5, i => { const a = Math.PI * (i + 1) / 6; return `M0 -58L${n(45 * Math.cos(a))} ${n(-58 - 58 * Math.sin(a))}`; }), role: 'seam', tier: 2},
        {d: [[-140, 0], [96, 1], [190, 2]].map(([x, i]) => { const u = x + 26 * Math.sin(bars * TAU / 16 + i * 2); return circle(u, -37, 4.4) + cut([[u - 6, -31], [u + 6, -31], [u + 8, -12], [u + 4, 0], [u - 4, 0], [u - 8, -12]]) + (i === 1 ? `M${n(u - 20)} -42Q${n(u)} -66 ${n(u + 20)} -42Z` + box(u + 5, -54, 1.8, 32) : ''); }).join(''), role: 'figure', tier: 1},
      ];
    },
  };
})();
