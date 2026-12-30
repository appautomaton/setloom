// SPDX-License-Identifier: AGPL-3.0-only
// Writes study.data.js: a piece in D minor that the wall, the table, the plum and the valley play when nobody brings a song. `node songs/study.mjs`
// It was written for the library and there is no recording of it. 28 parts, 140 bars at 120 beats a minute. The form: a room with one piano, the band comes in part by part until
// bar 40, a full stretch until 83, a rest without the kick, the loudest part from 94, rain from 112, and the way out from 124.
import {writeFileSync} from 'node:fs';

const BPM = 120, BAR = 240 / BPM, BARS = 140, RATE = 31.25, FRAMES = BARS * BAR * RATE, STEP = BAR / 16;
let seed = 20261229; const dice = () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const within = (a, b) => a + (b - a) * dice(), pick = list => list[Math.floor(dice() * list.length)];

// What every part is: a drum or not, how loud it is at its loudest (of 255), and how it dies away, in seconds.
const PARTS = {arp: [0, 140, .30], bass: [0, 205, .12], boom: [1, 105, .70], clap: [1, 215, .14], click: [1, 165, .04], closed: [1, 175, .05], crash: [1, 130, 1.6], drone: [0, 120, 2.0], dub: [0, 200, .30], felt: [0, 225, .55], frost: [0, 180, .90], gated: [0, 165, .12], kick: [1, 205, .16], low: [0, 175, 1.8], mono: [0, 200, .35], open: [1, 175, .18], pad: [0, 225, .90], rain: [0, 130, .25], reese: [0, 180, .40], rim: [1, 170, .05], roll: [1, 175, .60], shaker: [1, 175, .04], skin: [1, 170, .22], slide: [0, 125, .50], sub: [0, 190, .15], suck: [1, 120, .30], tile: [0, 210, .22], wash: [1, 130, 1.8]};
const names = Object.keys(PARTS), notes = [];
const play = (part, bar, step, pitch, force, long, loose = .004) => { const t = Math.max(0, bar * BAR + step * STEP + (dice() - .5) * 2 * loose); if (t < BARS * BAR - .1) notes.push([+t.toFixed(3), +long.toFixed(3), pitch, Math.round(Math.max(20, Math.min(127, force))), names.indexOf(part)]); };
const row = (part, bars, steps, pitch, force, long, rest = 0) => { for (const bar of bars) for (const [i, s] of steps.entries()) if (dice() >= rest) play(part, bar, s, pitch, (Array.isArray(force) ? force[i % force.length] : force) + within(-6, 6), long); };
const range = (a, b, step = 1) => Array.from({length: Math.ceil((b - a) / step)}, (_, i) => a + i * step);

// ---- Harmony: four chords of two bars. The second half of the song takes them a little higher. [root of the bass, the chord from low to high]
const CHORDS = [[38, [50, 57, 60, 64, 65]], [34, [50, 53, 58, 60, 65]], [31, [50, 53, 55, 58, 62]], [33, [48, 52, 55, 60, 64]]];
const LATER = [[38, [53, 57, 60, 65, 69]], [41, [53, 57, 60, 64, 67]], [36, [52, 55, 60, 62, 67]], [34, [53, 58, 60, 62, 69]]];
const chord = bar => (bar >= 64 ? LATER : CHORDS)[Math.floor(bar / 2) % 4], lift = (pitch, low, high) => { while (pitch < low) pitch += 12; while (pitch > high) pitch -= 12; return pitch; };
const beating = [...range(4, 83), ...range(94, 112), ...range(124, 139)], full = [...range(16, 83), ...range(94, 112), ...range(124, 137)], loud = [...range(94, 112)];

