/* SPDX-License-Identifier: AGPL-3.0-only */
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
})(globalThis);
