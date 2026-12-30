/* SPDX-License-Identifier: AGPL-3.0-only */
// What the notes do to the instrument at a second of the piece. Every answer is a pure function of the second.
globalThis.Play = (() => {
  const {exp, max, min, sqrt, sin, PI} = Math, S = Scale, {loop, notes, pedal} = Score, ease = x => { x = max(0, min(1, x)); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
  const TRAVEL = .055;                                                   // The hammer is on its way for so long before the note.
  // A key that is struck again has to come up in between.
  const own = Array.from({length: 89}, () => []); for (const [t, l, p, v] of [...notes].sort((a, b) => a[0] - b[0])) { const list = own[p - 20], last = list?.at(-1); if (!list) continue; if (last && t - last.t < .03) { last.v = max(last.v, v / 127); continue; } if (last) last.up = min(last.up, t - .07); list.push({t, up: t + max(l, .09), v: v / 127}); }
  const wrap = d => ((d % loop) + loop) % loop, held = t => { let k = 0; for (const [a, b] of pedal) { const d = wrap(t - a + .1); if (d < b - a + .3) k = max(k, ease(d / .1) * (1 - ease((d - .1 - (b - a)) / .10))); } return k; };
  // When the string of a note stops: with its key, or with the pedal that was down when the key came up. The upper notes have no damper.
  const stop = (n, e) => { if (n > S.DAMPERS) return Infinity; let end = e.up; for (const [a, b] of pedal) if (a <= end + .02 && b > end) end = b; return end; };
  // Seconds until a sounding string has fallen to a third.
  const ring = S.through([[1, 3.6], [16, 3.0], [28, 2.5], [40, 1.9], [52, 1.35], [64, .85], [76, .48], [88, .26]]);
  // How far a string swings, in millimetres, larger than life so that one sees it. Which number of bellies is strongest: the ear hears four or five in the lowest strings and one from the middle upwards.
  const swing = S.through([[1, 8.5], [20, 5.6], [21, 4.4], [40, 3.0], [64, 1.7], [88, .8]]), bellies = n => n <= 6 ? 5 : n <= 13 ? 4 : n <= 24 ? 3 : n <= 38 ? 2 : 1;
  const events = own.map((list, n) => list.map(e => ({...e, end: stop(n, e)})));
  // With the pedal down the strings an octave, a twelfth and two octaves away ring along, faintly and without a hammer.
  const echoes = Array.from({length: 89}, () => []); events.forEach((list, n) => { for (const e of list) if (pedal.some(([a, b]) => a <= e.t + .1 && b > e.t)) for (const [d, k] of [[12, .16], [19, .11], [24, .10], [-12, .10], [-19, .06]]) if (n + d >= 1 && n + d <= 88) echoes[n + d].push({t: e.t + .06, v: e.v * k, end: e.end, soft: true}); });
  const fold = x => { x = ((x % 2) + 2) % 2; return x > 1 ? 2 - x : x; };

  // Everything at once: key, hammer and damper of each note from 0 to 1, and the three texels of its strings.
  const strings = new Float32Array(89 * 12);
  function at(t) {
    const foot = held(t), keys = new Float32Array(89), hammers = new Float32Array(89), dampers = new Float32Array(89); let board = 0; strings.fill(0);
    for (let n = 1; n <= 88; n++) {
      let key = 0, hammer = 0, energy = 0, flash = 0, crest = null;
      for (const e of events[n]) {
        const d = wrap(t - e.t + 1) - 1, long = e.up - e.t; if (d > 12) continue;
        key = max(key, ease((d + TRAVEL) / TRAVEL) * (1 - ease((d - long) / .08)));
        // Up in a flash, back at once, caught half way while the key is held, and down with it.
        if (d > -TRAVEL && d < long + .2) hammer = max(hammer, d < 0 ? ((d + TRAVEL) / TRAVEL) ** 2 : mix(.42, 1, exp(-d / .028)) * (1 - ease((d - long) / .11)));
        if (d >= 0) { const v = sounding(n, e, d); energy = sqrt(energy * energy + v * v); flash = max(flash, e.v * exp(-d / .16)); if (!crest || d < crest.d) crest = {d, v: e.v, left: v}; }
      }
      for (const e of echoes[n]) { const d = wrap(t - e.t + 1) - 1; if (d >= 0 && d < 12) { const v = sounding(n, e, d); energy = sqrt(energy * energy + v * v); } }
      keys[n] = key; hammers[n] = hammer; dampers[n] = n <= S.DAMPERS ? max(foot, ease(key * 1.6)) : 0; board += energy * energy;
      const o = S.notes[n], k = n * 12, b = bellies(n), first = o.front / o.L; strings[k] = swing(n) / 100 * energy ** .8 * (1 + .35 * flash); strings[k + 1] = energy; strings[k + 2] = flash;
      strings[k + 4] = b === 1 ? 1 : .07; strings[k + 5] = b === 1 ? .10 : .93; strings[k + 6] = b === 1 ? 2 : b;
      // The light starts under the hammer, runs both ways, and turns around at the bridge and at the agraffe.
      if (crest) { const speed = 1.15 + n * .016; strings[k + 8] = fold(first + crest.d * speed); strings[k + 9] = fold(first - crest.d * speed); strings[k + 10] = mix(.07, .16, min(1, crest.d)); strings[k + 11] = crest.left * exp(-crest.d * 1.5) * .9; }
    }
    return {keys, hammers, dampers, strings, foot, board: min(1, sqrt(board) * .42), lamp: lamp(t)};
  }
  // The lamp follows the music as a person at the dimmer would: up with a loud passage, slowly down into the silence. From 0 to 1.
  const weight = notes.map(([t, , p, v]) => [t, (v / 127) ** 2.6]), rise = d => d < 0 ? 0 : (1 - exp(-d / .22)) * exp(-d / 1.9), glowOf = t => { let s = 0; for (const [a, w] of weight) { const d = wrap(t - a); if (d < 14) s += w * rise(d); } return s; };
  const lamp = t => 1 - exp(-.42 * glowOf(t));
  const sounding = (n, e, d) => { const r = ring(n), after = d - (e.end - e.t); return (e.soft ? e.v * .7 : mix(.16, 1, e.v ** 1.35)) * (e.soft ? ease(d / .5) : ease(d / .012)) * (.62 * exp(-d / r) + .38 * exp(-d / (r * .28))) * (after > 0 ? exp(-after / mix(.22, .07, n / 88)) : 1); };

  // ---- The same notes as lines of light, for a style of styles.js: how bright each one is, in which colour, and how far it has run along its string.
  // The harmony is the lowest note under each pedal. Home is the one that comes back most, and the others lie on its bright or on its dark side in the circle of fifths.
  const roots = pedal.map(([a, b]) => [a, b, notes.reduce((low, [t, , p]) => t >= a - .1 && t < b - .05 ? min(low, p) : low, 999)]).filter(r => r[2] < 999), home = (() => { const n = Array(12).fill(0); roots.forEach(r => n[r[2] % 12]++); return n.indexOf(max(...n)); })();
  const side = r => { const f = ((r[2] - home) * 7 % 12 + 12) % 12; return f === 0 ? 0 : f < 6 ? 1 : 2; };
  // All lines change their colours together when the harmony does, so that there are never more than two.
  const pairAt = (t, pairs) => { let i = roots.findLastIndex(([a]) => t >= a - .1); const now = side(roots.at(i)), before = side(roots.at(i - 1)), k = i < 0 ? 1 : ease((t - roots[i][0] + .1) / .16); return [0, 1].map(j => pairs[now][j].map((v, c) => mix(pairs[before][j][c], v, k))); };
  const along = (list, x) => { const i = min(list.length - 2, Math.floor(max(0, x) * (list.length - 1))), k = min(1, max(0, x * (list.length - 1) - i)); return list[i].map((v, j) => mix(v, list[i + 1][j], k)); }, inks = new Map();
  // In a light as soft as a hand is wide, strings side by side count as one line that lies between them. Always the same four go together, so nothing jumps.
  const together = all => { const bins = new Map(); let n = 0; for (const [L, line] of all) { if (line[11]) n = line[3]; const id = (line[11] ? 0 : 100) + (n <= S.BASS ? 0 : 40) + (n >> 2), bin = bins.get(id); if (!bin) { bins.set(id, [L, [...line]]); continue; } const k = L / (bin[0] + L); bin[0] += L; bin[1] = bin[1].map((v, i) => i > 7 && i < 11 ? v + line[i] : mix(v, line[i], i === 3 ? 0 : k)); } return [...bins.values()]; };
  const LINES = 64, lines = new Float32Array(LINES * 12), glows = new Float32Array(89 * 8);
  function lights(t, style, keys) {
    const {in: soon, stay, held, out: fade, run: speed} = style.time; if (!inks.has(style)) inks.set(style, {colours: style.colours?.map(Look.linear), pairs: style.pairs?.map(p => p.map(Look.linear)), heat: style.heat?.map(Look.linear)}); const ink = inks.get(style), pair = ink.pairs && roots.length ? pairAt(t, ink.pairs) : ink.pairs?.[0], every = []; glows.fill(0); let sum = 0;
    for (let n = 1; n <= 88; n++) {
      let L = 0, ran = 0; const o = S.notes[n], start = o.front / o.L;
      for (const e of events[n]) { const d = wrap(t - e.t + 1) - 1, after = d - (e.end - e.t); if (d < 0 || d > 14) continue; const r = ring(n) * stay, loud = mix(.14, 1, e.v ** 1.5), v = max(0, loud * ease(d / soon) * ((1 - held) * exp(-d / (r * .5)) + held * exp(-d / (r * 2.2 + .2))) * (after > 0 ? exp(-after / fade) : 1) - .003); if (v <= 0) continue;
        L += v; ran = max(ran, d); }
      if (L < .002) continue; L *= max(1, 800 / o.L) ** (style.lift ?? 0); const colour = ink.heat ? along(ink.heat, L ** .38) : pair ? pair[n <= S.BASS ? 0 : 1] : along(ink.colours, (n - 1) / 87); sum += L; const cast = ink.heat ? along(ink.heat, L ** .55 * .74) : colour;      // What glows is hotter than the light it throws.
      const run = speed * (1 + n * .02), s0 = max(0, start - ran * run), s1 = min(1, start + ran * run), g = n * 8; glows.set([...colour.map(x => x * L), start, s0, s1, L, 0], g);
      const at = (s, z = 0) => { const p = [mix(o.near[0], o.far[0], s), mix(o.near[1], o.far[1], s)]; return [(p[0] - 1370) / 100, p[1] / 100, mix(o.zNear, o.zFar, s) + z]; };
      every.push([L, [...at(s0), n, ...at(max(s1, s0 + .01)), (start - s0) * o.L / 100, ...cast.map(x => x * L), 1]]);
      // The key that is down takes some of the colour of its string.
      if (keys[n] > .02) { const v = S.keyV(n + 20) / 100, k = L * keys[n] * .32; every.push([k * .6, [-13.25, v, -.45, 0, -11.9, v, -.45, 0, ...cast.map(x => x * k), 0]]); }
    }
    const all = style.light.soft > .4 ? together(every) : every; all.sort((a, b) => b[0] - a[0]); const part = 1 / (1 + style.share * sum), top = all[0]?.[0]; let count = 0;
    // Beside a strong line nobody sees what a very weak one throws on its surroundings, so it is let go of, softly.
    for (const [L, line] of all.slice(0, LINES)) { const k = part * ease((L / top - .03) / .06); if (k <= 0) break; for (let c = 8; c < 11; c++) line[c] *= k; lines.set(line, count++ * 12); } return {lines, count, glows, open: 1 / (1 + style.ease * sum * .16)};
  }
  return {at, lights, loop, own};
})();
