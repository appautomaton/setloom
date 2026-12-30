/* SPDX-License-Identifier: AGPL-3.0-only */
// What the machines read. Every answer is a pure function of the second in the piece, so any moment can be drawn on its own.
globalThis.Music = (() => {
  const {bpm, rate, frames, duration, parts, energy, notes} = SONG, BEAT = 60 / bpm, BAR = BEAT * 4;
  const FROM = 94 * BAR, LOOP = 16 * BAR;               // The stretch that runs in a circle: sixteen bars in which every part has its turn.
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const raw = Uint8Array.from(atob(energy), c => c.charCodeAt(0)), id = name => { const i = parts.indexOf(name); if (i < 0) throw new Error(`No part called ${name}.`); return i; };
  const own = parts.map((_, i) => notes.filter(n => n[4] === i).sort((a, b) => a[0] - b[0]));

  // Loudness. Every part is measured against its own loudest moments, so that a quiet hat moves its fader as fully as a kick.
  const loudest = row => Math.max(12, Float32Array.from(row).sort()[Math.floor(row.length * .998)]);
  const scaled = row => { const top = loudest(row); return Float32Array.from(row, v => Math.min(1, v / top)); };
  const rows = parts.map((_, i) => scaled(raw.subarray(i * frames, (i + 1) * frames)));
  const whole = scaled(Float32Array.from({length: frames}, (_, f) => Math.hypot(...parts.map((_, i) => raw[i * frames + f]))));
  const read = (row, t) => { const x = clamp(t * rate, 0, frames - 2), i = Math.floor(x); return mix(row[i], row[i + 1], x - i); };
  const smooth = (row, t, w) => { let s = 0; for (let i = 0; i < 9; i++) s += read(row, t - w * i / 9); return s / 9; };   // The mean of the last w seconds.
  const level = (part, t, w = .06) => smooth(rows[id(part)], t, w), all = (t, w = .3) => smooth(whole, t, w);

  const index = (list, t) => { let a = 0, b = list.length; while (a < b) { const m = a + b >> 1; list[m][0] <= t + 1e-3 ? a = m + 1 : b = m; } return a - 1; }, last = (part, t) => { const list = own[id(part)]; return list[index(list, t)] ?? null; };
  // How many notes of a part have begun. The number glides to the next one within `glide` seconds.
  const count = (part, t, glide = .12) => { const list = own[id(part)], i = index(list, t); return i < 0 ? 0 : i + ease((t - list[i][0]) / glide); };
  // Jumps to 1 with every note and falls again.
  const hit = (part, t, k = 9) => { const n = last(part, t); return n ? Math.exp(-(t - n[0]) * k) * (.55 + .45 * n[3] / 127) : 0; };
  // The value of f for the present note, reached by a glide from the one before.
  const glide = (part, t, f, time = .1) => { const list = own[id(part)], i = index(list, t); if (i < 0) return f(list[0] ?? [0, 0, 60, 90]); const n = list[i]; return mix(f(list[Math.max(0, i - 1)]), f(n), ease((t - n[0]) / time)); };
  // The same as `last`, among the notes whose pitch leaves the rest r when it is divided by n.
  const split = {}, lastOf = (part, n, r, t) => { const list = (split[part + n] ??= Array.from({length: n}, (_, k) => own[id(part)].filter(x => x[2] % n === k)))[r]; return list[index(list, t)] ?? null; };
  const bar = t => Math.floor(t / BAR + 1e-4), step = t => Math.floor(t / BAR * 16 + 1e-3) % 16;
  // The sixteen steps of one bar of a drum part, as velocities from 0 to 1.
  const patterns = {}, pattern = (part, b) => patterns[part + b] ??= own[id(part)].filter(n => bar(n[0] + .03) === b).reduce((row, n) => { row[Math.round(n[0] / BAR * 16) % 16] = n[3] / 127; return row; }, Array(16).fill(0));

  // The two keyboard parts share one keyboard. A key that is struck again has to come up in between.
  const played = [...own[id('tile')], ...own[id('felt')]].filter(n => n[0] < FROM + LOOP - .06).sort((a, b) => a[0] - b[0]), keys = {};
  for (const [start, length, pitch] of played) { const list = keys[pitch] ??= [], before = list.at(-1); if (before && start - before[0] < .02) { before[1] = Math.max(before[1], start + length); continue; } if (before) before[1] = Math.min(before[1], start - .07); list.push([start, start + Math.max(length, .1)]); }
  // How far down a key is, 0 to 1. It touches the bottom when the note begins.
  const down_ = (list, t) => { let down = 0; for (const [a, b] of list ?? []) { if (a > t + .1) break; if (b > t - .2) down = Math.max(down, ease((t - a + .045) / .045) * (1 - ease((t - b) / .07))); } return down; }, press = (pitch, t) => down_(keys[pitch], t);
  // The keys of one octave that a part holds, by the name of the note alone.
  const octaves = {}, pressName = (part, name, t) => { const list = octaves[part + name] ??= own[id(part)].filter(n => n[2] % 12 === name && n[0] > FROM - BAR && n[0] < FROM + LOOP - .06).reduce((l, n) => { const p = l.at(-1); if (p && n[0] - p[0] < .02) p[1] = Math.max(p[1], n[0] + n[1]); else { if (p) p[1] = Math.min(p[1], n[0] - .07); l.push([n[0], n[0] + Math.max(n[1], .1)]); } return l; }, []); return down_(list, t); };
  return {list: part => own[id(part)], count, hit, glide, lastOf, pressName, BEAT, BAR, FROM, LOOP, duration, clamp, mix, ease, level, all, last, bar, step, pattern, keys, press};
})();
