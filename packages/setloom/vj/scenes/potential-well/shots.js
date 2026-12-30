/* SPDX-License-Identifier: AGPL-3.0-only */
// Potential Well, shot by shot. The song follows one molecule, HeH+, through its own calculation, and so does the picture.
// Bars are counted from 0. Red belongs to one thing only, the particle being asked about: the bond in the well, or one electron.
(() => {
  const {S, B, BAR, BEAT, at, clamp, mix, ramp, level, calm, recent, since, own, state, V} = Core, {make, chord, cam, drift, orbit, shot, stand, ballAt, soft} = Direct;
  const notes = p => own[p], decay = (p, t, k = 5) => Math.exp(-since(p, t) * k), pulse = (p, t) => .75 * level(p, t) + .25 * calm(p, t, .4);
  const sixteenth = t => { const x = t / BEAT * 4, i = Math.floor(x + 1e-4), f = x - i; return i + 1 - Math.exp(-f * 5); };
  const bond = t => state(B.R, t);

  // ---- The well, seen by one camera that glides from a to b.
  const flash = (t, bar) => 1 + 1.6 * Math.exp(-(t - at(bar)) * 5.5);
  const well = (a, b, o = {}) => (t, u) => { const low = pulse('sub', t);
    return {form: make.well({thick: (o.thick ?? 1) * (1 + .10 * low), lines: o.lines, depth: o.depth, to: 14}), cam: drift(a, b, soft(u) * .5 + u * .5), ball: .38, gain: (o.gain ?? .62) * (1 + .25 * low), heat: 1.05 + .5 * decay('Arc', t, 6), wave: o.wave ?? .34, glow: [.09 + .15 * decay('Arc', t, 5), .12, .30], ...o.set?.(t, u)}; };
  // A close shot that stays with the ball.
  const near = (off, o = {}) => (t, u) => { const lag = [-.22, -.12, 0].reduce((s, d) => s + stand(t + d), 0) / 3, p = ballAt(lag, .38), k = [p[0] * .8 + .25, p[1] * .8 + .25, 0];
    return well(cam(V.add(k, V.mul(off, 1.08)), k, o.fov ?? 38, V.len(off), o.lens ?? .045), cam(V.add(k, V.mul(off, .92)), k, o.fov ?? 38, V.len(off) * .92, o.lens ?? .045), {gain: .5, ...o})(t, u); };
  // The molecule. Its shells travel outwards by a step on every sixteenth.
  const cloud = (get, o = {}) => (t, u) => { const {cam: c, set, ...f} = get(t, u);
    return {form: make.cloud({shell: .88, threads: .72, step: .62, R: bond(t), he: decay('helium', t, 6), h: decay('hydrogen', t, 5), ...f}), cam: c, gain: .52, lit: [.16, 1.1, 6], ballAt: () => [0, 0, 0], ...o, ...set}; };
  const flower = (name, a, b, o = {}) => (t, u) => ({form: make.orbital({...chord(t, name, o.k?.(t) ?? 1), yaw: t * .12 + (o.yaw ?? 0), lines: o.lines, solid: o.solid, scale: (o.scale ?? 1) * (1 + .05 * level('kick', t))}), cam: drift(a, b, u), gain: 1.15 * (1 + .3 * calm('stab', t, .3)), lit: [.22, 1.1, 5], punch: .10, ballAt: () => [0, 0, 0], ...o.set?.(t, u)});

  // ======== 0 to 12. Nothing, then one electron, then 340 of them, and they turn out to be a cloud.
  shot(0, (t, u) => ({...well(cam([1.9, 3.2, 11], [1.9, 1.9, 0], 34, 11, .012), cam([.6, 1.4, 9], [.2, .5, 0], 34, 9, .02), {to: 14})(t, u), gain: .62 * (1 - ramp(t, .1, 1.7)), heat: 1.05 * (1 - .75 * ramp(t, 1.2, 2.05)), glow: [.09 * (1 - ramp(t, .4, 1.8)), .12, .30]}));
  shot(2.05 / BAR, cloud((t, u) => ({cam: orbit(mix(7.6, 5.4, u), -.85 + .95 * u, .34 - .08 * u, [0, 0, 0], 34, 5.6, .014), shell: .9, blade: t < 7.9 ? -99 : mix(4, -4, ramp(t, B.blade[0], B.blade[1])), away: 3.2 * ramp(t, B.lift[0], B.lift[1] + .4) ** 1.6, upper: 1 - ramp(t, B.lift[0] + .3, B.lift[1]),
    set: {gain: .50 * ramp(t, 3.8, 7.2), found: 1.3, keep: 1 - .92 * ramp(t, 6, 8.5)}})));
  shot(6, (t, u) => { const pull = recent('pull', t, 5).map((n, k) => [n[0], k % 2 ? .88 : -.58, 0, .10 + .006 * notes('pull').indexOf(n)]), rise = ramp(t, 13.2, 15.3);
    return {form: make.relief({up: rise}), cam: drift(cam([-1.2, .9, 6.6], [0, -.5, 0], 34, 6.4, .03), cam([1.5, .75, 5.0], [.15, .5, 0], 36, 5.0, .035), soft(u)), gain: .55 + .5 * decay('line', t, 4), rings: [...pull, ...recent('line', t, 3).map(n => [n[0], 0, 0, .10])], lit: [.10, 1.15, 5], lampDir: [-.75, .5, -.5], ballAt: () => [-.58, 0, 0]}; }, {over: 2.2});

  // ======== 12 to 16. How far apart? Two hits, two nuclei, and the camera goes in.
  shot(12, cloud((t, u) => ({cam: drift(orbit(6.0, 1.05, .34, [.1, 0, 0], 36, 5.4, .03), orbit(2.3, .55, .12, [-.1, 0, 0], 44, 1.7, .06), u ** 1.4), flow: sixteenth(t) / 16, set: {dim: 1 - .985 * ramp(t, at(15.55), at(15.62))}})), {over: 1.2});

  // ======== 16 to 30. First drop. The ball falls into the well and climbs out again, note by note.
  shot(16, well(cam([2.3, 3.5, 11.6], [2.1, 1.95, 0], 34, 11.4, .012), cam([1.5, 2.9, 10.2], [1.8, 1.85, 0], 34, 10.1, .014), {set: t => ({expose: flash(t, 16)})}));
  shot(18, near([-1.9, 1.1, 5.2]));
  shot(20, well(cam([1.0, 9.0, 5.4], [1.7, .8, 0], 38, 9.6, .02), cam([1.4, 8.0, 5.6], [1.5, .8, 0], 38, 9.0, .02), {gain: .56}));
  shot(22, cloud((t, u) => ({cam: orbit(6.6 - .8 * u, 1.15 - 1.0 * u, .36 - .1 * u, [.1 * bond(t), 0, 0], 36, 5.9, .025), flow: sixteenth(t) / 12})), {over: .9});
  shot(26, well(cam([.8, -2.6, 7.4], [1.3, 1.3, 0], 38, 8.2, .022), cam([.4, -1.8, 6.4], [.9, 1.1, 0], 38, 6.9, .03), {gain: .56}), {over: .5});
  shot(28, near([.9, .7, 5.0], {set: (t, u) => ({expose: 1 - .55 * u})}));

  // ======== 30 to 40. Two electrons that are never in the same place, and a cloud for every place.
  const E1 = notes('electron 1'), sideOf = (t, i) => (E1[i][0] < B.hops[0] || (E1[i][0] >= at(35) && Math.floor(E1[i][0] / BAR) % 2) ? -1 : 1), seat = i => { const s = sideOf(0, i), a = i * 2.4; return [.15 + s * (.75 + .18 * Math.sin(i * 5.1)), .62 * Math.sin(a), .62 * Math.cos(a)]; };
  const electron = t => { let i = 0; while (i < E1.length - 1 && E1[i + 1][0] <= t) i++; const a = seat(Math.max(0, i - 1)), b = seat(i), u = 1 - Math.exp(-Math.max(0, t - E1[i][0]) * 16); return V.mix(a, b, u); };
  const dodge = (c, o = {}) => cloud((t, u) => { const e = electron(t), k = c(t, u); return {cam: {...k, focus: V.len(V.sub(k.eye, e))}, hole: [...e, .62 + .2 * decay('electron 1', t, 6)], flow: -decay('electron 2', t, 8) * .3, set: {ball: .085, ballAt: electron, heat: 1.2, glow: [.46, .05, .7], gain: .46 + .24 * decay('electron 2', t, 7), punch: .05, ...o.set?.(t, u)}}; });
  shot(30, dodge((t, u) => orbit(5.2 - .8 * u, -1.1 + .8 * u, .36, [.05, 0, 0], 36, 4.6, .035)), {over: .7});
  shot(33, dodge((t, u) => orbit(2.9, 1.0 - .5 * u, .1, [.1, 0, 0], 40, 2.5, .06)));
  const laid = t => { let n = 0; for (const c of B.copies) n += ramp(t, c, c + .12); return Math.max(1, n); };
  shot(35, cloud((t, u) => { const k = soft(u); return {cam: drift(cam([-9.6, 4.6, 6.2], [-8.6, 3.1, 0], 36, 6.4, .02), cam([2.5, 2.2, 23], [.3, 0, 0], 36, 23, .012), k), copies: laid(t), gap: 3.4, step: .8, flow: sixteenth(t) / 16, set: {gain: .62 + .5 * decay('copy', t, 9), punch: 0, lampSize: 16, lit: [.5, .9, 5], cue: .03}}; }), {over: .6});
  shot(38, cloud((t, u) => ({cam: drift(orbit(7, .1, .1, [0, 0, 0], 50, 7, .02), orbit(30, .92, .40, [0, 0, 0], 50, 18, .016), u ** 1.6), copies: 1 + 14 * u ** 1.3, far: 1, gap: 4.0, step: 1.0, set: {gain: .8 + 1.7 * u + .5 * decay('copy', t, 12), punch: 0, lit: [1, 0, 0], cue: .06 * u}})), {over: .5});

  // ======== 40 to 46. The pile folds into one, and the second electron stops answering.
  shot(40, cloud((t, u) => { const f = ramp(t, at(40.6), at(42)); return {cam: drift(orbit(30, .92, .40, [0, 0, 0], 50, 18, .016), orbit(6, .7, .3, [0, 0, 0], 36, 5.4, .03), ramp(t, at(40), at(42.1))), copies: 15, far: 1, gap: 4.0 * (1 - f) ** 1.5, step: mix(1.0, .62, f), set: {gain: mix(2.5, .52, ramp(t, at(40.3), at(41.4))), punch: 0, lit: [mix(1, .16, f), 1.1 * f, 6], cue: mix(.06, .2, f)}}; }));
  shot(42, cloud((t, u) => ({cam: orbit(mix(2.1, 3.6, u), 1.5 - .8 * u, .42 - .1 * u, [-.4 + .4 * u, 0, 0], 44, mix(1.6, 3.1, u), .05), flow: sixteenth(t) / 8, set: {ball: .085, ballAt: electron, glow: [.22, .05, .9], gain: .44 + .22 * decay('averaged', t, 10), punch: .06}})));

  // ======== 46 to 61. How wide? Then the sharp point goes, and three round pieces bring it back.
  shot(46, cloud((t, u) => { const off = 1 - ramp(t, at(50), at(51.5)), w = 1 + .5 * off * Math.sin((t - at(46)) * 1.35) - .1 * off; return {cam: orbit(3.0, 2.3 - 1.1 * u, .30, [0, 0, 0], 60, 2.2, .045), width: w, step: .5, flow: sixteenth(t) / 16, set: {gain: .50, punch: .10}}; }));
  shot(49, cloud((t, u) => { const off = 1 - ramp(t, at(50), at(51.5)), w = 1 + .5 * off * Math.sin((t - at(46)) * 1.35) - .1 * off; return {cam: orbit(6.8 - u, -1.0 + .5 * u, .5, [0, 0, 0], 34, 5.9, .02), width: w, flow: sixteenth(t) / 16, set: {gain: .52 + .6 * ramp(t, at(51.5), at(51.6)) * (1 - ramp(t, at(51.6), at(52)))}}; }));
  const round = t => [[at(52.2), 0, 1.15], [B.blocks[0], 1.15, .72], [B.blocks[1], .72, .36], [B.blocks[2], .36, .12]].reduce((v, [s, a, b], i) => t >= s ? mix(a, b, i ? 1 - Math.exp(-(t - s) * 7) : ramp(t, s, s + 1.8)) : v, 0);
  shot(52, (t, u) => ({form: make.relief({round: round(t), lines: 170}), cam: drift(cam([-2.2, .15, 4.6], [-.1, .35, 0], 40, 4.6, .03), cam([-3.4, 2.4, 4.4], [.1, .15, 0], 40, 5.2, .03), u), gain: .6 + .8 * decay('gaussian', t, 4), rings: recent('gaussian', t, 3).map(n => [n[0], -.58, 0, .30]), lit: [.10, 1.15, 5], lampDir: [-.75, .5, -.5], ballAt: () => [-.58, 0, 0]}));
  // Close to a flower there is less haze in the air and more shadow between the petals.
  const deep = t => ({gain: 1.35 * (1 + .3 * calm('stab', t, .3)), lit: [.09, 1.25, 6.5], cue: .42});
  const tiles = notes('tile'), SEAT = [...Array(16).keys()].map(k => k ? (9 + Math.floor((k - 1) / 5)) + 22 * ((k - 1) % 5) : 7 + 44), few = t => { const f = new Float32Array(110).fill(-1); tiles.forEach((n, k) => f[SEAT[k]] = t - n[0]); return f; };
  shot(57, flower('Eb', orbit(5.0, .2, .35, [0, 0, 0], 36, 4.2, .045), orbit(6.8, .5, .2, [0, 0, 0], 36, 6, .03)));
  shot(58.2, (t, u) => ({form: make.wall(), faders: few(t), hits: new Float32Array(110).fill(-1), cam: drift(cam([-1.6, 1.0, 6.6], [-1.0, 0, 0], 34, 6.8, .03), cam([.2, .1, 7.4], [-.5, 0, 0], 34, 7.4, .02), u), gain: 1.0, lit: [1, 0, 0], punch: .03, cue: .10, ballAt: () => [0, 0, 0]}));
  shot(60, flower('F', orbit(3.6, 1.2, .1, [0, 0, 0], 44, 2.6, .034), orbit(3.2, 1.6, .2, [0, 0, 0], 44, 2.3, .034), {solid: .08, set: deep}));

  // ======== 61 to 70. Mixing by hand over a broken beat, then 110 pieces, too many to try.
  const jolt = t => .55 + .45 * Math.exp(-since('tom', t) * 7);
  shot(61, flower('C', orbit(7.2, .3, .25, [0, 0, 0], 34, 6.6, .025), orbit(6.4, .5, .3, [0, 0, 0], 34, 5.8, .03), {k: jolt}));
  shot(62, flower('C', orbit(3.5, .9, .5, [.2, .2, 0], 46, 2.5, .022), orbit(3.8, 1.2, .4, [.1, .1, 0], 46, 2.7, .020), {k: jolt, solid: .07, set: deep}));
  shot(63, flower('G', orbit(6.8, -.4, .1, [0, 0, 0], 34, 6.0, .03), orbit(6.0, -.7, .2, [0, 0, 0], 34, 5.2, .03), {k: jolt}));
  shot(64, flower('G', orbit(3.2, -1.2, .7, [0, .2, 0], 44, 2.2, .030), orbit(2.8, -.9, .8, [0, .1, 0], 44, 1.8, .030), {k: jolt, solid: .07, set: deep}));
  shot(65, flower('G', orbit(7.4, 0, .05, [0, 0, 0], 34, 6.6, .02), orbit(8.4, .1, .05, [0, 0, 0], 34, 7.6, .02), {k: jolt}));
  shot(66, flower('D', orbit(5.2, .3, .3, [0, 0, 0], 34, 4.6, .04), cam([0, 0, 34], [0, 0, 0], 34, 34, .0), {set: (t, u) => ({gain: 1.15 * (1 - .8 * u), cue: .2 * (1 - u)})}));
  shot(B.faders[0][0] / BAR, (t, u) => ({form: make.wall(), cam: drift(cam([-.4, 0, 4.6], [-.5, 0, 0], 40, 4.6, .02), cam([-8.5, 2.2, 14.0], [1.2, -.1, 0], 44, 15.5, .010), soft(clamp(u * 1.1)) ** 1.15), gain: mix(.9, .42, soft(u * 1.2)), lit: [1, 0, 0], punch: .05, cue: .05, ballAt: () => [0, 0, 0]}));

  // ======== 70 to 86. The loop. A guess, then five passes, each closer. It is sharp when the drums are in time.
  const off = t => { let v = 1; for (const p of B.passes) if (t >= p.solve) v = mix(v, p === B.passes[4] ? 0 : p.off, soft((t - p.solve) / (p.land - p.solve)) ** 2); return v; }, blur = t => Math.sqrt(off(t));
  const loop = c => cloud((t, u) => { const o = blur(t), k = c(t, u), shake = o * .25 * (decay('rim', t, 14) + decay('tom', t, 14)); return {cam: {...k, aperture: .016 + .050 * o}, ghost: o * .75 + shake * .2, mess: o * .055, shell: .90 - .06 * o, flow: sixteenth(t) / 16, set: {gain: (.50 + .4 * decay('stab', t, 5)) * (1 - .30 * o * o), punch: .05, lit: [.14, 1.15, 6], cue: .20 + .12 * o, shutter: .02 + .06 * o}}; });
  shot(70, loop((t, u) => orbit(10.5 - 3.2 * u, -.8 + .6 * u, .24, [0, 0, 0], 38, 10 - 3.2 * u, 0)), {over: 3.4});
  shot(75, loop((t, u) => orbit(6.6, 1.1 - .8 * u, .34, [0, 0, 0], 36, 6.2, 0)));
  shot(78, loop((t, u) => orbit(5.2, 1.6 - .7 * u, -.3, [0, 0, 0], 38, 4.7, 0)));
  shot(81, loop((t, u) => orbit(4.2, -1.3 + .6 * u, .5, [0, 0, 0], 40, 3.7, 0)));
  shot(84, loop((t, u) => ({...drift(orbit(5.8, .95, .32, [.05, 0, 0], 36, 5.2, 0), orbit(1.9, .7, .14, [-.3, 0, 0], 42, 1.4, 0), u ** 2)})));
  Direct.SHOTS.at(-1).get = (g => (t, u) => ({...g(t, u), dim: 1 - .985 * ramp(t, at(85.72), at(85.78))}))(Direct.SHOTS.at(-1).get);

  // ======== 86 to 98. Second drop. The same film, printed in ink. Seven lengths, seven energies, and the curve they lie on.
  const ink = {invert: 1, heat: 1};
  shot(86, well(cam([1.2, 2.5, 9.6], [1.6, 1.8, 0], 36, 9.6, .012), cam([1.8, 2.9, 10.6], [1.9, 1.9, 0], 36, 10.6, .012), {gain: 1.35, set: () => ink}));
  shot(88, near([-1.2, .9, 4.8], {gain: 1.25, set: () => ink}));
  shot(90, well(cam([1.6, 9.2, 5.0], [1.9, .8, 0], 38, 9.6, .02), cam([1.2, 8.4, 5.4], [1.7, .8, 0], 38, 9.2, .02), {gain: 1.25, set: () => ink}));
  shot(91, flower('G', orbit(4.4, .4, .3, [0, 0, 0], 40, 3.5, .05), orbit(5.0, .7, .2, [0, 0, 0], 40, 4.2, .04), {set: t => ({...ink, gain: 1.8, glow: [.02 + .10 * decay('kick', t, 5), .06, .5]})}));
  shot(92, flower('Eb', orbit(6.6, .1, .15, [0, 0, 0], 36, 6, .02), orbit(6.0, .3, .2, [0, 0, 0], 36, 5.4, .02), {set: t => ({...ink, gain: 1.8, glow: [.02 + .10 * decay('kick', t, 5), .06, .5]})}));
  shot(93, flower('Eb', orbit(2.6, .8, .2, [.6, 0, 0], 44, 1.8, .09), orbit(2.4, 1.0, .25, [.6, 0, 0], 44, 1.7, .09), {set: t => ({...ink, gain: 1.6, glow: [.02 + .10 * decay('kick', t, 5), .06, .5]})}));
  shot(94, cloud((t, u) => ({cam: orbit(6.4 - 2.6 * u, 1.5 - .9 * u, .5 - .2 * u, [0, 0, 0], 38, 5.8 - 2.6 * u, .03), R: mix(1.95, 1.4632, u), flow: sixteenth(t) / 8, set: {gain: .52 + .15 * u}})));
  shot(96, well(cam([2.2, 2.6, 9.6], [1.7, 1.7, 0], 38, 9.6, .012), cam([2.8, 3.6, 13.2], [2.4, 2.1, 0], 38, 13, .010), {gain: .8, wave: .5, set: t => ({expose: flash(t, 96)})}));

  // ======== 98 to 110. The low end is missing. The electrons still dodge, and then the two atoms leave each other.
  const thin = {expose: .8};
  shot(98, dodge((t, u) => orbit(3.4 - .4 * u, 2.4 - .4 * u, .2, [.05, 0, 0], 40, 3.0, .06), {set: () => ({gain: .36})}));
  shot(99, well(cam([-3.4, 7.0, 4.8], [1.1, .9, 0], 40, 8.6, .02), cam([-2.8, 6.6, 5.4], [1.1, .9, 0], 40, 8.6, .02), {gain: .42, lines: 420, set: () => thin}));
  shot(101, dodge((t, u) => orbit(5.2, .9 + .5 * u, .9, [.05, 0, 0], 36, 4.8, .03), {set: () => ({gain: .40})}));
  shot(102, near([1.8, 1.5, 5.4], {gain: .40, lines: 420, set: () => thin}));
  shot(104, cloud((t, u) => { const R = bond(t); return {cam: drift(orbit(4.4, 1.2, .3, [.05, 0, 0], 40, 4.0, .03), orbit(10.5, .30, .30, [.43, 0, 0], 40, 10, .018), soft(u)), threads: .95, step: .7, flow: sixteenth(t) / 32, set: {gain: .55 + .2 * decay('helium', t, 3), punch: .05}}; }), {over: .6});

  // ======== 110 to 116. The density is read column by column, on a finer and finer grid, until there is no grid left.
  const READ = B.reads, front = t => { let i = -1; while (i < 7 && READ[i + 1].t <= t) i++; return i < 0 ? -99 : t > READ[7].t + .5 ? 99 : -1.75 + .5 * i; }, grid = t => [[at(111.4), 2], [at(112.6), 4], [at(113.6), 7], [at(114.4), 14], [at(115), 28], [at(115.4), 56]].reduce((v, [s, n]) => t >= s ? n : v, 0);
  shot(110, cloud((t, u) => ({cam: orbit(mix(8.6, 5.0, soft(u * 1.3)), -.9 + 1.5 * u, .30, [.05, 0, 0], 36, mix(8.2, 4.6, soft(u * 1.3)), .022), slabs: grid(t), read: front(t), shell: grid(t) ? .97 : .88, threads: grid(t) ? 0 : .72, step: grid(t) ? .42 : .62, set: {gain: .34 + .14 * u, punch: .08, dim: 1 - .985 * ramp(t, at(115.72), at(115.78))}})));

  // ======== 116 to 125. Third drop. Everything at once, cut on the bar, black and white in turn.
  shot(116, well(cam([3.2, 2.4, 8.4], [1.9, 1.7, 0], 42, 8.4, .02), cam([1.2, 2.0, 7.4], [1.4, 1.5, 0], 42, 7.4, .02), {gain: .85, wave: .5, set: t => ({expose: flash(t, 116)})}));
  shot(117, flower('G', orbit(4.6, .2, .3, [0, 0, 0], 40, 3.7, .05), orbit(3.9, .5, .2, [0, 0, 0], 40, 3.0, .05), {set: t => ({...ink, gain: 1.8, glow: [.02 + .10 * decay('kick', t, 5), .06, .5]})}));
  shot(118, near([-2.4, .5, 4.6], {gain: .62, wave: .5}));
  shot(119, flower('F', orbit(3.4, 1.0, .1, [0, 0, 0], 46, 2.5, .07), orbit(6.4, 1.5, .3, [0, 0, 0], 46, 5.6, .03)));
  shot(120, well(cam([-2.4, 4.6, 8.6], [1.6, 1.4, 0], 38, 9.4, .02), cam([-1.0, 5.4, 9.4], [1.8, 1.5, 0], 38, 10, .02), {gain: 1.4, wave: .5, set: () => ink}));
  shot(121, cloud((t, u) => ({cam: drift(orbit(26, .92, .40, [0, 0, 0], 54, 15, .016), orbit(10, 1.2, .3, [0, 0, 0], 54, 7, .025), u), copies: 15, far: 1, gap: 4.0, step: 1.0, flow: sixteenth(t) / 8, set: {gain: 2.6, punch: 0, lit: [1, 0, 0], cue: .06}})));
  shot(122, well(cam([-3.2, 6.8, 4.6], [1.0, .8, 0], 40, 8.4, .02), cam([.6, 8.2, 5.2], [1.4, .8, 0], 40, 9.0, .02), {gain: .8, wave: .5}));
  shot(123, flower('F', orbit(6.2, -.6, .2, [0, 0, 0], 38, 5.4, .03), orbit(5.4, -.3, .3, [0, 0, 0], 38, 4.6, .03), {set: t => ({...ink, gain: 1.8, glow: [.02 + .10 * decay('kick', t, 5), .06, .5]})}));
  shot(124, cloud((t, u) => ({cam: orbit(4.4 - 1.4 * u, .9 - .2 * u, .3, [0, 0, 0], 42, 3.9 - 1.4 * u, .04), flow: sixteenth(t) / 4, set: {gain: .6}})));

  // ======== 125 to the end. 2, 10, 28, 110, and one last chord with the ball at rest.
  shot(125, well(cam([2.0, 3.0, 10.4], [1.9, 1.85, 0], 34, 10.4, .012), cam([2.9, 4.0, 14.6], [2.4, 2.1, 0], 34, 14.4, .010), {gain: .62}));
  const sets = notes('set'), count = t => { const [n] = recent('set', t, 1); return n ? [2, 10, 28, 110][sets.indexOf(n)] : 2; };
  shot(129, (t, u) => ({form: make.rays({n: count(t), reach: 14, turn: count(t) * .21, power: 1 + 2.5 * decay('set', t, 7)}), cam: orbit(8.6, .1 + .25 * u, .12, [0, 0, 0], 38, 8.6, .02), ball: .16, ballAt: () => [0, 0, 0], heat: 1.1, gain: .5 * mix(.12, 1, count(t) / 110), lit: [1, 0, 0], glow: [.05, .05, .5]}));
  shot(130, (t, u) => ({...well(cam([1.5, 2.8, 10.4], [1.6, 1.75, 0], 34, 10.4, .012), cam([.7, 1.4, 7.6], [.3, .7, 0], 34, 7.6, .02))(t, u), gain: .75 * Math.exp(-(t - at(130)) * .95) * (1 - ramp(t, 246, 247.3)), heat: 1.15 * (1 - ramp(t, 246.7, 247.45)), ballAt: () => ballAt(0, .38), glow: [.09 * (1 - ramp(t, 245.5, 247)), .12, .30]}), {over: .9});

  // Which shots move fast enough to need 60 pictures a second: the drops, and the electron that jumps. In the others a picture
  // that is held for two frames of 60 differs from the right one by about three grey levels in 255, and the shutter is open
  // for 29 of the 33 thousandths of a second between two pictures of 30, so nothing seems to jump. One mark for each shot.
  [...'....##....####.#...#.#.###........##.##.###.#...#########...'].forEach((c, i) => { Direct.SHOTS[i].fast = c === '#'; });
})();
