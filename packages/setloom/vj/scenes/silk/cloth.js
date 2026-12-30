/* SPDX-License-Identifier: AGPL-3.0-only */
// Written by make.mjs from packages/setloom/src/visuals/. Changes here are lost.
'use strict';
globalThis.SetloomVisuals = (() => {

// ---- loom.js
const host = {};
// One renderer for every song. It knows sound data, states and passes; it knows
// nothing about silk, watercolour or any particular track.
//
// Ingredient: {name, states: {name: {param: number | number[]}}, passes: [{name, scale | size, glsl, when?, mips?, still?}]}
//   Each pass writes `out vec4 o` and reads earlier passes as `uniform sampler2D <name>`.
//   `mips` builds smaller copies of a pass, for those that are read blurred. The last pass needs them if the lens blooms.
//   `still` marks a texture that never changes with time or sound, so it is drawn once per window size, and again when a shot
//   moves the sun and the texture shows it.
//   `when` says from the numbers it would get whether a pass has anything to show. Until it does, nothing is made for it
//   and the passes that read it see black. Two looks that share a pass share its picture too.
//   The last pass is linear light. The shared lens turns it into the final image.
// Recipe: {ingredient, chapters, colors | palette, threads, groups, lens, timeline: [{at, state, over, with}], forms, strings}
//   Every frame is a pure function of song time, so seeking and export match playback.
(function (global) {
  const HISTORY = 128;        // Rows of recent energy, newest first.
  const HISTORY_STEP = 0.04;  // Seconds per row.
  const NOTES = 96;           // Most recent notes visible to an ingredient.
  const SWELL = Array.from({length: 13}, (_, k) => (1 - Math.cos((k + 1) * 2 * Math.PI / 14)) / 14); // Half-second rise and fall.

  const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uRes;            // Pixels in this pass.
uniform float uTime;          // Song seconds.
uniform vec3 uPal[6];         // Linear light.
uniform vec3 uHue[8];         // A ring of hues in OKLab, for palettes that carry one.
uniform vec3 uSky[3], uSun[2]; // Horizon to zenith, and top to bottom. Linear light.
uniform vec3 uInk[2];         // What lines are drawn with, left and right.
uniform float uRich;          // 0: six colours. 1: the whole ring.
uniform sampler2D uEnergy;    // x: thread, y: age. r: measured energy, g: the same with mass.
uniform sampler2D uNotes;     // Row 0: age, length, pitch, velocity. Row 1: thread, seed.
uniform float uThreads;
uniform int uNoteCount;
out vec4 o;
// A colour anywhere on the ring. Blended in OKLab so nothing between two hues turns grey.
vec3 hue(float x) {
  float y = fract(x) * 8., i = floor(y), k = smoothstep(0., 1., y - i);
  vec3 a = uHue[int(i)], b = uHue[(int(i) + 1) % 8], c = mix(a, b, k);
  c.yz *= mix(1., mix(length(a.yz), length(b.yz), k) / max(length(c.yz), 1e-3), .6);   // The straight way between two far hues runs through grey.
  vec3 q = vec3(c.x + .3963377774 * c.y + .2158037573 * c.z, c.x - .1055613458 * c.y - .0638541728 * c.z, c.x - .0894841775 * c.y - 1.2914855480 * c.z);
  q = q * q * q;
  return max(vec3(4.0767416621 * q.x - 3.3077115913 * q.y + .2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - .3413193965 * q.z, -.0041960863 * q.x - .7034186147 * q.y + 1.7076147010 * q.z), 0.);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return v; }
float energy(float thread, float age) {
  return texture(uEnergy, vec2((clamp(floor(thread), 0., uThreads - 1.) + .5) / uThreads, (age / ${HISTORY_STEP} + .5) / ${HISTORY}.)).r;
}
// Energy as a heavy material feels it. Smooth enough to displace a surface.
float swell(float thread, float age) {
  float y = age / ${HISTORY_STEP}, f = fract(y), g = 1. - f, sum = 0.;
  vec4 w = vec4(g * g * g, 4. - 6. * f * f + 3. * f * f * f, 4. - 6. * g * g + 3. * g * g * g, f * f * f) / 6.;
  for (int k = 0; k < 4; k++) sum += w[k] * texelFetch(uEnergy, ivec2(int(clamp(thread, 0., uThreads - 1.)), clamp(int(y) + k - 1, 0, ${HISTORY - 1})), 0).g;
  return sum;
}
// Cubic B-spline lookup. Hides texel edges when magnifying small passes and mips.
vec4 smoothLod(sampler2D s, vec2 uv, float lod) {
  vec2 size = vec2(textureSize(s, int(lod))), st = uv * size - .5, f = fract(st); st -= f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (st - .5 + w1 / g0) / size, b = (st + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * textureLod(s, a, lod) + g1.x * textureLod(s, vec2(b.x, a.y), lod))
       + g1.y * (g0.x * textureLod(s, vec2(a.x, b.y), lod) + g1.x * textureLod(s, b, lod));
}
// The same spline from exact texels. Use it when the result will be differentiated:
// hardware filtering has 8-bit weights, which show up as a grid in the normals.
vec4 exactLod(sampler2D s, vec2 uv, int lod) {
  ivec2 size = textureSize(s, lod);
  vec2 st = uv * vec2(size) - .5, f = fract(st), g = 1. - f;
  ivec2 at = ivec2(floor(st));
  vec4 wx = vec4(g.x * g.x * g.x, 4. - 6. * f.x * f.x + 3. * f.x * f.x * f.x, 4. - 6. * g.x * g.x + 3. * g.x * g.x * g.x, f.x * f.x * f.x) / 6.;
  vec4 wy = vec4(g.y * g.y * g.y, 4. - 6. * f.y * f.y + 3. * f.y * f.y * f.y, 4. - 6. * g.y * g.y + 3. * g.y * g.y * g.y, f.y * f.y * f.y) / 6.;
  vec4 sum = vec4(0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++)
    sum += wx[x] * wy[y] * texelFetch(s, clamp(at + ivec2(x, y) - 1, ivec2(0), size - 1), lod);
  return sum;
}
`;

  const LENS = `
uniform sampler2D image;
uniform float uExposure, uBloom, uVignette, uGrain, uFlat, uFrame, uVivid;
// Filmic curve fitted per channel, with highlights allowed to desaturate toward white.
vec3 film(vec3 x) {
  float peak = max(x.r, max(x.g, x.b));
  x = mix(x, vec3(dot(x, vec3(.2126, .7152, .0722))), smoothstep(.8, 6., peak) * .55);
  return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, c = uv - .5;
  vec3 col = texture(image, uv).rgb;
  vec3 glow = smoothLod(image, uv, 3.).rgb * .34 + smoothLod(image, uv, 4.).rgb * .28
            + smoothLod(image, uv, 5.).rgb * .22 + smoothLod(image, uv, 6.).rgb * .16;
  col = mix(col, glow, uBloom) * uExposure;
  col *= mix(1., smoothstep(1.05, .2, length(c * vec2(1., .82))), uVignette);
  col = mix(film(col), clamp(col, 0., 1.), uFlat);
  col = clamp(mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, 1. + uVivid), 0., 1.);
  col = mix(12.92 * col, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));
  float grain = hash(gl_FragCoord.xy + fract(uFrame * .618) * 311.) + hash(gl_FragCoord.yx + fract(uFrame * .382) * 173.) - 1.;
  col += grain * (uGrain * (1. - .6 * dot(col, vec3(.333))) + .5 / 255.);
  o = vec4(col, 1.);
}`;
  const LENS_DEFAULTS = {uExposure: 1, uBloom: 0.18, uVignette: 0.5, uGrain: 0.018, uFlat: 0, uVivid: 0};
  const RICH_LENS = {uExposure: 1.08, uBloom: 0.22, uVignette: 0.4, uVivid: 0.16};

  const lerp = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); };

  // Resolve the timeline at `t`. Missing params inherit the ingredient's first state.
  function resolve(states, timeline, t) {
    const base = Object.values(states)[0];
    const pose = cue => {
      if (!states[cue.state]) throw new Error('Unknown state: ' + cue.state);
      return {...base, ...states[cue.state], ...cue.with};
    };
    let now = pose(timeline[0]);
    for (const cue of timeline.slice(1)) {
      if (t < cue.at) break;
      const next = pose(cue), k = ease((t - cue.at) / Math.max(1e-3, cue.over ?? 2));
      now = Object.fromEntries(Object.keys(next).map(key => [key, lerp(now[key], next[key], k)]));
    }
    return now;
  }

  const mixHex = (a, b, k) => '#' + [1, 3, 5].map(i => {
    const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
    return Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
  }).join('');
  // A tone is what colour the picture is right now: six role colours, the ring with its sky and sun, and lens settings.
  // `rich` is 0 for palettes of six colours and 1 for those that carry a ring.
  function mixTone(a, b, k) {
    const keys = new Set([...Object.keys(a.lens), ...Object.keys(b.lens)]), lens = {};
    for (const key of keys) lens[key] = lerp(a.lens[key] ?? LENS_DEFAULTS[key], b.lens[key] ?? LENS_DEFAULTS[key], k);
    const both = {colors: a.colors.map((c, i) => mixHex(c, b.colors[i], k)), lens, rich: lerp(a.rich, b.rich, k)};
    // A palette without a ring borrows the other's while the two change over.
    for (const key of ['ring', 'sky', 'sun', 'rings', 'ink']) both[key] = key === 'ink' || a.rich && b.rich ? a[key].map((c, i) => global.Loom.color.mix(c, b[key][i], k)) : (a.rich ? a : b)[key];
    return both;
  }
  // `song` means the colours written for this recipe, `mix-<number>` an invented palette.
  const invented = new Map();
  function palette(name) {
    const {palettes, color} = global.Loom, seed = /^mix-(\d+)$/.exec(name);
    if (!seed) return palettes[name];
    if (!invented.has(name)) invented.set(name, color.invent(+seed[1]));
    return invented.get(name);
  }
  // A song may change its palette with its scenes. Each cue that names one hands over to it, and the recipe's own holds until then.
  function tone(recipe, name, t) {
    const cues = name === 'song' ? (recipe.forms || []).filter(c => c.palette) : [], i = cues.findLastIndex(c => t >= c.at);
    if (i < 0) return wear(recipe, name, t);
    const {at, over = 1.6, palette} = cues[i], k = over ? ease((t - at) / over) : 1, now = wear(recipe, palette, t);
    return k < 1 ? mixTone(wear(recipe, i ? cues[i - 1].palette : 'song', t), now, k) : now;
  }
  function wear(recipe, name, t) {
    const {chapters, ring, turns, lens = {}, ...rest} = name === 'song' && recipe.colors ? {chapters: recipe.colors} : palette(name === 'song' ? recipe.palette : name);
    const along = (start, step) => recipe.chapters.reduce((now, {at, over}, i) => i && t >= at ? step(now, i, ease((t - at) / (over ?? 4))) : now, start);
    if (ring) {
      // Chapters move around the ring by the shorter way, so a change of chapter is never a detour through grey.
      const turn = along(turns[0], (now, i, k) => now + ((turns[i % turns.length] - now) % 1 + 1.5) % 1 * k - 0.5 * k);
      return {...global.Loom.color.derive({ring, ...rest}, Math.round(turn * 2000) / 2000), lens: {...RICH_LENS, ...lens}};
    }
    const colors = along(chapters[0], (now, i, k) => now.map((c, j) => mixHex(c, chapters[i % chapters.length][j], k)));
    return {colors, lens, rich: 0, ink: Array(2).fill(global.Loom.color.darker(colors[1], 0.30, 1.4)), ring: Array(8).fill(colors[2]), sky: Array(3).fill(colors[1]), sun: Array(2).fill(colors[3]), rings: Array(6).fill(colors[2])};
  }

  // Everything a visual may ask about a song at time `t`. Pure lookups, shared by every layer.
  function createSound(score) {
    const bytes = Uint8Array.from(atob(score.energy), c => c.charCodeAt(0));
    const rows = new Map(score.parts.map((p, i) => [p.id, i])), byPart = score.parts.map(() => []);
    for (const note of score.notes) byPart[note[4]].push(note);
    const range = byPart.map(notes => notes.reduce(([lo, hi], n) => [Math.min(lo, n[2]), Math.max(hi, n[2])], [127, 0]));
    const row = id => {
      if (!rows.has(id)) throw new Error('Unknown part: ' + id);
      return rows.get(id);
    };
    // Presentation focus. A soloed part keeps 1 while the rest fall to 0.
    const weight = new Float32Array(score.parts.length).fill(1);
    const level = (part, t) => weight[part] * measured(part, t);
    function measured(part, t) {
      const x = Math.max(0, Math.min(score.frames - 1.001, t * score.rate)), i = Math.floor(x), at = part * score.frames + i;
      return t < 0 ? 0 : (bytes[at] + (bytes[at + 1] - bytes[at]) * (x - i)) / 255;
    }
    // A group follows its loudest members, averaged over a short window so light never flickers.
    function group(ids, t, window) {
      if (!ids.length) return 0;
      let sum = 0;
      for (let k = 0; k < 6; k++) sum += Math.max(...ids.map(id => level(row(id), t - k * window / 6)));
      return sum / 6;
    }
    // Index of the first note after `t`.
    function after(notes, t) {
      let lo = 0, hi = notes.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (notes[mid][0] <= t) lo = mid + 1; else hi = mid; }
      return lo;
    }
    // Where a note sits in its part's own range (0-1), or null for a part with a single pitch.
    const place = (part, note) => { const [lo, hi] = range[part]; return hi > lo ? (note[2] - lo) / (hi - lo) : null; };
    // How recently a part was struck (0-1) and where its pitch sits in its own range (0-1).
    function touch(part, t) {
      const notes = byPart[part], i = after(notes, t) - 1;
      if (i < 0) return {strike: 0, pitch: 0.5};
      const age = t - notes[i][0], k = Math.min(1, age / 0.09), to = place(part, notes[i]) ?? 0.5, from = i ? place(part, notes[i - 1]) ?? 0.5 : to;
      return {strike: Math.exp(-age * 5) * (0.5 + notes[i][3] / 254), pitch: from + (to - from) * k * k * (3 - 2 * k)};
    }
    // Where a MIDI controller of a part stands (0-1), or null when it never moves. The part is named as in the recipe: control('Bass', 74, t).
    function control(id, number, t) {
      const line = score.controls?.[id]?.[number];
      if (!line) return null;
      let lo = 0, hi = line.length / 2 - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (line[mid * 2] <= t) lo = mid; else hi = mid - 1; }
      const [a, v, b = a, w = v] = line.slice(lo * 2, lo * 2 + 4), k = b > a ? Math.max(0, (t - a) / (b - a)) : 0;
      return (v + (w - v) * k) / 127;
    }
    // When a part is next heard, or null while it is sounding. Wraps to its first entry.
    function nextSound(part, t) {
      const heard = s => measured(part, s) > 0.1;
      for (let s = t; s < t + 1.2; s += 0.05) if (heard(s)) return null;
      for (let s = t + 1.2; s < score.duration; s += 0.05) if (heard(s)) return s;
      for (let s = 0; s < t; s += 0.05) if (heard(s)) return s;
      return null;
    }
    // Where the song is as a whole, for what changes between its first bar and its last. A solo leaves it alone.
    //   grown: how much of everything the song plays has sounded, 0-1. It climbs quickly where many parts play.
    //   full: how much sounds around now, over four bars, 0-1. The fullest moment of the song is 1.
    //   ebb: 0 until the last full moment is over, then up to 1 at the end.
    let whole;
    function story(t) {
      whole ??= survey();
      const {upTo, most, turn, end} = whole, clip = x => Math.max(0, Math.min(1, x));
      return {grown: upTo(t) / (upTo(end) || 1), full: most ? around(upTo, t) / most : 0, ebb: most ? clip((t - turn) / (end - turn)) : 0};
    }
    const around = (upTo, t) => upTo(t + 480 / score.bpm) - upTo(t - 480 / score.bpm);
    function survey() {
      const {frames, rate, duration} = score, sum = new Float64Array(frames + 1);
      for (let i = 0; i < frames; i++) { sum[i + 1] = sum[i]; for (let at = i; at < bytes.length; at += frames) sum[i + 1] += bytes[at]; }
      const upTo = t => { const x = Math.max(0, Math.min(frames - 0.001, t * rate)), i = Math.floor(x); return sum[i] + (sum[i + 1] - sum[i]) * (x - i); };
      let most = 0, turn = 0;
      for (let t = 0; t < duration; t += 0.25) most = Math.max(most, around(upTo, t));
      for (let t = 0; t < duration; t += 0.25) if (around(upTo, t) > 0.8 * most) turn = t;
      return {upTo, most, turn: Math.max(0, Math.min(turn, duration - 8)), end: duration};
    }
    return {score, notes: byPart, words: score.words || [], control, row, level, measured, weight, group, after, place, touch, nextSound, story};
  }

  // Where the sun stands, or the moon at night: [across, above the horizon, radius], in half frame heights from the middle of the
  // horizon. `at` is its share of the way across, `size` 1 is the usual one, and `high` lifts it, by shares of the frame's height.
  const sunOf = ({at = 0.64, size = 1, high = 0} = {}, aspect) => [(at * 2 - 1) * aspect, 0.48 * size + high * 2, 0.72 * size];

  // What a form is given to move by at second `t`. `bars` counts the bars since the song began, `turn` is twice that and `flow` a quarter.
  // `kick` and `lean` follow the low and the lead group of the recipe. A song without a lead voice leans neither way. `voice` lists the rows of the lead parts.
  function motion(sound, recipe, t, aspect = 16 / 9) {
    const bars = t * sound.score.bpm / 240, {low, voice} = recipe.groups;
    return {sound, t, aspect, sun: sunOf({}, aspect), bars, turn: bars * 2, flow: bars / 4, kick: sound.group(low.parts, t, 0.06), lean: voice.parts.length ? sound.group(voice.parts, t, 0.5) * 2 - 1 : 0, voice: voice.parts.map(sound.row), ...sound.story(t)};
  }

  const samePass = (a, b) => a.name === b.name && a.glsl === b.glsl && a.scale === b.scale && String(a.size) === String(b.size) && a.mips === b.mips && a.precise === b.precise && a.still === b.still;
  function createLoom(canvas, score) {
    const gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: true});
    if (!gl) throw new Error('WebGL2 is unavailable');
    if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear')) throw new Error('Float textures are unavailable');
    const sound = createSound(score), {row, level, group} = sound;
    let recipe, passes = [], lens, threads = [], threadOf, energyTex, notesTex, figureTex, nothing;

    // Every shader this picture has used stays, so a song can go back and forth between looks. The browser compiles one while the
    // picture goes on. Only the first question about it has to wait, so ask for it early with `prepare`, and a cut is on time.
    const programs = new Map(), patient = gl.getExtension('KHR_parallel_shader_compile');
    let waiting = [], points = {};
    function start(source) {
      if (programs.has(source)) return programs.get(source);
      const p = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, COMMON + source]].map(([type, text]) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(p, s);
        return s;
      });
      gl.linkProgram(p);
      programs.set(source, {p, shaders});
      return programs.get(source);
    }
    function prepare({ingredient}, numbers) {
      if (!gl.isContextLost()) for (const {glsl, when, precise} of ingredient.passes) if (!when || when(numbers)) waiting.push({made: start(glsl), precise});
    }
    // The graphics card finishes a shader only when it draws for the first time, which can hold the picture up for a tenth of a
    // second. `warm` has one of those that wait draw a single point out of sight. It returns true while there are more.
    function warm() {
      while (waiting[0]?.made.drawn) waiting.shift();
      if (gl.isContextLost() || !waiting.length) return false;
      const {made, precise} = waiting[0], {p} = made, format = precise ? 'RGBA32F' : 'RGBA16F';
      if (patient && !gl.getProgramParameter(p, patient.COMPLETION_STATUS_KHR)) return true;
      waiting.shift();
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return waiting.length > 0;   // `draw` says what is wrong with it, if it is ever needed.
      if (!points[format]) {
        points[format] = gl.createFramebuffer();
        const tex = texture(gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl[format], 1, 1, 0, gl.RGBA, precise ? gl.FLOAT : gl.HALF_FLOAT, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, points[format]);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, points[format]);
      gl.useProgram(p);
      gl.viewport(0, 0, 1, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, nothing);   // Every sampler reads from here until it is told otherwise.
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return made.drawn = true;
    }
    function program(name, source) {
      const made = start(source), {p, shaders} = made;
      if (made.uniforms) return made;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const broken = shaders.find(s => !gl.getShaderParameter(s, gl.COMPILE_STATUS));
        throw new Error(name + ': ' + (broken ? gl.getShaderInfoLog(broken) : gl.getProgramInfoLog(p)));
      }
      const uniforms = made.uniforms = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const u = gl.getActiveUniform(p, i), key = u.name.replace('[0]', '');
        uniforms[key] = {at: gl.getUniformLocation(p, u.name), type: u.type};
      }
      return made;
    }

    function texture(filter) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    // Everything that lives on the graphics card. A driver reset, a sleeping laptop or a greedy tab can take it all
    // away in mid-song; the browser then hands the context back empty, and the picture is rebuilt where it was.
    function furnish() {
      gl.getExtension('EXT_color_buffer_float');
      gl.getExtension('OES_texture_float_linear');
      gl.bindVertexArray(gl.createVertexArray());
      [energyTex, notesTex, figureTex] = [gl.LINEAR, gl.NEAREST, gl.LINEAR_MIPMAP_LINEAR].map(texture);
      nothing = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      lens = undefined;
      passes = [];
      programs.clear();
      waiting = [];
      points = {};
      if (recipe) use(recipe);
    }
    furnish();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', furnish);

    function set(prog, name, value) {
      const u = prog.uniforms[name];
      if (!u) return;
      if (u.type === gl.INT) gl.uniform1i(u.at, value);
      else if (typeof value === 'number') gl.uniform1f(u.at, value);
      else gl[`uniform${{[gl.FLOAT]: 1, [gl.FLOAT_VEC2]: 2, [gl.FLOAT_VEC4]: 4}[u.type] || 3}fv`](u.at, value);
    }

    function use(next) {
      if (gl.isContextLost()) { recipe = next; return; }
      const old = passes;
      recipe = next;
      threads = (recipe.threads || score.parts.map(p => p.id)).map(row);
      threadOf = new Map(threads.map((part, i) => [part, i]));
      passes = recipe.ingredient.passes.map(pass => ({...old.find(p => samePass(p, pass)), ...pass}));
      for (const {prog, tex, fbo} of old) if (prog && !passes.some(p => p.tex === tex)) { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); }
      lens ??= program('lens', LENS);
    }

    // Everything a pass needs on the graphics card, at this window size.
    function fit(pass, width, height) {
      const [w, h] = pass.size || [Math.round(width * (pass.scale || 1)), Math.round(height * (pass.scale || 1))];
      if (!pass.prog) Object.assign(pass, {prog: program(pass.name, pass.glsl), tex: texture(pass.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR), fbo: gl.createFramebuffer(), w: 0});
      if (pass.w === w && pass.h === h) return;
      Object.assign(pass, {w, h, done: false});
      gl.bindTexture(gl.TEXTURE_2D, pass.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, pass.precise ? gl.RGBA32F : gl.RGBA16F, w, h, 0, gl.RGBA, pass.precise ? gl.FLOAT : gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pass.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pass.tex, 0);
    }

    function uploadSound(t) {
      const wide = threads.length, field = new Float32Array(wide * HISTORY * 2), raw = new Float32Array(HISTORY + SWELL.length);
      for (let x = 0; x < wide; x++) {
        for (let y = 0; y < raw.length; y++) raw[y] = level(threads[x], t - y * HISTORY_STEP);
        for (let y = 0; y < HISTORY; y++) {
          const at = (y * wide + x) * 2;
          field[at] = raw[y];
          for (let k = 0; k < SWELL.length; k++) field[at + 1] += raw[y + k] * SWELL[k];
        }
      }
      gl.bindTexture(gl.TEXTURE_2D, energyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, wide, HISTORY, 0, gl.RG, gl.FLOAT, field);

      const data = new Float32Array(NOTES * 8);
      let count = 0;
      for (let i = sound.after(score.notes, t) - 1; i >= 0 && count < NOTES; i--) {
        const [start, length, pitch, velocity, part] = score.notes[i];
        const thread = threadOf.get(part);
        if (thread === undefined) continue;
        data.set([t - start, length, pitch, velocity / 127], count * 4);
        data.set([thread, (i * 0.61803398875) % 1, 0, 0], (NOTES + count) * 4);
        count++;
      }
      gl.bindTexture(gl.TEXTURE_2D, notesTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NOTES, 2, 0, gl.RGBA, gl.FLOAT, data);
      return count;
    }

    function draw(t, width = canvas.width, height = canvas.height, extra = {}) {
      if (gl.isContextLost()) return;
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      const count = uploadSound(t);
      if (extra.figure) {
        gl.bindTexture(gl.TEXTURE_2D, figureTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, extra.figure);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      const params = resolve(recipe.ingredient.states, recipe.timeline, t);
      const groups = Object.entries(recipe.groups || {}).map(([name, g]) => ['u' + name[0].toUpperCase() + name.slice(1), group(g.parts || g, t, g.window || 0.12)]);
      const {toLab, toLinear} = global.Loom.color, {colors, ring, sky, sun, ink, rich, lens: tint} = extra.tone || tone(recipe, 'song', t);
      const arrays = {uPal: colors.flatMap(toLinear), uHue: ring.flatMap(toLab), uSky: sky.flatMap(toLinear), uSun: sun.flatMap(toLinear), uInk: ink.flatMap(toLinear)};
      const run = (prog, inputs, w, h, extra) => {
        prog.drawn = true;
        gl.useProgram(prog.p);
        gl.viewport(0, 0, w, h);
        let unit = 0;
        for (const [name, tex] of [['uEnergy', energyTex], ['uNotes', notesTex], ['uFigure', figureTex], ...inputs]) {
          if (!prog.uniforms[name]) continue;
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(prog.uniforms[name].at, unit++);
        }
        set(prog, 'uRes', [w, h]);
        set(prog, 'uTime', t);
        set(prog, 'uThreads', threads.length);
        set(prog, 'uNoteCount', count);
        for (const key in arrays) if (prog.uniforms[key]) gl.uniform3fv(prog.uniforms[key].at, arrays[key]);
        set(prog, 'uRich', rich);
        for (const [name, value] of extra) set(prog, name, value);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const known = {...params, ...extra}, values = [...Object.entries(params), ...groups, ...Object.entries(extra)], inputs = [];
      for (const pass of passes) {
        if (pass.when && !pass.when(known)) { inputs.push([pass.name, nothing]); continue; }
        fit(pass, width, height);
        const sunny = pass.still && pass.prog.uniforms.uSunSpot && String(extra.uSunSpot);
        if (!(pass.done && pass.still && pass.sunny === sunny)) {
          pass.sunny = sunny;
          gl.bindFramebuffer(gl.FRAMEBUFFER, pass.fbo);
          run(pass.prog, inputs, pass.w, pass.h, values);
          if (pass.mips) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, pass.tex);
            gl.generateMipmap(gl.TEXTURE_2D);
          }
          pass.done = true;
        }
        inputs.push([pass.name, pass.tex]);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const optics = {...LENS_DEFAULTS, ...recipe.lens, ...tint, uVivid: tint.uVivid || 0, ...recipe.ingredient.lens, uFrame: Math.floor(t * 24) % 997};
      run(lens, [['image', passes[passes.length - 1].tex]], width, height, Object.entries(optics));
    }

    return {gl, sound, use, prepare, warm, draw};
  }

  // A recipe needs `groups`: which parts are the low end, which are the lead voice and, if there is one, the air above.
  // It needs `forms` too for every look except the open cloth. Give it a `palette` by name, or `colors` of its own.
  // `score` is the song it is for, when that is not its own name. The rest starts from these.
  const PLAIN = {palette: 'tropic', chapters: [{at: 0, over: 1}], timeline: [{state: 'hang'}], strings: [{state: 'sound'}]};
  function addSong(name, given) {
    const {low, voice, air = {...voice, window: 0.4}} = given.groups || {};
    if (!low || !voice) throw new Error(`The song "${name}" needs \`groups\` with \`low\` and \`voice\`, each as {parts: [ids]}. A song without one of them gives an empty list.`);
    return global.Loom.recipes[name] = {score: name, ingredient: global.Loom.ingredients.silk, ...PLAIN, ...given, groups: {low: {window: 0.06, ...low}, voice: {window: 0.5, ...voice}, air}};
  }

  global.Loom = {createLoom, createSound, motion, sunOf, resolve, tone, mixTone, palette, addSong, ingredients: {}, palettes: {}, forms: {}, scenes: {}, recipes: {}};
})(host);
const {Loom} = host;

