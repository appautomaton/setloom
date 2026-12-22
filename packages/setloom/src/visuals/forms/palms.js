/* SPDX-License-Identifier: AGPL-3.0-only */
// Each frond is cut once, leaflet by leaflet, and swings about the crown.
// Units: ground at y = 0, up is negative.
(function () {
  const {n, bar, cut, leaf, ribbon, through} = Loom.pen;
  // A frond along a falling spine. Leaflets hang from it and shorten toward both ends.
  function frond(angle, length, fall) {
    const spine = s => [length * s * Math.cos(angle), -length * s * Math.sin(angle) + fall * s * s];
    const slope = s => { const [x, y] = spine(s + 0.01), [a, b] = spine(s - 0.01), k = Math.hypot(x - a, y - b); return [(x - a) / k, (y - b) / k]; };
    const upper = [], lower = [], COUNT = 13, down = Math.cos(angle) >= 0 ? 1 : -1;
    for (let i = 0; i <= COUNT; i++) {
      const s = 0.06 + 0.94 * i / COUNT, [x, y] = spine(s), [tx, ty] = slope(s), nx = -ty * down, ny = tx * down;
      const long = length * 0.27 * Math.sin(Math.PI * Math.min(1, 0.16 + s * 0.86)) ** 0.8, short = long * 0.34;
      upper.push(`${n(x - nx * short + tx * short * 0.9)} ${n(y - ny * short + ty * short * 0.9)}`);
      lower.push(`${n(x + nx * length * 0.018)} ${n(y + ny * length * 0.018)}`, `${n(x + nx * long + tx * long * 0.62)} ${n(y + ny * long + ty * long * 0.62)}`);
    }
    const edge = (from, to, off) => Array.from({length: 5}, (_, i) => { const s = from + (to - from) * i / 4, [x, y] = spine(s), [tx, ty] = slope(s), k = off(s); return [x - ty * down * k, y + tx * down * k]; });
    const tip = spine(1.05), mid = spine(0.5), end = spine(1), bend = [2 * mid[0] - end[0] / 2, 2 * mid[1] - end[1] / 2];
    return {
      leaf: `M0 0L${upper.join('L')}L${n(tip[0])} ${n(tip[1])}L${lower.reverse().join('L')}Z`,
      // A bent tube follows the shape of the frond, not every leaflet.
      tube: through([[0, 0], ...edge(0.12, 0.84, s => -length * 0.035 * Math.sin(Math.PI * s)), tip, ...edge(0.86, 0.12, s => length * 0.17 * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.86)) ** 0.7)], true),
      spine: `M0 0Q${n(bend[0])} ${n(bend[1])} ${n(end[0])} ${n(end[1])}`,
    };
  }
  const fan = [[2.95, 235, 150], [2.55, 262, 120], [2.1, 250, 74], [1.62, 222, 40], [1.12, 246, 76], [0.66, 270, 118], [0.26, 240, 150], [3.35, 176, 120], [-0.2, 180, 116]]
    .map(([a, l, f]) => frond(a, l, f));
  const tree = (crown, foot, back) => {
    const [cx, cy] = crown, [fx] = foot, mx = fx + (cx - fx) * 0.18, my = cy * 0.52;
    const rings = Array.from({length: 11}, (_, i) => {
      const s = 0.08 + i * 0.08, q = 1 - s, x = q * q * fx + 2 * q * s * mx + s * s * cx, y = 2 * q * s * my + s * s * cy, w = 15 - 6 * s;
      return `M${n(x - w)} ${n(y + 3)}Q${n(x)} ${n(y - 5)} ${n(x + w)} ${n(y + 1)}`;
    }).join('');
    return {crown, back,
      shade: `M${fx - 25} 0Q${mx - 15} ${my} ${cx - 8} ${cy}L${cx - 1} ${cy}Q${mx - 5} ${my} ${fx - 6} 0Z`,
      trunk: `M${fx - 25} 0Q${mx - 15} ${my} ${cx - 8} ${cy}L${cx + 9} ${cy}Q${mx + 14} ${my} ${fx + 21} 0Z`,
      stem: `M${fx} 0Q${mx} ${my} ${cx} ${cy}`, rings};
  };
  const trees = [tree([196, -372], [262, 0], true), tree([-64, -496], [-150, 0], false)];
  const nut = [[-14, 12], [9, 17], [-2, 27]].map(([x, y]) => `M${x + 11} ${y}A11 11 0 1 1 ${x - 11} ${y}A11 11 0 1 1 ${x + 11} ${y}Z`).join('');

  function grove({flow = 0, kick = 0}) {
    const out = [], wind = Math.sin(flow * Math.PI * 2);
    for (const {crown: [x, y], trunk, shade, stem, rings, back} of trees) {
      const k = back ? 0.74 : 1, far = back ? 1.3 : 0;
      out.push({d: trunk, role: 'mass', tint: back ? 0.76 : 0.92, tier: 2}, ...(back ? [] : [{d: shade, role: 'shade', flat: true, tier: 2, o: 0.9}]), {d: stem, role: 'limb1', tier: 1}, {d: rings, tube: '', role: 'seam', tier: 2});
      fan.forEach((f, i) => {
        const a = 0.035 * wind + 0.030 * Math.sin(flow * Math.PI * 4 + i * 1.7 + far) + 0.022 * kick * (i % 2 ? 1 : -1);
        const m = [k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), x, y];
        out.push({d: f.leaf, tube: f.tube, role: i > 6 || back && i % 3 === 2 ? 'dark' : 'body', tint: (back ? 0.5 : 0.05) + i * 0.05, tier: 2, m}, {d: f.spine, role: 'contour', fine: back, tier: 1, m}, {d: f.spine, role: 'line', tier: 3, m});
      });
      out.push({d: nut, role: 'accent', matte: true, tint: 0.15, tier: 2, m: [k, 0, 0, k, x, y]});
    }
    return out;
  }
  // The bar of sand they grow on, with its grass.
  const sand = t => ({d: 'M-352 5C-280 -8 -214 -26 -120 -25C-40 -24 30 -12 116 -18C190 -24 250 -27 316 -16C366 -8 392 0 420 5Z' + [-196, -184, -172, -160, -116, -104, 214, 226, 238, 292, 304].map((x, i) => leaf(x, -16, (i * 0.37 % 1 - 0.5) * 1.1 + 0.05 * Math.sin(t + i), 34 + i * 13 % 26, 3.4, 0.3 * (i * 0.37 % 1 - 0.5))).join(''), role: 'dark', tier: 2, tube: ''});
  // A sail on the horizon, and gulls. They are there to say how far away the horizon is.
  const sail = flow => { const x = 372 - 26 * Math.sin(flow * 0.7), w = 1.2 * Math.sin(flow * Math.PI * 2); return {d: `M${n(x - 19)} -6H${n(x + 17)}L${n(x + 11)} 1H${n(x - 14)}Z` + cut([[x + w, -46], [x + 1, -8], [x + 17 + w, -9]]) + cut([[x - 1 + w, -40], [x - 1, -8], [x - 13 + w, -9]]), role: 'dark', tier: 2, tube: ''}; };
  const gull = (x, y, k, beat) => { const up = 7 * Math.sin(beat); return ribbon([[x - 17 * k, y - up * k * 0.6], [x - 8 * k, y - (4 + up) * k], [x, y], [x + 8 * k, y - (4 + up) * k], [x + 17 * k, y - up * k * 0.6]], [0.6, 2.4 * k, 3 * k, 2.4 * k, 0.6]); };

  Loom.forms.palms = {
    about: 'Two coconut palms by the water. The wind follows the bars and the fronds spread on the kick.',
    box: [1000, 690], fill: [0.95, 0.97], at: 0.47, ground: 0,
    shots: [{}, {size: [1.06, 1.12], x: 0.80, sun: {at: 0.32, size: 0.95}}, {size: 0.55, x: 0.24, sun: {at: 0.60, size: 1.2}}],
    draw(motion) {
      const {flow = 0, t = 0} = motion, out = [{d: 'M-520 0H520', role: 'ground', tier: 1}, sail(flow)];
      out.push({d: [[316, -404, 1], [362, -436, 0.8], [392, -390, 0.62], [-330, -300, 0.7]].map(([x, y, k], i) => gull(x + 24 * Math.sin(flow * 0.9 + i), y + 6 * Math.sin(flow * 1.7 + i), k, t * 5 + i * 2)).join(''), role: 'dark', tier: 2, tube: ''}, ...grove(motion), sand(t));
      for (let j = 0; j < 4; j++) {
        const w = 330 - j * 62, s = 14 * Math.sin(flow * Math.PI * 4 + j);
        out.push({d: `M${n(-w + s)} ${24 + j * 21}Q${n(-w / 2 + s)} ${14 + j * 21} ${n(s)} ${24 + j * 21}T${n(w + s)} ${24 + j * 21}`, role: 'air', tier: 2, o: 0.85 - j * 0.15});
      }
      return out;
    },
    // The grove far down the beach.
    far(motion) {
      const as = {body: 'far', dark: 'far', mass: 'far', contour: 'farline', limb1: 'farline'}, paths = grove(motion).filter(p => as[p.role]);
      return [[0.42, 330, 1], [0.34, 640, -1], [0.36, -560, 1]].flatMap(([k, x, side]) => paths.map(p => {
        const [a, b, c, d, e, f] = p.m || [1, 0, 0, 1, 0, 0];
        return {d: p.d, role: as[p.role], tier: 1, m: [side * k * a, k * b, side * k * c, k * d, x + side * k * e, k * f]};
      }));
    },
  };
})();
