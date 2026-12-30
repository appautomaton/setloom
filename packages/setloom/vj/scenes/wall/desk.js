/* SPDX-License-Identifier: AGPL-3.0-only */
// What lies on a table: a controller with a pad for every sixteenth of eight parts, a small keyboard, pedals, and the things between them.
Object.assign(Modules, (() => {
  const {rect, circle, round} = Mesh, {BEAT, BAR, FROM, LOOP, clamp, mix, ease, level, last, bar, step, pattern, hit, count, glide, press} = Music, {sin, cos, PI, hypot, exp, floor, min, max, abs} = Math, {range, dome, ball, torus, body, well, screw, screws, ticks, knob, led, keys} = Parts, SWEEP = 135, small = {size: .105, align: 'center'};
  const ROWS = [['kick', 'glowA'], ['clap', 'glowB'], ['rim', 'glowC'], ['closed', 'glowD'], ['open', 'glowE'], ['bass', 'glowF'], ['felt', 'glowG'], ['pad', 'glowH']];
  return {
    grid: {
      title: 'Pad controller', about: 'Eight rows of sixteen glowing pads, a long display and eight knobs with rings of light.',
      reads: 'Eight parts in the present bar, a colour for each. A note waits as a faint light and flares when it is played. The display shows all sixteen bars and where we are, the knobs the loudness.',
      w: 13, h: 10, body: 'black', make(m) {
      const S = .745, x = i => (i - 7.5) * S, y = r => -4.18 + r * S; m.s.solid({shape: rect(12.9, 9.9, .42), holes: [rect(11.9, 1.06, .1, 0, 2.62)], z: [-1, .85], bevel: .09, lip: .03, mat: m.body}); m.s.flat({shape: rect(12, 1.2, .05, 0, 2.62), z: .74, mat: 'glass'});
      ROWS.forEach(([part, mat], r) => range(16, i => { const shape = {at: [x(i), y(r), 0], w: .665, h: .665, r: .08, z: [.8, 1.0], bevel: .055, crown: .1, n: 4}; m.s.box({...shape, mat: 'padOff'});
        m.glow(t => { const v = pattern(part, bar(t))[i], s = t / BAR * 16, d = (s - i + 32) % 16, here = d < 1 ? .10 : 0; return {glow: v ? .30 + .12 * v + (floor(s + 1e-3) % 16 >= i ? .75 * exp(-d * .55) : 0) : here}; }, g => g.box({...shape, mat})); }));
      // Four bars of the music, and a line where we are.
      m.score(ROWS.map(([p]) => p)); m.glow(t => ({glow: 1, sx: 5.9, sy: .5, data: [(t - FROM) / LOOP]}), g => g.flat({shape: rect(2, 2, .001), mat: 'score'}), [0, 2.62, .742]);
      ROWS.forEach(([part], i) => { const kx = (i - 3.5) * 1.49; knob(m, {x: kx, y: 4.02, r: .3, h: .34, z: .85, mat: 'graphite', mark: 'white', f: t => mix(-SWEEP, SWEEP, level(part, t, .25))}); });
      ROWS.forEach(([part, mat], i) => { const kx = (i - 3.5) * 1.49; range(11, k => { const a = (k - 5) * 27 / 180 * PI, spot = {path: [[.026, .84], [.026, .87], [0, .875]], r: .006, seg: 10, at: [kx + .47 * sin(a), 4.02 + .47 * cos(a), 0]}; m.glow(t => ({glow: level(part, t, .12) * 10.5 > k ? 1 : .06}), g => g.lathe({...spot, mat})); }); });
    }},

    compact: {
      title: 'Keyboard', about: 'Two octaves of keys with four knobs and a small display.',
      reads: 'The notes of `tile` and `felt`. The knobs are the loudness of `felt`, `pad`, `tile` and `dub`, the display is the loudness of `felt`, and the lamps count the beats.',
      w: 10, h: 5, body: 'white', accent: 'vermilion', make(m) {
      const TOP = 1.05; body(m, TOP, {shape: rect(9.9, 4.9, .3), holes: [rect(9.42, 3.4, .07, 0, -.52), rect(1.9, .62, .08, 3.62, 1.78)]}); well(m, rect(9.6, 4.6, .1), .3); m.s.flat({shape: rect(2, .75, .05, 3.62, 1.78), z: TOP - .1, mat: 'glass'});
      keys(m, {low: 60, high: 84, width: 9.36, back: 1.15, long: 3.32, top: TOP - .04, press}); [['felt', m.accent], ['pad', 'black'], ['tile', 'black'], ['dub', 'black']].forEach(([part, mat], i) => knob(m, {x: -4.3 + i * .82, y: 1.8, r: .24, h: .27, z: TOP, mat, f: t => mix(-SWEEP, SWEEP, level(part, t, .25))}));
      m.glow(t => { const s = floor(t / BAR * 16 + 1e-3), pack = [0, 0, 0, 0]; for (let i = 0; i < 20; i++) pack[i / 5 | 0] += min(7, floor(level('felt', min((s - 18 + i) * BAR / 16, t), .1) * 7.4)) * 8 ** (i % 5); return {glow: 1, sx: .86, sy: .24, data: pack}; }, g => g.flat({shape: rect(2, 2, .001), mat: 'history'}), [3.62, 1.78, TOP - .098]);
      range(3, i => led(m, -.72 + i * .3, 1.8, TOP, .05, t => step(t) >> 2 === i || step(t) >> 2 === 3 && i === 2 ? .9 : 0));
    }},

    pedal: {
      title: 'Pedal', about: 'An effect pedal with three knobs, a lamp and a foot switch.',
      reads: 'Loudness, pitch and velocity of its part turn the three knobs. The lamp burns as loud as the part plays.',
      w: 3, h: 5, body: 'vermilion', part: 'pad', accent: 'white', make(m) {
      const Z = 1.15; m.s.solid({shape: rect(2.8, 4.7, .3), z: [-1, Z], bevel: .14, mat: m.body}); [[-.78, 1.62], [.78, 1.62], [0, .86]].forEach(([x, y], i) => { knob(m, {x, y, r: .31, h: .3, z: Z, mat: m.accent, f: i === 0 ? t => mix(-SWEEP, SWEEP, level(m.part, t, .3)) : i === 1 ? t => glide(m.part, t, n => mix(-SWEEP, SWEEP, clamp((n[2] - 30) / 50))) : t => glide(m.part, t, n => mix(-SWEEP, SWEEP, clamp((n[3] - 30) / 90)))}); ticks(m, x, y, .41, .46, 7, {width: .015}); });
      led(m, 0, -.32, Z, .09, t => .12 + 1.2 * level(m.part, t, .06), {rim: 'chrome'});
      m.text({pad: 'CHORUS', felt: 'DELAY', tile: 'TAPE', bass: 'FUZZ', dub: 'ECHO'}[m.part] ?? m.part.toUpperCase(), 0, -.86, {size: .24, align: 'center', space: .12}); m.s.lathe({path: [[.42, Z - .02], [.42, Z + .12], [.26, Z + .12]], r: .02, seg: 6, at: [0, -1.55, 0], mat: 'steel'}); m.s.lathe({side: [[.27, Z, 1, 0], ...dome(.27, .07, Z + .34, 8)], seg: 40, at: [0, -1.55, 0], mat: 'chrome'});
      for (const s of [-1, 1]) { m.s.lathe({path: [[.2, -.12], [.2, .16], [.13, .16], [.13, .5], [0, .5]], r: .02, seg: 28, at: [s * 1.4, .55, .5], turn: [0, s * 90, 0], mat: s > 0 ? 'steel' : 'steel'}); m.s.lathe({path: [[.17, .4], [.17, 1.0], [.1, 1.1], [.07, 1.2], [0, 1.2]], r: .03, seg: 28, at: [s * 1.4, .55, .5], turn: [0, s * 90, 0], mat: 'black'}); }
    }},

    cup: {
      title: 'Coffee', about: 'A cup of coffee on a saucer, with a spoon.',
      reads: null,
      w: 5, h: 5, body: 'white', make(m) {
      m.s.lathe({side: [[1.0, .02, -.3, .3], [2.0, .2, .4, .9], [2.12, .26, .5, .85], [2.1, .31, -.2, 1], [1.95, .29, -.35, .93], [1.2, .14, -.12, .99], [.9, .12, 0, 1], [0, .12, 0, 1]], seg: 128, mat: m.body});
      m.s.lathe({side: [[.72, .12, 1, 0], [.95, .3, .8, -.5], [1.22, .8, .95, -.3], [1.3, 1.36, 1, -.08], [1.29, 1.42, .7, .7], [1.255, 1.44, 0, 1], [1.21, 1.42, -.7, .7], [1.19, 1.34, -1, .1], [1.12, .9, -.95, .3]], seg: 128, mat: m.body}); m.s.flat({shape: circle(1.17, 96), z: 1.12, mat: 'coffee'}); m.s.lathe({path: [[1.17, 1.115], [1.17, 1.128], [1.09, 1.125]], r: .004, seg: 96, mat: 'crema'});
      m.s.tube({points: [[1.1, -.42, 1.1], [1.55, -.62, 1.18], [1.98, -.86, 1.0], [1.98, -.98, .72], [1.6, -.76, .5], [1.0, -.42, .52]], radius: .115, seg: 24, step: 14, mat: m.body});
      // The spoon: a bowl and a handle, lying beside the cup.
      m.s.tube({points: [[-1.6, 1.3, .46], [-1.68, .6, .44], [-1.72, -.1, .42], [-1.7, -.62, .36]], radius: .05, seg: 18, mat: 'steel'}); m.s.solid({shape: range(40, i => { const a = i / 40 * 2 * PI, x = .23 * cos(a), y = .36 * sin(a), n = hypot(cos(a) / .23, sin(a) / .36); return [x, y, cos(a) / .23 / n, sin(a) / .36 / n]; }), z: [.3, .4], bevel: .05, crown: -.5, at: [-1.66, -.94, 0], turn: [0, 0, 6], mat: 'steel'});
    }},

    phones: {
      title: 'Headphones', about: 'Headphones with turned metal caps and a long cable.',
      reads: null,
      w: 8, h: 7, body: 'black', accent: 'steel', make(m) {
      const E = [[-2.3, -1.5, 14], [2.3, -1.5, -14]];
      m.s.tube({points: range(25, i => { const a = PI * (1 - i / 24); return [2.3 * cos(a), .1 + 2.7 * sin(a), .62]; }), radius: .15, seg: 28, step: 4, mat: 'rubber'}); m.s.tube({points: range(25, i => { const a = PI * (.86 - i / 24 * .72); return [2.3 * cos(a), .1 + 2.7 * sin(a), .64]; }), radius: .29, seg: 28, step: 4, mat: 'leather'});
      E.forEach(([x, y, turn], i) => { const s = i ? -1 : 1; m.s.lathe({side: torus(1.02, .34), seg: 96, at: [x, y, .38], mat: 'leather'}); m.s.lathe({path: [[1.2, .5], [1.2, .92], [0, .92]], r: .12, seg: 96, at: [x, y, 0], mat: m.body}); m.s.lathe({path: [[.98, .9], [.98, .97], [.9, .97]], r: .02, seg: 96, at: [x, y, 0], mat: 'steel'}); m.s.lathe({path: [[.88, .9], [.88, .945], [0, .945]], r: .02, seg: 96, at: [x, y, 0], mat: 'turned'});
        m.s.tube({points: range(15, k => { const a = PI * (-.02 + 1.04 * k / 14); return [x + 1.33 * cos(a), y + 1.33 * sin(a), .72]; }), radius: .06, seg: 16, step: 4, mat: 'steel'}); for (const e of [-1, 1]) m.s.lathe({path: [[.12, .55], [.12, .86], [0, .86]], r: .03, seg: 24, at: [x + e * 1.33, y, 0], mat: 'graphite'}); m.s.box({x, y: y + 1.5, w: .3, h: .5, r: .1, z: [.5, .86], bevel: .06, turn: [0, 0, 0], mat: 'graphite'}); });
      m.s.tube({points: [[-2.3, -2.6, .4], [-2.35, -3.3, .12], [-1.7, -4.2, .1], [-3.2, -5.6, .1], [-1.4, -7.4, .1], [-3, -9.5, .1]], radius: .075, step: 18, mat: 'rubber'});
    }},

    book: {
      title: 'Music book', about: 'An open page of music paper and a pencil. The notes on it are the melody of these bars.',
      reads: null,
      w: 7, h: 9, body: 'paper', make(m) {
      m.s.box({w: 6.7, h: 8.7, r: .12, z: [0, .2], bevel: .04, mat: 'leaf'}); m.s.box({x: .06, w: 6.45, h: 8.5, r: .05, z: [.15, .34], bevel: .02, mat: 'page'}); m.s.box({x: -3.12, w: .3, h: 8.7, r: .08, z: [.1, .4], bevel: .05, mat: 'black'});
      const ink = '#2a2622', G = .16, notes = [...Music.list('felt')].filter(n => n[0] >= FROM && n[0] < FROM + BAR * 14), y0 = l => 3.6 - l * 1.17;
      for (let l = 0; l < 7; l++) { for (let k = 0; k < 5; k++) m.line(-2.7, y0(l) - k * G, 2.95, y0(l) - k * G, {width: .016, color: 'rgba(42,38,34,.85)'}); for (const x of [-2.7, .12, 2.95]) m.line(x, y0(l), x, y0(l) - 4 * G, {width: .02, color: ink}); }
      for (const [t, , p] of notes) { const b = (t - FROM) / BAR, l = floor(b / 2), x = -2.5 + (b / 2 - l) * 5.4, white = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][p % 12] + 7 * floor(p / 12), y = y0(l) - 4 * G + (white - 37) * G / 2; if (y < -4.0) continue; m.dot(x, y, .075, {color: ink}); m.line(x + .066, y, x + .066, y + .44, {width: .018, color: ink}); }
      m.s.lathe({path: [[.13, 0], [.13, 5.0]], r: .001, seg: 6, at: [1.2, -3.6, .5], turn: [-90, 0, 0], mat: 'pencil'}); m.s.lathe({path: [[.13, 5.0], [.03, 5.5]], r: .001, seg: 24, at: [1.2, -3.6, .5], turn: [-90, 0, 0], mat: 'wood'}); m.s.lathe({path: [[.032, 5.48], [0, 5.62]], r: .001, seg: 16, at: [1.2, -3.6, .5], turn: [-90, 0, 0], mat: 'pit'}); m.s.lathe({path: [[.14, -.3], [.14, .02]], r: .01, seg: 32, at: [1.2, -3.6, .5], turn: [-90, 0, 0], mat: 'steel'}); m.s.lathe({path: [[0, -.62], [.13, -.62], [.13, -.28]], r: .05, seg: 32, at: [1.2, -3.6, .5], turn: [-90, 0, 0], mat: 'felt'});
    }},
  };
})());