// ---- color.js
// Colour that stays vivid. A brilliant palette is a ring of eight hues and a night colour; everything else is
// derived from where the song stands on the ring. All blending happens in OKLab, where halfway between two
// bright colours is still a bright colour.
Loom.color = (function () {
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const memo = make => { const kept = new Map(); return key => { if (!kept.has(key)) { if (kept.size > 4000) kept.clear(); kept.set(key, make(key)); } return kept.get(key); }; };
  const toLab = memo(hex => {
    const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  });
  const fromLab = ([L, a, b]) => {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  };
  // The nearest colour a screen can show: same lightness and hue, as much chroma as fits.
  function toHex([L, a, b]) {
    let k = 1;
    const fits = k => fromLab([L, a * k, b * k]).every(v => v > -0.002 && v < 1.002);
    if (!fits(1)) { let lo = 0; for (let i = 0; i < 9; i++) { const mid = (lo + k) / 2; if (fits(mid)) lo = mid; else k = mid; } k = lo; }
    return '#' + fromLab([L, a * k, b * k]).map(v => { v = clamp(v); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');
  }
  const polar = (L, C, h) => [L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)];
  const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const mix = (a, b, k) => toHex(between(toLab(a), toLab(b), k));
  // A colour at any point of a ring, 0-1.
  function sample(labs, x) {
    const y = (x - Math.floor(x)) * labs.length, i = Math.floor(y), f = y - i;
    const p = labs[i], q = labs[(i + 1) % labs.length], k = f * f * (3 - 2 * f), [L, a, b] = between(p, q, k);
    // The straight way between two far hues runs through grey, so give back most of the chroma it loses there.
    const lift = 0.4 + 0.6 * (Math.hypot(p[1], p[2]) * (1 - k) + Math.hypot(q[1], q[2]) * k) / Math.max(1e-3, Math.hypot(a, b));
    return [L, a * lift, b * lift];
  }
  // The same colour at another lightness. `rich` scales its chroma. Yellow only lives in the light: taken down as it is
  // it turns olive and orange turns brown, so both lean to crimson on the way, and yellow-green leans to emerald, as a painter would mix them.
  function tone([L, a, b], light, rich = 1) {
    const h = Math.atan2(b, a) * 180 / Math.PI, C = Math.hypot(a, b) * rich, drop = clamp((L - light) / 0.35);
    const to = 20 + 147 * step(112, 124, h), reach = step(28, 58, h) * (1 - step(150, 166, h));
    return polar(light, C, h + (to - h) * drop * reach * 0.85);
  }

  // For large flat areas. Yellow keeps its light there: a wide field of mustard dulls everything around it.
  // `keep` 0-1 lets go of that where the area is meant to be dark, and yellow then leans to crimson like any other.
  function flat(lab, light, rich, keep = 1) {
    const h = Math.atan2(lab[2], lab[1]) * 180 / Math.PI, gold = step(60, 84, h) * (1 - step(114, 130, h));
    return tone(lab, light + (Math.max(light, 0.85) - light) * gold * keep, rich);
  }

  // Two inks for drawing. Of all the hues on the ring, the ones that are still a colour when they are almost black,
  // and that stand apart from the sun they are drawn against.
  function inks(labs, sun, light) {
    const angle = ([, a, b]) => Math.atan2(b, a) * 180 / Math.PI, apart = (p, q) => Math.abs(((angle(p) - angle(q)) % 360 + 540) % 360 - 180);
    const dark = labs.map(lab => toLab(toHex(tone(lab, light, 1.5)))), rate = lab => Math.hypot(lab[1], lab[2]) + 0.0006 * apart(lab, sun);
    const first = dark.reduce((best, lab) => rate(lab) > rate(best) ? lab : best);
    const near = lab => { const d = apart(lab, first); return rate(lab) - 0.0012 * Math.abs(d - 45); };
    return [first, dark.reduce((best, lab) => near(lab) > near(best) ? lab : best)].map(toHex);
  }

  // Six roles, a sky and a sun from a ring, standing at `turn`.
  function derive({ring, night, light = false}, turn) {
    const labs = ring.map(toLab), at = x => sample(labs, turn + x), lead = at(0), warm = at(0.16), far = at(0.45), dark = toLab(night);
    const hex = (lab, L, k) => toHex(tone(lab, L, k));
    const spread = Array.from({length: 8}, (_, i) => toHex(at(i / 8)));
    if (light) return {
      colors: [hex(far, 0.52, 0.9), hex(lead, 0.62, 1.1), hex(lead, 0.86, 1.3), hex(warm, 0.975, 0.4), hex(far, 0.82, 1.5), hex(warm, 0.92, 1)],
      ink: inks(labs, at(0.3), 0.40), ring: spread, sky: [hex(warm, 0.93, 1.1), hex(lead, 0.86, 1.3), hex(far, 0.78, 1.3)], sun: [hex(at(0.3), 0.97, 0.7), hex(warm, 0.88, 1.5)], rich: 1,
      rings: [0.94, 0.90, 0.86, 0.82, 0.78, 0.74].map((L, i) => hex(at(0.02 + 0.07 * i), L, 1.35)),
    };
    return {
      colors: [toHex(between(tone(dark, 0.10), tone(lead, 0.10, 0.3), 0.3)), toHex(between(tone(dark, 0.24), tone(lead, 0.27, 0.55), 0.6)), toHex(lead), hex(warm, 0.95, 0.28), toHex(far), toHex(warm)],
      ink: inks(labs, at(0.08), 0.33), ring: spread, sky: [hex(warm, Math.min(warm[0], 0.70)), hex(lead, 0.48, 0.95), toHex(between(tone(dark, 0.17), tone(far, 0.24, 0.6), 0.6))], sun: [hex(at(0.27), 0.88, 0.9), toHex(flat(at(0.08), 0.68, 1.05))], rich: 1,
      // From the sun outward, for materials that paint the sky in flat steps.
      rings: [0.80, 0.70, 0.60, 0.49, 0.38, 0.28].map((L, i) => toHex(flat(at(0.02 + 0.07 * i), Math.min(L, at(0.02 + 0.07 * i)[0]), 1.2, Math.max(0, 1 - i / 3)))),
    };
  }

  // The lightness at which a hue is most intense on a screen: high for yellow, low for blue.
  const brightest = memo(hue => {
    let best = 0, at = 0.7;
    for (let L = 0.4; L < 0.98; L += 0.02) {
      let C = 0;
      while (C < 0.34 && fromLab(polar(L, C, hue)).every(v => v > -0.002 && v < 1.002)) C += 0.005;
      if (C > best) { best = C; at = L; }
    }
    return at;
  });

  // Endless palettes, one per number. The rules keep each one in tune: neighbours on the ring stay close,
  // each hue sits near the lightness where it is most intense, and chroma is the most the screen can give.
  function invent(seed) {
    let n = seed >>> 0;
    const next = () => { n = (n + 0x6D2B79F5) >>> 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const home = next() * 360, side = next() < 0.5 ? -1 : 1, plan = Math.floor(next() * 4), wide = 90 + 80 * next(), leap = 140 + 50 * next(), crest = Math.floor(next() * 8);
    // Out and back along an arc; an arc with one bold opposite; two arcs facing each other; the whole wheel.
    const hues = [
      i => home + side * wide * Math.sin(Math.PI * i / 8),
      i => i === 5 ? home + leap : home + side * wide * Math.sin(Math.PI * i / 8),
      i => i < 4 ? home + side * wide * 0.4 * i / 3 : home + leap + side * wide * 0.4 * (i - 4) / 3,
      i => home + side * 45 * i,
    ][plan];
    const ring = Array.from({length: 8}, (_, i) => toHex(polar(0.8 * brightest(hues(i)) + 0.15 + 0.05 * Math.cos((i - crest) * Math.PI / 4), 0.32, hues(i))));
    return {label: `Mix ${seed}`, ring, night: toHex(polar(0.13, 0.04, home + leap)), turns: [0, 0.25, 0.625, 0.375].map(t => t + next() * 0.06)};
  }
  const toLinear = memo(hex => fromLab(toLab(hex)));
  return {toLab, toHex, toLinear, mix, sample, derive, invent, darker: (hex, L, rich = 1.1) => toHex(tone(toLab(hex), Math.min(L, toLab(hex)[0]), rich))};
})();

// ---- lines.js
// Geometry shared by every material: a line with a nib, and one drawing becoming another.
Loom.lines = (function () {
  const n = v => (Math.round(v * 10) / 10).toString();
  const memo = (make, limit) => {
    const kept = new Map();
    return (key, ...rest) => {
      if (!kept.has(key)) { if (kept.size > limit) kept.clear(); kept.set(key, make(key, ...rest)); }
      return kept.get(key);
    };
  };

  // Path data to polylines: [{points, closed}]. Corners stay exact, curves become short segments.
  function read(d) {
    const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [], subs = [];
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, qx = 0, qy = 0, sub = null;
    const num = () => +tokens[i++], to = (u, v) => { sub.points.push([x = u, y = v]); };
    const open = () => { if (!sub) { sub = {points: [[x, y]], closed: false}; subs.push(sub); } };
    const bezier = (points, steps) => {
      for (let k = 1; k <= steps; k++) {
        let p = points;
        while (p.length > 1) p = p.slice(1).map((b, j) => [p[j][0] + (b[0] - p[j][0]) * k / steps, p[j][1] + (b[1] - p[j][1]) * k / steps]);
        sub.points.push(p[0]);
      }
      [x, y] = points.at(-1);
    };
    while (i < tokens.length) {
      if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
      const C = cmd.toUpperCase(), rel = C !== cmd, ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'M') { x = sx = num() + ox; y = sy = num() + oy; sub = null; open(); cmd = rel ? 'l' : 'L'; continue; }
      if (C === 'Z') { sub.closed = true; x = sx; y = sy; sub = null; continue; }
      open();
      if (C === 'L') to(num() + ox, num() + oy);
      else if (C === 'H') to(num() + ox, y);
      else if (C === 'V') to(x, num() + oy);
      else if (C === 'C') bezier([[x, y], [num() + ox, num() + oy], [num() + ox, num() + oy], [num() + ox, num() + oy]], 14);
      else if (C === 'Q') { const p = [x, y]; qx = num() + ox; qy = num() + oy; bezier([p, [qx, qy], [num() + ox, num() + oy]], 8); continue; }
      else if (C === 'T') { const p = [x, y]; qx = 2 * x - qx; qy = 2 * y - qy; bezier([p, [qx, qy], [num() + ox, num() + oy]], 8); continue; }
      else if (C === 'A') {
        const rx = num(), ry = num(); num();
        const large = num(), sweep = num(), u = num() + ox, v = num() + oy, a = (x - u) / 2 / rx, b = (y - v) / 2 / ry, r = Math.max(1, Math.hypot(a, b));
        const h = Math.sqrt(Math.max(0, r * r / (a * a + b * b) - 1)) * (large === sweep ? -1 : 1), cx = (x + u) / 2 + h * b * rx, cy = (y + v) / 2 - h * a * ry;
        const from = Math.atan2((y - cy) / ry, (x - cx) / rx);
        let turn = Math.atan2((v - cy) / ry, (u - cx) / rx) - from;
        if (sweep && turn < 0) turn += 2 * Math.PI; else if (!sweep && turn > 0) turn -= 2 * Math.PI;
        const steps = Math.max(3, Math.ceil(Math.abs(turn) / 0.15)), ex = rx * r, ey = ry * r;
        for (let k = 1; k <= steps; k++) sub.points.push([cx + ex * Math.cos(from + turn * k / steps), cy + ey * Math.sin(from + turn * k / steps)]);
        x = u; y = v;
      } else throw new Error('Unsupported path command: ' + cmd);
      qx = x; qy = y;
    }
    return subs.filter(s => s.points.length > 1);
  }
  const flatten = memo(read, 500);

  // The outline of a pen stroke. A broad nib held at an angle: thin along it, full across it,
  // lifting at both ends, and held by a hand: the pressure and the path wander very slightly. `upto` stops the pen part of the way along.
  // With `light`, the direction of the sun in radians, the line also models the form, as a draughtsman's does:
  // it thins to a hair where the edge faces the sun and swells where the edge turns away from it.
  const NIB = -0.72;
  function stroke(d, width, upto = 1, light = null) {
    let out = '';
    for (const {points: raw, closed} of flatten(d)) {
      const ring = closed ? [...raw, raw[0]] : raw, lengths = [0];
      for (let i = 1; i < ring.length; i++) lengths.push(lengths[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
      const whole = lengths.at(-1), stop = whole * upto, step = Math.max(whole / 72, width * 0.8), points = [], along = [];
      if (whole < 1e-6 || stop <= 0) continue;
      for (let i = 1; i < ring.length && lengths[i - 1] < stop; i++) {
        const long = lengths[i] - lengths[i - 1], parts = Math.max(1, Math.ceil(long / step));
        if (long < 1e-6) continue;
        for (let k = points.length ? 1 : 0; k <= parts; k++) {
          const at = Math.min(stop, lengths[i - 1] + long * k / parts), s = (at - lengths[i - 1]) / long;
          points.push([ring[i - 1][0] + (ring[i][0] - ring[i - 1][0]) * s, ring[i - 1][1] + (ring[i][1] - ring[i - 1][1]) * s]);
          along.push(at);
          if (at === stop) break;
        }
      }
      const N = points.length;
      if (N < 2) continue;
      const slope = points.slice(1).map((p, i) => Math.atan2(p[1] - points[i][1], p[0] - points[i][0])), nib = a => Math.abs(Math.sin(a - NIB));
      let turn = 0;
      if (light !== null) for (let i = 0; i < ring.length; i++) { const [x, y] = ring[i], [u, v] = ring[(i + 1) % ring.length]; turn += x * v - u * y; }
      const press = slope.map(light === null ? a => 0.30 + 0.70 * nib(a) : a => { const away = 0.5 - 0.5 * Math.cos(a - Math.sign(turn) * Math.PI / 2 - light); return 0.13 + 0.87 * (0.76 * away ** 1.5 + 0.24 * nib(a)); });
      const shut = closed && upto >= 1, lift = Math.min(whole * 0.22, width * 9);
      let left = [], right = [], cuts = 0;
      const lay = () => { out += `M${left.join('L')}L${right.reverse().join('L')}Z`; left = []; right = []; };
      for (let i = 0; i < N; i++) {
        const a = i ? i - 1 : shut ? N - 2 : 0, b = i < N - 1 ? i : shut ? 0 : N - 2;
        let sum = 0, weight = 0;
        for (let k = -2; k <= 2; k++) { const j = shut ? (b + k + N - 1) % (N - 1) : b + k; if (j >= 0 && j < N - 1) { const w = 3 - Math.abs(k); sum += press[j] * w; weight += w; } }
        const nx = -(Math.sin(slope[a]) + Math.sin(slope[b])), ny = Math.cos(slope[a]) + Math.cos(slope[b]), k = Math.hypot(nx, ny), sharp = k < 1.2 && i > 0 && i < N - 1;
        const end = shut ? 1 : Math.min(1, 0.22 + 0.78 * Math.sin(Math.PI / 2 * Math.min(1, Math.min(along[i], stop - along[i]) / lift)));
        const half = width / 2 * sum / weight * (sharp ? 1 : Math.min(1.5, 2 / Math.max(k, 1e-6))) * end * (1 + 0.10 * Math.sin(along[i] / width * 0.31 + whole) + 0.06 * Math.sin(along[i] / width * 0.83));
        const stray = shut || closed ? 0 : width * 0.07 * Math.sin(along[i] / width * 0.19 + whole * 0.7);
        const put = (nx, ny, ahead = 0) => {
          const x = points[i][0] + ny * ahead, y = points[i][1] - nx * ahead;
          left.push(`${n(x + nx * (half + stray))} ${n(y + ny * (half + stray))}`);
          right.push(`${n(x - nx * (half - stray))} ${n(y - ny * (half - stray))}`);
        };
        // Where the line doubles back the pen is lifted and set down again, each stroke running a little past the corner.
        if (sharp) { put(-Math.sin(slope[a]), Math.cos(slope[a]), half * 0.7); lay(); cuts++; put(-Math.sin(slope[b]), Math.cos(slope[b]), -half * 0.7); }
        else put(nx / Math.max(k, 1e-6), ny / Math.max(k, 1e-6));
      }
      if (shut && !cuts) out += `M${left.join('L')}ZM${right.reverse().join('L')}Z`; else lay();
    }
    return out;
  }
  const strokes = memo(key => { const [width, upto, light, d] = key.split('|'); return stroke(d, +width, +upto, light ? +light : null); }, 500);
  const pen = (d, width, upto = 1, light = null) => strokes(`${width.toFixed(2)}|${upto.toFixed(3)}|${light === null ? '' : light.toFixed(2)}|${d}`);

  // One outline becoming another. Both are kept corner for corner, so the change begins and ends exactly on the drawings.
  // The box around a path: left, top, right, bottom.
  const reach = subs => subs.reduce((all, {points}) => points.reduce(([l, t, r, b], [x, y]) => [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)], all), [Infinity, Infinity, -Infinity, -Infinity]);
  const apply = ([a, b, c, d, e, f], subs) => subs.map(({points, closed}) => ({closed, points: points.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])}));
  function measure({points, closed}) {
    const ring = closed ? [...points, points[0]] : points, at = [0];
    for (let i = 1; i < ring.length; i++) at.push(at[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
    const whole = at.at(-1) || 1;
    let area = 0, x = 0;
    for (let i = 1; i < ring.length; i++) { area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]; x += (ring[i][0] + ring[i - 1][0]) / 2 * (at[i] - at[i - 1]); }
    return {ring, closed, at: at.map(v => v / whole), area, x: x / whole};
  }
  const flip = s => measure({closed: s.closed, points: (s.closed ? s.ring.slice(0, -1) : [...s.ring]).reverse()});
  function point({ring, at}, u) {
    let lo = 1, hi = at.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (at[mid] < u) lo = mid + 1; else hi = mid; }
    const s = at[lo] > at[lo - 1] ? (u - at[lo - 1]) / (at[lo] - at[lo - 1]) : 0;
    return [ring[lo - 1][0] + (ring[lo][0] - ring[lo - 1][0]) * s, ring[lo - 1][1] + (ring[lo][1] - ring[lo - 1][1]) * s];
  }
  const wrap = u => { const v = u % 1; return v < 0 ? v + 1 : v; };
  function pair(a, b) {
    const COUNT = 36, goal = Array.from({length: COUNT}, (_, i) => point(b, i / COUNT));
    const cost = (s, shift) => goal.reduce((sum, [x, y], i) => { const [u, v] = point(s, s.closed ? wrap(i / COUNT + shift) : i / COUNT); return sum + (u - x) ** 2 + (v - y) ** 2; }, 0);
    let best = {s: a, shift: 0, cost: Infinity};
    for (const s of a.closed && b.closed ? [a] : [a, flip(a)])
      for (let i = 0; i < (s.closed ? COUNT : 1); i++) { const c = cost(s, i / COUNT); if (c < best.cost) best = {s, shift: i / COUNT, cost: c}; }
    const {s, shift} = best, stops = [...new Set([...b.at, ...s.at.map(u => s.closed ? wrap(u - shift) : u)].map(u => Math.round(u * 1e5) / 1e5))].sort((p, q) => p - q);
    return {closed: b.closed && s.closed, x: b.x, from: stops.map(u => point(s, s.closed ? (u === 1 ? wrap(1 - 1e-9 + shift) : wrap(u + shift)) : u)), to: stops.map(u => point(b, u))};
  }
  // Pair every outline on one side with one on the other, left to right. The side with fewer splits or fuses.
  // All closed outlines turn the same way round, so copies that lie on each other fuse instead of cancelling out.
  const wound = s => { const m = measure(s); return m.closed && m.area < 0 ? flip(m) : m; };
  function plan(before, after) {
    const a = before.map(wound).sort((p, q) => p.x - q.x), b = after.map(wound), order = b.map((_, i) => i).sort((p, q) => b[p].x - b[q].x), pairs = b.map(() => []), most = Math.max(a.length, b.length);
    if (a.length) for (let i = 0; i < most; i++) { const j = order[Math.floor(i * b.length / most)]; pairs[j].push({...pair(a[Math.floor(i * a.length / most)], b[j]), delay: most > 1 ? i / (most - 1) : 0}); }
    return pairs;
  }
  const between = ({from, to, closed}, k) => `M${from.map(([x, y], i) => `${n(x + (to[i][0] - x) * k)} ${n(y + (to[i][1] - y) * k)}`).join('L')}${closed ? 'Z' : ''}`;
  const length = ({points, closed}) => (closed ? [...points, points[0]] : points).reduce((sum, p, i, all) => i ? sum + Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0, 0);
  const trace = ({points, closed}) => `M${points.map(p => p.map(n).join(' ')).join('L')}${closed ? 'Z' : ''}`;
  return {flatten, pen, apply, reach, plan, between, length, trace};
})();

