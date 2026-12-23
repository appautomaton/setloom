// SPDX-License-Identifier: AGPL-3.0-only
//
// Draws the picture at the top of the README: the name in three threads that run down into a cloth, which is the
// opening of ALTUM. The threads and the weaving come from the Setloom website, so check that repository out first.
//
//   uv run --with fonttools --with brotli --with uharfbuzz python docs/images/source/outline.py \
//     <site>/assets/fonts/appautomaton-serif.woff2 400 -0.03 "Make music" "by ear." > tmp/words.json
//   node docs/images/source/cloth.mjs <site>/assets tmp/words.json docs/images
//
// <site> is sites/setloom/public in github.com/appautomaton/appautomaton.github.io.
import {readFileSync, writeFileSync} from 'node:fs'; import {gunzipSync} from 'node:zlib'; import {pathToFileURL} from 'node:url'; import {resolve} from 'node:path';
const [assets, wordsAt, out] = process.argv.slice(2), from = f => import(pathToFileURL(resolve(assets, f)));
const {Band, drawMark, BASE, TOP, PITCH, WIDTH, GAP} = await from('mark.js'), {ENDS, HALF, YARN, linear, readNotes, weave} = await from('weave.js');
const packed = gunzipSync(readFileSync(resolve(assets, 'altum.notes.gz'))), cloth = weave(readNotes(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length)), [{bar: 1, side: 'left', text: 'ALTUM - G MINOR'}]);
const words = JSON.parse(readFileSync(wordsAt)), n = (v, d = 1) => String(+v.toFixed(d)).replace(/^(-?)0\./, '$1.');

// Everything is laid out on 1200 by 520. The last leg of the m stands on the middle of the cloth.
const W = 1200, H = 520, WIDE = 500, K = (W - WIDE / 2) / 2022, HEM = 14, CELL = WIDE / ENDS, PICK = 2.2, TOPS = 455 * K + 34, ROWS = 92, LEFT = W - WIDE;

// ---- the name. Every thread is made of straights and true arcs, so a piece of it is a short path.
const drawn = [], points = Band.prototype.points;
Band.prototype.points = function (o, spacing) {
  let [x, y, h] = this.from; const r = Math.PI / 180, at = () => [x - o * Math.sin(h * r), y + o * Math.cos(h * r)]; let p = at(), d = `M${n(p[0])} ${n(p[1])}`;
  for (const [side, size, degrees] of this.steps) {
    if (!side) { x += Math.cos(h * r) * size; y += Math.sin(h * r) * size; const q = at(); d += Math.abs(q[1] - p[1]) < .01 ? `H${n(q[0])}` : Math.abs(q[0] - p[0]) < .01 ? `V${n(q[1])}` : `L${n(q[0])} ${n(q[1])}`; p = q; continue; }
    const cx = x - side * size * Math.sin(h * r), cy = y + side * size * Math.cos(h * r), a = h + side * degrees; x = cx + side * size * Math.sin(a * r); y = cy - side * size * Math.cos(a * r); h = a;
    p = at(); d += `A${n(size - side * o)} ${n(size - side * o)} 0 0 ${side > 0 ? 1 : 0} ${n(p[0])} ${n(p[1])}`;
  }
  const line = points.call(this, o, spacing); drawn.push([line[0], line.at(-1), d]); return line;
};
const mark = drawMark({lead: 60, tail: b => b.go((TOPS + HEM * PICK) / K - 34 - BASE)}), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .1, threads = [[], [], []], T = 1.6, tails = [];
for (const p of mark.pieces) {
  if (p.cover) continue; const a = p.points[0], b = p.points.at(-1), hit = drawn.find(([s, e]) => near(s, a) && near(e, b)) || drawn.find(([s, e]) => near(s, b) && near(e, a)), back = !near(hit[0], a);
  // The middle leg of the m ends below the arch.
  const d = hit[2].replace(new RegExp(`V${TOP}$`), a[0] > 1700 && a[1] > BASE ? `V${TOP + PITCH + WIDTH / 2 + GAP}` : '$&'), begin = Math.max(0, p.ring ? p.end - p.ring : a[4]), start = begin / mark.end * T, time = (p.end - begin) / mark.end * T;
  threads[p.thread].push(`<path d="${d}" pathLength="1" style="--a:${n(start, 2)}s;--b:${n(Math.max(.08, time), 2)}s${back ? ';--c:-1' : ''}"/>`);
  if (p.end > mark.end - 200 && b[1] > BASE + 60) tails.push([b[0], b[1]]);
}