// ---- The piano. It opens alone, goes under the band and closes the song.
for (const bar of range(0, 139)) {
  const [root, tones] = chord(bar), many = bar < 4 ? 4 : bar < 16 ? 6 : bar >= 94 && bar < 110 ? 14 : bar >= 83 && bar < 94 || bar >= 112 && bar < 124 ? 5 : 7, steps = [0, 3, 6, 10, 12, 14, 8, 5, 2, 11, 7, 13, 4, 9].slice(0, many).sort((a, b) => a - b);
  if (bar % 2 === 0) play('felt', bar, 0, lift(root, 36, 47), 84, 1.6);
  steps.forEach((s, i) => play('felt', bar, s, lift(tones[(i * 2 + bar) % 5] + (i % 3 === 2 ? 12 : 0), 48, 84), 58 + (s % 4 ? 0 : 16) + within(-8, 10), bar < 4 ? within(.5, 1.1) : within(.14, .42), .008));
}
// ---- Glass over it: phrases of two bars that run up and come back. They grow wider with the song.
for (const bar of range(1, 138)) {
  const tones = chord(bar)[1], rest = bar >= 94 && bar < 110, steps = bar < 8 ? [2, 6, 10] : rest ? [2, 5, 8, 11, 14] : bar >= 84 && bar < 92 ? [4, 12] : [0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15, 2].slice(0, bar < 24 ? 8 : 12).sort((a, b) => a - b);
  steps.forEach((s, i) => { const way = (bar % 2 ? steps.length - 1 - i : i) / steps.length, scale = [...tones, ...tones.map(p => p + 12)]; play('tile', bar, s, lift(scale[Math.floor(way * 9.99)] + 12, 48, 84), 56 + 26 * way + within(-7, 7), within(.08, .16)); });
}
// ---- Chords that last, stabs that echo, and the sound of the room.
for (const bar of range(0, 138)) { const tones = chord(bar)[1]; if (bar >= 16 || bar % 2 === 0) for (const [s, long] of bar < 16 ? [[0, 3.6]] : bar >= 94 && bar < 110 ? [[0, 1.2], [10, .7]] : bar % 2 ? [] : [[0, 1.8], [22, 1.2]]) for (const p of tones) play('pad', bar, s, p, 70 + within(-8, 8), long, .012); }
for (const bar of [...range(5, 16), ...full]) for (const s of bar % 4 === 3 ? [3, 11] : [6, 14]) if (bar >= 16 || s > 6) for (const p of chord(bar)[1].slice(1, 4)) play('dub', bar, s, p + 12, 78 + within(-10, 10), .33);
[[0, 38], [40, 41], [84, 38]].forEach(([bar, p]) => play('drone', bar, 0, p - 2, 60, 24));
play('low', 27, 4, 41, 108, 6.5);
[[34, 38], [48, 41], [58, 43], [66, 41], [78, 36], [95, 41], [103, 38]].forEach(([bar, p]) => { play('reese', bar, 0, p, 90, 2.2); play('reese', bar, 20, p + 2, 84, 1.7); });

// ---- Low end.
for (const bar of beating) { const [root] = chord(bar), low = lift(root, 29, 41); for (const [i, s] of (bar < 16 ? [2, 6, 10, 14] : [2, 3, 6, 8, 10, 11, 14, 15]).entries()) play('bass', bar, s, low + (i === 5 ? 7 : i === 7 ? 12 : 0) - (low + 12 > 49 ? 12 : 0), i % 2 ? 76 : 96, .1); }
for (const bar of [2, 3, ...beating]) for (const s of [0, 2, 5, 8, 10, 13, 15]) play('sub', bar, s, lift(chord(bar)[0], 29, 39), s % 8 ? 78 : 100, .15);

// ---- Voices that sing above it.
const TUNE = [[0, 65, 1.2], [10, 64, .5], [16, 60, 1.0], [26, 62, .4], [32, 69, 1.4], [44, 67, .5], [48, 65, .9]];
for (const bar of [10, 24, 36, 48, 68, 76, 94, 98, 102, 106, 126, 130, 134]) for (const [s, p, long] of TUNE.slice(0, bar < 24 ? 3 : 5 + bar % 3)) play('mono', bar, s, p + (bar >= 98 && bar < 110 ? 3 : 0), 88 + within(-8, 8), long);
for (const bar of range(53, 63)) for (const [i, s] of [0, 4, 7, 10, 14].entries()) if (i < 4 + bar % 2) play('gated', bar, s, lift(chord(bar)[1][i], 51, 72), 84, .12);
for (const bar of range(72, 83)) for (const [i, s] of [0, 2, 5, 7, 10, 12, 15].entries()) play('arp', bar, s, lift(chord(bar)[1][(i + bar) % 5] + 12 * (i % 2), 61, 84), 74 + i * 3, .2);
for (const bar of [12, 20, 31, 39, 47, 55, 63, 70, 74, 78]) play('slide', bar, 8, lift(chord(bar)[1][3], 50, 68), 72, .8);
for (const bar of range(0, 137, 2.5)) play('frost', Math.floor(bar), pick([1, 5, 9, 13]), lift(pick(chord(Math.floor(bar))[1]) + 24, 60, 91), within(48, 84), 1.2);