// ---- ingredients/silk.js
// Silk: a lit satin sheet. Each part of the song owns a band of warp threads, and
// its recent energy travels along that band as a raised wave.
(function () {
  const FACE = `
uniform float uYaw, uPitchDown, uRoll;
float ell(vec3 p, vec3 c, vec3 r) { p = (p - c) / r; float k = length(p); return (k - 1.) * min(r.x, min(r.y, r.z)) * mix(1., k, .0); }
float ball(vec3 p, vec3 c, float r) { return length(p - c) - r; }
float rod(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 d = b - a; float h = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return length(p - a - d * h) - mix(ra, rb, h); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * h * k / 6.; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
// A sleeping face. Only the forms that survive under cloth are modelled.
float head(vec3 p) {
  vec3 q = vec3(abs(p.x), p.yz);
  float d = ell(p, vec3(0, .32, -.22), vec3(.74, .88, .86));
  d = smin(d, ell(p, vec3(0, -.32, .02), vec3(.55, .74, .62)), .34);
  d = smin(d, ell(q, vec3(.34, -.10, .30), vec3(.22, .19, .26)), .26);
  d = smin(d, ell(q, vec3(.20, .235, .56), vec3(.22, .07, .12)), .16);
  d = smin(d, ell(p, vec3(0, -.90, .40), vec3(.17, .13, .17)), .22);
  d = smax(d, -ell(q, vec3(.245, .085, .80), vec3(.17, .115, .17)), .17);
  d = smin(d, ell(q, vec3(.245, .055, .535), vec3(.145, .092, .125)), .055);
  d = smin(d, rod(p, vec3(0, .22, .575), vec3(0, -.175, .765), .058, .076), .17);
  d = smin(d, ball(p, vec3(0, -.195, .775), .084), .10);
  d = smin(d, ball(q, vec3(.074, -.225, .715), .054), .09);
  d = smin(d, ell(q, vec3(.055, -.455, .660), vec3(.120, .050, .080)), .07);
  d = smin(d, ell(p, vec3(0, -.548, .650), vec3(.132, .064, .086)), .07);
  d = smin(d, rod(p, vec3(0, -.7, -.3), vec3(0, -1.9, -.38), .34, .40), .22);
  return d;
}
void main() {
  vec2 uv = (gl_FragCoord.xy / uRes - .5) * 3.2;
  uv = mat2(cos(uRoll), sin(uRoll), -sin(uRoll), cos(uRoll)) * uv;
  float cy = cos(uYaw), sy = sin(uYaw), cp = cos(uPitchDown), sp = sin(uPitchDown);
  float z = 1.4, hit = 0.;
  for (int i = 0; i < 72; i++) {
    vec3 p = vec3(uv, z);
    p.yz = vec2(cp * p.y - sp * p.z, sp * p.y + cp * p.z);
    p.xz = vec2(cy * p.x - sy * p.z, sy * p.x + cy * p.z);
    float d = head(p);
    if (d < .0008) { hit = 1.; break; }
    z -= d * .8;
    if (z < -1.) break;
  }
  o = vec4(max(z, 0.) * hit, hit, 0., 1.);
}`;

  // Silk rests on high points and bridges the hollows between them. As the figure
  // withdraws, its features soften before the last of its shape goes.
  const DRAPE = `
uniform sampler2D face;
uniform float uEmerge, uVoice, uVeil;
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * h * k / 6.; }
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float near = exactLod(face, uv, 2).r, soft = exactLod(face, uv, 3).r, mid = exactLod(face, uv, 4).r, wide = exactLod(face, uv, 6).r;
  float detail = mix(soft, near, 1. - uVeil);
  detail = mix(mid, detail, smoothstep(.55, 1., uEmerge));
  float form = smax(smax(detail, mid * 1.04 - .03, .12), wide * 1.12 - .04, .26);
  float margin = smoothstep(0., .12, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));
  o = vec4(margin * smax(form * 1.15 - .24 - (1. - uEmerge) * 1.05 + .02 * uVoice * uEmerge, 0., .2), 0., 0., 1.);
}`;

  // Height of the cloth and the sound in it. Slopes are read off the finished heights, so the folds are worked out once.
  const HEIGHT = `
uniform sampler2D drape;
uniform float uFoldAngle, uFoldFreq, uFoldDepth, uFlow, uRipple, uTaut, uEmerge, uFaceSize, uSlack, uRelief, uLow, uVoice;
uniform vec2 uFaceAt;
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * h * k / 6.; }
float ridge(float x) { float s = sin(x); return sqrt(s * s + .06); }   // Rounded crest, narrow valley.
vec2 along(vec2 p) { float a = uFoldAngle; return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
float bands(vec2 q) {
  // Bands wander slightly, so parts read as threads in cloth rather than columns in a meter.
  float u = (q.x * .235 + .5 + .02 * sin(q.y * 1.7 + 2.)) * uThreads, sum = 0.;
  for (float k = -1.; k <= 1.; k++) {
    float i = floor(u) + k, d = (u - i - .5) / 1.5, w = max(0., 1. - d * d);
    if (i >= 0. && i < uThreads) sum += swell(i, .42 * sqrt((q.y + .9) * (q.y + .9) + .06)) * w * w * w;
  }
  return sum;
}
float folds(vec2 p, vec2 q) {
  float t = uTime * uFlow * .1;
  // Gathers converge and part. Broad calm areas keep the eye off the pattern.
  vec2 drift = vec2(noise(q * vec2(.55, .38) + t), noise(q * vec2(.5, .42) - t + 9.)) - .5;
  float x = q.x * uFoldFreq + drift.x * 5.2 + .35 * sin(q.y * 1.1 + t * 3.);
  float y = q.y + drift.y * 1.2;
  float loud = smoothstep(.22, .74, noise(vec2(x * .33 + 4., y * .55 - t)));
  float h = ridge(x) * mix(.30, 1., loud);
  h += .34 * ridge(x * 2.13 + 1.9 * sin(y * .9 + 1.) + 2.) * loud;
  h += .10 * ridge(x * 4.7 + 2.6 * noise(vec2(x * .7, y * 1.1)) + y) * loud * loud;
  return h * uFoldDepth;
}
float relief(vec2 p) {
  vec2 q = along(p);
  float h = folds(p, q);
  h += uSlack * .20 * ridge(q.x * 1.1 + 2.2 * noise(q * .6 + uTime * .05) + p.y * .9);
  h += uRipple * bands(q) * (1. + .5 * uLow);
  vec2 f = (p - uFaceAt) / uFaceSize, uv = f / 3.2 + .5;
  if (uEmerge > .001 && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
    float lift = exactLod(drape, uv, 0).r;
    h = h * (1. - uTaut * smoothstep(0., .5, lift)) + lift * uFaceSize * uRelief;
  }
  return h;
}
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  o = vec4(relief(p), bands(along(p)), 0., 1.);
}`;

  const FORM = `
uniform sampler2D height;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = ivec2(uRes) - 1;
  vec2 here = texelFetch(height, at, 0).rg;
  ivec2 r = min(at + 1, last), l = max(at - 1, ivec2(0));
  vec2 rise = vec2(texelFetch(height, ivec2(r.x, at.y), 0).r - texelFetch(height, ivec2(l.x, at.y), 0).r, texelFetch(height, ivec2(at.x, r.y), 0).r - texelFetch(height, ivec2(at.x, l.y), 0).r);
  o = vec4(rise / (vec2(r - l) * 2. / uRes.y), here);
}`;

  const LIGHT = `
uniform sampler2D form;
uniform float uFoldAngle, uBack, uSheen, uWeave, uKey, uFill, uAir, uLow, uVoice, uGleam, uFocus, uFocusAt;
uniform vec3 uKeyDir, uFillDir;
uniform vec2 uBackAt;
float shade(vec2 uv, float h, vec3 l, float soft) {
  vec2 dir = normalize(l.xy) * vec2(uRes.y / uRes.x, 1.) * .5;
  float rise = l.z / length(l.xy), hidden = 0., jitter = hash(gl_FragCoord.xy);
  for (int i = 0; i < 28; i++) {
    float d = .85 * pow((float(i) + jitter) / 28., 1.6) + .006;
    float over = textureLod(form, uv + dir * d, clamp(d * 5. - .6, 0., 2.4)).b - h - rise * d;
    hidden = max(hidden, over / (d * soft + .015));
  }
  return 1. - smoothstep(0., 1., hidden);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, p = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
#ifdef CUTOUT
  // Cloth that neither the figure nor its reflection shows is not lit at all.
  if (textureLod(uFigure, uv, 0.).r < .3 && textureLod(uFigure, uv, 3.4).r < .262) { o = vec4(0., 0., 0., 1.); return; }
#endif
  vec4 f = smoothLod(form, uv, 0.);
  vec3 n = normalize(vec3(-f.xy, 1.));
  vec2 warp = vec2(sin(uFoldAngle), cos(uFoldAngle)), weft = vec2(warp.y, -warp.x);
  // Fine unevenness between neighbouring threads. It should be felt before it is seen.
  float thread = noise(vec2(dot(p, weft) * 420., dot(p, warp) * 26.)) - .5;
  n = normalize(n + vec3(weft * thread * uWeave, 0.));
  vec3 t = normalize(vec3(warp, dot(f.xy, warp)));
  vec3 view = normalize(vec3(-p * .10, 1.));
  float hollow = smoothstep(-.02, .20, textureLod(form, uv, 4.4).b - f.b) * .55 + smoothstep(-.01, .10, textureLod(form, uv, 2.9).b - f.b) * .30;
  float open = 1. - hollow, facing = max(dot(n, view), 0.), rim = pow(1. - facing, 2.2);
  // With a ring of hues the cloth is shot silk: colour turns with the angle of the fold and from part to part.
  float seat = dot(p, weft) * .235 + .5, turn = seat * .55 + .24 * p.x + .24 * dot(n.xy, weft) + .05 * sin(dot(p, warp) * 1.4 + uTime * .06);
  vec3 body = mix(uPal[1], hue(turn + .10) * .20 + uPal[1] * .25, uRich), sheen = mix(uPal[2], hue(turn), uRich), flash = mix(uPal[2], hue(turn + .24), uRich);
  vec3 col = uPal[0] * (.25 + .75 * open);
  vec3 dirs[2] = vec3[2](normalize(uKeyDir), normalize(uFillDir));
  float power[2] = float[2](uKey, uFill);
  for (int i = 0; i < 2; i++) {
    vec3 l = dirs[i], hv = normalize(l + view);
    float lit = smoothstep(-.15, 1.05, dot(n, l)) * (i == 0 ? mix(.06, 1., shade(uv, f.b, l, .55)) : open);
    float th = dot(t, hv), across = sqrt(max(1. - th * th, 0.)), nh = max(dot(n, hv), 0.);
    float broad = pow(across, 8.) * pow(nh, 7.), tight = pow(across, 30.) * pow(nh, 42.);
    vec3 light = uPal[3 + i] * power[i];
    // Coloured light on coloured silk turns to mud, so the fill light pales when the silk brings its own hues.
    light = mix(light, vec3(dot(light, vec3(.33))) * 1.2 + light * .3, uRich * float(i));
    col += light * lit * (body * (.55 + .45 * lit) + sheen * uSheen * broad * .34 + flash * uSheen * rim * mix(.10, .22, uRich) + mix(sheen, uPal[3], .5) * uSheen * tight * .75);
  }
  // Light through the cloth: thin where flat, dense where folds overlap.
  // Sound as light: each part sends its attacks along its own band of cloth.
  vec2 q = vec2(dot(p, weft), dot(p, warp));
  float u = (q.x * .235 + .5) * uThreads, run = .02 + .16 * sqrt((q.y + .9) * (q.y + .9) + .06), gleam = 0.;
  for (float k = -1.; k <= 1.; k++) {
    float i = floor(u) + k, d = (u - i - .5) / 1.5, w = max(0., 1. - d * d);
    if (i < 0. || i >= uThreads) continue;
    float rise = max(0., energy(i, run) - swell(i, run + .10));
    gleam += w * w * rise;
  }
  // Multiplied, so sound brightens the silk's own colour and never fogs its shadows.
  col *= 1. + uGleam * (1.5 * gleam * open + .30 * (uLow - .4) + .16 * uVoice);
  // Listening to one part: its band stays in the light and the rest of the cloth goes dark.
  float off = (u - uFocusAt) / 2.6;
  col *= mix(1., .13 + 1.15 * exp(-off * off), uFocus);
  float dense = .3 + 1.5 * length(f.xy) + 6. * hollow;
  float sun = exp(-dot(p - uBackAt, p - uBackAt) * .55);
  col += uPal[5] * uBack * (1. - .85 * uFocus) * (.14 + 1.5 * sun) * exp(-dense * vec3(.80, .95, 1.06)) * (.9 + .2 * thread);
  col += sheen * mix(uPal[1], vec3(.10), uRich) * f.a * (.10 + .25 * uAir) * open;
  o = vec4(max(col, 0.), 1.);
}`;

  Loom.ingredients.silk = {
    name: 'silk',
    passes: [
      {name: 'face', size: [512, 512], precise: true, mips: true, glsl: FACE, when: p => p.uEmerge > 0.001},
      {name: 'drape', size: [512, 512], precise: true, glsl: DRAPE, when: p => p.uEmerge > 0.001},
      {name: 'height', scale: 0.5, precise: true, glsl: HEIGHT},
      {name: 'form', scale: 0.5, precise: true, mips: true, glsl: FORM},
      {name: 'image', scale: 1, mips: true, glsl: LIGHT},
    ],
    about: {
      hang: 'At rest: long folds under one raking light.',
      taut: 'Drawn tight: shallow folds and quick ripples.',
      reveal: 'Someone stands behind the cloth, and a sleeping face presses through it.',
      release: 'The tension goes and the sheet gathers in deep swags.',
      daylight: 'Light arrives from behind the whole sheet.',
    },
    states: {
      hang: {
        uFoldAngle: 0.5, uFoldFreq: 2.3, uFoldDepth: 0.2, uFlow: 0.55, uRipple: 0.022, uRelief: 0.5, uTaut: 0, uSlack: 0, uVeil: 1,
        uEmerge: 0, uFaceSize: 1.24, uFaceAt: [0.5, 0.02], uYaw: 0.42, uPitchDown: 0.12, uRoll: -0.2, uGleam: 1,
        uKeyDir: [-0.8, 0.62, 0.5], uFillDir: [0.8, -0.35, 0.6], uKey: 3, uFill: 0.5, uSheen: 1, uWeave: 0.035,
        uBack: 0, uBackAt: [0.4, 0.5],
      },
      taut: {uFoldDepth: 0.1, uFoldFreq: 3, uFlow: 0.35, uRipple: 0.03},
      reveal: {uFoldDepth: 0.16, uFlow: 0.3, uRipple: 0.01, uTaut: 0.6, uEmerge: 1, uKey: 2.7, uKeyDir: [-0.86, 0.5, 0.36], uFill: 0.3},
      release: {uFoldDepth: 0.2, uFlow: 1.1, uSlack: 1, uRipple: 0.02, uKey: 2, uFill: 0.7},
      daylight: {uFoldDepth: 0.21, uFlow: 0.7, uRipple: 0.03, uKey: 3.2, uKeyDir: [0.42, 0.86, 0.5], uFill: 1, uBack: 0.55},
    },
  };
})();