// ---- The table. Everything has its own place and its own angle, a window with leaves is on the left, and the evening is blue.
Plans.tables = {
  wide: {w: 36.6, h: 23.6, free: true, ground: 'desk', sun: .16, leaves: [[-2, 4, -1.1, 1.5], [3, 13, -.9, 1.35], [10, 2, -1.9, 1.3], [20, 8.5, -1.2, 1.2], [27, 1, -2.2, 1.35], [6, 25, -.35, 1.3], [22, 25, -.6, 1.4], [35, 19, .5, 1.3]],
    items: [['grid', 11.3, 9.7], ['compact', .5, 15.7], ['tape/bone', .9, 9.7], ['gain/graphite/all/vermilion', 7.5, 9.7], ['pearl/putty/rim', 7.5, 13.0], ['pedal/maize/felt/black', 11.8, 3.7], ['pedal/vermilion/pad/white', 15.7, 3.7], ['pedal/mint/dub/black', 19.6, 3.7], ['mixer/white', 25.1, 9.7], ['field/graphite', 29.6, 9.7], ['cassette/bone//vermilion', 25.1, 15.2], ['cup', 1.6, 2.6, -20], ['phones', 26.4, 1.0, 12], ['book', 30.7, 14.7, -8]],
    cables: [['black', [18.2, 6.0], [17.8, 5.6], [18.4, 5.4], [18.0, 6.0]], ['cord', [22.4, 5.9], [24.6, 5.4], [24.9, 8.0], [26.4, 8.3], [26.6, 9.9]], ['cordWhite', [11.4, 5.9], [9.4, 5.2], [9.6, 8.4], [4.6, 7.4], [4.2, 9.9]], ['black', [20.8, 9.9], [20.9, 9.0], [23.6, 8.6], [24.0, 4], [23.4, -2]], ['black', [8.8, 15.9], [8.9, 15.2], [10.6, 15.2], [10.8, 8.2], [9.2, 2.4], [9.8, -2]], ['cord', [31.4, 9.9], [31.3, 9.0], [28.3, 8.9], [28.1, 9.9]]]},
  tall: {w: 19, h: 35, free: true, ground: 'desk', sun: .16, leaves: [[-2, 5, -1.1, 1.4], [8, 2, -1.7, 1.2], [-1, 20, -.9, 1.3], [12, 24, -.5, 1.2], [3, 35, -.4, 1.3], [18, 12, .4, 1.1]],
    items: [['grid', 3, 12.3], ['compact', .8, 23.2], ['tape/bone', .9, 29.2], ['cassette/bone//vermilion', 7.7, 29.2], ['mixer/white', 13.6, 23.2], ['gain/graphite/all/vermilion', 13.4, 29.2], ['pedal/maize/felt/black', 3.4, 6.3], ['pedal/vermilion/pad/white', 7.3, 6.3], ['pedal/mint/dub/black', 11.2, 6.3], ['cup', 13.6, .8, -20], ['phones', 1.2, -1.6, -8]],
    cables: [['cord', [14.0, 8.5], [16.6, 8], [17.4, 12], [17.6, 20], [15.6, 21.5], [15.4, 23.4]], ['cordWhite', [3.0, 8.5], [1.2, 8], [1, 12], [1.1, 20], [.4, 24], [.3, 28], [2, 29.4]], ['black', [9.4, 12.5], [9.4, 11.6], [16.8, 11.8], [18, 6], [20, 5]]]},
};