// ---- Drums.
row('kick', beating, [0, 4, 8, 12], 36, [112, 104, 108, 104], .06);
row('clap', [...range(10, 83, 1).filter(b => b % 2 || b > 40), ...loud, ...range(125, 137, 2)], [12], 39, 100, .06);
row('closed', [...range(5, 83), ...loud, ...range(124, 139)], [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 12, 13, 14, 15], 42, [84, 52, 70, 48], .06, .1);
row('shaker', [...range(7, 83), ...range(94, 112), ...range(124, 139)], range(0, 16), 82, [70, 44, 58, 46], .06, .17);
row('open', [...range(10, 83).filter(b => b > 24 || b % 2), ...loud, ...range(125, 137)], [2, 6, 14], 46, [86, 78, 92], .06);
row('rim', [...range(6, 83), ...loud, ...range(124, 139)], [3, 6, 11, 14], 37, [72, 84, 66, 90], .06, .05);
row('click', [...range(5, 83), ...range(86, 94), ...loud, ...range(124, 139)], [1, 3, 5, 7, 9, 11, 13, 15], 75, [50, 64, 46, 70], .06, .08);
for (const bar of [8, 16, 28, 40, 52, 64, 72, 94, 102, 124, 128, 132]) { play('crash', bar, 0, 49, 104, .06); play('boom', bar, 0, 35, 110, .06); play('wash', Math.max(0, bar - 1), 8, 57, 82, .06); if (bar % 8 === 0 && bar > 8) play('suck', bar - 1, 12, 58, 86, .06); }
for (const bar of [20, 32, 36, 48, 60, 68, 76, 80, 98, 106, 130]) play('boom', bar, 0, 35, 92, .06);
for (const bar of [2, 7, 15, 23, 31, 39, 47, 51, 63, 71, 79, 82, 97, 105, 111, 127, 135]) [10, 12, 13, 15].slice(bar % 2 ? 0 : 1).forEach((s, i) => play('skin', bar, s, 48 - i * 3, 80 + i * 8, .13));
play('roll', 125, 8, 60, 96, .06); play('roll', 125, 12, 67, 104, .06);
// The rain begins at once and thins out over four bars.
for (let t = 0; t < 4.6 * 16;) { play('rain', 112, t, lift(pick(chord(112)[1]) + pick([0, 12, 24, 36]), 48, 99), within(34, 92), .1, .02); t += -Math.log(1 - dice() * .98) * (.09 + .16 * (t / 74) ** 1.6); }

// ---- How loud every part is, 31.25 times a second: the notes, each held for its length and then dying away.
notes.sort((a, b) => a[0] - b[0] || a[4] - b[4]);
const energy = Buffer.alloc(names.length * FRAMES);
names.forEach((name, part) => {
  const [, top, tail] = PARTS[name], level = new Float64Array(FRAMES);
  for (const [t, long, , force] of notes.filter(n => n[4] === part)) for (let f = Math.ceil(t * RATE); f < FRAMES; f++) { const age = f / RATE - t, v = (force / 127) ** 1.4 * Math.exp(-Math.max(0, age - (PARTS[name][0] ? 0 : long)) / tail) * (1 - .35 * Math.min(1, age / Math.max(long, .3))); if (v < .004) break; level[f] = Math.hypot(level[f], v); }
  const most = Math.max(...level); level.forEach((v, f) => { energy[part * FRAMES + f] = Math.round(v / most * top); });
});
const song = {bpm: BPM, rate: RATE, frames: FRAMES, duration: BARS * BAR, parts: names, about: names.map(name => PARTS[name][0] ? 'Drums' : ''), energy: energy.toString('base64'), notes};
writeFileSync(new URL('study.data.js', import.meta.url), `globalThis.SONG=${JSON.stringify(song)};\n`);
console.log(`study.data.js: ${notes.length} notes in ${names.length} parts, ${song.duration} s`);