// ---- ingredients/strings.js
// Strings: one SVG warp thread per part, stretched over the cloth on the band it moves.
// A sounding string is drawn the way the eye sees one: the whole swept shape at once.
// That stays truthful at 30 fps, where drawing single positions would only flicker.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const BANDS = 0.235;   // Same spacing as the cloth bands in silk.js.

  let mounted = 0;
  Loom.ingredients.strings = {
    name: 'strings',
    about: {sound: 'Every string can be seen, and a sounding one lights up.', hush: 'The strings step back behind the cloth.', still: 'No strings.'},
    states: {
      sound: {angle: 0.5, rest: 0.035, bright: 1, swing: 0.024, span: 0.85},
      hush: {rest: 0.01, bright: 0.45, swing: 0.012},
      still: {rest: 0, bright: 0, swing: 0},
    },
    mount(svg, sound, recipe) {
      const make = (tag, parent, attrs = {}) => {
        const node = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        parent.append(node);
        return node;
      };
      const ids = recipe.threads || sound.score.parts.map(p => p.id), defs = make('defs', svg);
      const own = `string-${mounted++}-`;   // Two stages on one page must not share a gradient.
      const strings = ids.map((id, i) => {
        // Light gathers where the note sits and fades along the string to either side.
        const light = make('linearGradient', defs, {id: own + i, gradientUnits: 'userSpaceOnUse'});
        const stops = [0, 0.32, 0.5, 0.68, 1].map(offset => make('stop', light, {offset}));
        const g = make('g', svg, {'data-part': id});
        const sweep = make('path', g, {fill: `url(#${own}${i})`});
        const core = make('path', g, {fill: 'none', stroke: `url(#${own}${i})`, 'stroke-linecap': 'round'});
        return {g, light, stops, sweep, core, part: sound.row(id)};
      });
      return {
        // Which string passes nearest a point on screen.
        pick(x, y, width, height, params) {
          const half = height / 2, across = ((x - width / 2) * Math.cos(params.angle) + (y - half) * Math.sin(params.angle)) / half;
          return ids[Math.max(0, Math.min(ids.length - 1, Math.floor((across * BANDS + 0.5) * ids.length)))];
        },
        // `held` lights strings the listener points at or has chosen: Map of part id to 0-1.
        draw(t, width, height, params, {colors, rich, ring}, held = new Map()) {
          svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
          const half = height / 2, sin = Math.sin(params.angle), cos = Math.cos(params.angle), reach = width / height + 1.2;
          const point = (across, along) => [width / 2 + (across * cos + along * sin) * half, half - (along * cos - across * sin) * half].map(v => v.toFixed(1));
          const at = (across, along) => point(across, along).join(' '), unit = Math.max(0.6, height / 1080);
          // Notes stay inside the picture whichever way the strings run.
          const room = 0.72 * Math.min(1 / Math.abs(cos), width / height / Math.abs(sin));
          strings.forEach(({g, light, stops, sweep, core, part}, i) => {
            const hold = held.get(ids[i]) || 0;
            const across = ((i + 0.5) / strings.length - 0.5) / BANDS;
            const level = sound.level(part, t), {strike, pitch} = sound.touch(part, t);
            const alive = Math.min(1, level * (0.34 + 0.95 * strike));
            const shown = Math.max(0.62 * hold, params.rest * (0.3 + 0.7 * sound.weight[part]) + (params.bright - params.rest) * alive ** 1.1);
            const ends = Math.max(params.rest * sound.weight[part], 0.3 * hold);
            g.setAttribute('visibility', shown < 0.012 ? 'hidden' : 'visible');
            if (shown < 0.012) return;
            const seat = (pitch * 2 - 1) * room, span = params.span * (0.45 + 0.55 * level), bow = params.swing * alive;
            const [x1, y1] = point(across, seat - span), [x2, y2] = point(across, seat + span);
            for (const [k, v] of Object.entries({x1, y1, x2, y2})) light.setAttribute(k, v);
            [ends, Math.max(ends, 0.28 * shown), shown, Math.max(ends, 0.28 * shown), ends].forEach((v, k) => {
              stops[k].setAttribute('stop-opacity', v.toFixed(3));
              stops[k].setAttribute('stop-color', k === 2 ? colors[3] : rich ? Loom.color.mix(colors[2], ring[i * 8 / strings.length | 0], rich) : colors[2]);
            });
            const a = at(across, -reach), b = at(across, reach), lo = at(across, seat - span), hi = at(across, seat + span);
            // A quadratic peaks at half its control offset.
            sweep.setAttribute('d', `M${lo}Q${at(across + 2 * bow, seat)} ${hi}Q${at(across - 2 * bow, seat)} ${lo}Z`);
            sweep.setAttribute('fill-opacity', 0.16);
            core.setAttribute('d', `M${a}L${b}`);
            core.setAttribute('stroke-width', ((0.9 + 2.3 * alive) * unit).toFixed(2));
          });
        },
      };
    },
  };
})();