// ---- the cloth. One half is drawn and the other mirrors it.
const srgb = c => '#' + c.map(v => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2)).toString(16).padStart(2, '0')).join(''), dye = YARN.map(linear), groups = new Map();
const cell = (e, p) => { const i = (p * ENDS + e) * 4; return {yarn: cloth.cells[i], light: cloth.cells[i + 1] / 255, kind: cloth.cells[i + 3] & 7}; };
/** Join cells of one colour into as few boxes as possible. */
function boxes(keyOf, ends) {
  const used = new Set(), found = new Map();
  for (let p = 0; p < ROWS; p++) for (const e of ends) {
    const key = keyOf(e, p); if (!key || used.has(e * 1e4 + p)) continue; let h = 1, w = 1; while (p + h < ROWS && keyOf(e, p + h) === key && !used.has(e * 1e4 + p + h)) h++;
    const whole = x => { for (let q = p; q < p + h; q++) if (keyOf(x, q) !== key || used.has(x * 1e4 + q)) return false; return (p + h === ROWS || keyOf(x, p + h) !== key) && (!p || keyOf(x, p - 1) !== key); };
    while (ends.includes(e + w) && whole(e + w)) w++;
    for (let x = e; x < e + w; x++) for (let q = p; q < p + h; q++) used.add(x * 1e4 + q);
    if (!found.has(key)) found.set(key, []); found.get(key).push([e, p, w, h]);
  }
  return found;
}
const draw = (list, x0 = 0) => { let x = 0, y = 0; return list.map(([e, p, w, h]) => { const s = `m${e - x0 - x} ${p - y}h${w}v${h}h-${w}z`; x = e - x0; y = p; return s; }).join('').replace(/ -/g, '-'); };
const STEPS = 4, right = Array.from({length: HALF}, (_, i) => HALF + i), left = Array.from({length: 8}, (_, i) => i);
const notes = boxes((e, p) => { const c = cell(e, p); return c.kind === 1 ? srgb(dye[c.yarn].map(v => v * Math.ceil(c.light * STEPS) / STEPS)) : ''; }, right);
const letters = boxes((e, p) => cell(e, p).kind === 4 ? 'x' : '', left).get('x') || [];
const cords = []; for (let p = 0; p < ROWS; p++) if (cell(HALF + 60, p).kind === 3 || cell(HALF + 61, p).kind === 3) cords.push(p);
const calls = []; cloth.calls.forEach(call => call.forEach(({pick}, i) => { if (pick >= 0 && pick < ROWS) calls.push([pick, i]); }));
const stitches = 'm0 0h1v2h-1z' + 'm1 1h1v2h-1z'.repeat(87);
const shades = []; for (let p = -HEM; p <= ROWS; p++) { const q = Math.max(0, p), g = [0, 1, 2].map(k => (cloth.ground[q * 4 + k] / 255) ** 2 * 1.35), c = srgb(g); if (shades.at(-1)?.[1] !== c) shades.push([p, c]); }

