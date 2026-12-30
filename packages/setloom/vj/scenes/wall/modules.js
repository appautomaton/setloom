/* SPDX-License-Identifier: AGPL-3.0-only */
// The machines. Each one gets `m` and says what it is made of, what is printed on it, and what in it moves with the music.
//   m.s                  the pen for everything that never moves
//   m.move(at, f, draw, home)  a part that moves; f(t) gives x y z (added to `at`), rx ry rz (degrees), sx sy. If the part carries
//                        lettering, home says where on the front that lettering is drawn
//   m.glow(f, draw)      a part that shines; f(t) gives {glow, data}
//   m.text, m.line, m.arc, m.dot   lettering on the front
// The origin is the middle of the module and z = 0 is the wall. `out` pulls a module further out of the wall, or pushes it in.
// title, about and reads are for programs and people who choose: its name, what it is, and what the notes do to it, or null. 'Its part' is the one a
// picture asks for, or `part`.
globalThis.Modules = (() => {
  const {rect, circle, round} = Mesh, {BEAT, BAR, clamp, mix, ease, level, all, last, bar, step, pattern, press} = Music, {sin, cos, PI, hypot, atan2, sqrt, acos, abs} = Math;
  const range = (n, f) => Array.from({length: n}, (_, i) => f(i)), deg = 180 / PI;
  const front = m => rect(m.w - .07, m.h - .07, .15, 0, 0, 9), dome = (r, h, z, n = 10) => { const R = (r * r + h * h) / (2 * h), top = Math.asin(r / R); return range(n + 1, i => { const a = top * (1 - i / n); return [R * sin(a), z + h - R * (1 - cos(a)), sin(a), cos(a)]; }); };
  const screw = (m, x, y, z, r = .085) => { m.s.lathe({path: [[r, z - .02], [r, z + .035], [0, z + .035]], r: .014, seg: 24, at: [x, y, 0], mat: 'turned'}); m.s.flat({shape: circle(r * .5, 6, x, y), z: z + .037, mat: 'pit'}); };
  // Where the needle and the tape stand. When the stretch starts again they travel back within a beat.
  const place = t => { const u = t - Music.FROM, end = Music.FROM + Music.LOOP; return u < 1 ? mix(end, t, ease(u)) : t; };
  const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

  return {
    player: {
      title: 'Player piano', about: 'A roll of paper runs into the keys it plays. A hole reaches the brass bar at the moment its note begins.',
      reads: 'Every hole and every key is a note of `tile` or `felt`. The lamp in the bar burns and the key stays down for as long as the note lasts. The two knobs are the loudness of the two parts.',
      body: 'bone', w: 10, h: 7, make(m) {
      const LOW = 48, HIGH = 79, TOP = 1.45, BACK = .27, LONG = 3.42, READ = .84, vents = range(10, i => rect(.07, .6, .034, 4.62 - i * .175, 2.93));
      m.s.solid({shape: front(m), holes: [rect(9.44, 1.76, .09, 0, 1.44), rect(9.44, 3.5, .07, 0, BACK - LONG / 2 + .02), ...vents], z: [-1, TOP], bevel: .07, lip: .035, mat: m.body});
      m.s.flat({shape: rect(9.6, 6.6, .05), z: .55, mat: 'pit'});
      const {x, whites} = Parts.keys(m, {low: LOW, high: HIGH, width: 9.38, back: BACK, long: LONG, top: TOP - .04, press});
      // The reading bar: a hole over every key, lit while air goes through it.
      for (const p of range(HIGH - LOW + 1, i => LOW + i)) {
        const hole = {r: .004, seg: 16, at: [x(p), READ, 0]};
        m.s.lathe({...hole, path: [[.03, 1.33], [.03, 1.346], [0, 1.346]], mat: 'pit'}); m.glow(t => ({glow: press(p, t), data: [.036]}), g => { g.lathe({path: [[.036, 1.33], [.036, 1.349], [0, 1.349]], r: .004, seg: 16, mat: 'spark'}); g.flat({shape: circle(.16, 20), z: 1.348, mat: 'spark'}); }, [x(p), READ, 0]);
      }
      // The paper comes over one roller and goes under the next. The number is the length of paper from its upper end to y = 0.
      const path = round([[2.36, .62], [2.36, 1.22], [.5, 1.22], [.5, .62]], .26, {open: true, n: 9}), X = [-4.7, 4.7], length = .6 - .26 + .26 * PI / 2 + 2.36 - .26;
      m.s.sheet({path, x: X, mat: 'paper'}); m.glow(t => ({glow: 1, data: [t - Music.FROM, length - READ]}), g => g.sheet({path, x: X, mat: 'holes'}));
      m.s.box({y: READ, w: 9.42, h: .15, r: .02, z: [1.26, 1.34], bevel: .018, mat: 'brass'});
      m.roll(x, LOW, HIGH);
      for (const p of whites) if (p % 12 === 0) m.text('C' + (p / 12 - 1), x(p), .385, {size: .105, align: 'center'});
      // How loud each of the two parts is.
      [['tile', 'TILE', -4.36, 'vermilion'], ['felt', 'FELT', -3.5, 'white']].forEach(([part, name, x, mat]) => { Parts.knob(m, {x, y: 2.98, r: .245, h: .3, z: TOP, mat, f: t => mix(-135, 135, level(part, t, .3))}); Parts.ticks(m, x, 2.98, .335, .38, 11, {width: .014}); m.text(name, x, 2.475, {size: .105, align: 'center'}); });
    }},

    turntable: {
      title: 'Turntable', about: 'A record with the loudness of the whole piece in its grooves, so that loud passages look different from quiet ones.',
      reads: 'One turn is one bar, and the white mark points up on every first beat. The needle stands at the present second of the piece.',
      body: 'maize', w: 6, h: 6, make(m) {
      const C = [-.52, .2], P = [2.3, 1.95], R0 = 2.02, R1 = .86, L = 3.42, D = hypot(P[0] - C[0], P[1] - C[1]), axis = atan2(C[1] - P[1], C[0] - P[0]);
      const lean = t => { const r = mix(R0, R1, place(t) / Music.duration); return (axis + acos((D * D + L * L - r * r) / (2 * D * L))) * deg; };
      m.s.solid({shape: front(m), z: [-1, .95], bevel: .085, mat: m.body});
      m.s.lathe({path: [[2.36, .9], [2.36, .99], [2.3, .99]], r: .02, seg: 96, at: [...C, 0], mat: 'rubber'});
      m.s.lathe({path: [[2.3, .95], [2.3, 1.15], [2.1, 1.22], [2.06, 1.22], [2.06, 1.1]], r: .025, seg: 120, at: [...C, 0], mat: 'turned'});
      m.s.lathe({path: [[2.05, 1.18], [2.05, 1.25], [0, 1.25]], r: .02, seg: 120, at: [...C, 0], mat: 'vinyl'});
      // One turn in a bar, so the mark on the label points up on every first beat.
      m.move([...C, 1.25], t => ({rz: -360 * t / BAR}), g => { g.lathe({path: [[.7, 0], [.7, .012], [0, .012]], r: .006, seg: 72, mat: 'label'}); range(60, i => { const a = i / 60 * 2 * PI; g.box({w: .1, h: .06, r: .02, z: [0, .012], bevel: .006, n: 2, at: [2.2 * cos(a), 2.2 * sin(a), -.075], turn: [0, 19 * cos(a), a * deg], mat: 'pit'}); }); }, C);
      m.dot(...C, .52, {fill: 0, width: .02, color: '#1b1b1c'}); m.box(C[0] - .05, C[1] + .2, .1, .5, '#f4f1ea'); m.text('30', C[0] - .3, C[1] - .07, {size: .2, align: 'center'}); m.text('RPM', C[0] + .3, C[1] - .06, {size: .14, align: 'center'});
      m.s.lathe({path: [[.06, 1.2], [.06, 1.42], [0, 1.42]], r: .05, seg: 24, at: [...C, 0], mat: 'chrome'});
      // The arm.
      m.s.lathe({path: [[.56, .9], [.56, 1.06], [.4, 1.06], [.4, 1.42], [0, 1.42]], r: .05, seg: 64, at: [...P, 0], mat: 'graphite'});
      m.move([...P, 1.68], t => ({rz: lean(t)}), g => {
        g.lathe({path: [[.27, -.26], [.27, .14], [0, .14]], r: .06, seg: 48, mat: 'turned'}); g.lathe({path: [[.12, .1], [.12, .2], [0, .2]], r: .03, seg: 32, mat: 'rubber'});
        g.tube({points: [[-.75, 0, 0], [0, 0, 0], [1.4, 0, 0], [2.4, 0, -.02], [2.75, -.02, -.05], [2.98, -.1, -.12]], radius: .062, mat: 'steel'});
        g.lathe({path: [[.23, 0], [.23, .5], [0, .5]], r: .05, seg: 40, at: [-.42, 0, 0], turn: [0, -90, 0], mat: 'rubber'});
        g.box({w: .62, h: .28, r: .06, z: [-.1, .02], bevel: .03, crown: .2, at: [3.2, -.19, -.17], turn: [0, 2, -22], mat: 'black'}); g.box({w: .2, h: .05, r: .02, z: [-.02, .02], bevel: .01, at: [3.2, .03, -.18], turn: [0, 0, 50], mat: 'steel'});
        g.box({w: .3, h: .2, r: .03, z: [-.12, 0], bevel: .02, at: [3.27, -.22, -.26], turn: [0, 0, -22], mat: 'white'});
      });
      m.s.lathe({path: [[.3, .9], [.3, 1.12], [0, 1.12]], r: .05, seg: 48, at: [2.35, -2.35, 0], mat: 'turned'}); m.s.lathe({path: [[.36, .9], [.36, .97], [.3, .97]], r: .02, seg: 48, at: [2.35, -2.35, 0], mat: 'rubber'});
      m.text('START', 2.35, -1.86, {size: .15, align: 'center'}); m.text('ONE TURN  =  ONE BAR', -2.72, -2.72, {size: .15});
    }},

    tape: {
      title: 'Tape machine', about: 'Two reels that carry the whole piece: what is left on one, what has been played on the other. The fuller one turns slower, because the tape runs at one speed.',
      reads: 'How far the piece has come. The key that is down says whether the wall is running.',
      body: 'putty', w: 6, h: 5, out: -0.15, make(m) {
      const X = 1.43, Y = .74, R = 1.3, LOW = .5, HIGH = 1.16, G = [2.42, -1.12], g0 = .15, v = 2.1;
      const pack = (t, side) => { const k = place(t) / Music.duration; return sqrt(mix(LOW ** 2, HIGH ** 2, side < 0 ? 1 - k : k)); }, rate = (HIGH ** 2 - LOW ** 2) / Music.duration;
      m.s.solid({shape: front(m), z: [-1, .95], bevel: .085, mat: m.body});
      m.s.flat({shape: rect(5.5, 3.02, .2, 0, Y - .03), z: .951, mat: m.body});
      for (const s of [-1, 1]) {
        m.s.lathe({path: [[1.36, .94], [1.36, .97], [0, .97]], r: .015, seg: 96, at: [s * X, Y, 0], mat: 'graphite'});
        m.move([s * X, Y, 1.05], t => ({sx: pack(t, s), sy: pack(t, s)}), g => g.lathe({path: [[1, -.05], [1, .2], [0, .2]], r: .02, seg: 96, mat: 'oxide'}));
        // Both reels turn the same way. The fuller one turns slower, because the tape runs at one speed.
        m.move([s * X, Y, 1.27], t => ({rz: (s < 0 ? -1 : 1) * 2 * v * pack(t, s) / rate * deg % 360}), g => {
          const wing = k => { const a0 = (k * 120 + 22) / deg, a1 = (k * 120 + 98) / deg, arc = (r, a, b) => range(12, i => { const a_ = mix(a, b, i / 11); return [r * cos(a_), r * sin(a_)]; }); return round([...arc(1.14, a0, a1), ...arc(.5, a1 - .06, a0 + .06)], .09, {n: 3}); };
          g.solid({shape: circle(R, 96), holes: range(3, wing), z: [0, .07], bevel: .022, n: 3, mat: 'white'});
          g.lathe({path: [[.36, .05], [.36, .17], [0, .17]], r: .035, seg: 64, mat: s < 0 ? 'graphite' : 'vermilion'});
          g.solid({shape: round(range(6, k => { const a = k * PI / 3, r = k % 2 ? .075 : .24; return [r * cos(a), r * sin(a)]; }).flatMap(([x, y], k) => { if (k % 2) return [[x, y]]; const a = k * PI / 3, w = .055; return [[x + w * sin(a), y - w * cos(a)], [x - w * sin(a), y + w * cos(a)]]; }), .03), z: [.15, .25], bevel: .025, mat: 'steel'});
        });
        // The tape from the reel to the guide: the line that touches both circles.
        const end = t => { const r = pack(t, s), dx = s * (G[0] - X), dy = G[1] - Y, d = hypot(dx, dy), k = (r - g0) / d, q = s * sqrt(1 - k * k), n = [(dx * k - dy * q) / d, (dy * k + dx * q) / d]; return {n, r, a: atan2(dy + n[1] * (g0 - r), dx + n[0] * (g0 - r)), l: d * abs(q)}; };
        m.move([s * X, Y, 1.05], t => { const {a, n, r, l} = end(t); return {x: n[0] * r, y: n[1] * r, rz: a * deg, sx: l}; }, g => g.box({w: 1, h: .022, x: .5, r: .008, z: [0, .18], bevel: .005, n: 1, mat: 'oxide'}));
        m.s.lathe({path: [[.19, .94], [.19, 1.03], [g0 - .012, 1.03], [g0 - .012, 1.25], [.19, 1.25], [.19, 1.33], [0, 1.33]], r: .015, seg: 40, at: [s * G[0], G[1], 0], mat: 'turned'});
        m.s.box({x: s * 1.75, y: G[1] - g0 - .01, w: 1.36, h: .022, r: .008, z: [1.05, 1.23], bevel: .005, mat: 'oxide'});
      }
      m.s.box({x: 0, y: -1.24, w: 2.2, h: .62, r: .1, z: [.9, 1.42], bevel: .07, crown: .07, mat: 'black'}); m.s.box({x: 0, y: -1.24, w: 1.5, h: .03, r: .01, z: [1.4, 1.43], bevel: .01, mat: 'steel'});
      // Stop, back, play, forward. The key that is down is the state the wall is in.
      range(4, i => { const x = (i - 1.5) * .74, key = g => g.box({w: .68, h: .5, r: .06, z: [.8, 1.2], bevel: .05, crown: .14, mat: ['vermilion', 'bone', 'graphite', 'bone'][i], at: i % 2 ? [x, -2, 0] : [0, 0, 0]}); i % 2 ? key(m.s) : m.move([x, -2, 0], () => ({z: (i === 2) === Wall.running ? -.15 : 0}), key, [x, -2]); });
      const ink = {color: '#1b1b1c'}, y = -2; m.box(-1.11 - .09, y - .09, .18, .18, '#f4f1ea'); m.triangles([[-.3, 1], [-.46, 1]], y, -1, ink.color); m.triangles([[.31, 1]], y, 1, '#f4f1ea'); m.triangles([[1.05, 1], [1.21, 1]], y, 1, ink.color);
      m.text('LEFT', -2.72, -2.12, {size: .15}); m.text('PLAYED', 2.72, -2.12, {size: .15, align: 'right'});
    }},

    steps: {
      title: 'Step sequencer', about: 'Five rows of sixteen soft pads that glow from inside.',
      reads: 'The notes of `open`, `closed`, `rim`, `clap` and `kick` in the present bar. Brightness is velocity, and the lamp above is the running sixteenth.',
      body: 'graphite', w: 8, h: 3, out: -0.2, make(m) {
      const rows = [['open', 'OPEN'], ['closed', 'HAT'], ['rim', 'RIM'], ['clap', 'CLAP'], ['kick', 'KICK']], x = i => -2.66 + i * .404 + Math.floor(i / 4) * .09, y = r => .9 - r * .468;
      m.s.solid({shape: front(m), z: [-1, .85], bevel: .085, mat: m.body});
      rows.forEach(([part, name], r) => { m.text(name, -3.72, y(r) - .055, {size: .16});
        range(16, i => { const shape = {at: [x(i), y(r), 0], w: .35, h: .37, r: .07, z: [.82, .99], bevel: .05, crown: .16, n: 3};
          m.s.box({...shape, mat: 'silicone'});
          m.glow(t => { const v = pattern(part, bar(t))[i], age = t - bar(t) * BAR - i * BAR / 16; return {glow: v && (.34 + .26 * v + (age >= -.01 ? .5 * Math.exp(-age * 5) : 0))}; }, g => g.box({...shape, mat: 'amber'})); }); });
      range(16, i => { Parts.led(m, x(i), 1.24, .85, .045, t => { const d = (t / BAR * 16 - i + 32) % 16; return d < 1 ? 1 : Math.exp(-(d - 1) * 2.5); }, {mat: 'vfd', off: 'lens'}); if (i % 4 === 0) m.text(String(i / 4 + 1), x(i) + .15, 1.19, {size: .14}); });
    }},

    mixer: {
      title: 'Mixer', about: 'Six long faders with a red lamp above each.',
      reads: 'The loudness of `kick`, `clap`, `closed`, `bass`, `felt` and `pad` over 0.4 seconds. The lamps show it at once.',
      body: 'bone', w: 4, h: 5, out: 0.05, make(m) {
      const rows = [['kick', 'KICK'], ['clap', 'CLAP'], ['closed', 'HAT'], ['bass', 'BASS'], ['felt', 'FELT'], ['pad', 'PAD']], x = i => (i - 2.5) * .62, LOW = -1.62, HIGH = 1.3;
      m.s.solid({shape: front(m), holes: rows.map((_, i) => rect(.1, HIGH - LOW + .5, .045, x(i), (HIGH + LOW) / 2)), z: [-1, 1.15], bevel: .085, mat: m.body}); m.s.flat({shape: rect(3.6, 3.7, .1, 0, -.16), z: .7, mat: 'pit'});
      rows.forEach(([part, name], i) => {
        m.move([x(i), 0, 1.15], t => ({y: mix(LOW, HIGH, level(part, t, .4))}), g => {
          g.box({w: .06, h: .3, r: .02, z: [-.3, .08], bevel: .01, mat: 'steel'}); g.solid({shape: rect(.44, .66, .105), z: [.05, .36], draft: .05, bevel: .05, crown: .2, mat: i ? 'graphite' : 'vermilion'}); g.box({w: .36, h: .04, r: .015, z: [.3, .37], bevel: .008, mat: 'white'}); });
        range(11, k => m.line(x(i) - .24, mix(LOW, HIGH, k / 10), x(i) - .24 + (k % 5 ? .07 : .12), mix(LOW, HIGH, k / 10), {width: k % 5 ? .013 : .022}));
        m.text(name, x(i), -2.26, {size: .15, align: 'center'});
        Parts.led(m, x(i), 2.08, 1.15, .065, t => level(part, t, .04) ** 1.5);
      });
    }},

    scope: {
      title: 'Oscilloscope', about: 'A picture tube with a wave on it, five milliseconds to a division, and two knobs.',
      reads: 'The `bass`: its pitch is the number of waves, its loudness is their height. The two knobs show the same two numbers.',
      body: 'petrol', w: 5, h: 4, out: 0.25, make(m) {
      const X = -.5, W = 3.3, H = 2.8, note = t => last('bass', t)?.[2] ?? 36, hertz = t => 440 * 2 ** ((note(t) - 69) / 12), loud = t => level('bass', t, .05);
      m.s.solid({shape: front(m), holes: [rect(W, H, .5, X, .1)], z: [-1, 1.45], bevel: .085, mat: m.body});
      m.s.solid({shape: rect(W + .22, H + .22, .58, X, .1), holes: [rect(W - .14, H - .14, .42, X, .1)], z: [1.3, 1.6], bevel: .07, mat: 'rubber'});
      const tube = {cx: X, cy: .1, w: W, h: H, z: 1.12, rise: .3}; m.s.screen({...tube, mat: 'tube'}); m.glow(t => ({glow: 1, data: [hertz(t) * .05, loud(t)]}), g => g.screen({...tube, mat: 'trace'}));
      for (let i = -5; i <= 5; i++) m.line(X + i * .29, -1.05, X + i * .29, 1.25, {width: i ? .009 : .016, color: '#1f3f3a'}); for (let i = -4; i <= 4; i++) m.line(X - 1.45, .1 + i * .29, X + 1.45, .1 + i * .29, {width: i ? .009 : .016, color: '#1f3f3a'});
      const knob = (y, name, f) => { m.move([1.83, y, 1.45], t => ({rz: -f(t)}), g => { g.lathe({path: [[.3, 0], [.3, .08], [.24, .08], [.22, .4], [0, .4]], r: .035, seg: 72, ripple: (a, r, z) => r > .1 && z > .09 && z < .38 ? 1 + .03 * cos(a * 18) : 1, mat: 'bone'}); g.box({w: .045, h: .2, y: .11, r: .015, z: [.38, .41], bevel: .008, mat: 'pit'}); });
        range(11, k => { const a = (k - 5) * 27 / deg; m.line(1.83 + .37 * sin(a), y + .37 * cos(a), 1.83 + .43 * sin(a), y + .43 * cos(a), {width: .018}); }); m.text(name, 1.83, y - .56, {size: .15, align: 'center'}); };
      knob(1.08, 'PITCH', t => mix(-135, 135, clamp((note(t) - 28) / 24))); knob(-.22, 'LEVEL', t => mix(-135, 135, level('bass', t, .15)));
      m.text('BASS', -2.24, -1.7, {size: .15}); m.text('5 MS', 1.14, -1.7, {size: .15, align: 'right'}); screw(m, 1.83, -1.4, 1.45, .1);
    }},

    counter: {
      title: 'Counter', about: 'Cool figures behind dark glass.',
      reads: 'Bar, beat and sixteenth, counted from the start of the piece.',
      body: 'black', w: 4, h: 2, out: -0.1, make(m) {
      m.s.solid({shape: front(m), holes: [rect(3.5, 1.16, .12, 0, .14)], z: [-1, .8], bevel: .085, mat: m.body});
      m.s.flat({shape: rect(3.56, 1.22, .1, 0, .14), z: .66, mat: 'glass'});
      m.glow(t => ({glow: 1, data: [bar(t) + 1, Math.floor(step(t) / 4) + 1, step(t) % 4 + 1]}), g => g.flat({shape: rect(3.5, 1.16, .1, 0, .14), z: .662, mat: 'digits'}));
      const o = {size: .15, align: 'center'}; m.text('BAR', -.88, -.77, o); m.text('BEAT', .52, -.77, o); m.text('STEP', 1.3, -.77, o);
    }},

    meter: {
      title: 'Level meter', about: 'A thin needle over a printed scale that is lit from inside.',
      reads: 'The loudness of all parts together over 0.3 seconds.',
      body: 'stone', w: 4, h: 3, out: 0.05, make(m) {
      const O = [0, -1.28], A = 46, turn = t => mix(A, -A, clamp(all(t) * .95));
      m.s.solid({shape: front(m), holes: [rect(3.4, 1.85, .14, 0, .3)], z: [-1, 1.3], bevel: .085, mat: m.body});
      m.s.flat({shape: rect(3.5, 1.95, .1, 0, .3), z: .8, mat: 'dial'});
      const at = d => mix(A, -A, .72 * 10 ** (d / 20)) / deg, p = (r, a) => [O[0] - r * sin(a), O[1] + r * cos(a)], ink = '#1b1b1c', red = '#c92a10';
      m.arc(...O, 1.72, at(-40), at(0), {width: .025, color: ink}); m.arc(...O, 1.75, at(0), at(2.6), {width: .085, color: red});
      for (const d of [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2]) { const a = at(d), c = d > 0 ? red : ink; m.line(...p(1.72, a), ...p(1.86, a), {width: .022, color: c}); const [x, y] = p(1.98, a); if (![-2, 2].includes(d)) m.text(String(abs(d)), x, y - .05, {size: .15, align: 'center', color: c}); }
      m.text('LEVEL', 0, -.12, {size: .2, align: 'center', color: ink}); m.text('ALL PARTS', 0, -.34, {size: .11, align: 'center', color: ink});
      m.move([...O, 1], t => ({rz: turn(t)}), g => g.box({w: .026, h: 1.62, y: 1.03, r: .01, z: [0, .03], bevel: .008, n: 2, mat: 'pit'}));
      m.s.box({y: -.72, w: 3.5, h: .26, r: .03, z: [.8, 1.22], bevel: .04, mat: 'black'}); m.glow(() => ({glow: 1}), g => g.flat({shape: rect(3.4, 1.85, .14, 0, .3), z: 1.235, mat: 'pane'}));
      screw(m, 0, -1.03, 1.3, .1); for (const s of [-1, 1]) screw(m, s * 1.72, -1.2, 1.3, .07);
    }},

    speaker: {
      title: 'Loudspeaker', about: 'A paper cone in a rubber ring, with a turned metal cap.',
      reads: 'The `kick` moves the cone out and in.',
      body: 'bone', w: 4, h: 4, out: 0.3, make(m) {
      m.s.solid({shape: front(m), holes: [circle(1.56, 96)], z: [-1, 1.2], bevel: .085, mat: m.body});
      m.s.lathe({path: [[1.76, 1.15], [1.76, 1.3], [1.56, 1.3], [1.5, 1.18]], r: .035, seg: 96, mat: 'black'}); m.s.flat({shape: circle(1.6, 48), z: .3, mat: 'pit'});
      m.s.lathe({path: [[1.54, 1.05], [1.54, 1.33], [1.18, 1.33], [1.18, 1.05]], r: .17, seg: 96, mat: 'rubber'});
      m.move([0, 0, 1.13], t => ({z: .28 * level('kick', t, .03) - .13}), g => { g.lathe({path: [[1.25, 0], [.42, -.52]], r: 0, seg: 96, mat: 'cone'}); g.lathe({side: dome(.5, .16, -.47), seg: 64, mat: 'turned'}); });
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) screw(m, a * 1.62, b * 1.62, 1.2, .11);
    }},

    metronome: {
      title: 'Metronome', about: 'A pendulum with a brass weight that sits at the tempo of the piece.',
      reads: 'One swing to a beat.',
      body: 'bone', w: 3, h: 4, out: -0.2, make(m) {
      const O = [0, -1.38], tempo = 60 / BEAT, height = b => mix(2.72, .95, (b - 40) / 168), A = 21;
      m.s.solid({shape: front(m), z: [-1, .7], bevel: .085, mat: m.body});
      m.s.solid({shape: round([[-1.12, -1.72], [1.12, -1.72], [.52, 1.72], [-.52, 1.72]], .16), holes: [round([[-.3, -.75], [.3, -.75], [.24, 1.5], [-.24, 1.5]], .05)], z: [.6, 1.16], draft: .04, bevel: .07, mat: 'vermilion'});
      m.s.flat({shape: rect(.7, 2.4, .02, 0, .36), z: .95, mat: 'bone'});
      for (let b = 40; b <= 208; b += b < 60 ? 4 : b < 120 ? 6 : 8) { const y = O[1] + height(b), big = [40, 60, 90, 120, 160, 200].includes(b); m.line(-.19, y, big ? -.06 : -.12, y, {width: .014}); if (big) m.text(String(b), .2, y - .035, {size: .1, align: 'right'}); }
      m.s.lathe({path: [[.2, 1.12], [.2, 1.24], [0, 1.24]], r: .04, seg: 40, at: [...O, 0], mat: 'turned'});
      m.move([...O, 1.34], t => ({rz: A * cos(PI * t / BEAT)}), g => { g.lathe({path: [[.028, 0], [.028, 2.96], [0, 2.98]], r: .02, seg: 20, turn: [-90, 0, 0], mat: 'steel'}); g.lathe({path: [[.12, -.1], [.12, .06], [0, .06]], r: .03, seg: 40, mat: 'turned'}); g.solid({shape: round([[-.2, -.2], [.2, -.2], [.29, .2], [-.29, .2]], .05), z: [-.06, .15], bevel: .055, n: 6, crown: .12, at: [0, height(tempo), 0], mat: 'brass'}); g.lathe({path: [[.07, .1], [.07, .2], [0, .2]], r: .02, seg: 32, at: [0, height(tempo), 0], mat: 'gold'}); g.box({w: .1, h: .018, r: .006, z: [.19, .204], bevel: .003, n: 1, at: [0, height(tempo), 0], turn: [0, 0, 35], mat: 'pit'}); });
    }},

    eye: {
      title: 'Tuning eye', about: 'A green eye with a dark wedge in its light.',
      reads: 'The wedge closes as the `pad` grows.',
      body: 'graphite', w: 2, h: 2, out: 0.35, make(m) {
      m.s.solid({shape: front(m), holes: [circle(.7, 64)], z: [-1, 1], bevel: .085, mat: m.body});
      m.s.lathe({path: [[.7, 1.05], [.64, .9]], r: .01, seg: 72, mat: 'black'}); Parts.rim(m, .745, .07, 1.03);
      m.s.lathe({side: dome(.68, .2, .88, 12), seg: 64, mat: 'tube'}); m.glow(t => ({glow: 1, data: [level('pad', t, .12)]}), g => g.lathe({side: dome(.68, .2, .88, 12), seg: 64, mat: 'eye'}));
      m.text('PAD', -.82, -.84, {size: .15});
    }},

    note: {
      title: 'Note dial', about: 'A black pointer among the names of the twelve notes.',
      reads: 'It points at the name of the last note of the `bass`.',
      body: 'bone', w: 2, h: 2, out: 0.5, make(m) {
      m.s.solid({shape: front(m), z: [-1, .75], bevel: .085, mat: m.body});
      const turn = t => { const n = last('bass', t); if (!n) return 0; const was = last('bass', n[0] - .01) ?? n, a = was[2] * 30, b = n[2] * 30, d = ((b - a) % 360 + 540) % 360 - 180; return -(a + d * ease((t - n[0]) / .11)); };
      m.move([0, 0, .75], t => ({rz: turn(t)}), g => { g.lathe({path: [[.5, 0], [.5, .1], [.4, .13], [.36, .5], [0, .5]], r: .04, seg: 90, ripple: (a, r, z) => r > .1 && z > .15 && z < .47 ? 1 + .025 * cos(a * 20) : 1, mat: 'black'}); g.box({w: .05, h: .34, y: .17, r: .015, z: [.48, .51], bevel: .008, mat: 'white'}); g.box({w: .05, h: .1, y: .44, r: .015, z: [.08, .135], bevel: .008, mat: 'white'}); });
      names.forEach((n, i) => { const a = i * PI / 6; m.text(n, .74 * sin(a), .74 * cos(a) - .055, {size: .16, align: 'center'}); });
    }},

    patch: {
      title: 'Patch bay', about: 'Three cables that say which part the scope, the eye and the loudspeaker listen to.',
      reads: 'The lamps burn as loud as `kick`, `bass` and `pad` play.',
      body: 'stone', w: 2, h: 3, out: -0.1, make(m) {
      const from = [['kick', 'KICK'], ['bass', 'BASS'], ['pad', 'PAD']], to = ['SCOPE', 'EYE', 'CONE'], cords = [[2, 'cord', 1.75, -.1], [0, 'cordBlue', 1.22, -.16], [1, 'cordWhite', 1.3, -.24]], y = i => .72 - i * .88, X = .48, o = {size: .135};
      m.s.solid({shape: front(m), z: [-1, .7], bevel: .085, mat: m.body});
      for (const i of [0, 1, 2]) {
        for (const s of [-1, 1]) m.s.lathe({path: [[.25, .68], [.25, .75], [.17, .79], [.17, .72], [0, .72]], r: .018, seg: 40, at: [s * X, y(i), 0], mat: 'steel'});
        m.text(from[i][1], -.86, y(i) + .31, o); m.text(to[i], .86, y(i) + .31, {...o, align: 'right'});
        const [k, mat, z, sag] = cords[i], A = [-X, y(i)], B = [X, y(k)], mid = (u, d) => [mix(A[0], B[0], u), mix(A[1], B[1], u) + d];
        for (const [x, yy] of [A, B]) { m.s.lathe({path: [[.145, .72], [.145, 1.02], [.1, 1.08], [.085, 1.16], [0, 1.16]], r: .025, seg: 32, at: [x, yy, 0], mat}); }
        m.s.tube({points: [[...A, 1.1], [A[0] + .02, A[1], 1.22], [...mid(.16, sag * .5), z], [...mid(.5, sag), z + .06], [...mid(.84, sag * .5), z], [B[0] - .02, B[1], 1.22], [...B, 1.1]], radius: .062, mat});
        Parts.led(m, -.84, y(i), .7, .04, t => level(from[i][0], t, .04) ** 1.5);
      }
    }},

    power: {
      title: 'Switch', about: 'A rocker and a red lamp. They show whether the wall is running.',
      reads: null,
      body: 'black', w: 2, h: 1, make(m) {
      m.s.solid({shape: front(m), z: [-1, .55], bevel: .085, mat: m.body});
      Parts.led(m, -.45, 0, .55, .17, () => Wall.running ? 1 : 0, {rim: 'chrome'});
      m.s.box({x: .4, w: .74, h: .46, r: .08, z: [.4, .62], bevel: .03, mat: 'dark'});
      m.move([.4, 0, .66], () => ({ry: Wall.running ? 9 : -9}), g => g.box({w: .64, h: .36, r: .05, z: [-.12, .06], bevel: .04, crown: .1, mat: 'bone'}), [.4, 0]); m.box(.235, -.07, .024, .14, Look.ink('bone')); m.dot(.56, 0, .06, {width: .024, color: Look.ink('bone')});
    }},
  };
})();