// ---- figures.js
// Forms and how materials read them.
// A form is drawn by `draw(motion)`, a pure function of the song. It returns paths from back to front,
// {d, role, tier, m?, o?}, and carries no colour and no material.
// Motion: `sound` and `t` in seconds, `bars` since the beginning, `kick` 0-1 and `lean` -1..1 for the simpler forms, and `grown`,
// `full` and `ebb`, all 0-1, for one that changes over the whole song. `story` in loom.js says what they mean.
// Tier: 1 essential, 2 structural, 3 fine. A material asks for as much detail as it can carry.
// Units are the form's own, with the ground at y = `ground`, up negative, and x = 0 at `at`, a share of the frame's width.
// Optional on a path: `m`, a transform as [a, b, c, d, e, f], and `o`, its opacity;
// `tint`, its place on the palette's ring of hues, 0-1, normally the part it belongs to;
// `tube`, the same shape as a glass bender would make it ('' to leave it out);
// `hide`, an outline in front, inside which a pencil line is left out;
// `flat`, a shape lying on another, which never hides it; `small`, too small to be outlined, or to be read if it were painted like a large one; `matte`, an accent that gives no light;
// `fine`, a contour drawn with the thin pen.
// On a form: `box` is width and height above the horizon, `fill` how much of the frame they may take,
// `shots` the ways it can be framed, see `shot` below,
// `floats` when its parts hang on the body instead of standing on the ground, `far(motion)` how it looks as a distant backdrop.
(function () {
  // Every role a path can have. `Loom.painted(look, role)` says what a look makes of it.
  Loom.roles = {
    body: 'The main volume. Every form needs one, because it is what turns into the next form.',
    mass: 'A second volume.', contour: 'What a pencil draws. Without contours the sketch look shows no figure.',
    plane: 'An opening, or glass.', pane: 'An unlit window.', light: 'Something lit.', accent: 'A detail in a colour of its own.',
    dark: 'Something dark and solid.', figure: 'A person, or anything as black as one.', ledge: 'A bright edge that sticks out.',
    limb: 'A thick line, such as a neck or a leg.', limb1: 'The one line that stands for a whole trunk, for the sparest looks.',
    thread: 'A thin free line, such as a string.', line: 'A bright line on a body.', seam: 'A dark line on a body.',
    coat: 'A second colour lying on a body, for a look that paints flat. The others leave it out.',
    dusk: 'Shade lying on a body.', shade: 'Shade lying on a mass.', glint: 'A reflection.',
    tyre: 'A tyre.', rim: 'A wheel rim.', spoke: 'A spoke.', ground: 'The line of the ground.', air: 'Wind, or ripples on water.',
    far: 'A distant shape in a backdrop.', farline: 'The outline of a distant shape, for glass.', lamp: 'A light on a distant shape.',
  };
  const {pen, flatten, apply, plan, between, length, trace, reach} = Loom.lines;
  // Every figure stands on the same horizon, whatever the shape of the screen.
  const HORIZON = 0.735;
  const SUN = -0.95;   // Where its light comes from, for lines that show it.
  const UNIT = {unit: true, ground: 0};
  // A shot says how the figure is framed: `size`, where 1 is as large as its form says, `x`, its place across the frame from 0 to 1,
  // and `sun`, see `sunOf` in loom.js. Two values for `size` or `x` travel from one to the other for as long as the scene lasts.
  // Whatever its size, a figure keeps its feet on the horizon. One that hovers names its `middle`, which stays where it is as it comes closer.
  const framed = ({size = 1, x} = {}, k = 0) => {
    const [a, b = a] = [size].flat(), [from, to = from] = [x].flat();
    return {size: a * (b / a) ** k, x: from === undefined ? from : from + (to - from) * k};
  };
  const matrix = ({unit, glsl, box, fill, at, ground, middle = 0}, width, height, rise = 1, {size = 1, x = at} = {}) => {
    if (unit) return [height / 1000, 0, 0, height / 1000, 0, 0];
    if (glsl) return [height / 1000, 0, 0, height / 1000 * rise, width / 2, HORIZON * height];   // A scene fills the frame, which is 1000 units high.
    const one = Math.min(fill[0] * width / box[0], fill[1] * HORIZON * height / box[1]), k = size * one;
    return [k, 0, 0, k * rise, x * width, HORIZON * height - ground * k * rise + middle * Math.max(0, k - one)];
  };
  const undo = ([a, b, c, d, e, f]) => { const k = a * d - b * c; return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]; };   // The way back from a transform.
  const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];

  // Line widths are given for a frame 720 high, and grow finer on a narrow one.
  const weight = (width, height) => Math.min(height / 720, width / 900);

  // Outlines as a texture. `reading` maps a role to [colour, stroke width | 0 for fill, blend, nib] or a list of them, or is a function
  // that gives such a list for a path. A colour may be a function too: it gets the canvas, clipped to the shape,
  // the form, how large a pixel is and the box around the shape, all in the form's units, and fills it.
  function createRaster() {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), shapes = new Map();
    const shape = d => {
      if (shapes.size > 600) shapes.clear();
      if (!shapes.has(d)) shapes.set(d, new Path2D(d));
      return shapes.get(d);
    };
    return (poses, width, height, {reading, detail, tubes: glass}) => {
      const w = 1600, h = Math.round(1600 * height / width);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const {form, paths, rise, frame, like} of poses) {
        const base = matrix(form, w, h, rise, frame), own = like ? matrix(like.form, w, h, 1, like.frame) : base;
        for (const p of paths) {
          const read = typeof reading === 'function' ? reading(p) : (p.matte && reading[p.role + ' matte']) || (p.small && reading[p.role + ' small']) || reading[p.role], d = glass ? p.tube ?? p.d : p.d;
          if (!read || !d || p.tier > detail) continue;
          const m = p.m ? times(base, p.m) : base, scale = Math.hypot(m[0], m[1]) || 1e-6;
          ctx.setTransform(...m);
          for (const [color, gauge, mode = 'lighter', nib] of Array.isArray(read[0]) ? read : [read]) {
            const width = gauge * weight(w, h) / scale;
            if (typeof color === 'function') { ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = p.o ?? 1; ctx.clip(shape(d)); ctx.setTransform(...own); color(ctx, (like || {form}).form, weight(w, h) / Math.hypot(own[0], own[1]), reach(apply(times(undo(own), m), flatten(d)))); ctx.restore(); continue; }
            ctx.globalCompositeOperation = mode;
            ctx.globalAlpha = (p.o ?? 1) * (p.drawn === undefined || nib ? 1 : p.drawn);
            ctx.fillStyle = ctx.strokeStyle = color;
            if (gauge && nib) ctx.fill(shape(pen(d, width, p.drawn)));
            else if (gauge) { ctx.lineWidth = width; ctx.stroke(shape(d)); }
            else ctx.fill(shape(d));
          }
        }
      }
      return canvas;
    };
  }

  // SVG painter. `style(path)` returns a list of attribute sets, one per stroke or fill, or nothing to leave it out.
  // `nib` in place of a stroke width draws with the pen, and `lit` lets the sun decide how heavy the line is. `shift` lays a colour beside its line, in pixels. `dash` is [on, off, offset] along the whole path.
  const NS = 'http://www.w3.org/2000/svg';
  const node = (tag, parent, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.append(n);
    return n;
  };
  const HIDES = new Set(['body', 'mass', 'tyre', 'dark', 'ledge', 'plane']);
  // `pen` remembers what it drew by its exact width. While a shot travels the width moves in small steps, so most of it is still known.
  const near = px => 2 ** (Math.round(Math.log2(px) * 24) / 24);
  let painters = 0;
  function createPainter(parent) {
    const pool = [], clips = [], paints = [], name = 'under' + painters++;
    const root = node('g', parent, {'stroke-linecap': 'round', 'stroke-linejoin': 'round'});
    const ramps = Object.fromEntries(['ring', 'deep'].map(key => { const g = node('linearGradient', root, {id: name + key}); return [key, Array.from({length: 17}, (_, i) => node('stop', g, {offset: i / 16}))]; }));
    // `ring` and `deep` as a paint run through the ring across the whole frame, in step with the light on the cloth.
    // A gradient lives inside the moving shape, so each one gets the inverse of the shape's own transform.
    function paint(key, m, width, height, used) {
      const g = paints[used] ||= node('linearGradient', root, {id: `${name}p${used}`, gradientUnits: 'userSpaceOnUse', spreadMethod: 'repeat'});
      const [gx, gy] = [0.56 / height, -0.20 / height], k = gx * gx + gy * gy, x = width / 2 - 0.5 * gx / k, y = height / 2 - 0.5 * gy / k, [a, b, c, d, e, f] = m, det = a * d - b * c || 1e-9;
      const next = {href: `#${name}${key}`, x1: x, y1: y, x2: x + gx / k, y2: y + gy / k, gradientTransform: `matrix(${[d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det].map(v => v.toPrecision(7)).join(' ')})`};
      for (const key in next) g.setAttribute(key, next[key]);
      return `url(#${name}p${used})`;
    }
    return ({poses, width, height, detail, veil, style, ramp}) => {
      let used = 0, cut = 0, painted = 0;
      for (const key in ramps) ramps[key].forEach((stop, i) => stop.setAttribute('stop-color', ramp[key][i]));
      for (const {form, paths, rise, frame} of poses) {
        const base = matrix(form, width, height, rise, frame);
        for (const p of paths) {
          const d = veil ? p.tube ?? p.d : p.d, looks = d && p.tier <= detail && style(p);
          if (!looks) continue;
          const m = p.m ? times(base, p.m) : base, scale = Math.hypot(m[0], m[1]) || 1e-6, px = weight(width, height) / scale;
          // Glass cannot pass through glass. A tube in front hides what is behind it; free threads leave a gap where they cross.
          const gap = veil && looks.at(-1)['stroke-width'] * 2.5 + (p.role === 'thread' ? 5 : 0);
          const cover = !veil || p.flat ? [] : HIDES.has(p.role) ? [{fill: veil, 'fill-opacity': 0.88, stroke: veil, 'stroke-width': gap, 'stroke-opacity': 0.94, opacity: p.o ?? 1}] : p.role === 'thread' ? [{stroke: veil, 'stroke-width': gap, opacity: 0.94}] : [];
          let clip = 'none';
          if (p.hide && looks[0].nib) {
            const c = clips[cut] ||= node('path', node('clipPath', root, {id: name + cut}), {'clip-rule': 'evenodd'});
            c.setAttribute('d', 'M-4000 -4000H4000V4000H-4000Z' + p.hide);
            clip = `url(#${name}${cut++})`;
          }
          const mixed = {};
          for (const {nib, lit, dash, shift, ...look} of [...cover, ...looks]) {
            for (const side of ['fill', 'stroke']) if (ramps[look[side]]) look[side] = mixed[look[side]] ||= paint(look[side], m, width, height, painted++);
            const item = pool[used] ||= {n: node('path', root, {pathLength: 1}), last: {}};
            used++;
            const next = {fill: 'none', stroke: 'none', 'stroke-width': 0, 'fill-opacity': 1, 'stroke-opacity': 1, opacity: 1, ...look, d: nib ? pen(d, nib * near(px), p.drawn, lit ? SUN - Math.atan2(m[1], m[0]) : null) : d, transform: `matrix(${(shift ? [...m.slice(0, 4), m[4] + shift[0] * weight(width, height), m[5] + shift[1] * weight(width, height)] : m).map((v, i) => v.toFixed(i < 4 ? 5 : 2)).join(' ')})`, visibility: 'visible', 'clip-path': clip};
            next['stroke-dasharray'] = dash ? `${dash[0]} ${dash[1]}` : p.drawn < 1 && !nib && look.stroke ? `${p.drawn.toFixed(3)} 2` : 'none';
            next['stroke-dashoffset'] = dash ? dash[2].toFixed(3) : 0;
            if (next['stroke-width']) next['stroke-width'] = (next['stroke-width'] * px).toFixed(3);
            next.opacity = next.opacity.toFixed(3);
            for (const key in next) if (item.last[key] !== next[key]) item.n.setAttribute(key, next[key]);
            item.last = next;
          }
        }
      }
      for (let i = used; i < pool.length; i++) if (pool[i].last.visibility !== 'hidden') { pool[i].n.setAttribute('visibility', 'hidden'); pool[i].last = {visibility: 'hidden'}; }
    };
  }

  // What is on screen: an optional backdrop, which is a scene or a form seen from far away, then the figure.
  const distance = (name, motion) => { const scene = Loom.scenes[name], form = scene || Loom.forms[name]; return {form, scene: scene && name, numbers: scene?.numbers?.(motion), paths: form.far?.(motion) || [], far: true}; };
  // `k` is how much of the scene is over, 0-1.
  const pose = ({form, behind, shot}, motion, k = 0) => {
    const frame = framed(shot, k), sun = Loom.sunOf(shot?.sun, motion.aspect), seen = {...motion, sun, frame};
    return [
      ...(behind ? [{...distance(behind, seen), sun}] : []),
      {form: Loom.forms[form], paths: Loom.forms[form].draw(seen), frame, sun},
    ];
  };

  // One scene becoming the next. The outline of the figure bends into the next outline, corner for corner.
  // What was drawn on it folds away first; what belongs to the next one grows, is drawn or lights up in turn.
  const GROWS = new Set(['mass', 'dark', 'ledge', 'plane', 'tyre', 'rim', 'figure', 'glint']), DRAWN = new Set(['seam', 'line', 'thread', 'limb', 'limb1', 'spoke', 'ground']);
  const clamp = x => Math.max(0, Math.min(1, x)), ease = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * k * (k * (k * 6 - 15) + 10); };
  const settle = (a, b, x) => { const k = clamp((x - a) / (b - a)) - 1; return 1 + 2.3 * k * k * k + 1.3 * k * k; };
  function appear(form, p, q, soft) {
    if (GROWS.has(p.role) && (p.m || !form.floats)) return {...p, o: (p.o ?? 1) * clamp(q * 5), m: p.m ? times(p.m, [q, 0, 0, q, 0, 0]) : [1, 0, 0, q, 0, form.ground * (1 - q)]};
    if (DRAWN.has(p.role)) return {...p, drawn: clamp(q) * (p.drawn ?? 1)};
    return {...p, o: (p.o ?? 1) * soft};
  }
  const front = poses => poses.findLast(p => !p.far), behind = poses => poses.filter(p => p.far);
  const drawnAs = (p, glass) => glass ? p.tube ?? p.d : p.d;
  // Volumes split and fuse, as long as the copies of a rich outline such as the tree's stay below this many corners, and the smaller
  // ones then fade. Lines would tangle, so each line becomes one line: the longest find partners,
  // the rest are lifted off the paper and new ones are drawn.
  const CORNERS = 24000;
  const GROUPS = {body: p => p.role === 'body', line: p => p.role === 'contour' && !p.fine, fine: p => p.role === 'contour' && p.fine};
  const groupOf = p => Object.keys(GROUPS).find(key => GROUPS[key](p));
  function become(from, to, aspect, glass) {
    const frame = pose => matrix(pose.form, aspect * 1000, 1000, 1, pose.frame), a = front(from), b = front(to), same = a.form === b.form, parts = {}, lifted = [];
    if (!same) for (const [key, belongs] of Object.entries(GROUPS)) {
      const outlines = pose => pose.paths.filter(p => belongs(p) && drawnAs(p, glass)).map(p => apply(p.m ? times(frame(pose), p.m) : frame(pose), flatten(drawnAs(p, glass))).map(s => Object.assign(s, {o: p.o})));
      const before = outlines(a).flat(), after = outlines(b), flat = after.flat();
      const longest = (list, count) => new Set([...list].sort((p, q) => length(q) - length(p)).slice(0, count)), most = key === 'body' ? Math.max(1, Math.floor(CORNERS / Math.max(1, ...[...before, ...flat].map(s => s.points.length)))) : Math.min(before.length, flat.length);
      const old = longest(before, most), young = longest(flat, most), chosen = flat.filter(s => young.has(s)), pairs = plan(before.filter(s => old.has(s)), chosen);
      for (const s of before) if (!old.has(s)) lifted.push({d: trace(s), role: key === 'body' ? 'body' : 'contour', fine: key === 'fine', tier: 1, o: s.o});
      parts[key] = after.map(subs => ({bends: subs.filter(s => young.has(s)).flatMap(s => pairs[chosen.indexOf(s)]), fresh: subs.filter(s => !young.has(s)).map(trace)}));
    }
    const leaving = a.paths.filter(p => !groupOf(p)), under = new Set(a.paths.slice(0, a.paths.findIndex(p => p.role === 'body')));
    return {from, a, same, parts, lifted, leaving, under, aspect, glass};
  }
  function morph({from, a, same, parts, lifted, leaving, under, aspect, glass}, to, x) {
    const b = front(to), kept = behind(to)[0]?.form, stays = kept && kept === behind(from)[0]?.form;
    // The sun travels to its new place while the figure changes.
    const was = from.find(p => p.sun)?.sun, will = b.sun, sun = was && will ? will.map((v, i) => was[i] + (v - was[i]) * ease(0, 1, x)) : will, across = p => p.frame.x ?? p.form.at;
    const back = stays ? behind(to) : [
      ...behind(from).map(p => ({...p, rise: (p.rise ?? 1) * (1 - ease(0, 0.5, x))})),
      ...behind(to).map(p => ({...p, rise: (p.rise ?? 1) * settle(0.35, 1, x)})),
    ].filter(p => p.rise > 0.004).map(p => ({...p, sun}));
    if (same) return [...back, {...b, sun, frame: b.frame && a.frame && {size: a.frame.size * (b.frame.size / a.frame.size) ** ease(0, 1, x), x: across(a) + (across(b) - across(a)) * ease(0, 1, x)}}];
    const place = pose => { const base = matrix(pose.form, aspect * 1000, 1000, 1, pose.frame); return p => ({...p, m: p.m ? times(base, p.m) : base}); };
    const out = [], away = 1 - ease(0, 0.34, x), old = place(a), live = place(b), gone = p => old(appear(a.form, p, away, away));
    if (away > 0.01) out.push(...leaving.filter(p => under.has(p)).map(gone));
    const seen = {body: 0, line: 0, fine: 0}, details = b.paths.filter(p => !groupOf(p)).length, bend = x => part => between(part, settle(0.2 * part.delay, 0.8 + 0.2 * part.delay, ease(0, 1, x)));
    let i = 0;
    for (const p of b.paths) {
      const key = groupOf(p);
      if (key) {
        if (!drawnAs(p, glass)) continue;
        const {bends, fresh} = parts[key][seen[key]++], mine = {...p, tube: undefined, hide: undefined, m: undefined};
        if (bends.length) out.push({...mine, d: bends.map(bend(x)).join('')});
        if (fresh.length && x > 0.3) out.push({...mine, d: fresh.join(''), drawn: ease(0.3, 0.95, x)});
      } else {
        const start = 0.36 + 0.34 * i++ / details, q = settle(start, start + 0.3, x);
        if (x > start) out.push(live(appear(b.form, p, Math.max(0.001, q), ease(start, start + 0.3, x))));
      }
    }
    if (away > 0.01) out.push(...lifted.map(p => ({...p, drawn: away})), ...leaving.filter(p => !under.has(p)).map(gone));
    return [...back, {form: UNIT, paths: out, sun, like: x < 0.5 ? a.like || a : b}];   // `like` is the figure whose units a colour that fills a shape by itself still counts in.
  }

  // The song's own order of scenes. `motionAt(t)` gives the motion at any time, so a change can aim for where it will end.
  // `over` on a cue is how many seconds the change takes, and 0 is a cut.
  const CROSS = 1.6;
  const cueAt = (cues, t) => Math.max(0, cues.findLastIndex(c => t >= c.at));
  const passed = (cues, i, t, motionAt) => { const {at} = cues[i], end = cues[i + 1]?.at ?? motionAt(t).sound.score.duration; return clamp((t - at) / Math.max(0.1, end - at)); };
  const plans = new WeakMap();
  function cast(cues, t, motionAt, aspect, glass) {
    const i = cueAt(cues, t), now = cues[i], over = now.over ?? CROSS, x = over ? (t - now.at) / over : 1, live = pose(now, motionAt(t), passed(cues, i, t, motionAt));
    if (!i || x >= 1) return live;
    if (plans.get(now)?.aspect !== aspect || plans.get(now).glass !== glass) plans.set(now, become(pose(cues[i - 1], motionAt(now.at), 1), pose(now, motionAt(now.at + over), passed(cues, i, now.at + over, motionAt)), aspect, glass));
    return morph(plans.get(now), live, x);
  }
  // A cue may bring a look, which then stays until another cue brings one. It comes at once, however long the figure takes.
  const lookAt = ({forms = [], look = 'cloth'}, t) => forms.findLast(c => c.look && t >= c.at)?.look ?? look;
  Loom.figures = {HORIZON, pose, cast, cueAt, lookAt, become, morph, matrix, createRaster, createPainter, node};
})();