const YARNS = {dark: ['#5fe3ff', '#a58bff', '#ff4fa3'], light: ['#1fb9df', '#8463f2', '#f2358f']}, INK = {dark: '#efe8f7', light: '#15101f'}, WARP = {dark: .42, light: .9};
export function picture(theme) {
  const colours = YARNS[theme], full = ROWS + HEM;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="none" role="img" aria-label="Setloom. Make music by ear.">
<!-- SPDX-License-Identifier: CC-BY-SA-4.0. The cloth is the opening of ALTUM, woven from its score by source/cloth.mjs. -->
<style>
@media (prefers-reduced-motion:no-preference){
.n path{stroke-dasharray:1 1.2;animation:t var(--b) var(--a) linear backwards}
@keyframes t{from{stroke-dashoffset:var(--c,1)}}
.w{animation:w 2s 1.45s cubic-bezier(.35,.1,.3,1) backwards}
@keyframes w{from{transform:scaleY(0)}}
}
</style>
<defs>
<linearGradient id="g" x2="0" y2="1">${shades.map(([p, c]) => `<stop offset="${n((p + HEM) / full, 3)}" stop-color="${c}"/>`).join('')}</linearGradient>
<linearGradient id="f">${[[0, .34], [.05, .04], [.17, .22], [.27, 0], [.41, .15], [.5, 0], [.6, .18], [.73, 0], [.85, .2], [.95, .03], [1, .34]].map(([o, a]) => `<stop offset="${n(o, 2)}" stop-color="#03040c" stop-opacity="${n(a, 2)}"/>`).join('')}</linearGradient>
<linearGradient id="e">${[4, 3, 2, 3, 4].map((y, i) => `<stop offset="${[0, '.33', '.5', '.67', 1][i]}" stop-color="${srgb(linear(colours[y - 2]).map(v => v * WARP[theme]))}"/>`).join('')}</linearGradient>
${[2, 3, 4].map((y, i) => `<linearGradient id="c${i}">${[0, 14, 40, 88].map(d => `<stop offset="${n(d / 88, 2)}" stop-color="${srgb(dye[y].map(v => v * (.42 + .72 * Math.exp(-d / 52))))}"/>`).join('')}</linearGradient>`).join('')}
<pattern id="k" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0h2v1h-2zM1 1h2v1h-2zM2 2h2v1h-2zM3 3h1v1h-1zM0 3h1v1h-1z" fill="#8f9bff" fill-opacity=".13"/></pattern>
<pattern id="v" width="2" height="1" patternUnits="userSpaceOnUse"><path d="M.4 0h1.2v1h-1.2z" fill="#fff"/></pattern>
<pattern id="p" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0h9v3h-9z" fill="#fff" fill-opacity=".2"/><path d="M0 5h9v2.4h-9z" fill="#0a0620" fill-opacity=".13"/></pattern>
<path id="s" d="${stitches}"/>
<clipPath id="w"><path class="w" d="M0 0h${ENDS}v${full}h-${ENDS}z"/></clipPath>
<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${ENDS}" height="${n((H - TOPS) / PICK, 1)}"><path d="M0 0h${ENDS}v999h-${ENDS}z" fill="url(#v)"/></mask>
<g id="h">${calls.map(([p, i]) => `<use xlink:href="#s" href="#s" y="${p}" fill="url(#c${i})"/>`).join('')}${[...notes].map(([c, list]) => `<path d="${draw(list, HALF)}" fill="${c}"/>`).join('')}</g>
${threads.map((t, i) => `<g id="t${i}" class="n">${t.join('')}</g>`).join('\n')}
</defs>
<g transform="translate(${LEFT} ${n(TOPS, 2)}) scale(${n(CELL, 4)} ${PICK})">
<path mask="url(#m)" d="M0 0h${ENDS}v${n((H - TOPS) / PICK, 1)}h-${ENDS}z" fill="url(#e)"/>
<g clip-path="url(#w)"><path d="M0 0h${ENDS}v${full}h-${ENDS}z" fill="url(#g)"/><path d="M0 0h96v${full}h-96z" fill="url(#k)"/><path d="M0 0h96v${full}h-96z" transform="matrix(-1 0 0 1 192 0)" fill="url(#k)"/>
<g transform="translate(0 ${HEM})">${cords.length ? `<path d="${cords.map(p => `M8 ${p}h176v1h-176z`).join('')}" fill="#a58bff" fill-opacity=".3"/>` : ''}<use xlink:href="#h" href="#h" x="96"/><use xlink:href="#h" href="#h" transform="matrix(-1 0 0 1 96 0)"/><path d="${draw(letters)}" fill="${srgb(dye[8].map(v => v * .8))}"/></g>
<path d="M0 0h${ENDS}v${full}h-${ENDS}z" fill="url(#f)"/><path d="M0 0h1v${full}h-1zM191 0h1v${full}h-1z" fill="#8076d8" fill-opacity=".45"/></g></g>
<g transform="scale(${n(K, 5)}) translate(0 34)" stroke-width="22">
<g class="n" stroke="#02030a" stroke-opacity=".4">${tails.map(([x, y]) => `<path d="M${n(x + 9)} ${n(TOPS / K - 34)}V${n(y)}" pathLength="1" style="--a:${n(T - .12, 2)}s;--b:.12s"/>`).join('')}</g>
${threads.map((_, i) => `<use xlink:href="#t${i}" href="#t${i}" stroke="${colours[i]}"/>`).join('')}<g stroke="url(#p)">${threads.map((_, i) => `<use xlink:href="#t${i}" href="#t${i}"/>`).join('')}</g><g stroke="#fff" stroke-width="6" stroke-opacity=".24">${threads.map((_, i) => `<use xlink:href="#t${i}" href="#t${i}"/>`).join('')}</g>
</g>
<g fill="${INK[theme]}">${words.map((w, i) => `<path transform="translate(-3 ${360 + i * 98}) scale(1)" d="${w.d}"/>`).join('')}</g>
</svg>
`;
}
for (const theme of ['dark', 'light']) { const svg = picture(theme); writeFileSync(`${out}/setloom-${theme}.svg`, svg); console.log(theme, svg.length, 'bytes'); }
