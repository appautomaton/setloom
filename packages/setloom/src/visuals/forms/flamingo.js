/* SPDX-License-Identifier: AGPL-3.0-only */
// An original drawing. The bird faces left. Units: waterline at y = 0, up is negative.
(function () {
  const {n, circle, bar, leaf, ribbon, ease} = Loom.pen;
  // Neck, body and tail are one outline. The beak meets it at the cheek.
  const HULL = 'M-166 -540C-164 -584 -134 -612 -96 -610C-56 -608 -30 -576 -34 -530C-39 -468 -101 -444 -105 -390C-107 -350 -76 -328 -40 -340C10 -388 70 -386 112 -374C178 -354 228 -312 270 -254C214 -264 190 -250 160 -232C110 -204 26 -200 -20 -232C-100 -246 -158 -304 -147 -392C-139 -452 -77 -474 -73 -526C-72 -548 -85 -561 -103 -559C-118 -557 -127 -547 -132 -530Z';
  const WING = 'M22 -350C86 -368 162 -340 226 -284C178 -284 152 -260 104 -250C54 -242 14 -270 8 -306C6 -326 10 -342 22 -350Z';
  // The wing is three rows of feathers, each lying over the longer row beneath it.
  const row = (count, make) => Array.from({length: count}, (_, i) => leaf(...make(i / (count - 1), i))).join('');
  // Feathers grow from the front edge of the wing, which is round like a shoulder.
  const root = (k, x) => [x + (1 - k) ** 2 * 46 + 2 * k * (1 - k) * -14 + k * k * 24, (1 - k) ** 2 * -260 + 2 * k * (1 - k) * -306 + k * k * -346];
  const LONG = row(7, k => [...root(k, 58), 1.80 - 0.02 * k, 168 - 22 * k, 15, 0.10]), MIDDLE = row(7, k => [...root(k, 28), 1.78 + 0.02 * k, 118 - 12 * k, 14, 0.10]), SHORT = row(7, k => [...root(k, 0), 1.74 + 0.10 * k, 72 - 6 * k, 13, 0.10]);
  const parts = [
    // Flight feathers, three deep, coming out from under the wing.
    {d: 'M218 -280C252 -264 280 -240 302 -212C284 -221 270 -225 257 -225C264 -217 269 -210 272 -203C252 -214 238 -219 223 -221C227 -214 229 -208 230 -202C204 -213 182 -224 160 -240C172 -257 192 -271 218 -280Z', role: 'dark', tier: 2},
    {d: HULL, role: 'body', tier: 1}, {d: HULL, role: 'contour', tier: 1},
    // Shade under the breast, and light down the side of the neck that faces the sun.
    {d: 'M-146 -404C-134 -314 -84 -250 -20 -232C26 -200 110 -204 160 -232C190 -250 214 -264 270 -254C206 -240 150 -224 92 -228C30 -232 -18 -254 -58 -290C-98 -326 -126 -362 -146 -404Z', role: 'dusk', tier: 2, o: 0.5},
    {d: 'M-40 -540C-42 -480 -106 -452 -113 -392C-117 -348 -82 -318 -40 -332C-76 -330 -104 -352 -104 -390C-100 -442 -38 -472 -35 -530Z', role: 'glint', tier: 3, o: 2.4},
    {d: LONG, role: 'mass', tint: 0.90, tier: 2, tube: ''}, {d: LONG, role: 'seam', tier: 3, tube: ''},
    {d: MIDDLE, role: 'ledge', tier: 2, tube: ''}, {d: MIDDLE, role: 'seam', tier: 3, tube: ''},
    {d: SHORT, role: 'mass', tint: 0.98, tier: 2, tube: ''}, {d: SHORT, role: 'seam', tier: 3, tube: ''},
    {d: '', tube: WING, role: 'plane', tier: 2}, {d: WING, role: 'contour', fine: true, tier: 1},
    {d: '', tube: 'M50 -326C100 -326 142 -308 180 -284M42 -302C86 -300 120 -288 148 -268M44 -278C74 -274 96 -266 114 -254', role: 'seam', tier: 2},
    {d: 'M-8 -248C24 -230 72 -226 118 -242M-60 -548C-66 -500 -122 -462 -126 -394C-128 -350 -104 -306 -58 -288', role: 'line', tier: 3},
    {d: 'M-132 -530L-166 -540C-188 -528 -205 -504 -203 -474C-190 -484 -176 -490 -164 -494C-146 -500 -134 -512 -132 -530Z', role: 'accent', matte: true, tint: 0.8, tier: 2},
    {d: 'M-203 -474C-205 -494 -198 -510 -188 -522L-170 -492C-184 -488 -194 -482 -203 -474Z', role: 'dark', flat: true, tier: 2},
    {d: 'M-166 -540C-188 -528 -205 -504 -203 -474C-190 -484 -176 -490 -164 -494C-146 -500 -134 -512 -132 -530', role: 'contour', fine: true, tier: 1},
  ];

  // The rest of the flock, a long way off, and the reeds she is standing behind.
  const flock = [[-392, 0.17, 1], [-330, 0.13, -1], [-352, 0.10, 1], [356, 0.12, 1], [398, 0.15, -1]].map(([x, k, side]) => ({d: HULL + 'M214 -274L302 -212L160 -236Z' + bar(94, -240, 90, 0, 6) + bar(112, -238, 160, -130, 6) + bar(160, -130, 100, -112, 5), role: 'far', tier: 1, m: [side * k, 0, 0, k, x - 60 * side * k, -6]}));
  const reeds = t => [[318, 150, 0.10], [330, 196, -0.03], [342, 118, 0.26], [352, 172, 0.12], [366, 134, 0.34], [-262, 104, -0.22], [-250, 142, -0.06], [-240, 92, 0.12]].map(([x, long, a], i) => leaf(x, 26, a + 0.03 * Math.sin(t * 1.1 + i), long, 6, 0.22 * a + 0.05 * Math.sin(t * 1.1 + i + 1))).join('') + [[330, 182, -0.03], [352, 158, 0.12], [-250, 128, -0.06]].map(([x, long, a], i) => { const q = a + 0.05 * Math.sin(t * 1.1 + i * 3), u = x + long * Math.sin(q), v = 26 - long * Math.cos(q); return bar(u, v, u + 26 * Math.sin(q), v - 26 * Math.cos(q), 5); }).join('');

  Loom.forms.flamingo = {
    about: 'A flamingo standing in shallow water. Its neck sways with the bars and nods on the kick, and the flock is far behind it.',
    box: [760, 612], fill: [0.9, 0.93], at: 0.49, ground: -8, floats: true,
    shots: [{}, {size: [1.12, 1.2], x: 0.76, sun: {at: 0.34, size: 0.9}}, {size: 0.5, x: 0.26, sun: {at: 0.60, size: 1.25}}],
    draw({flow = 0, kick = 0, lean = 0, t = 0}) {
      const sway = 0.012 * Math.sin(flow * Math.PI * 4), nod = 0.035 * Math.sin(flow * Math.PI * 4 + 0.8) - 0.03 * kick - 0.02 * lean;
      // The whole bird leans from the foot; the neck adds its own bend, more toward the head.
      const bend = (x, y) => {
        const a = nod * ease(-250, -440, y), u = -20 + (x + 20) * Math.cos(a) - (y + 290) * Math.sin(a), v = -290 + (x + 20) * Math.sin(a) + (y + 290) * Math.cos(a);
        return [92 + (u - 92) * Math.cos(sway) - v * Math.sin(sway), (u - 92) * Math.sin(sway) + v * Math.cos(sway)];
      };
      const bent = d => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => bend(+x, +y).map(n).join(' '));
      const out = [...flock];
      for (let j = 0; j < 4; j++) {
        const q = (flow * 4 + j / 4) % 1, w = 40 + 330 * q;
        out.push({d: `M${(84 - w).toFixed(0)} ${(6 + 58 * q).toFixed(1)}Q84 ${(14 + 78 * q).toFixed(1)} ${(84 + w).toFixed(0)} ${(6 + 58 * q).toFixed(1)}`, role: 'air', tier: 2, o: Math.sin(Math.PI * q) * 0.9});
      }
      // The legs begin inside the body; a pencil and a glass tube start them at its edge.
      const hide = bent(HULL);
      out.push({d: bent('M108 -238L170 -128L104 -112L84 -96'), tube: bent('M124 -205L170 -128L104 -112L84 -96'), role: 'limb', hide, tier: 1}, {d: bent('M94 -240L85 -112L92 -2L56 4'), tube: bent('M92 -202L85 -112L92 -2L56 4'), role: 'limb', hide, tier: 1});
      out.push(...parts.map(p => ({...p, d: bent(p.d)})));
      const eye = circle(...bend(-112, -580), 5.6);
      out.push({d: eye, role: 'dark', flat: true, tier: 2}, {d: eye, role: 'figure', tier: 1}, {d: reeds(t), role: 'dark', tier: 2, tube: ''});
      return out;
    },
  };
})();