// ---- materials.js
// Materials. Each says how much of a drawing it wants (`detail`), what the WebGL layer
// needs to know about the outline (`reading`), and how SVG paints what is left (`style`).
(function () {
  const {mix, sample, toLab, toHex, toLinear} = Loom.color;
  const fill = (color, opacity = 1) => [{fill: color, opacity}];
  const line = (color, width, opacity = 1) => [{stroke: color, 'stroke-width': width, opacity}];
  const nib = (color, width, opacity = 1) => [{fill: color, nib: width, opacity}];
  const WHITE = '#ffffff', BLACK = '#000000';
  // The dark of a poster. A warm colour turns to mud when it darkens, so with a ring of hues it comes from the far side of the ring.
  const night = (c, rich) => rich ? mix(c[1], Loom.color.darker(c[4], 0.25, 0.75), rich * 0.85) : c[1];
  // What a material paints with: the six roles as `c`, and `at(x, plain)`, which is the plain colour
  // in a six-colour palette and the hue at `x` in one that carries a ring. `deep(x)` is the drawing ink.
  function inks({colors, ring, rich, sun, rings, ink}, flow = 0) {
    const labs = ring.map(toLab), hue = x => toHex(sample(labs, x)), at = (x, plain) => rich ? mix(plain, hue(x), rich) : plain;
    return {c: colors, flow, rich, sun, rings, at, of: (p, plain) => p.tint === undefined ? plain : at(p.tint, plain), deep: x => mix(ink[0], ink[1], 0.5 - 0.5 * Math.cos(2 * Math.PI * x))};
  }

  // `limb1` is a stem that only the sparest materials draw; the rest show the trunk itself.
  // A role that a material does not name is left out. `under` is the colour beneath the controls.
  Loom.materials = {
    silk: {
      about: 'Shot silk seen through the silhouette, in front of a sunset and above its own reflection. Lit windows and lamps glow.',
      label: 'Silk', gl: 'cut', detail: 3, under: c => c[0],
      reading: {body: ['#f00', 0], limb: ['#f00', 7, 'lighter', true], mass: ['#0f0', 0], tyre: ['#0f0', 0], accent: ['#00f', 0], 'accent matte': ['#0f0', 0], light: ['#00f', 0], dusk: ['#bff', 0, 'multiply'], far: ['#400', 0, 'lighten'], lamp: ['#00f', 0]},
      style: ({c, of, rich}) => p => ({
        mass: fill(mix(c[1], of(p, c[2]), 0.62), p.o), ledge: fill(mix(c[2], c[3], 0.7), p.o), plane: fill(mix(c[0], c[4], 0.22), 0.9 * (p.o ?? 1)), glint: fill(c[3], 0.16 * (p.o ?? 1)), dark: fill(c[0], 0.97 * (p.o ?? 1)), accent: fill(mix(c[3], of(p, c[3]), 0.6), p.o),
        pane: fill(c[0], 0.34 * (p.o ?? 1)), shade: fill(mix(c[0], c[1], 0.3), 0.8 * (p.o ?? 1)), light: fill(mix(c[3], of(p, c[5]), 0.22 + 0.4 * rich), p.o), figure: fill(c[0], 0.94 * (p.o ?? 1)),
        seam: nib(c[0], 2.1, 0.6), thread: nib(mix(of(p, c[2]), c[3], 0.35), 3.2, p.o), line: p.tier === 2 ? nib(c[3], 2.3, 0.66) : nib(c[0], 1.8, 0.55),
        tyre: fill(mix(c[0], BLACK, 0.4), p.o), rim: fill(mix(c[1], c[2], 0.25), p.o), spoke: fill(mix(c[2], c[3], 0.35)), air: nib(c[2], 2.4, 0.6 * (p.o ?? 1)),
      })[p.role],
    },
    neon: {
      about: 'Glass tubes that light the dark cloth behind them. A brighter stretch runs once round the main tube in every bar.',
      label: 'Neon', gl: 'lit', detail: 2, tubes: true, under: c => c[0], veil: c => mix(c[0], BLACK, 0.45),
      reading: {body: ['#f00', 5], mass: ['#00f', 4.4], tyre: ['#f00', 4], limb: ['#0f0', 4], plane: ['#0f0', 3], accent: ['#00f', 4], light: ['#00f', 0], lamp: ['#00f', 0], thread: ['#0f0', 2.4], rim: ['#0f0', 2.4], line: ['#0f0', 2.2], dark: ['#0f0', 2.4], ledge: ['#f00', 1.8], seam: ['#0f0', 1.2], spoke: ['#00f', 2], air: ['#00f', 2.4], ground: ['#f00', 2.2], farline: ['#003', 2]},
      style: ({c, flow, rich, of}) => p => {
        const o = p.o ?? 1;
        if (p.role === 'figure') return fill(mix(c[0], BLACK, 0.45), 0.96 * o);
        if (p.role === 'farline') return line(rich ? 'ring' : c[5], 1.2, 0.42 * o);
        if (p.role === 'lamp') return fill(mix(of(p, c[5]), WHITE, 0.35), 0.75 * o);
        const [plain, w] = {body: [c[2], 4.8], mass: [c[5], 4], tyre: [c[2], 3.8], limb: [c[4], 3.4], plane: [c[4], 2.4], accent: [c[5], 2.6], light: [c[5], 1.8], thread: [c[4], 1.9], rim: [c[4], 1.9], line: [c[4], 1.7], dark: [c[4], 2.1], ledge: [c[2], 1.5], seam: [c[4], 0.9], spoke: [c[5], 2], air: [c[5], 1.8], ground: [c[2], 1.2]}[p.role] || [];
        if (!w) return;
        // The main tube runs through the whole ring; every other tube is one gas, one hue.
        const hue = of(p, plain), gas = p.role === 'body' && rich && p.tint === undefined ? 'ring' : hue;
        if (p.role === 'light') return p.small ? fill(mix(hue, WHITE, 0.45), o) : [{fill: mix(hue, WHITE, 0.25), opacity: 0.72 * o}, ...line(mix(hue, WHITE, 0.6), w, o)];
        // Light spills off the glass in every direction, over whatever the tube hides.
        const k = p.role === 'ground' ? 0.5 * o : o, spill = w > 1 ? [[22, 0.022], [16, 0.03], [11, 0.042], [7, 0.06], [4, 0.09], [2, 0.12]].flatMap(([wider, glow]) => line(gas, w + wider * Math.min(1, w / 3), glow * k)) : [];
        const lit = p.role === 'body' || p.role === 'mass' ? fill(gas, 0.075 * k) : [], tube = [...lit, ...spill, ...line(gas === 'ring' ? gas : mix(hue, WHITE, 0.10), w, k), ...line(mix(hue, WHITE, 0.84), w * 0.4, k)];
        // The current shows: a brighter stretch travels once round the main tube in every bar.
        return p.role === 'body' ? [...tube.slice(0, -1), {stroke: WHITE, 'stroke-width': w * 0.9, opacity: 0.6 * k, dash: [0.09, 0.91, -flow * 4]}, tube.at(-1)] : tube;
      },
    },
    block: {
      about: 'Flat cut colour, as on a travel poster. The sky steps outward from the sun in rings that open on the kick.',
      label: 'Block', gl: 'poster', detail: 2, under: c => c[1],
      numbers: ({c, sun, rich, rings}) => { const deep = night(c, rich); return {uManner: 0, uPlanes: [mix(c[2], mix(rings[5], deep, 0.72), rich), ...Array.from({length: 5}, (_, k) => mix(c[2], mix(rings[k], deep, [0, 0, 0.16, 0.40, 0.58][k]), rich)), rich ? sun[0] : c[3], deep, rich ? sun[0] : c[3]].flatMap(toLinear)}; },
      // Nothing in it needs the outline but a wet street, which mirrors the figure.
      mirror: {body: ['#f00', 0], mass: ['#f00', 0], tyre: ['#f00', 0], dark: ['#f00', 0], figure: ['#f00', 0]},
      // Cut paper lives from many colours side by side. With a ring of hues every role is a sheet of its own, and trim is always the warm one.
      style: ({c, of, at, rich}) => p => {
        const deep = night(c, rich), body = of(p, c[4]), trim = mix(c[4], c[3], 0.45), warm = rich ? mix(at(0.16, trim), c[3], 0.35) : trim, second = p.tint === undefined ? at(0.66, body) : body;
        return ({
          body: fill(body), coat: rich ? fill(of(p, at(0.80, body)), p.o) : undefined, limb: nib(mix(warm, c[3], rich ? 0 : 0.35), 8), mass: fill(mix(rich ? second : body, c[3], rich ? 0.10 : 0.72), p.o), ledge: fill(warm, p.o), plane: fill(deep, p.o), dark: fill(mix(rich ? second : body, deep, rich ? 0.74 : 0.62), p.o), tyre: fill(mix(c[0], BLACK, 0.2), p.o), rim: fill(c[3], p.o), spoke: fill(c[2]), glint: fill(mix(c[4], c[3], 0.6), 0.2 * (p.o ?? 1)), accent: fill(mix(rich ? c[5] : c[3], of(p, rich ? c[5] : c[3]), rich ? 1 : 0.55), p.o),
          dusk: fill(deep, (0.36 - 0.06 * rich) * (p.o ?? 1)), shade: fill(deep, 0.3 * (p.o ?? 1)), light: fill(mix(c[3], of(p, c[3]), 0.2 + 0.25 * rich), p.o), far: fill(mix(c[2], deep, rich ? 0.72 : 0.34)), lamp: fill(mix(c[3], of(p, c[3]), 0.3), p.o), figure: fill(deep, p.o), seam: nib(mix(c[4], deep, 0.5), 3), thread: nib(mix(of(p, c[4]), c[3], 0.25), 5),
          air: nib(c[3], 6, 0.8 * (p.o ?? 1)),
        })[p.role];
      },
    },
    // Windows are left as bare paper; only accents take colour.
    ink: {
      about: 'Wet ink on paper: black with a plain palette, watercolour with a brilliant one. Every struck note throws a drop.',
      label: 'Ink', gl: 'ink', detail: 2, under: c => c[3], bare: '#000',
      reading: {body: ['#f00', 0], mass: [['#000', 0, 'source-over'], ['#00f', 6, 'lighter', true]], ledge: ['#000', 0, 'source-over'], plane: ['#000', 0, 'source-over'], tyre: ['#00f', 0], rim: ['#000', 0, 'source-over'], spoke: ['#00f', 0], dark: ['#00f', 0], accent: ['#0f0', 0], 'accent small': ['#00f', 1.6], light: ['#0f0', 0], 'light small': [['#000', 0, 'source-over'], ['#0f0', 0]], lamp: ['#0f0', 0], figure: [['#000', 0, 'source-over'], ['#00f', 0]],
        limb: ['#00f', 10, 'lighter', true], thread: ['#00f', 5, 'lighter', true], seam: ['#00f', 3, 'lighter', true], line: ['#000', 4, 'source-over', true], ground: ['#00f', 4.5, 'lighter', true], air: ['#00f', 3.6, 'lighter', true], far: ['#400', 0, 'lighten']},
    },
    // As few strokes as will still say what it is: a broad nib for the outline, a fine one for what lies inside it,
    // and flat colour laid a little beside the line.
    sketch: {
      about: 'A pen drawing over a two-plate print on grained paper. The line thins where it faces the sun, and shadows are printed as grain.',
      label: 'Sketch', gl: 'print', detail: 2, numbers: () => ({uManner: 0}), under: c => mix(c[3], WHITE, 0.45), bare: '#f00',
      reading: {body: ['#f00', 0], mass: ['#f00', 0], tyre: [['#f00', 0], ['#0d0', 0]], rim: ['#f00', 0, 'source-over'], spoke: ['#f00', 0, 'source-over'], dark: ['#0a0', 0], plane: ['#0f0', 0], dusk: ['#070', 0], shade: ['#080', 0], far: ['#00f', 0, 'lighten']},
      style: ({c, of, deep}) => p => {
        const o = p.o ?? 1, inside = deep(p.tint ?? 0.3), dab = (color, opacity) => [{fill: color, opacity, shift: [3.2, 2.6]}], main = (width, opacity = 1) => [{fill: 'deep', nib: width, lit: true, opacity: opacity * o}];
        if (p.role === 'contour') return p.fine ? nib(inside, 2.8, 0.9 * o) : main(11.5);
        if (p.role === 'thread') return p.tier === 1 ? nib(inside, 4.2, 0.9) : undefined;
        if (p.role === 'light') return [...dab(of(p, mix(c[2], c[5], 0.5)), (p.small ? 0.95 : 0.8) * o), ...(p.small ? [] : nib(inside, 2.4, o))];
        return ({limb: main(8), limb1: main(10), tyre: main(11), spoke: nib(inside, 2, 0.8 * o), ground: nib(inside, 2.4, 0.85 * o), air: nib(inside, 2.2, 0.55 * o), accent: dab(of(p, mix(c[2], c[5], 0.5)), 0.95 * o), figure: fill('deep', o)})[p.role];
      },
    },
  };

  // Leaded glass. A large shape is cut into pieces, a small one is a single piece, and a line is lead or a rod of glass.
  const LEAD = '#0d0b10';
  // A window is cut along curves a glazier can follow. Each manner gives the outlines of its pieces in the form's own units, over all that the form can fill.
  const CUTS = [
    // A fan that opens from below.
    ({box: [w, h], ground}) => {
      const from = ground + h * 0.42, far = Math.hypot(w * 0.6, h * 1.6), rings = 7, rays = 22, out = [], at = (r, a) => `${(r * Math.cos(a)).toFixed(1)} ${(from + r * Math.sin(a)).toFixed(1)}`;
      for (let k = 0; k < rings; k++) for (let j = 0; j < rays; j++) {
        const [r, q] = [k, k + 1].map(v => far * (0.16 + 0.84 * v / rings)), [a, b] = [j, j + 1].map(v => -Math.PI * (v + 0.5 * (k % 2)) / rays);
        out.push([`M${at(r, a)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 0 ${at(r, b)}L${at(q, b)}A${q.toFixed(1)} ${q.toFixed(1)} 0 0 1 ${at(q, a)}Z`, (r + q) / 2 * Math.cos((a + b) / 2) / w, k + j * 0.37]);
      }
      return out;
    },
    // Scales, the back row first.
    ({box: [w, h], ground}) => {
      const r = Math.max(w, h) / 11, out = [];
      for (let k = Math.ceil(h * 1.7 / r * 2); k > -4; k--) for (let i = -8; i <= 8; i++) {
        const x = (i + 0.5 * (Math.abs(k) % 2)) * 2 * r, y = ground - k * r * 0.5;
        for (const [s, extra] of [[1, 0], [0.54, 0.6]]) out.push([`M${(x - r * s).toFixed(1)} ${y.toFixed(1)}a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 1 ${(2 * r * s).toFixed(1)} 0a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 1 ${(-2 * r * s).toFixed(1)} 0Z`, x / w, k * 0.71 + i * 0.37 + extra]);
      }
      return out;
    },
    // A lattice of upright panes.
    ({box: [w, h], ground}) => {
      const {rand} = Loom.pen, out = [], wide = Math.max(w, h) / 13;
      for (let i = -9; i < 9; i++) {
        const [x, u] = [i, i + 1].map(v => (v + 0.36 * (rand(v + 31) - 0.5)) * wide), tall = wide * (1.2 + 1.7 * rand(i + 77));
        for (let y = ground + h * 0.3 + tall * rand(i + 5), k = 0; y > ground - h * 1.7; y -= tall, k++) {
          const four = [[x, y], [u, y], [u, y - tall], [x, y - tall]], cut = rand(i * 7 + k), corner = p => p.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L');
          for (const [j, shape] of (cut > 0.6 ? cut > 0.8 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]] : [[0, 1, 2, 3]]).entries()) out.push([`M${corner(shape.map(n => four[n]))}Z`, (x + u) / 2 / w, i * 0.37 + k * 0.71 + j * 0.3]);
        }
      }
      return out;
    },
  ].map(make => { const made = new WeakMap(); return form => made.get(form) || made.set(form, make(form).map(([d, x, seed]) => [new Path2D(d), x, seed, Loom.lines.reach(Loom.lines.flatten(d))])).get(form); });

  // Another manner of a look: the same colours and the same shader, laid out in another way. `kin` names the look it belongs to.
  const manner = (kin, number, label, about) => { const of = Loom.materials[kin]; return {...of, kin, label, about, numbers: inks => ({...of.numbers(inks), uManner: number})}; };

  const glass = (manner, label, about) => ({
    about, ...(manner && {kin: 'glass'}), label, gl: 'leaded', detail: 2, under: c => c[0], numbers: () => ({uManner: manner}),
    tinted: ({c, of, at, rich}) => {
      const deep = night(c, rich), {rand} = Loom.pen;
      // One piece differs from the next in hue and in how much light it lets through.
      const pieces = (tint, plain, spread) => (ctx, form, px, [left, top, right, bottom]) => {
        ctx.lineWidth = 3 * px; ctx.strokeStyle = LEAD;
        for (const [path, x, seed, [x0, y0, x1, y1]] of CUTS[manner](form)) {
          if (x0 > right || x1 < left || y0 > bottom || y1 < top) continue;
          const r = rand(seed * 13.7 + 1), color = tint === undefined ? at(0.5 + 0.44 * x + 0.10 * (r - 0.5), plain) : at(tint + spread * (r - 0.5), plain), light = rand(seed * 5.1 + 3);
          ctx.fillStyle = light > 0.5 ? mix(color, WHITE, (light - 0.5) * 0.44) : mix(color, deep, (0.5 - light) * 0.66);
          ctx.fill(path); ctx.stroke(path);
        }
      };
      const piece = (color, gauge = 3) => [[color, 0, 'source-over'], [LEAD, gauge, 'source-over']], rod = (color, gauge) => [[LEAD, gauge + 5, 'source-over'], [color, gauge, 'source-over']];
      const milk = mix(c[3], WHITE, 0.4), lamp = p => mix(mix(c[3], WHITE, 0.3), of(p, c[5]), 0.28 + 0.2 * rich), small = p => p.small ? 1.6 : 3;
      return p => ({
        body: () => [[pieces(p.tint, c[2], 0.14), 0], [LEAD, 6, 'source-over']], coat: () => rich ? [[pieces(p.tint ?? 0.8, c[2], 0.10), 0], [LEAD, 4, 'source-over']] : undefined,
        mass: () => piece(mix(p.tint === undefined ? at(0.66, c[4]) : of(p, c[4]), WHITE, 0.10), p.small ? 1.4 : 4), ledge: () => piece(mix(milk, of(p, c[3]), 0.2), small(p)), plane: () => piece(mix(deep, at(0.6, c[4]), 0.42)), pane: () => piece(mix(deep, c[4], 0.12), 2),
        light: () => piece(lamp(p), small(p)), accent: () => piece(p.tint === undefined ? c[5] : of(p, c[5]), p.matte ? 0.8 : small(p)), dark: () => piece(mix(deep, at(0.72, c[1]), 0.35), p.small ? 1 : 3), tyre: () => piece('#17141d', 4), rim: () => piece(milk), spoke: () => [[LEAD, 0, 'source-over']],
        figure: () => [[LEAD, 0, 'source-over']], dusk: () => [[mix('#ffffff', deep, 0.62), 0, 'multiply']], shade: () => [[mix('#ffffff', deep, 0.55), 0, 'multiply']],
        limb: () => rod(mix(of(p, c[2]), WHITE, 0.12), 8), thread: () => rod(mix(of(p, c[3]), WHITE, 0.15), 1.6), contour: () => p.fine ? undefined : [[LEAD, 4, 'source-over']], seam: () => [[LEAD, 2.6, 'source-over']],
        ground: () => [[LEAD, 5, 'source-over']], air: () => rod(milk, 1.6), far: () => piece(mix(mix(deep, at(0.62, c[1]), 0.5), c[2], 0.18), 3), lamp: () => [[lamp(p), 0, 'source-over']],
      })[p.role]?.() || undefined;
    },
  });
  Object.assign(Loom.materials, {
    'block-rays': manner('block', 1, 'Block, rays', 'Flat cut colour with the sky in rays that turn slowly around the sun and widen on the low notes.'),
    'block-stripes': manner('block', 2, 'Block, stripes', 'Flat cut colour with five stripes that come in level and bend down around the sun, as painted on a wall in the seventies.'),
    'sketch-lines': manner('sketch', 1, 'Sketch, engraved', 'The same pen drawing with its shadows and its sky in engraved lines, as on a banknote.'),
    'sketch-dots': manner('sketch', 2, 'Sketch, dots', 'The same pen drawing over the coarse dots of a comic book.'),
    glass: glass(0, 'Glass', 'Leaded glass with the sun behind it. The sky is cut in rays and rings around the sun, every piece belongs to one part of the song, and the kick lets more light in.'),
    'glass-scales': glass(1, 'Glass, scales', 'The same window cut in overlapping scales, as in an art deco hall.'),
    'glass-lattice': glass(2, 'Glass, lattice', 'The same window in tall straight panes, cut across and corner to corner.'),
  });

  Loom.looks = Loom.materials;   // The name everyone outside this file uses.

  // What a look makes of a role: 'filled', 'line', both, 'bare' for a shape that is left as paper, or '' when it leaves it out.
  // `bare` in a material is the colour in `reading` that means paper.
  const grey = {colors: Array(6).fill('#888888'), ring: Array(8).fill('#888888'), rings: Array(6).fill('#888888'), sun: ['#888888', '#888888'], ink: ['#222222', '#222222'], rich: 0};
  Loom.painted = (look, role) => {
    const {style, tinted, reading = {}, bare} = Loom.materials[look], marks = style?.(inks(grey))({role, tier: 1, d: ''}) || [], own = tinted ? tinted(inks({...grey, rich: 1}))({role, tier: 1, d: ''}) : reading[role], read = own ? [own].flat(Array.isArray(own[0]) ? 1 : 0) : [];
    const words = marks.flatMap(m => m.nib || m.stroke && !m.fill ? 'line' : m.fill ? 'filled' : []);
    if (bare || !marks.length) words.push(...read.map(([color, width]) => width ? color === bare ? 'bare line' : 'line' : color === bare ? 'bare' : 'filled'));
    const all = new Set(words);
    if (all.has('filled')) all.delete('bare');
    return [...all].sort().join(', ');
  };

  // The recipe a loom needs to draw a material, or null for one that is all SVG. States written for the song's
  // own cloth carry over where the material shares them; the others start from their first state.
  Loom.recipeFor = (recipe, key) => {
    Loom.scenery.settle();
    const ingredient = Loom.ingredients[Loom.materials[key]?.gl], states = ingredient && Object.keys(ingredient.states);
    return ingredient ? {...recipe, ingredient, timeline: recipe.timeline.every(c => states.includes(c.state)) ? recipe.timeline : [{state: states[0]}]} : null;
  };

  // The figure of one stage: its outline for the WebGL picture, the numbers that picture needs, and SVG detail in front.
  Loom.createFigureLayer = svg => {
    const raster = Loom.figures.createRaster(), paint = Loom.figures.createPainter(svg);
    return {
      raster: (material, poses, w, h, tone, flow = 0) => {
        const reading = material.tinted?.(inks(tone, flow)) || material.reading || poses.some(p => p.form.floor) && material.mirror;
        return reading ? raster(poses, w, h, {...material, reading}) : undefined;
      },
      numbers: (material, {poses, tone, flow = 0}) => ({...Loom.scenery.amounts(poses, {flow}), ...material.numbers?.(inks(tone, flow))}),
      draw(material, {poses, width, height, tone, flow = 0}) {
        const set = inks(tone, flow);
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        paint({poses, width, height, detail: material.detail, veil: material.veil?.(tone.colors), style: material.style ? material.style(set) : () => null,
          ramp: {ring: Array.from({length: 17}, (_, i) => set.at(i / 16, tone.colors[2])), deep: Array.from({length: 17}, (_, i) => set.deep(i / 16))}});
      },
    };
  };
})();

