/* SPDX-License-Identifier: AGPL-3.0-only */
// Direction: what the grains are at every second, where the camera stands, and when it cuts.
globalThis.Direct = (() => {
  const {S, B, BAR, BEAT, at, clamp, mix, ramp, level, calm, recent, since, own, state, V, look} = Core, {FORM} = Matter;
  const morse = x => 3.1 * (1 - Math.exp(-.5 * x)) ** 2, soft = u => { u = clamp(u); return u * u * (3 - 2 * u); };

  // ---- The ball. The tune is the energy of the bond at seven lengths, so every note has its place on the curve.
  const PLACE = {72: -1.30, 62: -.68, 55: 0, 60: .78, 65: 1.55, 67: 2.30}, tune = own['Arc'].map(n => ({t: n[0], x: PLACE[n[1]], n: {72: 6, 62: 4, 55: 0, 60: 2, 65: 5, 67: 7}[n[1]], v: n[2] / 100}));
  tune.forEach((e, i) => { if (i && tune[i - 1].x >= 2.3 && e.x === 2.3) e.x = 2.95; });
  const stand = t => {
    let i = tune.findIndex(e => e.t > t); if (i < 0) i = tune.length; const a = tune[i - 1], b = tune[i];
    // Between two notes it rolls and arrives on the second. After the last one it swings until it lies at the bottom.
    const rest = a ? (s => a.x * Math.exp(-s * .85) * Math.cos(s * 2.3))(t - a.t) : 0;
    if (!b) return rest; const gap = a ? b.t - a.t : 1e3, lead = Math.min(gap, 1.5), u = clamp(1 - (b.t - t) / lead);
    return gap < 1.6 ? mix(a.x, b.x, soft(u)) : mix(rest, b.x, soft(u) ** 1.5);
  };
  const ballAt = (x, r) => { const s = 3.1 * (1 - Math.exp(-.5 * x)) * Math.exp(-.5 * x), l = Math.hypot(1, s), o = r + .06; return [x - s / l * o, morse(x) + o / l, 0]; };

  // How far the ball has rolled at x, in turns of its own radius r: the length of the curve it touches.
  const LENGTH = (() => { const out = [0]; for (let i = 1; i <= 400; i++) { const x = -2.5 + (i - .5) * .02, s = 3.1 * (1 - Math.exp(-.5 * x)) * Math.exp(-.5 * x); out.push(out[i - 1] + Math.hypot(1, s) * .02); } return out; })();
  const rolled = (x, r) => { const k = clamp((x + 2.5) / .02, 0, 399.99), i = Math.floor(k); return -mix(LENGTH[i], LENGTH[i + 1], k - i) / r; };

  // ---- Forms, each as a block of numbers the grains read.
  const block = (f, set) => { const q = new Float32Array(32); for (const k in set) q.set(set[k], +k * 4); return {f: FORM[f], q}; };
  const place = o => [o.scale ?? 1, o.yaw ?? 0, o.pitch ?? 0, o.lift ?? 0];
  const make = {
    well: (o = {}) => block('well', {0: [0, o.thick ?? 1, o.lines ?? 1500, o.depth ?? 1.5], 1: [o.from ?? -2.6, o.to ?? 9, 0, 0], 7: place(o)}),
    cloud: (o = {}) => block('cloud', {0: [o.R ?? 1.4632, o.shell ?? 0, o.threads ?? 0, o.gauss ?? 0], 1: [o.width ?? 1, o.slabs ?? 0, o.mess ?? 0, o.ghost ?? 0], 2: o.hole ?? [0, 0, 0, 0], 3: [o.copies ?? 0, o.gap ?? 3, o.far ?? 0, o.step ?? .6], 4: [o.away ?? 0, o.upper ?? 1, o.blade ?? -99, o.read ?? 99], 5: [o.he ?? 0, o.h ?? 0, o.flow ?? 0, 0], 7: place(o)}),
    orbital: (o = {}) => block('orbital', {0: [o.lines ?? 210, 0, o.solid ?? .20, 0], 4: o.states, 5: o.amps, 6: o.phases, 7: place(o)}),
    wall: (o = {}) => block('wall', {7: place(o)}),
    relief: (o = {}) => block('relief', {0: [o.R ?? 1.4632, o.up ?? 1, o.lines ?? 210, o.round ?? 0], 7: place(o)}),
    rays: (o = {}) => block('rays', {0: [o.n ?? 110, o.reach ?? 14, o.power ?? 1, o.turn ?? 0], 7: place(o)}),
    none: () => block('none', {}),
  };
  // A chord of the song as a superposition. The states turn against each other in whole beats, so they meet again on the bar.
  // All states of one chord turn equally often, so only their mixture shapes the petals, and a chord that comes back brings its flower back.
  const POOL = {G: [[6, 9, 7, 8], [1, .55, .5, .3]], Eb: [[3, 5, 4, 4], [1, .8, .45, 0]], F: [[7, 8, 6, 9], [1, .6, .35, .5]], C: [[10, 12, 11, 11], [.9, .8, .5, 0]], D: [[12, 11, 10, 10], [1, .7, .4, 0]], Bb: [[4, 3, 5, 5], [1, .55, .6, 0]], A: [[9, 6, 8, 7], [1, .7, .4, .4]]};
  const chord = (t, name, k = 1) => { const b = t / BEAT * Math.PI, [states, amps] = POOL[name]; return {states, amps: amps.map((a, i) => i ? a * k : a), phases: [0, b / 4, -b / 8, b / 2]}; };

  // ---- Shots. `T` is the second of the song, `u` runs from 0 to 1 while the shot lasts.
  const cam = (eye, to, fov, focus, aperture, roll = 0) => ({eye, to, fov, focus, aperture, roll});
  const drift = (a, b, u) => { const o = {}; for (const k in a) o[k] = Array.isArray(a[k]) ? V.mix(a[k], b[k], u) : mix(a[k], b[k], u); return o; };
  const orbit = (r, yaw, pitch, to, fov, focus, aperture, roll) => cam([to[0] + r * Math.cos(pitch) * Math.sin(yaw), to[1] + r * Math.sin(pitch), to[2] + r * Math.cos(pitch) * Math.cos(yaw)], to, fov, focus ?? r, aperture, roll);
  const SHOTS = [];
  const shot = (bar, get, o = {}) => SHOTS.push({t: at(bar), get, over: o.over ?? 0});
  return {make, chord, cam, drift, orbit, shot, SHOTS, stand, ballAt, tune, morse, soft,
    state(t, asp, test) {
      const T = Math.max(0, t); let i = 0; while (i < SHOTS.length - 1 && SHOTS[i + 1].t <= T + 1e-4) i++;
      const s = SHOTS[i] ?? {t: 0, get: () => test}, end = SHOTS[i + 1]?.t ?? S.duration, run = (sh, e) => test ?? sh.get(T, clamp((T - sh.t) / (e - sh.t)), asp), now = run(s, end);
      const k = s.over && i && !test ? clamp((T - s.t) / s.over) : 1, old = k < 1 ? run(SHOTS[i - 1], s.t) : null;
      const pose = tt => { const n = test ?? s.get(tt, clamp((tt - s.t) / (end - s.t)), asp), c = old ? drift(SHOTS[i - 1].get(tt, 1, asp).cam, n.cam, soft(k)) : n.cam; return {n, c}; };
      const open = now.shutter ?? BEAT / 16, a0 = pose(Math.max(s.t, T - open)), b1_ = pose(T);
      const kick = own['kick'], hit = recent('kick', T, 4), tall = clamp((1 - asp) / .5), inWell = now.form.f === FORM.well, wide = mix(1, inWell ? 1.85 : 1.55, tall);
      // On a phone held upright the well is seen from further away, with the ball near the middle.
      const frame = c => { if (!tall || !inWell) return c; const move = [(.55 - c.to[0]) * tall, .35 * tall, 0]; return {...c, eye: V.add(c.eye, move), to: V.add(c.to, move)}; };
      const a = {c: frame(a0.c)}, b = {c: frame(b1_.c)};
      const eye = c => { const d = V.sub(c.eye, c.to), z = c.eye; const j = level('kick', T) * (now.shake ?? .02); return look(V.add(V.add(c.to, V.mul(d, wide)), [j * Math.sin(T * 91), j * Math.cos(T * 77), 0]), c.to, c.roll); };
      const v0 = eye(a.c), v1 = eye(b.c), c = b.c, focus = c.focus * wide;
      const r = now.ball ?? 0, bx = tt => now.ballAt ? now.ballAt(tt) : ballAt(stand(tt), r), b0 = [...bx(Math.max(s.t, T - open)), r], b1 = [...bx(T), r];
      const lampDir = V.norm(now.lampDir ?? [-.6, .7, -.55]), size = now.lampSize ?? 3.4, mid = now.lampAt ?? c.to, L = look(V.add(mid, lampDir), mid);
      const lamp = new Float32Array(16); for (let col = 0; col < 4; col++) { lamp[col * 4] = L[col * 4] / size; lamp[col * 4 + 1] = L[col * 4 + 1] / size; lamp[col * 4 + 2] = -L[col * 4 + 2] / size; lamp[col * 4 + 3] = L[col * 4 + 3]; } lamp[14] = -(L[14] + 1) / size;
      const q = new Float32Array(64), A = old ? old.form : now.form, C = now.form; q.set(A.q, 0); q.set(C.q, 32);
      const wave = new Float32Array(32); if (now.rings) now.rings.slice(-8).forEach((r, n) => wave.set(r, n * 4)); else if (now.wave !== 0) tune.filter(e => e.t <= T && T - e.t < 3).slice(-8).forEach((e, n) => wave.set([e.t, e.x, e.n, (now.wave ?? .34) * (.6 + .5 * e.v)], n * 4));
      const kicks = new Float32Array(16); hit.forEach((n, k) => kicks.set([n[0], (now.punch ?? .16) * n[2] / 110, now.speed ?? 9, now.skin ?? .7], k * 4));
      const faders = now.faders ?? Float32Array.from(B.faders, f => T - f[0]), hits = now.hits ?? Float32Array.from(B.faders, f => T - f[1]);
      return {t: T, cut: i, fast: !!s.fast, q, form: [A.f, C.f], mix: old ? k : 0, view0: v0, view1: v1, lamp, fov: c.fov, focus, aperture: c.aperture, shutter: open, ball0: b0, ball1: b1, roll: r > 0 && !now.ballAt ? rolled(stand(T), r) : T * .35,
        gain: now.gain ?? 1, dust: now.dust ?? .07, stir: now.stir ?? .6, glow: now.glow ?? [0, 1, 0], wave, kick: kicks, lit: now.lit ?? [.12, 1.1, 7], faders, hits, cue: now.cue ?? .20, key: lampDir,
        found: now.found ?? 0, keep: now.keep ?? 1, invert: now.invert ?? 0, expose: now.expose ?? 1, heat: now.heat ?? 1.15, ink: now.ink ?? [1.05, .86, .74], dim: now.dim ?? 1, bloom: now.bloom ?? .10, grain: now.grain ?? .022};
    }};
})();
