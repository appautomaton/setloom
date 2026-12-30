/* SPDX-License-Identifier: AGPL-3.0-only */
// The small machines. They are written like the large ones in modules.js. A wall asks for them as 'name/body/part/accent', so the same machine
// can hang there twice, in other colours and listening to another part: m.body, m.part and m.accent say which.
Object.assign(Modules, (() => {
  const {rect, circle, round} = Mesh, {BEAT, BAR, FROM, LOOP, clamp, mix, ease, level, all, last, lastOf, bar, step, pattern, hit, count, glide, pressName} = Music, {sin, cos, PI, hypot, atan2, sqrt, exp, abs, floor, min, max} = Math;
  const {range, deg, dark, front, dome, ball, torus, body, well, screw, screws, ticks, knob, rim, rosette, shining, led, holes, honeycomb, keys} = Parts, SWEEP = 135, sweep = (part, w = .2) => t => mix(-SWEEP, SWEEP, level(part, t, w)), NAME = {closed: 'HAT', open: 'OPEN', shaker: 'SHAKE'}, name = p => NAME[p] ?? p.toUpperCase(), small = {size: .105, align: 'center'};
  // A clock that moves in ticks: n ticks to a beat, each over in the first part of its time.
  const tick = (t, n) => { const u = t / BEAT * n + 1e-6, i = floor(u); return i + ease((u - i) * 2.4); };
  const gear = (n, r, h) => round(range(n, k => { const a = k / n * 2 * PI, w = 2 * PI / n; return [[r - h, a - w * .33], [r + h, a - w * .15], [r + h, a + w * .15], [r - h, a + w * .33]].map(([q, b]) => [q * cos(b), q * sin(b)]); }).flat(), .024, {n: 3});

  return {
    four: {
      title: 'Four knobs', about: 'Four small knobs in four colours.',
      reads: 'The loudness of `kick`, `bass`, `closed` and `pad`.',
      w: 3, h: 3, body: 'black', out: .1, make(m) {
      body(m, .95); [['kick', 'vermilion'], ['bass', 'cobalt'], ['closed', 'maize'], ['pad', 'white']].forEach(([part, mat], i) => { const x = i % 2 ? .66 : -.66, y = i < 2 ? .72 : -.58; knob(m, {x, y, r: .36, h: .34, z: .95, mat, foot: 'steel', f: sweep(part)}); m.text(name(part), x, y - .66, small); });
    }},

    gears: {
      title: 'Gears', about: 'Two toothed wheels that hold each other, in a dark box.',
      reads: 'One tooth to a sixteenth.',
      w: 3, h: 3, body: 'leaf', accent: 'vermilion', make(m) {
      body(m, 1.1, {holes: [rect(2.44, 2.44, .3)]}); well(m, rect(2.6, 2.6, .3), .5, 'black');
      const A = [-.2, -.24], R = .76, r = .38, f = 40 / deg, B = [A[0] + (R + r) * cos(f), A[1] + (R + r) * sin(f)], turn = t => tick(t, 4) * 15;
      m.move([...A, .74], t => ({rz: turn(t)}), g => { g.solid({shape: gear(24, R, .058), cut: true, holes: range(5, k => circle(.115, 28, .47 * cos(k * 1.2566), .47 * sin(k * 1.2566))), z: [-.1, .1], bevel: .014, n: 2, mat: 'white'}); g.lathe({path: [[.16, .08], [.16, .2], [0, .2]], r: .03, seg: 40, mat: 'black'}); });
      m.move([...B, .74], t => ({rz: -2 * (turn(t) - 40) + 220 + 15}), g => { g.solid({shape: gear(12, r, .058), cut: true, z: [-.1, .12], bevel: .014, n: 2, mat: m.accent}); g.lathe({path: [[.1, .1], [.1, .2], [0, .2]], r: .025, seg: 32, mat: 'black'}); });
    }},

    ball: {
      title: 'Ball', about: 'A striped ball in a chrome ring.',
      reads: 'Every note of its part rolls it on.',
      w: 3, h: 3, body: 'mint', part: 'bass', accent: 'ballB', out: -.05, make(m) {
      body(m, .8, {holes: [circle(1.16, 72)], lip: .06}); m.s.lathe({path: [[1.13, .84], [1.1, .6]], r: .01, seg: 84, mat: 'black'}); rim(m, 1.2, .075, .8); well(m, circle(1.2, 48), .1);
      m.move([0, 0, .5], t => { const n = count(m.part, t, .2); return {rx: n * 24, rz: 32 + 14 * sin(n * .7)}; }, g => g.lathe({side: ball(1.05), seg: 72, mat: m.accent}));
    }},

    roller: {
      title: 'Drum', about: 'A ribbed metal drum between two coloured rims.',
      reads: 'Every note of its part rolls it on.',
      w: 3, h: 4, body: 'black', part: 'bass', accent: 'maize', make(m) {
      body(m, .9, {holes: [rect(2.5, 3.0, .16, 0, .14)]}); well(m, rect(2.6, 3.1, .1, 0, .14), 0);
      m.move([0, .14, .36], t => ({rx: count(m.part, t, .18) * 30}), g => {
        g.lathe({path: [[1.24, -1.0], [1.24, 1.0]], r: .01, seg: 220, ripple: a => 1 + .012 * cos(a * 44), turn: [0, 90, 0], mat: 'steel'});
        for (const s of [-1, 1]) g.lathe({path: [[1.0, -.24], [1.32, -.24], [1.32, -.02], [1.30, 0], [1.32, .02], [1.32, .24], [1.0, .24]], r: .04, seg: 96, at: [s * .93, 0, 0], turn: [0, 90, 0], mat: m.accent});
      });
      m.text('ROLL', -1.2, -1.76, {...small, align: 'left'}); m.text(name(m.part), 1.2, -1.76, {...small, align: 'right'});
    }},

    slide: {
      title: 'Slide knob', about: 'A thick knob in a long hollow.',
      reads: 'It changes sides with every note of its part.',
      w: 5, h: 2, body: 'white', part: 'clap', accent: 'white', make(m) {
      const pill = rect(4.0, 1.12, .56, 0, .12, 14), side = t => { const n = count(m.part, t, .2), i = floor(n), u = n - i; return mix(i % 2 ? 1 : -1, i % 2 ? -1 : 1, u); };
      body(m, 1.05, {holes: [pill], lip: .05}); well(m, rect(4.1, 1.22, .6, 0, .12, 14), .62, m.accent === 'white' && !dark(m.body) ? 'stone' : 'graphite');
      m.move([0, .12, .64], t => ({x: 1.44 * side(t), rz: -80 * side(t)}), g => { g.lathe({path: [[.5, 0], [.46, .62], [0, .62]], r: .07, seg: 192, ripple: (a, q, z) => q > .3 && z > .08 && z < .54 ? 1 + .014 * cos(a * 26) : 1, mat: m.accent}); g.box({w: .05, h: .26, y: .24, r: .015, z: [.58, .635], bevel: .008, mat: dark(m.accent) ? 'white' : 'pit'}); });
      m.text('OFF', -1.95, -.78, {...small, align: 'left'}); m.text('ON', 1.95, -.78, {...small, align: 'right'});
    }},

    coil: {
      title: 'Glow coil', about: 'A wire in a glass tube, held by two metal caps.',
      reads: 'It burns as loud as its part plays.',
      w: 6, h: 3, body: 'vermilion', part: 'pad', out: .15, make(m) {
      const pill = rect(4.9, 1.5, .75, 0, .2, 16); body(m, 1.1, {holes: [pill], lip: .05}); m.s.solid({shape: rect(5.02, 1.62, .81, 0, .2, 24), holes: [rect(4.7, 1.3, .65, 0, .2, 24)], z: [.9, 1.17], bevel: .078, n: 7, mat: 'chrome'}); well(m, pill, .5, 'glass');
      for (const s of [-1, 1]) { m.s.lathe({path: [[.5, -.2], [.5, .2], [0, .2]], r: .05, seg: 64, at: [s * 1.98, .2, .62], turn: [0, 90, 0], mat: 'steel'}); m.s.lathe({path: [[.53, -.05], [.53, .05], [.4, .05]], r: .02, seg: 64, at: [s * 1.76, .2, .62], turn: [0, 90, 0], mat: 'turned'}); }
      m.glow(t => ({glow: 1, data: [mix(.12, 1, clamp(level(m.part, t, .12) * 1.15))]}), g => g.flat({shape: rect(3.72, 1, .02), mat: 'coil'}), [0, .2, .9]);
      m.text('HEAT', -2.55, -1.12, {...small, align: 'left'}); m.text(name(m.part), 2.55, -1.12, {...small, align: 'right'});
    }},

    field: {
      title: 'Plotter', about: 'A knob on two crossed rails over a grid, and a slider for each direction.',
      reads: 'The pitch of its part from left to right, the velocity upwards.',
      w: 4, h: 4, body: 'cobalt', part: 'felt', accent: 'vermilion', out: .05, make(m) {
      const X = -.2, Y = .2, S = 1.36, px = t => X + S * mix(-.92, .92, glide(m.part, t, n => clamp((n[2] - 48) / 31), .12)), py = t => Y + S * mix(-.86, .86, glide(m.part, t, n => clamp((n[3] - 40) / 80), .12));
      body(m, 1.1, {holes: [rect(2 * S + .24, 2 * S + .24, .12, X, Y), rect(.1, 2.5, .05, 1.62, Y), rect(2.5, .1, .05, X, -1.62)]}); m.s.flat({shape: rect(3.1, 3.1, .1, X, Y), z: .84, mat: 'black'}); well(m, rect(3.7, 3.7, .1), .7);
      const line = {width: .02, color: '#d9b978'}; for (let i = -3; i <= 3; i++) { m.line(X + i * .42, Y - 1.36, X + i * .42, Y + 1.36, line); m.line(X - 1.36, Y + i * .42, X + 1.36, Y + i * .42, line); }
      m.move([0, Y, .9], t => ({x: px(t)}), g => g.lathe({path: [[.034, -1.45], [.034, 1.45]], r: .01, seg: 20, at: [0, 0, .035], turn: [-90, 0, 0], mat: 'steel'})); m.move([X, 0, .97], t => ({y: py(t)}), g => g.lathe({path: [[.034, -1.45], [.034, 1.45]], r: .01, seg: 20, at: [0, 0, .035], turn: [0, 90, 0], mat: 'steel'}));
      m.move([0, 0, .98], t => ({x: px(t), y: py(t)}), g => { g.lathe({path: [[.24, 0], [.22, .28], [0, .28]], r: .05, seg: 48, mat: m.accent}); g.lathe({path: [[.09, .26], [.09, .29], [0, .29]], r: .01, seg: 24, mat: 'white'}); });
      m.move([1.62, 0, 1.1], t => ({y: py(t)}), g => g.box({w: .3, h: .2, r: .05, z: [0, .2], bevel: .04, mat: 'white'})); m.move([0, -1.62, 1.1], t => ({x: px(t)}), g => g.box({w: .2, h: .3, r: .05, z: [0, .2], bevel: .04, mat: 'white'}));
    }},

    keypad: {
      title: 'Keypad', about: 'Nine soft square keys.',
      reads: 'One key each for `kick`, `clap`, `closed`, `open`, `rim`, `click`, `shaker`, `felt` and `tile`. It dips when a note begins.',
      w: 3, h: 3, body: 'white', accent: 'vermilion', out: .05, make(m) {
      const parts = ['kick', 'clap', 'closed', 'open', 'rim', 'click', 'shaker', 'felt', 'tile']; body(m, .85, {holes: [rect(2.46, 2.46, .26)]}); well(m, rect(2.6, 2.6, .3), .5, 'black');
      parts.forEach((part, i) => { const x = (i % 3 - 1) * .79, y = (1 - floor(i / 3)) * .79; m.move([x, y, .5], t => ({z: -.15 * hit(part, t, 11)}), g => g.box({w: .72, h: .72, r: .15, z: [0, .5], bevel: .07, crown: .12, n: 5, mat: i === 2 ? m.accent : i === 8 ? 'black' : 'bone'}), [x, y]); m.text(String(i + 1), x - .2, y + .12, {size: .13, align: 'center', color: Look.ink(i === 2 ? m.accent : i === 8 ? 'black' : 'bone')}); });
    }},

    pads: {
      title: 'Pads', about: 'Sixteen soft pads in four colours.',
      reads: 'Each pad stands for some of the pitches of its part and flares when one of them is played.',
      w: 4, h: 4, body: 'white', part: 'felt', make(m) {
      body(m, .8); range(16, i => { const x = (i % 4 - 1.5) * .92, y = (floor(i / 4) - 1.5) * .92, shape = {at: [x, y, 0], w: .82, h: .82, r: .12, z: [.76, 1.02], bevel: .07, crown: .13, n: 5}, c = (i + floor(i / 4)) % 4; m.s.box({...shape, mat: ['vermilion', 'white', 'maize', 'silicone'][c]});
        m.glow(t => { const n = lastOf(m.part, 16, (i * 5 + 3) % 16, t); return {glow: n ? exp(-(t - n[0]) * 2.6) : 0}; }, g => g.box({...shape, mat: ['amber', 'padD', 'padA', 'padD'][c]})); });
    }},

    grille: {
      title: 'Grille', about: 'A loudspeaker behind small holes, with a screw in every corner.',
      reads: null,
      w: 3, h: 3, body: 'white', make(m) { body(m, .9); holes(m, honeycomb(1.12, .19), .062); screws(m, .9, .24, .05); }},
    mesh: {
      title: 'Small grille', about: 'A field of small holes.',
      reads: null,
      w: 2, h: 2, body: 'leaf', make(m) { body(m, .75); holes(m, honeycomb(.72, .155), .05); }},

    blinds: {
      title: 'Blinds', about: 'Fifteen upright blades in a frame.',
      reads: 'They open as far as its part is loud.',
      w: 4, h: 2, body: 'putty', part: 'open', accent: 'vermilion', make(m) {
      body(m, 1, {holes: [rect(3.5, 1.42, .16)]}); well(m, rect(3.6, 1.5, .1), .3); range(15, i => m.move([(i - 7) * .225, 0, .76], t => ({ry: mix(12, 78, clamp(level(m.part, t - i * .008, .1) * 1.1))}), g => g.box({w: .205, h: 1.36, r: .02, z: [-.02, .02], bevel: .014, n: 2, mat: m.accent})));
    }},

    gain: {
      title: 'Large knob', about: 'One large fluted knob on a scale from 0 to 10.',
      reads: 'The loudness of everything together, or of its part.',
      w: 3, h: 3, body: 'leaf', accent: 'white', part: 'all', out: .1, make(m) {
      body(m, .85); knob(m, {y: .1, r: .74, h: .56, z: .85, mat: m.accent, grip: 30, f: m.part === 'all' ? t => mix(-SWEEP, SWEEP, all(t, .4)) : sweep(m.part, .3)}); ticks(m, 0, .1, .95, 1.07, 21, {width: .018, long: 5}); m.text('0', -.98, -.98, {size: .14, align: 'center'}); m.text('10', .98, -.98, {size: .14, align: 'center'}); m.text(m.part === 'all' ? 'GAIN' : name(m.part), 0, -1.22, small);
    }},

    pearl: {
      title: 'Pearl', about: 'A polished half ball with one white dot.',
      reads: 'Every note of its part turns it on by an hour.',
      w: 2, h: 2, body: 'maize', part: 'rim', accent: 'ebony', make(m) {
      body(m, .75); m.s.lathe({path: [[.7, .72], [.7, .8], [.6, .8]], r: .025, seg: 64, mat: 'black'}); m.s.lathe({side: dome(.62, .42, .78, 16), seg: 72, mat: m.accent}); m.move([0, 0, .78], t => ({rz: -30 * count(m.part, t)}), g => g.lathe({path: [[.075, -.03], [.075, .012], [0, .012]], r: .008, seg: 24, at: [0, .36, .315], turn: [-32.6, 0, 0], mat: 'white'}));
    }},

    needle: {
      title: 'Small meter', about: 'A white needle under a short scale that ends in red.',
      reads: 'The loudness of its part.',
      w: 2, h: 2, body: 'black', part: 'bass', accent: 'vermilion', make(m) {
      body(m, .8, {holes: [rect(1.6, 1.6, .2)]}); m.s.flat({shape: rect(1.7, 1.7, .1), z: .66, mat: 'black'}); const O = [0, -.42], ink = Look.ink('black'), a = d => d / deg;
      m.arc(...O, .86, a(48), a(-24), {width: .035, color: ink}); m.arc(...O, .86, a(-24), a(-48), {width: .06, color: '#f04a1c'}); range(9, k => { const b = a(48 - 12 * k); m.line(O[0] - .72 * sin(b), O[1] + .72 * cos(b), O[0] - .79 * sin(b), O[1] + .79 * cos(b), {width: .02, color: ink}); });
      m.move([...O, .72], t => ({rz: mix(48, -48, level(m.part, t, .12))}), g => g.box({w: .035, h: .8, y: .36, r: .012, z: [0, .03], bevel: .008, n: 2, mat: 'white'})); m.s.lathe({path: [[.13, .66], [.13, .82], [0, .82]], r: .03, seg: 36, at: [...O, 0], mat: m.accent}); m.text(name(m.part), 0, -.7, {...small, size: .09, color: ink});
    }},

    phase: {
      title: 'Light ring', about: 'An open ring of light around a dot.',
      reads: 'It goes round once in two beats, or once in a bar if its part is `bar`.',
      w: 2, h: 2, body: 'black', part: 'beat', make(m) {
      body(m, .8, {holes: [rect(1.66, 1.66, .22)]}); m.s.flat({shape: rect(1.8, 1.8, .1), z: .7, mat: 'glass'}); m.glow(t => { const u = t / (m.part === 'beat' ? BEAT * 2 : BAR); return {glow: 1, sx: .78, sy: .78, data: [u, m.part === 'beat' ? .62 : .82, 1, 0]}; }, g => g.flat({shape: circle(1, 48), mat: 'ring'}), [0, 0, .702]);
    }},

    wave: {
      title: 'Small wave', about: 'A short wave of light behind glass.',
      reads: 'The pitch of its part is how narrow the wave is, the loudness is how high.',
      w: 2, h: 2, body: 'graphite', part: 'mono', make(m) {
      body(m, .8, {holes: [rect(1.66, 1.66, .22)]}); m.s.flat({shape: rect(1.8, 1.8, .1), z: .7, mat: 'glass'}); m.glow(t => ({glow: 1, sx: .74, sy: .74, data: [-t * .5, .1 + .62 * level(m.part, t, .1), glide(m.part, t, n => clamp((n[2] - 24) / 18, 1, 3.4)), .055]}), g => g.flat({shape: rect(2, 2, .02), mat: 'wave'}), [0, 0, .702]);
    }},
    wide: {
      title: 'Wave screen', about: 'A wave of light on a round screen, with two knobs and four lamps.',
      reads: 'The pitch of its part is how narrow the wave is, the loudness is how high. The knobs show the same, and the lamps count the beats.',
      w: 4, h: 4, body: 'maize', part: 'bass', accent: 'vermilion', out: .1, make(m) {
      body(m, .95); const Y = .28; m.s.lathe({path: [[1.5, .9], [1.5, 1.12], [1.32, 1.12], [1.28, .9]], r: .05, seg: 96, at: [0, Y, 0], mat: 'white'}); m.s.flat({shape: circle(1.34, 72, 0, Y), z: .97, mat: 'glass'});
      m.glow(t => ({glow: 1, sx: 1.12, sy: 1.12, data: [-t * .5, .1 + .52 * level(m.part, t, .1), glide(m.part, t, n => clamp((n[2] - 22) / 6, 1.4, 4)), .042]}), g => g.flat({shape: circle(1.18, 64), mat: 'wave'}), [0, Y, .975]);
      knob(m, {x: -1.42, y: -1.42, r: .23, z: .95, mat: m.accent, f: sweep(m.part)}); knob(m, {x: 1.42, y: -1.42, r: .23, z: .95, mat: 'black', f: t => glide(m.part, t, n => mix(-SWEEP, SWEEP, clamp((n[2] - 28) / 24)))});
      range(4, i => led(m, (i - 1.5) * .34, -1.5, .95, .06, t => step(t) >> 2 === i ? 1 : 0));
    }},

    columns: {
      title: 'Lamp columns', about: 'Two columns of lit bars that end in red.',
      reads: 'The loudness of `kick` on the left and of `bass` on the right.',
      w: 2, h: 4, body: 'white', out: .02, make(m) {
      body(m, .9, {holes: [rect(1.2, 3.1, .1, 0, .16)]}); m.s.flat({shape: rect(1.3, 3.2, .05, 0, .16), z: .78, mat: 'glass'}); m.glow(t => ({glow: 1, sx: .5, sy: 1.45, data: [level('kick', t, .05), level('bass', t, .08), 2, 0]}), g => g.flat({shape: rect(2, 2, .01), mat: 'bars'}), [0, .16, .782]); m.text('KICK', -.29, -1.72, {...small, size: .085}); m.text('BASS', .29, -1.72, {...small, size: .085});
    }},

    flip: {
      title: 'Flip cards', about: 'Two cards with large figures that fall over.',
      reads: 'The number of the bar, from 1 to 16, within the stretch that is played.',
      w: 4, h: 3, body: 'bone', out: .05, make(m) {
      const W = 1.52, H = 1.05, Z = .82, value = t => (floor((t - FROM) / BAR + 1e-4) % 16 + 16) % 16 + 1, digit = (v, k) => k ? v % 10 : floor(v / 10);
      body(m, .95, {holes: [rect(3.5, 2.42, .16)]}); well(m, rect(3.6, 2.5, .1), .45, 'pit');
      for (const k of [0, 1]) { const x = (k - .5) * 1.68, at = t => { const v = value(t), u = ((t - FROM) / BAR + 16) % 1 * BAR, now = digit(v, k), was = digit((v + 14) % 16 + 1, k); return {now, was, u: now === was ? 1 : clamp(u / .34)}; };
        for (const s of [-1, 1]) { m.s.box({x, y: s * (H / 2 + .012), w: W, h: H, r: .1, z: [Z - .14, Z], bevel: .025, mat: 'flap'});
          m.glow(t => { const {now, was, u} = at(t); return {glow: 1, data: [s > 0 ? now : u < 1 ? was : now, W, 2 * H + .02]}; }, g => g.flat({shape: rect(W - .06, H - .03, .06, 0, s * (H / 2 + .012)), mat: 'numeral'}), [x, 0, Z + .002]); }
        const fall = t => { const {u} = at(t); return u >= 1 || u <= 0 ? {rx: 180, z: -.05} : {rx: 180 * (u * u * (2.2 - 1.2 * u)), z: .03}; }, side = which => t => ({...fall(t), glow: at(t).u < 1 ? 1 : 0, data: [at(t)[which], W, 2 * H + .02]});
        m.move([x, 0, Z], fall, g => g.box({y: H / 2 + .012, w: W, h: H, r: .1, z: [-.012, .012], bevel: .01, n: 2, mat: 'flap'}));
        m.glow(side('was'), g => g.flat({shape: rect(W - .06, H - .03, .06, 0, H / 2 + .012), z: .014, mat: 'numeral'}), [x, 0, Z]); m.glow(side('now'), g => g.flat({shape: rect(W - .06, H - .03, .06, 0, -H / 2 - .012), z: .014, turn: [180, 0, 0], mat: 'numeral'}), [x, 0, Z]);
        for (const s of [-1, 1]) m.s.box({x: x + s * (W / 2 - .02), y: 0, w: .06, h: .3, r: .015, z: [Z, Z + .05], bevel: .012, mat: 'steel'}); }
    }},

    radio: {
      title: 'Radio', about: 'A tuning scale with a red hand, two knobs and a slotted loudspeaker.',
      reads: 'The hand and the upper knob stand at the pitch of its part, the lower knob at its loudness.',
      w: 5, h: 4, body: 'white', part: 'mono', accent: 'vermilion', out: .1, make(m) {
      const Y = 1.28, slots = range(9, i => { const y = (i - 4) * .235, w = 2 * sqrt(1.08 ** 2 - y * y); return rect(w, .115, .055, -1.2, -.62 + y); });
      body(m, 1.1, {holes: [rect(4.4, .82, .1, 0, Y), ...slots]}); m.s.flat({shape: rect(4.5, .95, .05, 0, Y), z: .9, mat: 'black'}); well(m, rect(2.4, 2.4, .1, -1.2, -.62), .5);
      const ink = '#f4dfae'; range(31, i => { const x = (i - 15) * .134; m.line(x, Y - (i % 5 ? .06 : .16), x, Y + (i % 5 ? .06 : .16), {width: .022, color: ink}); }); range(4, i => m.text(String(88 + i * 6), (i - 1.5) * 1.34, Y - .33, {size: .085, align: 'center', color: ink}));
      m.move([0, Y, .94], t => ({x: glide(m.part, t, n => mix(-2, 2, clamp((n[2] - 48) / 28)), .16)}), g => g.box({w: .05, h: .74, r: .01, z: [0, .04], bevel: .01, mat: m.accent}));
      knob(m, {x: 1.28, y: -.1, r: .4, z: 1.1, mat: m.accent, f: t => glide(m.part, t, n => mix(-SWEEP, SWEEP, clamp((n[2] - 48) / 28)), .16)}); knob(m, {x: 1.28, y: -1.2, r: .3, z: 1.1, mat: 'black', f: sweep(m.part)}); ticks(m, 1.28, -.1, .53, .6, 9); m.text('TUNE', 2.2, -.14, small); m.text('VOL', 2.2, -1.24, small);
    }},

    toggles: {
      title: 'Toggle switches', about: 'Three small metal levers.',
      reads: 'One each for `pad`, `tile` and `clap`. It is up for a beat after a note has begun.',
      w: 3, h: 2, body: 'putty', make(m) {
      body(m, .8); [['pad', 'PAD'], ['tile', 'TILE'], ['clap', 'CLAP']].forEach(([part, label], i) => { const x = (i - 1) * .88; m.s.lathe({path: [[.27, .78], [.27, .86], [.2, .86]], r: .02, seg: 6, at: [x, .1, 0], mat: 'steel'}); m.s.lathe({path: [[.17, .8], [.17, .95], [.08, .95]], r: .03, seg: 32, at: [x, .1, 0], mat: 'chrome'});
        const on = t => { const n = last(part, t); return n && t - n[0] < BEAT * 1.02; }, up = t => { const now = on(t) ? 1 : 0, was = on(t - .07) ? 1 : 0; return (now + was) / 2; };
        m.move([x, .1, .9], t => ({rx: mix(32, -32, up(t))}), g => g.lathe({side: [[.055, 0, 1, 0], [.09, .52, 1, -.1], ...range(7, k => { const a = k / 6 * PI / 2; return [.1 * cos(a), .56 + .1 * sin(a), cos(a), sin(a)]; })], seg: 32, mat: 'steel'})); m.text(label, x, -.66, small); });
    }},

    pins: {
      title: 'Pin board', about: 'A board with eight times eight sockets and a small ball for every note.',
      reads: 'Half a bar of `felt`, `bass`, `click`, `open`, `closed`, `clap`, `rim` and `kick` at a time. A ball jumps when its note is played.',
      w: 5, h: 5, body: 'maize', out: .05, make(m) {
      const S = .5, rows = ['felt', 'bass', 'click', 'open', 'closed', 'clap', 'rim', 'kick'], mats = ['white', 'vermilion', 'cobalt', 'maize'], half = t => floor(t / BAR * 2 + 1e-4);
      body(m, 1, {holes: [rect(4.24, 4.24, .16)]}); m.s.flat({shape: rect(4.3, 4.3, .1), z: .82, mat: 'black'}); range(8, i => { m.text(String(i + 1), (i - 3.5) * S, 2.2, {size: .1, align: 'center'}); });
      rows.forEach((part, r) => range(8, i => { const x = (i - 3.5) * S, y = (3.5 - r) * S; m.s.lathe({path: [[.17, .81], [.17, .86], [.125, .86], [.115, .8]], r: .015, seg: 24, at: [x, y, 0], mat: 'steel'}); m.dot(x, y, .12, {color: '#000'});
        const there = h => pattern(part, floor(h / 2))[(h % 2) * 8 + i] ? 1 : 0;
        m.move([x, y, .84], t => { const h = half(t), u = ease(((t / BAR * 2 - h) * 8 - i * .12) / .8), k = mix(there(h - 1), there(h), u), d = (t / BAR * 16 % 8) - i; return {sx: max(k, .001), sy: max(k, .001), z: k < .02 ? -.4 : there(h) && d >= 0 ? .12 * exp(-d * 1.1) : 0}; }, g => g.lathe({side: dome(.155, .15, .02, 5), seg: 22, mat: mats[r % 4]})); }));
    }},

    petal: {
      title: 'Flower knob', about: 'A knob with six round lobes.',
      reads: 'It steps on with every beat.',
      w: 2, h: 2, body: 'cobalt', accent: 'white', make(m) {
      body(m, .8); m.s.lathe({path: [[.36, .78], [.36, .85], [0, .85]], r: .02, seg: 48, mat: 'black'}); m.move([0, 0, .84], t => ({rz: -30 * tick(t, 1)}), g => { g.solid({shape: rosette(6, .43, .205, .07), z: [0, .24], bevel: .085, n: 6, mat: m.accent}); rim({s: g}, .2, .035, .245, {seg: 48}); g.lathe({side: dome(.18, .05, .245, 6), seg: 40, mat: m.body}); g.lathe({path: [[.032, .22], [.032, .262], [0, .262]], r: .004, seg: 16, at: [.5, 0, 0], mat: 'pit'}); });
    }},

    mute: {
      title: 'Cross', about: 'A plus that turns into a cross.',
      reads: 'It is a plus while its part plays, and a cross once that has been silent for a bar.',
      w: 2, h: 2, body: 'black', part: 'clap', accent: 'white', make(m) {
      const w = .15, l = .56, on = t => { const n = last(m.part, t); return n && t - n[0] < BAR * 1.01 ? 1 : 0; }; body(m, .75);
      m.move([0, 0, .75], t => { let s = 0; for (let i = 0; i < 5; i++) s += on(t - i * .03); return {rz: mix(45, 0, s / 5)}; }, g => g.solid({shape: round([[w, -l], [w, -w, .02], [l, -w], [l, w], [w, w, .02], [w, l], [-w, l], [-w, w, .02], [-l, w], [-l, -w], [-w, -w, .02], [-w, -l]], .05, {n: 4}), cut: true, z: [0, .24], bevel: .045, mat: m.accent})); m.text(name(m.part), 0, -.86, {...small, size: .09});
    }},

    wheel: {
      title: 'Hand wheel', about: 'A chrome wheel with three spokes and a grip.',
      reads: 'One turn in a bar.',
      w: 3, h: 3, body: 'stone', accent: 'black', make(m) {
      body(m, .7); m.s.lathe({path: [[.3, .68], [.3, .8], [.2, .86], [.2, 1.05]], r: .04, seg: 48, mat: 'graphite'});
      m.move([0, 0, 1.05], t => ({rz: -360 * t / BAR}), g => { g.lathe({side: torus(1.08, .095, 10), seg: 96, mat: 'chrome'}); for (const k of [0, 1, 2]) g.tube({points: [[.15, 0, 0], [.6, 0, .03], [1.05, 0, 0]], radius: .055, seg: 12, step: 6, turn: [0, 0, 90 + k * 120], mat: 'chrome'}); g.lathe({path: [[.24, -.08], [.24, .12], [0, .12]], r: .05, seg: 48, mat: 'turned'}); g.lathe({path: [[.12, .06], [.17, .42], [0, .42]], r: .07, seg: 40, at: [0, 1.08, 0], mat: m.accent}); });
    }},

    push: {
      title: 'Push button', about: 'A large round button in a chrome ring.',
      reads: 'Every note of its part presses it.',
      w: 2, h: 2, body: 'white', part: 'clap', accent: 'vermilion', make(m) {
      body(m, .75); m.s.lathe({path: [[.6, .84], [.54, .7]], r: .01, seg: 72, mat: 'black'}); rim(m, .63, .065, .77); m.move([0, 0, .72], t => ({z: -.17 * hit(m.part, t, 8)}), g => g.lathe({side: [[.52, -.1, 1, 0], [.52, .2, 1, 0], ...dome(.52, .1, .24, 10).map(([r, z, a, b], i) => i ? [r, z, a, b] : [r, z, .7, .7])], seg: 72, mat: m.accent}));
    }},

    lamp: {
      title: 'Glass lamp', about: 'A dome of red glass in a chrome ring.',
      reads: 'It flares with every note of its part.',
      w: 2, h: 2, body: 'graphite', part: 'rim', make(m) {
      body(m, .7); m.s.lathe({path: [[.62, .68], [.62, .76], [.5, .76]], r: .01, seg: 64, mat: 'black'}); rim(m, .585, .065, .76); const lens = {side: dome(.52, .42, .8, 14), seg: 64}; m.s.lathe({...lens, mat: 'jewel'}); m.glow(t => ({glow: clamp(hit(m.part, t, 6) * 1.2), data: [.53, 2]}), g => { g.lathe({...lens, mat: 'red'}); g.flat({shape: circle(1.6, 40), z: .705, mat: 'red'}); });
    }},

    wheels: {
      title: 'Thumb wheels', about: 'Two half hidden wheels with a white line.',
      reads: 'How high its part plays on the left, how loud on the right.',
      w: 2, h: 3, body: 'graphite', part: 'bass', make(m) {
      body(m, .9, {holes: [-1, 1].map(s => rect(.46, 1.9, .12, s * .4, .14))}); well(m, rect(1.5, 2.1, .1, 0, .14), .1);
      [[-.4, t => glide(m.part, t, n => mix(-42, 42, clamp((n[2] - 28) / 24)), .12)], [.4, t => mix(40, -40, level(m.part, t, .15))]].forEach(([x, f]) => m.move([x, .14, .28], t => ({rx: f(t)}), g => { g.lathe({path: [[.7, -.19], [.86, -.19], [.86, .19], [.7, .19]], r: .035, seg: 200, ripple: (a, q) => q > .8 ? 1 + .012 * cos(a * 40) : 1, turn: [0, 90, 0], mat: 'rubber'}); g.box({w: .36, h: .05, r: .01, z: [.84, .885], bevel: .008, n: 2, mat: 'white'}); }));
      m.text('BEND', -.4, -1.24, {...small, size: .09}); m.text('MOD', .4, -1.24, {...small, size: .09});
    }},

    rail: {
      title: 'Rail', about: 'A striped ball in a long groove.',
      reads: 'It runs from end to end in four bars.',
      w: 5, h: 1, body: 'black', accent: 'ballC', make(m) {
      body(m, .7, {holes: [rect(4.4, .2, .1)], lip: .03}); well(m, rect(4.5, .3, .1), .5); m.move([0, 0, .74], t => { const u = t / BAR / 4 % 1, x = u < .985 ? u / .985 : 1 - (u - .985) / .015; return {x: mix(-2.05, 2.05, x), ry: x * 720}; }, g => g.lathe({side: ball(.24, 18), seg: 36, mat: m.accent}));
    }},

    clock: {
      title: 'Clock', about: 'Three hands on a white face with sixteen marks.',
      reads: 'The long black hand steps with every sixteenth and goes round in a bar. The red one needs four bars, the short one all sixteen.',
      w: 3, h: 3, body: 'white', accent: 'vermilion', make(m) {
      body(m, .8); m.s.lathe({path: [[1.3, .76], [1.3, .98], [1.17, .98], [1.15, .8]], r: .04, seg: 96, mat: 'black'}); m.s.flat({shape: circle(1.2, 72), z: .84, mat: 'white'}); const ink = Look.ink('white'); range(16, i => { const a = i / 16 * 2 * PI, big = i % 4 === 0; m.line((big ? .84 : .95) * sin(a), (big ? .84 : .95) * cos(a), 1.04 * sin(a), 1.04 * cos(a), {width: big ? .05 : .02, color: ink}); });
      m.move([0, 0, .88], t => ({rz: -360 * (t - FROM) / LOOP}), g => g.box({w: .1, h: .62, y: .24, r: .03, z: [0, .04], bevel: .012, mat: 'black'})); m.move([0, 0, .94], t => ({rz: -22.5 * tick(t, 4)}), g => { g.box({w: .06, h: 1.02, y: .36, r: .02, z: [0, .035], bevel: .012, mat: 'black'}); }); m.move([0, 0, .99], t => ({rz: -360 * t / BAR / 4}), g => { g.box({w: .025, h: 1.2, y: .3, r: .01, z: [0, .02], bevel: .006, n: 2, mat: m.accent}); g.lathe({path: [[.09, -.01], [.09, .06], [0, .06]], r: .02, seg: 32, mat: m.accent}); });
    }},

    cassette: {
      title: 'Cassette', about: 'A cassette in its tray.',
      reads: 'The left hub turns once in three beats, the right one once in five.',
      w: 5, h: 4, body: 'stone', accent: 'maize', out: .05, make(m) {
      const Y = .1, z = 1.02; body(m, 1.05, {holes: [rect(4.4, 3.1, .16, 0, Y)]}); well(m, rect(4.5, 3.2, .1, 0, Y), .5, 'graphite');
      m.s.solid({shape: rect(4.2, 2.72, .16, 0, Y), holes: [circle(.27, 40, -.78, Y + .16), circle(.27, 40, .78, Y + .16)], z: [.5, z], bevel: .05, mat: m.accent}); m.s.solid({shape: rect(3.7, 1.66, .1, 0, Y + .33), holes: [rect(2.5, .72, .32, 0, Y + .16, 10)], z: [z - .02, z + .015], bevel: .01, mat: 'white'}); m.s.solid({shape: rect(2.5, .72, .32, 0, Y + .16, 10), holes: [circle(.27, 40, -.78, Y + .16), circle(.27, 40, .78, Y + .16)], z: [z - .03, z + .006], bevel: .004, mat: 'graphite'});
      m.s.solid({shape: round([[-1.35, Y - 1.3], [1.35, Y - 1.3], [1.18, Y - .78], [-1.18, Y - .78]], .06), z: [z - .02, z + .1], bevel: .03, mat: m.accent}); for (const [x, y] of [[-1.92, 1.18], [1.92, 1.18], [-1.92, -1.18], [1.92, -1.18]]) screw(m, x, y + Y, z, .06); for (const x of [-.8, .8]) m.s.flat({shape: circle(.08, 20, x, Y - 1.05), z: z + .102, mat: 'pit'});
      for (const s of [-1, 1]) m.move([s * .78, Y + .16, .84], t => ({rz: -360 * t / (s < 0 ? BAR * .75 : BAR * 1.25)}), g => { g.solid({shape: circle(.235, 40), holes: [round(range(12, k => { const a = k * PI / 6, r = k % 2 ? .1 : .165; return [r * cos(a), r * sin(a)]; }), .014, {n: 2})], z: [-.1, .12], bevel: .02, lip: .006, n: 2, mat: 'white'}); });
      m.text('A', -1.62, Y + .84, {size: .26, align: 'center', color: Look.ink('white')}); m.line(-1.36, Y + .98, 1.7, Y + .98, {width: .012, color: '#8a867c'}); m.line(-1.36, Y + .74, 1.7, Y + .74, {width: .012, color: '#8a867c'}); m.text('C 60', 1.7, Y - .27, {size: .12, align: 'right', color: Look.ink('white')}); m.text('STEREO', -1.7, Y - .27, {size: .12, align: 'left', color: Look.ink('white')}); m.box(-1.85, Y - .42, 3.7, .1, Look.hex(m.accent === 'white' ? 'vermilion' : m.accent) && '#' + Look.hex(m.accent === 'white' ? 'vermilion' : m.accent));
    }},

    cymbal: {
      title: 'Cymbal', about: 'A turned cymbal on a stand.',
      reads: 'Every note of its part makes it swing.',
      w: 3, h: 3, body: 'graphite', part: 'open', out: .05, make(m) {
      body(m, .65); m.s.lathe({path: [[.2, .63], [.2, .8], [.1, .84], [.1, 1.1]], r: .03, seg: 40, mat: 'black'});
      m.move([0, 0, 1.0], t => { let x = 0, y = 0; const n = last(m.part, t); if (n) { const d = t - n[0], a = 9 * exp(-d * 2.6) * min(1, d * 40); x = a * cos(d * 21); y = a * .7 * sin(d * 17); } return {rx: x, ry: y}; }, g => { g.lathe({side: [[1.27, -.03, .6, -.8], [1.27, -.01, .4, .9], [.9, .06, .12, .99], [.42, .13, .16, .98], [.36, .16, .6, .8], [.3, .25, .5, .87], [.18, .31, .25, .97], [0, .32, 0, 1]], seg: 120, mat: 'gold'}); g.lathe({path: [[.13, .3], [.13, .4], [0, .4]], r: .03, seg: 32, mat: 'black'}); });
    }},

    bell: {
      title: 'Bell', about: 'A chrome bell with a small hammer.',
      reads: 'Every note of its part strikes it.',
      w: 3, h: 3, body: 'mint', part: 'rim', accent: 'vermilion', make(m) {
      const O = [-.12, .16]; body(m, .7); m.s.lathe({path: [[.3, .66], [.3, .8], [.2, .8]], r: .03, seg: 40, at: [...O, 0], mat: 'black'}); m.move([...O, .82], t => { const h = hit(m.part, t, 7); return {x: -.03 * h * cos(t * 190), y: .02 * h * sin(t * 170)}; }, g => { g.lathe({side: [[.98, -.04, 1, -.2], [1, 0, 1, .1], ...dome(1, .55, .02, 18)], seg: 96, mat: 'chrome'}); g.lathe({path: [[.12, .5], [.12, .63], [0, .63]], r: .03, seg: 32, mat: 'turned'}); });
      const P = [1.12, -1.12]; m.s.lathe({path: [[.17, .68], [.17, .92], [0, .92]], r: .04, seg: 36, at: [...P, 0], mat: 'black'}); m.move([...P, .84], t => ({rz: -9 + 13 * hit(m.part, t, 10)}), g => { g.tube({points: [[0, 0, 0], [-.02, .5, 0], [-.05, .98, 0]], radius: .03, mat: 'steel'}); g.lathe({side: ball(.14, 16), seg: 32, at: [-.06, 1.02, 0], mat: m.accent}); });
    }},

    dial: {
      title: 'Telephone dial', about: 'A dial with ten holes and a paper card in its middle.',
      reads: 'With every note of its part it turns, further for some notes than for others, and runs back.',
      w: 4, h: 4, body: 'vermilion', part: 'pad', accent: 'white', out: .05, make(m) {
      const at = k => (58 - k * 29) / deg, R = 1.2; body(m, .75); m.s.lathe({path: [[1.76, .72], [1.76, .86], [0, .86]], r: .05, seg: 96, mat: 'black'}); m.s.lathe({path: [[1.6, .84], [1.6, .9], [0, .9]], r: .02, seg: 96, mat: 'black'}); range(10, k => m.text(String((k + 1) % 10), R * cos(at(k)), R * sin(at(k)) - .085, {size: .24, align: 'center', color: Look.ink('black')}));
      m.move([0, 0, .96], t => { const n = last(m.part, t); if (!n) return {}; const d = t - n[0], k = n[2] % 10, a = 60 + k * 24, up = .16, u = d < up ? ease(d / up) : 1 - clamp((d - up) / (.12 + a / 620)); return {rz: -a * u}; }, g => { g.solid({shape: circle(1.56, 96), holes: range(10, k => circle(.235, 32, R * cos(at(k)), R * sin(at(k)))), z: [0, .1], bevel: .025, n: 3, mat: m.accent}); g.lathe({path: [[.72, .08], [.72, .14], [0, .14]], r: .03, seg: 72, mat: m.body}); rim({s: g}, .74, .03, .1); g.lathe({path: [[.5, .13], [.5, .142], [0, .142]], r: .004, seg: 64, mat: 'page'}); rim({s: g}, .51, .018, .138); g.lathe({side: dome(.045, .02, .14, 4), seg: 20, mat: 'turned'}); }, [0, 0]); m.text(name(m.part), 0, .16, {size: .15, align: 'center', color: '#2a2622'}); m.line(-.3, -.2, .3, -.2, {width: .012, color: '#8c8474'}); m.line(-.22, -.3, .22, -.3, {width: .012, color: '#8c8474'}); range(10, k => m.dot(R * cos(at(k)) * 1.0, R * sin(at(k)), .25, {width: .012, color: 'rgba(0,0,0,.35)'}));
      m.s.tube({points: [[1.78, -.86, .9], [1.6, -.8, 1.14], [1.32, -.68, 1.16], [1.16, -.6, 1.14]], radius: .055, mat: 'chrome'});
    }},

    spring: {
      title: 'Spring', about: 'A striped weight on a coil spring.',
      reads: 'Every note of its part pulls it down and lets it bounce.',
      w: 2, h: 4, body: 'petrol', part: 'kick', accent: 'ballC', make(m) {
      const L = 1.5, T = 1.45; body(m, .7, {holes: [rect(1.1, 3.3, .3)]}); well(m, rect(1.2, 3.4, .2), .1, 'graphite'); m.s.box({y: T + .04, w: .8, h: .12, r: .04, z: [.3, .8], bevel: .03, mat: 'steel'});
      const long = t => { const n = last(m.part, t); if (!n) return 1; const d = t - n[0]; return 1 + .42 * exp(-d * 3.4) * sin(min(d * 13, 40)); };
      m.move([0, T, .58], t => ({sy: long(t)}), g => g.tube({points: range(8 * 9 + 1, i => { const a = i / 8 * 2 * PI; return [.27 * cos(a), -L * i / 72, .27 * sin(a)]; }), radius: .042, seg: 10, step: 3, mat: 'chrome'})); m.move([0, T, .58], t => ({y: -L * long(t) - .3}), g => g.lathe({side: ball(.34, 24), seg: 56, mat: m.accent}));
    }},

    eight: {
      title: 'Eight faders', about: 'Eight short faders side by side.',
      reads: 'The loudness of `kick`, `bass`, `sub`, `pad`, `felt`, `tile`, `closed` and `shaker`.',
      w: 5, h: 3, body: 'mint', accent: 'vermilion', make(m) {
      const parts = ['kick', 'bass', 'sub', 'pad', 'felt', 'tile', 'closed', 'shaker'], x = i => (i - 3.5) * .55, A = -.86, B = .92; body(m, .95, {holes: parts.map((_, i) => rect(.075, B - A + .36, .035, x(i), .03))}); well(m, rect(4.6, 2.4, .1), .5);
      parts.forEach((part, i) => { m.move([x(i), 0, .95], t => ({y: mix(A, B, level(part, t, .3))}), g => { g.solid({shape: rect(.34, .46, .07), z: [.02, .26], draft: .035, bevel: .04, crown: .2, mat: i === 3 ? m.accent : 'black'}); g.box({w: .28, h: .03, r: .01, z: [.24, .272], bevel: .006, mat: 'white'}); }); range(7, k => m.line(x(i) - .2, mix(A, B, k / 6), x(i) - .13, mix(A, B, k / 6), {width: .013})); m.text(String(i + 1), x(i), -1.3, {...small, size: .095}); });
    }},

    tempo: {
      title: 'Small display', about: 'Three warm figures behind dark glass.',
      reads: 'The tempo of the piece. If its part is `bar` it is the number of the bar, and for any other part the pitch of its note in hertz.',
      w: 3, h: 2, body: 'white', part: 'tempo', make(m) {
      body(m, .8, {holes: [rect(2.5, 1.14, .14, 0, .14)]}); m.s.flat({shape: rect(2.6, 1.2, .1, 0, .14), z: .66, mat: 'glass'}); m.glow(t => ({glow: 1, data: [m.part === 'tempo' ? 60 / BEAT : m.part === 'bar' ? bar(t) + 1 : Math.round(glide(m.part, t, n => 440 * 2 ** ((n[2] - 69) / 12), .05)), 3]}), g => g.flat({shape: rect(2.4, 1.04, .1), mat: 'segments'}), [0, .14, .662]); m.text(m.part === 'tempo' ? 'BPM' : m.part === 'bar' ? 'BAR' : 'HERTZ', 0, -.72, small);
    }},

    flower: {
      title: 'Lamp field', about: 'A round field of small lamps that draws a flower.',
      reads: 'Another flower for every half bar, open as far as everything together is loud and brightest on the beat.',
      w: 3, h: 3, body: 'white', part: 'all', make(m) {
      body(m, .8); m.s.lathe({path: [[1.24, .9], [1.21, .8]], r: .01, seg: 96, mat: 'black'}); rim(m, 1.29, .065, .84); m.s.flat({shape: circle(1.24, 72), z: .84, mat: 'glass'}); m.glow(t => { const u = t / BEAT % 1; return {glow: exp(-u * 2.2), data: [floor(t / BAR * 2 + 1e-4) % 97, clamp(.42 + .66 * all(t, .12)), clamp(.5 + .5 * exp(-u * 3)), 0]}; }, g => g.flat({shape: circle(1.2, 64), mat: 'dots'}), [0, 0, .845]);
    }},

    trail: {
      title: 'Loudness trail', about: 'Twenty columns of small round lamps.',
      reads: 'How loud everything together was in each of the last twenty sixteenths.',
      w: 5, h: 2, body: 'black', out: .05, make(m) {
      body(m, .85, {holes: [rect(4.5, 1.5, .16)]}); m.s.flat({shape: rect(4.6, 1.6, .1), z: .72, mat: 'glass'}); m.glow(t => { const s = floor(t / BAR * 16 + 1e-3), pack = [0, 0, 0, 0]; for (let i = 0; i < 20; i++) { const a = (s - 19 + i) * BAR / 16, v = floor(clamp(all(min(a + BAR / 16, t), .1) ** 1.5) * 7.4); pack[i / 5 | 0] += min(v, 7) * 8 ** (i % 5); } return {glow: 1, sx: 2.15, sy: .7, data: pack}; }, g => g.flat({shape: rect(2, 2, .001), mat: 'history'}), [0, 0, .722]);
    }},

    octave: {
      title: 'Small keyboard', about: 'One octave of keys, three knobs and a grille.',
      reads: 'The notes of its part, folded into one octave. The knobs are the loudness of `dub`, the loudness of its part and the pitch of the `bass`.',
      w: 5, h: 5, body: 'white', part: 'pad', accent: 'maize', out: .05, make(m) {
      const TOP = 1.2, vents = range(7, i => rect(.075, .5, .036, 2.06 - i * .175, 1.82)); body(m, TOP, {holes: [rect(4.52, 3.42, .07, 0, -.54), ...vents]}); well(m, rect(4.7, 4.7, .1), .4);
      keys(m, {low: 60, high: 72, width: 4.46, back: 1.14, long: 3.34, top: TOP - .04, press: (p, t) => pressName(m.part, p % 12, t)}); [[-1.96, 'white'], [-1.3, m.accent], [-.64, 'white']].forEach(([x, mat], i) => knob(m, {x, y: 1.82, r: .23, h: .26, z: TOP, mat, f: i === 1 ? sweep(m.part) : i ? t => glide('bass', t, n => mix(-SWEEP, SWEEP, clamp((n[2] - 28) / 24))) : sweep('dub')}));
    }},

    computer: {
      title: 'Drum computer', about: 'A display with the tempo, one large knob and sixteen keys with a lamp in each.',
      reads: 'The sixteen steps of its part in the present bar. A lamp burns where there is a note and brightly at the running sixteenth, and a key dips when its note is played. The knob is the loudness.',
      w: 5, h: 6, body: 'stone', part: 'rim', accent: 'white', out: .1, make(m) {
      body(m, .9, {holes: [rect(2.5, .98, .1, -.98, 2.16)]}); m.s.flat({shape: rect(2.6, 1.1, .06, -.98, 2.16), z: .76, mat: 'glass'}); m.glow(t => ({glow: 1, data: [60 / BEAT, 3]}), g => g.flat({shape: rect(2.3, .9, .08), mat: 'segments'}), [-.98, 2.16, .762]); knob(m, {x: 1.5, y: 2.1, r: .52, h: .4, z: .9, mat: m.accent, f: sweep(m.part, .3)});
      range(16, i => { const x = (i % 4 - 1.5) * 1.1, y = .84 - floor(i / 4) * .98, on = b => pattern(m.part, b)[i], last_ = i > 11, key = {w: .92, h: .7, r: .1, bevel: .06, crown: .14}; const down = t => { const d = (t / BAR * 16 - i + 32) % 16; return on(bar(t)) && d < 6 ? -.12 * exp(-d * .9) : 0; };
        m.move([x, y, .78], t => ({z: down(t)}), g => { g.box({...key, z: [0, .36], mat: last_ ? 'black' : 'bone'}); g.lathe({path: [[.06, .35], [.06, .368], [.044, .368]], r: .004, seg: 24, at: [-.31, .2, 0], mat: 'black'}); g.lathe({side: dome(.042, .02, .362, 4), seg: 20, at: [-.31, .2, 0], mat: 'jewel'}); });
        m.glow(t => { const d = (t / BAR * 16 - i + 32) % 16; return {glow: d < 1 ? 1 : on(bar(t)) ? .55 : 0, data: [.042], z: down(t)}; }, g => shining(g, .042, .362, 'red'), [x - .31, y + .2, .78]); });
      m.text(name(m.part), -2.2, 1.42, {...small, align: 'left'}); range(16, i => m.text(String(i + 1), (i % 4 - 1.5) * 1.1 + .44, .84 - floor(i / 4) * .98 + .405, {size: .075, align: 'right'})); m.line(-2.2, -2.72, 2.2, -2.72, {width: .012}); ticks(m, 1.5, 2.1, .66, .72, 11, {width: .014});
    }},

    single: {
      title: 'Small player', about: 'A single with a plain label.',
      reads: 'One turn in two beats.',
      w: 3, h: 3, body: 'maize', accent: 'white', make(m) {
      body(m, .75); m.s.lathe({path: [[1.3, .72], [1.3, .84], [0, .84]], r: .03, seg: 96, mat: 'steel'}); m.s.lathe({path: [[1.22, .83], [1.22, .89], [0, .89]], r: .015, seg: 96, mat: 'black'}); range(6, i => m.arc(0, 0, .62 + i * .095, 0, 2 * PI - .001, {width: .01, color: 'rgba(255,255,255,.10)'}));
      m.move([0, 0, .89], t => ({rz: -180 * t / BEAT}), g => { g.lathe({path: [[.46, 0], [.46, .015], [0, .015]], r: .006, seg: 64, mat: m.accent}); g.box({w: .05, h: .2, y: .3, r: .012, z: [0, .021], bevel: .003, n: 1, mat: 'pit'}); }); m.s.lathe({path: [[.08, .88], [.08, 1.02], [0, 1.02]], r: .03, seg: 28, mat: 'chrome'});
    }},

    jog: {
      title: 'Jog wheel', about: 'A white disc with fine marks and a hollow for a finger.',
      reads: 'Every note of its part pushes it on.',
      w: 3, h: 3, body: 'vermilion', part: 'tile', accent: 'white', make(m) {
      body(m, .75); m.s.lathe({path: [[1.24, .72], [1.24, .82], [1.1, .82]], r: .03, seg: 96, mat: 'black'}); m.move([0, 0, .8], t => ({rz: -24 * count(m.part, t, .14)}), g => { g.lathe({path: [[1.14, 0], [1.14, .13], [1.08, .16]], r: .02, seg: 240, ripple: (a, q, z) => q > 1.1 && z > .02 && z < .12 ? 1 + .008 * cos(a * 60) : 1, mat: m.accent}); g.solid({shape: circle(1.09, 96), holes: [circle(.24, 40, 0, .62)], z: [.04, .24], bevel: .05, lip: .04, mat: m.accent}); g.lathe({side: [[.24, .16, -.6, .8], [.12, .085, -.4, .9], [0, .07, 0, 1]], seg: 40, at: [0, .62, 0], mat: m.accent}); rim({s: g}, .14, .022, .238, {seg: 48}); g.lathe({path: [[.13, .22], [.13, .25], [0, .25]], r: .01, seg: 40, mat: 'black'}); }, [0, 0]); { const ink = Look.ink(m.accent); m.dot(0, 0, .985, {width: .01, color: ink + '66'}); m.dot(0, 0, .3, {width: .01, color: ink + '66'}); range(60, i => { const a = i / 30 * PI, r = i % 5 ? .93 : .89; m.line(r * sin(a), r * cos(a), .97 * sin(a), .97 * cos(a), {width: i % 5 ? .009 : .016, color: ink + (i % 5 ? '88' : 'cc')}); }); }
    }},

    // ---- The smallest ones, for what is left between the others.
    bolt: {
      title: 'Bolt', about: 'One large screw.',
      reads: null,
      w: 1, h: 1, body: 'stone', make(m) { body(m, .6); screw(m, 0, 0, .6, .22); }},
    dot: {
      title: 'Small lamp', about: 'One red lamp in a chrome ring.',
      reads: 'It flares with every note of its part.',
      w: 1, h: 1, body: 'white', part: 'rim', make(m) { body(m, .65); led(m, 0, 0, .65, .18, t => hit(m.part, t, 7), {rim: 'chrome'}); }},
    plus: {
      title: 'Plus', about: 'A printed plus.',
      reads: null,
      w: 1, h: 1, body: 'cobalt', make(m) { body(m, .7); m.box(-.2, -.045, .4, .09, Look.ink(m.body)); m.box(-.045, -.2, .09, .4, Look.ink(m.body)); }},
    jack: {
      title: 'Socket', about: 'One socket with its nut.',
      reads: null,
      w: 1, h: 1, body: 'black', make(m) { body(m, .65); m.s.lathe({path: [[.33, .62], [.33, .70], [.27, .72]], r: .012, seg: 6, mat: 'steel'}); m.s.lathe({path: [[.25, .62], [.25, .77], [.17, .78], [.15, .62]], r: .025, seg: 64, mat: 'chrome'}); m.dot(0, 0, .17, {color: '#000'}); }},
    tiny: {
      title: 'Small knob', about: 'One small knob.',
      reads: 'The loudness of its part.',
      w: 1, h: 1, body: 'white', part: 'click', accent: 'black', make(m) { body(m, .65); knob(m, {r: .27, h: .28, z: .65, mat: m.accent, f: sweep(m.part, .12), grip: 16}); }},
    vent: {
      title: 'Vent', about: 'Eight upright slots.',
      reads: null,
      w: 2, h: 1, body: 'white', make(m) { body(m, .75, {holes: range(8, i => rect(.085, .56, .04, (i - 3.5) * .2, 0))}); well(m, rect(1.8, .8, .1), .3); }},
    gills: {
      title: 'Gills', about: 'Eight level slots.',
      reads: null,
      w: 1, h: 2, body: 'stone', make(m) { body(m, .75, {holes: range(8, i => rect(.56, .085, .04, 0, (i - 3.5) * .2))}); well(m, rect(.8, 1.8, .1), .3); }},
    pair: {
      title: 'Two knobs', about: 'Two small knobs side by side.',
      reads: 'The loudness of `dub` and of `mono`.',
      w: 2, h: 1, body: 'putty', accent: 'vermilion', make(m) { body(m, .7); knob(m, {x: -.43, r: .26, h: .27, z: .7, mat: m.accent, f: sweep('dub'), grip: 16}); knob(m, {x: .43, r: .26, h: .27, z: .7, mat: 'white', f: sweep('mono'), grip: 16}); }},
    stack: {
      title: 'Knob and lamps', about: 'A small knob over two red lamps.',
      reads: 'The knob is the loudness of `shaker`. The lamps flare with `kick` and `closed`.',
      w: 1, h: 2, body: 'graphite', accent: 'maize', make(m) { body(m, .7); knob(m, {y: .43, r: .26, h: .27, z: .7, mat: m.accent, f: sweep('shaker'), grip: 16}); [-.2, -.6].forEach((y, i) => led(m, 0, y, .7, .075, t => hit(i ? 'closed' : 'kick', t, 9))); }},
  };
})());