// ---- stage.js
// The whole picture, ready to use. A page gives it a box, a score and a recipe, tells it what to show, and draws it
// at a moment of the song:
//   const {score, recipe} = Loom.study(), stage = Loom.createStage(box, score, recipe);
//   stage.set({look: 'sketch', form: 'whale', behind: 'city', palette: 'tropic'});
//   stage.draw(seconds);
// The stage has no clock and no sound of its own. `follow` gives it a player's.
(function () {
  const TURN = 1.4, TINT = 0.9, FADE = 0.7;   // Seconds a figure, a palette and a material take to change over.
  const NS = 'http://www.w3.org/2000/svg';
  const known = (kind, name, names) => { if (!names.includes(name)) throw new Error(`Unknown ${kind} "${name}". There are: ${names.join(', ')}`); };
  const wearable = name => { if (name !== 'song' && !Loom.palette(name)) known('palette', name, ['song', ...Object.keys(Loom.palettes), 'mix-<number>']); };
  const smooth = k => k * k * (3 - 2 * k);

  Loom.createStage = function (box, score, recipe) {
    const layer = (make, name) => { const n = make(); n.setAttribute('class', name); n.setAttribute('aria-hidden', 'true'); n.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; box.append(n); return n; };
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    const svg = () => document.createElementNS(NS, 'svg');
    const view = layer(() => document.createElement('canvas'), 'view'), front = layer(svg, 'front'), over = layer(svg, 'strings');
    let loom;
    try { loom = Loom.createLoom(view, score); } catch (e) { for (const n of [view, front, over]) n.remove(); throw e; }
    const {sound} = loom, figures = Loom.createFigureLayer(front), strings = Loom.ingredients.strings.mount(over, sound, recipe);
    const forms = Object.keys(Loom.forms), distances = [...forms.filter(f => Loom.forms[f].far), ...Object.keys(Loom.scenes)], looks = recipe.forms ? ['cloth', ...Object.keys(Loom.materials)] : ['cloth'];

    for (const cue of recipe.forms || []) {
      if (cue.look) known('look', cue.look, looks);
      if (cue.palette) wearable(cue.palette);
    }
    let look, pinned = null, ahead = null, coming = 0, picked = null, palette = 'song', turn = null, tint = null, onScreen = null, last = 0, moving = false, drawn = false, stale = false, shape = 16 / 9;
    view.addEventListener('webglcontextrestored', () => { stale = true; });

    function dress(next, gently) {
      if (!recipe.forms && Loom.materials[next]) throw new Error(`The look "${next}" shows figures, and this recipe has no \`forms\`.`);
      known('look', next, looks);
      if (next === look) return;
      if (drawn && gently) dissolve();
      look = next;
      const material = Loom.materials[look], needs = material ? Loom.recipeFor(recipe, look) : recipe;
      if (needs) loom.use(needs);
      view.style.visibility = needs ? 'visible' : 'hidden';
      front.style.display = material ? 'block' : 'none';
      over.style.display = material ? 'none' : 'block';
    }
    // The last frame stays on top and fades while the new material plays beneath it.
    function dissolve() {
      const ghost = document.createElement('div');
      ghost.className = 'ghost';
      ghost.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      ghost.append(...[view, front, over].filter(n => n.style.display !== 'none' && n.style.visibility !== 'hidden').map(n => {
        if (n !== view) { const copy = n.cloneNode(true); copy.innerHTML = copy.innerHTML.replaceAll('under', 'ghost').replaceAll('string-', 'ghost-'); return copy; }
        const still = document.createElement('canvas');
        still.width = view.width; still.height = view.height; still.style.cssText = view.style.cssText;
        still.getContext('2d').drawImage(view, 0, 0);
        return still;
      }));
      box.querySelector('.ghost')?.remove();
      box.append(ghost);
      ghost.animate([{opacity: 1}, {opacity: 0}], {duration: FADE * 1000, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'forwards'}).finished.then(() => ghost.remove(), () => ghost.remove());
    }

    const motionAt = t => Loom.motion(sound, recipe, t, shape);
    const glass = () => !!Loom.materials[look]?.tubes;
    const live = (t, aspect) => picked ? Loom.figures.pose(picked, motionAt(t)) : Loom.figures.cast(recipe.forms, t, motionAt, aspect, glass());
    // The figure on screen turns into the next one from wherever it is, so quick picks never jump, and it works while paused.
    function posesAt(t, aspect) {
      const now = live(t, aspect), x = turn ? (performance.now() - turn.began) / 1000 / TURN : 1;
      if (x >= 1) { turn = null; return onScreen = now; }
      // Aim for where the next figure will be when the change is over.
      turn.plan ||= Loom.figures.become(turn.from, live(t + (moving ? TURN * (1 - x) : 0), aspect), aspect, glass());
      return onScreen = Loom.figures.morph(turn.plan, now, x);
    }
    function toneAt(t) {
      const now = Loom.tone(recipe, palette, t), k = tint ? Math.min(1, (performance.now() - tint.began) / 1000 / TINT) : 1;
      if (k === 1) { tint = null; return now; }
      return Loom.mixTone(Loom.tone(recipe, tint.from, t), now, smooth(k));
    }

    // What the next scene of the song needs is made ready while this one plays.
    function prepare(t) {
      const next = !picked && recipe.forms?.[t < recipe.forms[0].at ? 0 : Loom.figures.cueAt(recipe.forms, t) + 1];
      if (!next || next === ahead) return;
      ready(ahead = next);
    }
    function ready(next) {
      const key = pinned ?? Loom.figures.lookAt(recipe, next.at), needs = Loom.materials[key] ? Loom.recipeFor(recipe, key) : recipe;
      if (needs) loom.prepare(needs, Loom.scenery.amounts(Loom.scenes[next.behind] ? [{scene: next.behind}] : [], {flow: 0}));
    }

    function scene() {
      const {form, behind, shot} = picked || recipe.forms?.[Loom.figures.cueAt(recipe.forms, last)] || {};
      return {look, palette, song: !picked, songLook: !pinned, ...(form && {form, behind}), ...(shot && {shot})};
    }
    // Any of: look, form, behind, shot, palette. `shot` is how the figure is framed, as in a recipe, and stays as long as the form does. `form: null` hands the figures back to the song, `look: null` the look and
    // `palette: 'song'` the colours, and `behind: null` clears the backdrop.
    // Every change is animated unless `instant` is true.
    function set(next, instant = false) {
      stale = true;
      if (instant) drawn = false;
      if ('look' in next) { dress(next.look ?? Loom.figures.lookAt(recipe, last), true); pinned = next.look ?? null; ahead = null; coming = 0; }
      if ('palette' in next && next.palette !== palette) {
        wearable(next.palette);
        tint = instant ? null : {from: palette, began: performance.now()};
        palette = next.palette;
      }
      if ('form' in next || 'behind' in next || 'shot' in next) {
        const now = scene(), form = next.form === undefined ? now.form : next.form, behind = 'behind' in next ? next.behind : 'form' in next ? picked?.behind : now.behind, shot = 'shot' in next ? next.shot : form === now.form ? now.shot : undefined;
        if (form) known('form', form, forms);
        if (behind) known('backdrop', behind, distances);
        picked = form ? {form, behind: behind && behind !== form ? behind : undefined, ...(shot && {shot})} : null;
        turn = instant || !onScreen ? null : {from: onScreen, began: performance.now()};
      }
      return scene();
    }

    // Draw the song at `t` seconds and return the tone it was drawn in. `ratio` is pixels per CSS pixel, by default what the
    // screen has, up to 2560 across. `playing` lets a change aim ahead. `held` (Map of part id to 0-1), `focus` and `focusAt` light single strings on the open cloth.
    function draw(t, {width = box.clientWidth, height = box.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2560 / width), playing = false, held, focus = 0, focusAt = 0} = {}) {
      if (!pinned) dress(Loom.figures.lookAt(recipe, t));
      last = t; moving = playing; drawn = true; stale = false; shape = width / height;
      const w = Math.round(width * ratio), h = Math.round(height * ratio), tone = toneAt(t), material = Loom.materials[look];
      if (material) {
        const poses = posesAt(t, w / h), {flow} = motionAt(t);
        if (material.gl) loom.draw(t, w, h, {tone, figure: figures.raster(material, poses, w, h, tone, flow), ...figures.numbers(material, {poses, tone, flow})});
        figures.draw(material, {poses, width, height, tone, flow});
      } else {
        loom.draw(t, w, h, {tone, uFocus: focus, uFocusAt: focusAt});
        strings.draw(t, width, height, stringsAt(t), tone, held);
      }
      prepare(t);
      return tone;
    }
    // Keep up with a player: anything whose `state()` returns {position, playing}, such as this package's Transport.
    // Draws only when the picture has changed, and at most `fps` times a second. When the machine is too busy for that,
    // it gives up resolution before motion, and takes it back once things are calm. Returns a function that stops it.
    let leave = null;
    function follow(transport, {fps = 30, ...options} = {}) {
      leave?.();
      const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      let frame = 0, due = 0, shown = null, size = '', quality = 1, ceiling = 1, slow = 0, easy = 0, raised = -1e9, before = 0;
      const step = now => {
        frame = requestAnimationFrame(step);
        if (now < due - 2) return;
        due = Math.max(due + 1000 / fps, now);
        // What the song needs later is made ready one shader at a time, so that a jump is as smooth as a cut.
        if (drawn && !loom.warm() && !picked && coming < (recipe.forms?.length || 0)) ready(recipe.forms[coming++]);
        const {position, playing} = transport.state(), room = `${box.clientWidth}x${box.clientHeight}`;
        if (!box.clientWidth || !box.clientHeight || position === shown && room === size && !stage.changing()) return;
        // For someone who asked for less motion the picture holds still, and moves on when they seek or pause.
        if (calm?.matches && playing && shown !== null && room === size && Math.abs(position - shown) < 8 && !stage.changing()) return;
        size = room;
        draw(shown = position, {ratio: Math.min(devicePixelRatio || 1, 2560 / box.clientWidth) * quality, ...options, playing});
        const late = playing && now - before > 1350 / fps;
        slow = late ? slow + 1 : Math.max(0, slow - 0.25);
        easy = playing && !late ? easy + 1 : 0;
        before = now;
        if (slow > 12 && quality > 0.5) {
          quality -= 0.125;
          slow = easy = 0;
          if (now - raised < 6000) ceiling = quality;   // A step up that fails straight away marks the limit of this machine.
        }
        // A passing hitch must not soften the rest of the song.
        if (easy > 8 * fps && quality < ceiling) { quality += 0.125; raised = now; easy = 0; }
      };
      frame = requestAnimationFrame(step);
      return leave = () => { cancelAnimationFrame(frame); leave = null; };
    }
    // Light only these parts, as when a listener solos a stem. Nothing, or an empty list, brings them all back.
    function solo(ids) {
      const chosen = ids?.length ? new Set(ids.map(sound.row)) : null;
      sound.weight.forEach((_, part) => { sound.weight[part] = !chosen || chosen.has(part) ? 1 : 0; });
      if (drawn) draw(last);
    }
    function destroy() {
      leave?.();
      for (const n of [view, front, over, ...box.querySelectorAll('.ghost')]) n.remove();
      view.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    const stringsAt = t => Loom.resolve(Loom.ingredients.strings.states, recipe.strings, t);

    dress(Loom.figures.lookAt(recipe, 0));
    const stage = {
      sound, view, looks, forms, distances, set, draw, follow, solo, destroy, scene,
      changing: () => stale || !!(turn || tint),   // True while a paused page still has to draw.
      stringAt: (x, y, t) => strings.pick(x, y, box.clientWidth, box.clientHeight, stringsAt(t)),
    };
    return stage;
  };
})();

// ---- palettes.js
// Colour worlds any song can wear. Each has four chapters; the recipe decides when
// a chapter begins, so changing colour never changes the story.
// Plain palettes give six role colours per chapter: 0 shadow, 1 body and sky, 2 sheen, 3 key light, 4 fill light, 5 lamps and sun.
Object.assign(Loom.palettes, {
  dark: {
    label: 'Dark', about: 'Black and silver, almost without hue.',
    lens: {uExposure: 1.05, uVignette: 0.7, uBloom: 0.14},
    chapters: [
      ['#020203', '#0d0f13', '#7b818c', '#dfe2e8', '#1b1f27', '#8a8f9a'],
      ['#030202', '#160f0f', '#8d7a75', '#ece1da', '#261b1c', '#9a8880'],
      ['#010203', '#0a1114', '#667a83', '#d5e0e5', '#142027', '#7f929b'],
      ['#040303', '#120f0d', '#9c8f84', '#fbf3e8', '#1d1815', '#a8937c'],
    ],
  },
  neon: {
    label: 'Neon', about: 'Hot pink, violet and electric blue on black.',
    lens: {uBloom: 0.3},
    chapters: [
      ['#04010a', '#1c0430', '#ff3fa4', '#ffc4e4', '#2f3bff', '#ff3fa4'],
      ['#0a0106', '#3d0620', '#ff4d5e', '#ffd9c8', '#a21cff', '#ff8a3d'],
      ['#02030d', '#0a0f45', '#4f7bff', '#cfdeff', '#ff2f9e', '#5f8bff'],
      ['#0a0208', '#33070f', '#ff7a35', '#ffe2a8', '#ff1f8a', '#ff9a3d'],
    ],
  },
  pastel: {
    label: 'Pastel', about: 'Powder pink, mint and cream over soft lilac.',
    lens: {uExposure: 0.78, uVignette: 0.12, uBloom: 0.24},
    chapters: [
      ['#6d6a9a', '#7f74aa', '#f3c4da', '#ffeee8', '#8fd0c6', '#ffe3c8'],
      ['#96687e', '#ad7483', '#ffc6b6', '#fff0e0', '#b9a2e0', '#ffd9c0'],
      ['#5f7ba0', '#7192bb', '#c4e0f4', '#f3f9ff', '#ceb4ea', '#dceaf5'],
      ['#9c6f80', '#bd8583', '#ffd9a0', '#fff6d8', '#ee94ae', '#ffd9a8'],
    ],
  },
  cyber: {
    label: 'Cyber', about: 'Mint and violet light on black.',
    lens: {uBloom: 0.24},
    chapters: [
      ['#010406', '#04181c', '#2ff5d0', '#dcfff4', '#5a1cff', '#2ff5d0'],
      ['#03010a', '#150838', '#9a5cff', '#e6d4ff', '#00d5ff', '#b18cff'],
      ['#010503', '#06200f', '#a8f52e', '#f0ffc8', '#0a5bff', '#c8ff5a'],
      ['#02040a', '#070d1a', '#8fbcff', '#f2f8ff', '#00ffae', '#7fd0ff'],
    ],
  },

  // Brilliant palettes: a ring of eight hues, the night behind them, and where each chapter stands on the ring.
  // Every part of the song keeps its own place on it, so one picture holds the whole ring at once.
  aurora: {
    label: 'Aurora', about: 'Green, blue and violet over deep navy.', night: '#04081c', turns: [0, 0.3, 0.55, 0.08],
    ring: ['#3dffa0', '#12e6c8', '#2aa8ff', '#5b5cff', '#a24bff', '#ff4fc3', '#7c5cff', '#18b9e6'],
  },
  tropic: {
    label: 'Tropic', about: 'Hot pink through orange to gold, answered by turquoise.', night: '#1a0524', turns: [0, 0.2, 0.8, 0.12],
    ring: ['#ff2f7d', '#ff6a3d', '#ffb43a', '#ffe27a', '#3fe0c5', '#14b4c8', '#8a4dff', '#ff3fb0'],
  },
  prism: {
    label: 'Prism', about: 'The whole spectrum at full strength.', night: '#07070d', turns: [0.94, 0.6, 0.78, 0.14],
    ring: ['#ff2a3d', '#ff8a1f', '#ffe83b', '#38f06a', '#14e0e0', '#2a7dff', '#7a3cff', '#ff2fc0'],
  },
  nebula: {
    label: 'Nebula', about: 'Violet and blue with warm pink in them.', night: '#07041a', turns: [0.5, 0, 0.62, 0.2],
    ring: ['#ff4fa0', '#ff7a5c', '#ffb86b', '#ff6aa8', '#b04dff', '#5a4dff', '#2aa8ff', '#8a5cff'],
  },
  peacock: {
    label: 'Peacock', about: 'Teal and ultramarine with a flash of gold.', night: '#021018', turns: [0, 0.3, 0.12, 0.86],
    ring: ['#08c7b0', '#0a9fe0', '#2a5cf0', '#6a3fe0', '#2f7be8', '#0fbf9a', '#8fd14a', '#f0b429'],
  },
  peony: {
    label: 'Peony', about: 'Crimson, coral and magenta.', night: '#1c0414', turns: [0, 0.6, 0.25, 0.9],
    ring: ['#ff1f5a', '#ff4d4d', '#ff8a3c', '#ffb0a0', '#ff5fa8', '#d02fd6', '#8a2fe0', '#e01f8f'],
  },
  dunhuang: {
    label: 'Dunhuang', about: 'Mineral pigments from the Mogao caves: cinnabar and ochre, with malachite and azurite.', night: '#17110c', turns: [0.5, 0.58, 0.97, 0.46],
    ring: ['#2fa58c', '#2f8fb8', '#3a5fb0', '#7a5a9a', '#c9525a', '#de4a2b', '#e39a34', '#9fb56a'],
  },
  opal: {
    label: 'Opal', about: 'Pearly pastels in full daylight.', night: '#8f86b8', light: true, turns: [0, 0.55, 0.3, 0.12], lens: {uExposure: 0.9, uVignette: 0.06, uBloom: 0.22, uVivid: 0.4},
    ring: ['#ffb3dd', '#ffd0a8', '#fff09a', '#b4f5c8', '#9cebf5', '#a8c4ff', '#cdb0ff', '#f5abee'],
  },
});

// ---- score.js
// What the pictures know about a song, made from its notes, and a short piece of our own to try them with.
(function () {
  const RATE = 31.25;   // Level frames in a second.
  // How loud a part is, guessed from its notes: struck at once, sinking while held, gone soon after.
  function levelsOf(notes, frames, rate) {
    const out = new Float32Array(frames);
    for (const [start, length, , velocity] of notes) {
      const end = start + length, last = Math.min(frames, Math.ceil((end + 0.6) * rate));
      for (let i = Math.max(0, Math.ceil(start * rate)); i < last; i++) {
        const t = i / rate, held = 0.45 + 0.55 * Math.exp(-(Math.min(t, end) - start) * 2.2);
        out[i] = Math.max(out[i], velocity / 127 * held * (t > end ? Math.exp(-(t - end) * 9) : 1));
      }
    }
    return out;
  }

  // When a part was struck, guessed from its level: at every quick rise, until it falls silent or is struck again.
  // The pitch is unknown, so every note gets the same one.
  function notesOf(levels, rate) {
    const notes = [], back = Math.max(1, Math.round(rate * 0.1)), apart = 0.12, sounding = 0.06;
    let open = null;
    const close = i => { if (open) notes.push([open.at, Math.max(0.05, i / rate - open.at), 60, Math.max(1, Math.round(127 * Math.min(1, open.top)))]); open = null; };
    for (let i = 0; i < levels.length; i++) {
      const v = levels[i];
      let before = v;
      for (let k = Math.max(0, i - back); k < i; k++) before = Math.min(before, levels[k]);
      if (open && v < sounding / 2) close(i);
      if (v >= sounding && (!open || v - before > 0.12 && i / rate - open.at > apart)) { close(i); open = {at: i / rate, top: v}; }
      if (open) open.top = Math.max(open.top, v);
    }
    close(levels.length);
    return notes;
  }

  // The moves of one controller as a line through few points, [second, value, second, value, ...]. A value holds until the next
  // one, but moves that follow each other closely are one turn of the hand and glide. What a straight line says already, give or take one step of 127, is left out.
  function lineOf(moves) {
    const all = [], out = [];
    for (const [t, v] of [...moves].sort((a, b) => a[0] - b[0])) {
      const last = all.at(-1);
      if (last && t <= last[0]) { last[1] = v; continue; }
      if (last && t - last[0] > 0.25 && v !== last[1]) all.push([t - 0.03, last[1]]);
      all.push([t, v]);
    }
    let from = all[0], low = -Infinity, high = Infinity;
    all.forEach(([t, v], i) => {
      if (i) {
        const slope = (v - from[1]) / (t - from[0]);
        if (slope < low || slope > high) { from = all[i - 1]; out.push(from); low = -Infinity; high = Infinity; }
        low = Math.max(low, (v - 1 - from[1]) / (t - from[0])); high = Math.min(high, (v + 1 - from[1]) / (t - from[0]));
      } else out.push(from);
    });
    if (all.length > 1) out.push(all.at(-1));
    return out.flatMap(([t, v]) => [Math.round(t * 100) / 100, v]);
  }

  // `notes` are [start in seconds, length in seconds, MIDI pitch, velocity 1-127]. `levels` are 0-1, `rate` of them a
  // second, measured from the part's own recording. They show how it was played, so give them when there are stems.
  // Either one is enough, and the other is then guessed from it. `controls` are the moves of its MIDI controllers by number,
  // each [second, 0-127], and `words` what it sings, each [second, text]. A part with only these is heard in the others, as a
  // hand on the whole desk is. It is no part of the picture, but `sound.control` and `sound.words` know it.
  Loom.makeScore = function ({title = '', bpm, duration, rate = RATE, parts: given}) {
    if (!(bpm > 0)) throw new Error('A score needs `bpm`, the tempo in quarter notes a minute.');
    if (!Array.isArray(given) || !given.length) throw new Error('A score needs `parts`, a list of {id, name, notes}.');
    const known = given.map((p, i) => ({...p, id: p.id ?? i + 1})), parts = known.filter(p => p.notes?.length || p.levels || !(p.controls || p.words));
    if (!parts.length) throw new Error('A score needs at least one part with `notes` or `levels`.');
    const ids = parts.map(p => p.id), named = i => `Part "${parts[i].name ?? ids[i]}"`;
    known.forEach(({id}, i) => { if (known.findIndex(p => p.id === id) !== i) throw new Error(`Two parts have the id ${JSON.stringify(id)}.`); });
    parts.forEach(({notes = [], levels}, i) => {
      if (!notes.length && !levels) throw new Error(`${named(i)} has neither \`notes\` nor \`levels\`.`);
      const bad = notes.find(note => !(Array.isArray(note) && note.length >= 4 && note.slice(0, 4).every(Number.isFinite) && note[0] >= 0 && note[1] >= 0));
      if (bad) throw new Error(`${named(i)} has a note that is not [start, length, pitch, velocity]: ${JSON.stringify(bad)}`);
    });
    const long = duration ?? parts.reduce((most, {notes = [], levels}) => notes.reduce((m, [a, b]) => Math.max(m, a + b), Math.max(most, levels ? levels.length / rate : 0)), 0);
    if (!(long > 0)) throw new Error('A score needs a `duration` in seconds.');
    const frames = Math.max(2, Math.ceil(long * rate)), bytes = new Uint8Array(parts.length * frames);
    parts.forEach(({notes = [], levels}, i) => {
      const row = levels || levelsOf(notes, frames, rate);
      for (let k = 0; k < frames; k++) bytes[i * frames + k] = Math.round(255 * Math.max(0, Math.min(1, row[k] || 0)));
    });
    const played = parts.map(({notes = [], levels}) => notes.length ? notes : notesOf(levels, rate));
    let energy = '';
    for (let i = 0; i < bytes.length; i += 8192) energy += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return {
      title, bpm, rate, duration: long, frames, energy: btoa(energy),
      parts: parts.map(({name, group = '', role = ''}, i) => ({id: ids[i], name: name ?? String(ids[i]), group, role})),
      notes: played.flatMap((notes, i) => notes.map(([a, b, c, d]) => [a, b, c, d, i])).sort((a, b) => a[0] - b[0]),
      ...(known.some(p => p.controls) && {controls: Object.fromEntries(known.filter(p => p.controls).map(p => [p.id, Object.fromEntries(Object.entries(p.controls).filter(([, moves]) => moves.length).map(([number, moves]) => [number, lineOf(moves)]))]))}),
      ...(known.some(p => p.words) && {words: known.flatMap(p => (p.words || []).map(([t, word]) => [t, word, p.id])).sort((a, b) => a[0] - b[0])}),
    };
  };

  // Forty bars in D minor for sixteen parts, with a scene every four bars. Nothing here is a recording.
  Loom.study = function () {
    const BPM = 112, beat = 60 / BPM, BARS = 40, parts = [], chords = [[50, 57, 60, 65], [46, 53, 57, 62], [53, 57, 60, 64], [48, 55, 58, 64]];
    const chance = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    // `when` lists the bars a part plays in, as [from, to), and `write(bar)` its notes as [beat, beats, pitch, velocity].
    const part = (name, group, when, write) => parts.push({name, group, notes: Array.from({length: BARS}, (_, bar) => bar).filter(bar => when.some(([a, b]) => bar >= a && bar < b)).flatMap(bar => write(bar, chords[bar >> 1 & 3]).map(([at, long, pitch, velocity]) => [(bar * 4 + at) * beat, long * beat, pitch, velocity])).filter(n => n[0] >= 0)});
    const every = (step, make) => Array.from({length: Math.round(4 / step)}, (_, i) => make(i * step, i)).filter(Boolean);
    part('Kick', 'Drums', [[4, 36], [38, 40]], () => every(1, at => [at, 0.2, 36, 118]));
    part('Clap', 'Drums', [[8, 24], [28, 36]], () => [[1, 0.15, 39, 92], [3, 0.15, 39, 98]]);
    part('Hat', 'Drums', [[6, 36]], bar => every(0.5, (at, i) => i % 2 && [at, 0.1, 42, 66 + 30 * chance(bar * 8 + i)]));
    part('Shaker', 'Drums', [[12, 24], [28, 36]], bar => every(0.25, (at, i) => [at, 0.08, 70, 40 + 36 * chance(bar * 16 + i + 7)]));
    part('Bass', 'Low', [[4, 24], [26, 38]], (bar, c) => every(0.5, (at, i) => i !== 0 && i !== 4 && [at, 0.4, c[0] - 12 + (i === 7 ? 7 : 0), 84 + 20 * chance(bar + i)]));
    part('Sub', 'Low', [[8, 24], [28, 36]], (bar, c) => [[0.5, 3.3, c[0] - 24, 88]]);
    part('Piano', 'Keys', [[0, 12], [16, 32], [36, 40]], (bar, c) => c.flatMap((p, i) => [[0.02 * i, 1.6, p + 12, 74], [2.5 + 0.02 * i, 1, p + 12, 62]]));
    part('Marimba', 'Keys', [[8, 24], [28, 36]], (bar, c) => every(0.5, (at, i) => chance(bar * 5 + i) > 0.35 && [at, 0.25, c[(i * 3 + bar) % 4] + 24, 70 + 40 * chance(i + bar * 3)]));
    part('Vibraphone', 'Keys', [[24, 40]], (bar, c) => [[0, 2, c[3] + 12, 72], [1.5, 2, c[1] + 24, 66], [3, 1.5, c[2] + 24, 70]]);
    part('Pad', 'Air', [[0, 40]], (bar, c) => bar % 2 ? [] : c.map(p => [0, 7.6, p + 12, 58]));
    part('Bells', 'Air', [[0, 8], [12, 16], [24, 40]], (bar, c) => [[1, 2, c[2] + 36, 60], [3.5, 2, c[bar % 4] + 36, 54]].filter((_, i) => bar % 2 || !i));
    const line = [[0, 1.5, 0], [1.5, 0.5, 2], [2, 2, 3], [4, 1, 5], [5, 1, 3], [6, 2, 2]], scale = [62, 64, 65, 67, 69, 72, 74];
    const sing = (up, soft) => bar => line.filter(([at]) => (at >= 4) === (bar % 2 === 1)).map(([at, long, i]) => [at % 4, long * 0.94, scale[(i + (bar >> 2) % 3) % 7] + up, soft + 14 * chance(bar + at)]);
    part('Horn', 'Lead', [[12, 20], [32, 36]], sing(-5, 92));
    part('Viola', 'Lead', [[4, 8], [20, 28], [36, 40]], sing(0, 84));
    part('Voice', 'Lead', [[16, 24], [28, 36]], sing(7, 88));
    part('Clarinet', 'Lead', [[10, 14], [24, 28]], sing(12, 74));
    part('Cello', 'Lead', [[0, 4], [22, 30], [36, 40]], (bar, c) => [[0, 3.8, c[0], 80]]);
    const scene = (bar, form, behind, way = 1) => ({at: bar * 4 * beat, form, behind, shot: Loom.forms[form].shots[way - 1]}), id = name => parts.findIndex(p => p.name === name) + 1;
    return {
      score: Loom.makeScore({title: 'Study', bpm: BPM, duration: BARS * 4 * beat + 2, parts}),
      recipe: Loom.addSong('study', {
        groups: {low: {parts: ['Kick', 'Bass', 'Sub'].map(id)}, voice: {parts: ['Horn', 'Viola', 'Voice', 'Clarinet'].map(id)}, air: {parts: ['Pad', 'Bells'].map(id), window: 0.4}},
        palette: 'tropic', chapters: [0, 12, 24, 32].map(bar => ({at: bar * 4 * beat, over: 4})),
        forms: [scene(0, 'palms', undefined, 3), scene(4, 'coupe', 'street'), scene(8, 'hotel', undefined, 2), scene(12, 'city'), scene(16, 'rooms', 'stars', 3), scene(20, 'flamingo', 'palms', 2), scene(24, 'jellyfish'), scene(28, 'piano', 'stars', 2), scene(32, 'whale', 'city'), scene(36, 'tree', 'mountains', 3)],
      }),
    };
  };
})();

