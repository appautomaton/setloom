/* SPDX-License-Identifier: AGPL-3.0-only */
// Cranes on the wing, seen from below with both wings spread. They fly to the left. Units: horizon at y = 0, up is negative.
(function () {
  const {n, circle, leaf, bar, ease} = Loom.pen, TAU = Math.PI * 2;
  // One bird, 760 long from beak to toes, with its shoulder at 0, 0.
  const slim = d => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${x} ${n(y * 0.72)}`);
  const BODY = slim('M-316 -8C-310 -24 -288 -30 -266 -24C-214 -10 -160 -14 -112 -30C-62 -50 12 -54 74 -36C116 -24 156 -8 186 8C150 20 116 28 74 32C10 44 -52 38 -100 18C-146 0 -196 2 -254 6C-280 10 -304 6 -316 -8Z');
  const THROAT = slim('M-300 2C-262 10 -240 4 -206 2C-170 0 -140 2 -108 14C-120 2 -140 -8 -168 -10C-210 -12 -244 -8 -272 -10C-290 -10 -302 -6 -300 2Z');
  // One wing. The arm runs from the shoulder to the wrist, and the hand from there to the tip. Each feather hangs from this line.
  const line = k => { const q = k / 0.46, h = (k - 0.46) / 0.54; return k < 0.46 ? [-62 + 26 * q - 66 * q * q, -8 - 168 * q] : [-102 - 28 * h + 128 * h * h, -176 - 208 * h]; };
  const fan = (from, to, count, make) => Array.from({length: count}, (_, i) => { const k = from + (to - from) * i / (count - 1), [x, y] = line(k); return leaf(x, y, ...make((k - from) / (to - from), k)); }).join('');
  const HAND = fan(0.50, 1, 10, q => [1.34 - 1.02 * q, 176 + 40 * Math.sin(q * 2.6), 25, 0.10 - 0.02 * q]), ARM = fan(0.03, 0.54, 12, q => [1.60 - 0.22 * q, 168 + 10 * q, 29, 0.06]);
  const COVERTS = fan(0.04, 0.92, 16, q => [1.58 - 0.72 * q, 112 - 10 * q, 26, 0.05]), LESSER = fan(0.02, 0.97, 18, q => [1.56 - 0.72 * q, 58 - 12 * q, 21, 0.05]);
  const EDGE = `M${Array.from({length: 13}, (_, i) => line(i / 12).map(n).join(' ')).join('L')}`, WHOLE = `${EDGE}L${n(line(1)[0] + 62)} ${n(line(1)[1] - 172)}Q${n(line(0.85)[0] + 150)} ${n(line(0.85)[1] - 90)} ${n(line(0.6)[0] + 172)} ${n(line(0.6)[1] - 40)}Q${n(line(0.3)[0] + 190)} ${n(line(0.3)[1])} ${n(line(0.03)[0] + 168)} ${n(line(0.03)[1] + 6)}Z`;
  const PLUME = [0, 1, 2, 3].map(i => leaf(120 + i * 7, -9 + i * 6, 1.44 + 0.14 * i, 112 - 8 * Math.abs(i - 1.5), 11, 0.04 * (i - 1.5))).join('');

  // The flock in the order of a skein: place, size, and how far behind the leader it beats.
  const SKEIN = [[-30, -366, 0.80, 0], [380, -500, 0.42, 0.12], [360, -190, 0.36, 0.22], [-440, -570, 0.30, 0.30], [-430, -150, 0.26, 0.40], [150, -640, 0.20, 0.5], [-250, -640, 0.17, 0.6]];
  Loom.forms.crane = {
    kin: 'flamingo', about: 'Cranes crossing the sky, one near and the rest of the skein far off. A wingbeat takes a bar, the others join in as the song fills up, and the parts of the song colour their wings.',
    box: [1160, 700], fill: [0.96, 0.96], at: 0.5, ground: 0, floats: true, middle: 360,
    shots: [{}, {size: [1.6, 1.75], x: [0.66, 0.56], sun: {at: 0.24, size: 0.8, high: 0.12}}, {size: 0.62, x: [0.44, 0.34], sun: {at: 0.62, size: 1.3}}],
    draw({sound, t, bars = 0, kick = 0, full = 0.6}) {
      const parts = sound.notes.map((notes, part) => part).filter(part => sound.notes[part].length), out = [];
      SKEIN.slice().reverse().forEach(([x, y, k, late], back) => {
        const i = SKEIN.length - 1 - back, seen = i < 3 ? 1 : ease(0.12 * (i - 2), 0.12 * (i - 2) + 0.2, full), main = i === 0;
        if (seen < 0.02) return;
        // The stroke down is quick and the way up slow. The body rises while the wings press down.
        const beat = (bars - late) % 1, s = (beat < 0.42 ? beat / 0.42 * 0.5 : 0.5 + (beat - 0.42) / 0.58 * 0.5) * TAU, bob = -13 * Math.sin(s) * k, tip = 0.13 * Math.sin(i * 2.4 + 0.6) + 0.03 * Math.sin(bars * TAU / 8 + i), c = k * Math.cos(tip), z = k * Math.sin(tip), base = [c, z, -z, c, x + 14 * Math.sin(bars * TAU / 8 + i), y + bob];
        // Seen from below, a stroke makes both wings shorter and sweeps them back. The far wing is always a little shorter than the near one.
        const wing = (dx, dy, side, long, late_) => { const lift = 0.5 + 0.5 * Math.cos(s + late_), v = side * long * (0.70 + 0.30 * lift), skew = side * (0.10 + 0.34 * (1 - lift)); return [c, z, -c * -skew * 1 - z * v, -z * -skew + c * v, base[4] + c * dx - z * dy, base[5] + z * dx + c * dy]; }, near = wing(6, 4, -1, 1.0, 0.25), other = wing(-4, -6, 1, 0.94, 0);
        const part = parts[i * 3 % Math.max(1, parts.length)] ?? 0, tint = part / sound.score.parts.length, level = parts.length ? sound.level(part, t) : 0, skin = main ? {role: 'body'} : {role: 'mass', tint: 0.52 + 0.07 * i};
        const paint = (m, far) => [
          {d: HAND, role: 'dark', tier: 2, m, tube: ''}, {d: ARM, role: main && !far ? 'ledge' : 'mass', tint: 0.60, tier: 2, m, tube: ''}, ...(main ? [{d: HAND + ARM, role: 'seam', tier: 3, m, tube: ''}] : []),
          {d: COVERTS, role: far ? 'dark' : 'mass', tint: 0.86, tier: 2, m, tube: ''}, {d: COVERTS, role: 'accent', matte: true, flat: true, tint, tier: 2, m, tube: '', o: (far ? 0.35 : 0.85) * level}, ...(main ? [{d: COVERTS, role: 'seam', tier: 3, m, tube: ''}] : []),
          {d: LESSER, role: far ? 'mass' : 'ledge', tint: 0.80, tier: 2, m, tube: ''}, {d: '', tube: WHOLE, role: far ? 'plane' : 'mass', tint, tier: 1, m}, {d: main ? HAND + ARM : WHOLE, role: 'contour', fine: true, tier: 1, m, tube: ''}, ...(main && !far ? [{d: LESSER, role: 'contour', fine: true, tier: 1, m}] : []),
        ];
        const legs = 'M150 14C214 26 280 22 352 30M146 20C210 38 276 38 340 48';
        const bird = [
          ...paint(other, true),
          {d: legs, role: main ? 'limb' : 'thread', tier: main ? 1 : 2, m: base}, {d: 'M352 30L386 22M352 30L388 34M340 48L372 46M340 48L374 58', role: 'thread', tier: 2, m: base},
          {d: PLUME, role: 'dark', tier: 2, m: base}, {d: PLUME, role: 'contour', fine: true, tier: 1, m: base},
          {d: BODY, ...skin, tier: 1, m: base}, {d: 'M-100 18C-52 38 10 44 74 32C116 28 150 20 186 8C140 10 80 12 30 12C-20 12 -64 10 -112 -2C-108 6 -104 14 -100 18Z', role: main ? 'dusk' : 'shade', flat: true, tier: 2, m: base, o: 0.6},
          {d: THROAT, role: 'dark', flat: true, tier: 2, m: base}, {d: 'M-310 -14L-392 -2C-394 0 -392 4 -388 4L-308 4Z', role: 'dark', tier: 1, m: base}, {d: 'M-312 -16C-304 -28 -284 -31 -266 -26C-276 -18 -294 -14 -312 -16Z', role: 'accent', tint: 0.02, tier: 1, m: base},
          {d: BODY, role: 'contour', fine: !main, tier: 1, m: base}, {d: circle(-294, -10, 3.6), role: 'figure', tier: 1, m: base},
          ...paint(near, false),
        ];
        out.push(...(main ? bird : bird.map(p => ({...p, small: true, o: (p.o ?? 1) * seen}))));
      });
      return out;
    },
  };
})();