// ---- song.js
// From a finished song to a first picture: read its MIDI, find where the music changes, and draft a recipe to work on.
(function () {
  // The notes of a MIDI file as `makeScore` wants them, one part for each track that plays. A track may use several channels to
  // bend its notes one by one. Only a file with a single track is taken apart by channel, because it holds the whole band.
  // `data` is what `readFile` or `arrayBuffer()` gives. Tempo changes are followed, and `bpm` is the tempo that lasts longest.
  // A part also brings the controllers that move in it, such as a filter, and the words that are sung. A track that has only
  // those comes last, with no notes.
  Loom.readMidi = function (data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const said = (from, to) => new TextDecoder().decode(bytes.subarray(from, to)).replaceAll('\0', ''), text = (from, to) => said(from, to).trim();
    if (bytes.length < 14 || text(0, 4) !== 'MThd') throw new Error('This is not a MIDI file.');
    const division = view.getUint16(12), tempos = [], tracks = [], others = [];
    if (division & 0x8000) throw new Error('This MIDI file counts in film frames. Export it again with bars and beats.');
    let title = '', last = 0;
    for (let at = 8 + view.getUint32(4); at + 8 <= bytes.length;) {
      const kind = text(at, at + 4), end = Math.min(bytes.length, at + 8 + view.getUint32(at + 4));
      let i = at + 8, tick = 0, status = 0, name = '';
      at = end;
      if (kind !== 'MTrk') continue;
      const channels = new Map(), open = new Map(), moves = new Map(), words = [], long = () => { let v = 0, b; do { b = bytes[i++]; v = v * 128 + (b & 127); } while (b & 128 && i < end); return v; };
      while (i < end) {
        tick += long();
        const lead = bytes[i] & 128 ? bytes[i++] : status;
        if (lead === 0xff) {
          const type = bytes[i++], size = long();
          if (type === 0x51 && size === 3) tempos.push([tick, (bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2]) / 1e6]);
          if (type === 0x03 && !name) name = text(i, i + size);
          if (type === 0x05 && said(i, i + size)) words.push([tick, said(i, i + size)]);
          i += size;
        } else if (lead >= 0xf0) i += long();
        else {
          status = lead;
          const what = lead >> 4, channel = lead & 15, pitch = bytes[i++], force = what === 0xc || what === 0xd ? 0 : bytes[i++], key = channel * 128 + pitch;
          if (what === 0xb && pitch < 120) {   // Above 119 a controller is an order, such as all notes off.
            const key = `${channel} ${pitch}`;
            if (!moves.has(key)) moves.set(key, []);
            moves.get(key).push([tick, force]);
          }
          if (what !== 0x9 && what !== 0x8) continue;
          if (what === 0x9 && force) {
            const note = [tick, null, pitch, force];
            if (!channels.has(channel)) channels.set(channel, []);
            channels.get(channel).push(note);
            open.set(key, [...open.get(key) || [], note]);
          } else { const note = open.get(key)?.shift(); if (note) note[1] = tick; }
        }
      }
      for (const notes of open.values()) for (const note of notes) note[1] = tick;   // A note that is never let go lasts as long as its track.
      last = Math.max(last, tick);
      if (!channels.size) title ||= name;   // The first track without notes carries the name of the piece.
      if (channels.size) tracks.push({name, channels, moves, words}); else if (moves.size || words.length) others.push({name, moves, words});
    }
    if (!tracks.length) throw new Error('This MIDI file has no notes.');
    // The controllers of one channel, or of a whole track, where the first channel that moves one speaks for the others.
    const turned = (moves, only) => { const all = {}; for (const [key, points] of moves) { const [channel, number] = key.split(' '); if (only === undefined || +channel === only) all[number] ??= points; } return all; };
    const drums = channels => channels.every(c => c === 9) ? 'Drums' : '', called = (name, channel) => name || `Channel ${channel + 1}`;
    const parts = tracks.length > 1 ? tracks.map(({name, channels, moves, words}) => ({name: called(name, [...channels.keys()][0]), group: drums([...channels.keys()]), notes: [...channels.values()].flat().sort((a, b) => a[0] - b[0]), controls: turned(moves), words}))
      : [...tracks[0].channels].map(([channel, notes], i, all) => ({name: all.length > 1 ? `${tracks[0].name} Channel ${channel + 1}`.trim() : called(tracks[0].name, channel), group: drums([channel]), notes, controls: turned(tracks[0].moves, channel), words: i ? [] : tracks[0].words}));
    others.forEach(({name, moves, words}, i) => parts.push({name: name || `Track without notes ${i + 1}`, group: '', notes: [], controls: turned(moves), words}));
    // Seconds at each change of tempo. Until the first one a quarter note lasts half a second.
    const beats = [[0, 0.5, 0]], held = new Map();
    for (const [tick, beat] of tempos.sort((a, b) => a[0] - b[0])) { const [from, was, at] = beats.at(-1); beats.push([tick, beat, at + (tick - from) * was / division]); }
    beats.forEach(([from, beat, at], i) => { const [, , to] = beats[i + 1] || [0, 0, at + Math.max(0, last - from) * beat / division]; held.set(beat, (held.get(beat) || 0) + to - at); });
    const seconds = tick => { const [from, beat, at] = beats.findLast(b => b[0] <= tick); return Math.round((at + (tick - from) * beat / division) * 1e4) / 1e4; };
    const [beat] = [...held].reduce((most, one) => one[1] > most[1] ? one : most);
    return {
      title, bpm: Math.round(6e4 / beat) / 1000,
      parts: parts.map(({name, group, notes, controls, words}) => ({
        name, group, notes: notes.map(([on, off, pitch, force]) => [seconds(on), Math.round((seconds(off) - seconds(on)) * 1e4) / 1e4, pitch, force]),
        ...(Object.keys(controls).length && {controls: Object.fromEntries(Object.entries(controls).map(([number, moves]) => [number, moves.map(([tick, value]) => [seconds(tick), value])]))}),
        ...(words.length && {words: words.map(([tick, word]) => [seconds(tick), word])}),
      })),
    };
  };

  // A song may be written in several files. Its `song.js` names the others, and they run right after it, in this order:
  // SetloomVisuals.include('room.js', 'film.js'). Every page that loads `song.js` then has them too, also one opened from disk.
  Loom.include = function (...files) {
    const from = globalThis.document?.currentScript?.src;
    if (!from) throw new Error('`include` belongs in the first lines of a script that a page loads with <script src>. A module imports its files instead.');
    for (const file of files) document.write(`<script src="${new URL(file, from).href}"><\/script>`);
  };

  // Where the music changes. Every fourth bar line is compared with what sounds in the four bars on either side of it.
  // `size` says how much changes there, and the first entry is how the song opens.
  Loom.changes = function (score) {
    const sound = Loom.createSound(score), bar = 240 / score.bpm;
    const heard = (part, from) => { let sum = 0; for (let k = 0; k < 32; k++) sum += sound.measured(part, from + (k + 0.5) * bar / 8); return sum / 32; };
    const blocks = Array.from({length: Math.max(1, Math.floor(score.duration / bar / 4))}, (_, i) => score.parts.map((_, p) => heard(p, i * 4 * bar)));
    return blocks.map((now, i) => {
      const before = blocks[i - 1] || now.map(() => 0), names = keep => score.parts.filter((_, p) => keep(now[p], before[p])).map(p => p.name);
      return {bar: i * 4 + 1, at: +(i * 4 * bar).toFixed(2), enter: names((a, b) => a > 0.08 && b < 0.03), leave: names((a, b) => a < 0.03 && b > 0.08), size: +now.reduce((sum, a, p) => sum + Math.abs(a - before[p]), 0).toFixed(2)};
    });
  };

  // Another cast for every scene, by chance: figure, how it is framed, backdrop, look and colours, each unlike the one before it. The same number
  // always deals the same. Where the music drops the picture cuts, and elsewhere one figure turns into the next.
  function shuffled(score, number) {
    let state = Math.imul(number + 1, 0x9E3779B1);
    const chance = () => { state = state + 0x6D2B79F5 | 0; let x = Math.imul(state ^ state >>> 15, 1 | state); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 2 ** 32; };
    const mixed = all => all.map(x => [chance(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    // Everything is dealt once before anything comes again. Relatives share one card and take turns on it, so a whale of any kind is as rare as a tree.
    const dealer = (names, of = {}) => {
      const kin = x => of[x]?.kin || x, families = new Map(), waiting = new Map();
      for (const x of names) families.set(kin(x), [...(families.get(kin(x)) || []), x]);
      let deck = [], last;
      return not => {
        const free = k => k !== last && k !== kin(not);
        if (!deck.some(free)) deck.push(...mixed([...families.keys()]));
        [last] = deck.splice(deck.findIndex(free), 1);
        if (!waiting.get(last)?.length) waiting.set(last, mixed(families.get(last)));
        return waiting.get(last).shift();
      };
    };
    const far = Object.keys(Loom.forms).filter(f => Loom.forms[f].far), form = dealer(Object.keys(Loom.forms), Loom.forms), behind = dealer([...Object.keys(Loom.scenes), ...far], Loom.forms), look = dealer(Object.keys(Loom.looks), Loom.looks), named = dealer(Object.keys(Loom.palettes).filter(p => Loom.palettes[p].ring));
    let way = -1;
    const framing = figure => { const {shots = [{}]} = Loom.forms[figure], left = shots.map((_, i) => i).filter(i => i !== way || shots.length < 2); way = left[Math.floor(chance() * left.length)]; return shots[way]; };
    const scene = (at, over) => { const figure = form(); return {at, form: figure, behind: behind(figure), shot: framing(figure), look: look(), palette: chance() < 0.35 ? `mix-${Math.floor(chance() * 1e4)}` : named(), ...over}; };
    const all = Loom.changes(score).slice(1), chosen = [], count = Math.max(2, Math.min(12, Math.round(score.duration / 28)));
    for (const change of [...all].sort((a, b) => b.size - a.size)) if (chosen.length < count - 1 && change.at > 10 && change.at < score.duration - 10 && chosen.every(c => Math.abs(c.at - change.at) > 12)) chosen.push(change);
    chosen.sort((a, b) => a.at - b.at);
    // No scene stays longer than about forty seconds, so a long one is parted where most changes in it.
    for (let i = 0; i <= chosen.length; i++) {
      const from = i ? chosen[i - 1].at : 0, to = chosen[i]?.at ?? score.duration, [most] = to - from > 44 ? all.filter(c => c.at > from + 12 && c.at < to - 12).sort((a, b) => b.size - a.size) : [];
      if (most) { chosen.splice(i, 0, most); i--; }
    }
    // A drop is where the bar after the line is much fuller than the bar before it.
    const sound = Loom.createSound(score), bar = 240 / score.bpm, sum = from => { let all = 0; for (let k = 0; k < 16; k++) for (let p = 0; p < score.parts.length; p++) all += sound.measured(p, from + (k + 0.5) * bar / 16); return all; };
    return [scene(0), ...chosen.map(({at}) => scene(at, sum(at) > 1.25 * sum(at - bar) && {over: 0}))];
  }

  // A recipe to begin with, for `addSong`. It guesses who leads from the names of the parts and from what they play, and
  // puts a new scene where the music changes most. Taste is not in it, so go through it once you have seen the picture.
  // With a number as `shuffle` it changes figure, look and colours with every scene, by chance.
  Loom.draftRecipe = function (score, {shuffle} = {}) {
    const sound = Loom.createSound(score), parts = score.parts.map(({id, name, group, role}, i) => {
      const notes = sound.notes[i], pitches = notes.map(n => n[2]).sort((a, b) => a - b), held = notes.reduce((sum, n) => sum + Math.min(2, n[1]), 0);   // A note longer than two seconds is a pad and sings no more for it.
      const alone = notes.filter((n, k) => !k || n[0] >= notes[k - 1][0] + notes[k - 1][1] * 0.7).length;
      return {id, words: `${name} ${group} ${role}`, count: notes.length, kinds: new Set(pitches).size, middle: pitches[pitches.length >> 1] ?? 60, held, line: alone / Math.max(1, notes.length)};
    }).filter(p => p.count);
    const named = words => parts.filter(p => words.test(p.words)), first = (...lists) => lists.find(list => list.length) || [], ids = (list, most) => list.slice(0, most).map(p => p.id);
    const beat = parts.filter(p => /\bkick|bass ?drum|\bbd\b|\b808\b/i.test(p.words) || p.kinds <= 2 && p.middle <= 36).sort((a, b) => b.count - a.count);
    const tune = parts.filter(p => !/sweep|riser|noise|wind|revers|backward|\bfx\b|impact/i.test(p.words) && p.kinds > 3 && p.middle >= 52 && p.line > 0.8).map(p => ({...p, sung: p.held * Math.sqrt(p.held / p.count)})).sort((a, b) => b.sung - a.sung);   // Long notes sing, quick ones only run.
    const air = named(/\bpads?\b|\bair\b|choir|strings|atmos|ambien|drone|wash/i);
    // As many scenes as the song has minutes, none shorter than twenty seconds.
    const cuts = [], count = Math.max(1, Math.min(5, Math.round(score.duration / 60)));
    for (const {at} of Loom.changes(score).slice(1).sort((a, b) => b.size - a.size)) if (cuts.length < count && at > 20 && at < score.duration - 20 && cuts.every(c => Math.abs(c - at) > 20)) cuts.push(at);
    const middle = [['piano', 'stars'], ['whale', 'sea'], ['jellyfish', 'stars'], ['city', 'mountains']];
    // The tree grows with the whole song, so it opens the piece and comes back at the end as another tree.
    const scenes = cuts.sort((a, b) => a - b).map((at, i) => { const home = i && i === cuts.length - 1, [form, behind] = home ? ['tree', 'sea'] : middle[i % middle.length]; return {at, form, behind, shot: Loom.forms[form].shots?.[home ? 0 : (i + 1) % 3]}; });
    return {
      look: 'silk', palette: 'tropic',
      groups: {
        low: {parts: ids(first(beat, named(/bass|sub/i), [...parts].filter(p => p.kinds > 1).sort((a, b) => a.middle - b.middle).slice(0, 1)), 3)},
        voice: {parts: ids(first(named(/lead|voice|vocal|\bvox\b|sing|melod|solo/i).filter(p => p.kinds > 1), tune), 3)},
        ...(air.length && {air: {parts: ids(air, 4), window: 0.4}}),
      },
      forms: shuffle === undefined ? [{at: 0, form: 'tree', behind: 'mountains', shot: Loom.forms.tree.shots[2]}, ...scenes] : shuffled(score, shuffle),
      chapters: [{at: 0}, ...cuts.map(at => ({at, over: 8}))],
    };
  };
})();

return Loom;
})();
