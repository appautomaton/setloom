/* SPDX-License-Identifier: AGPL-3.0-only */
// The song as numbers, and the few WebGL2 tools the picture is made with. Everything is a pure function of song time,
// so any second can be drawn on its own, in any order, at any size.
globalThis.Core = (() => {
  const S = SONG, RATE = S.rate, F = S.frames, BAR = 240 / S.bpm, BEAT = 60 / S.bpm;
  const raw = Uint8Array.from(atob(S.energy), c => c.charCodeAt(0)), id = name => { const i = S.parts.indexOf(name); if (i < 0) throw new Error(`No part called ${name}.`); return i; };
  // Every part is measured against its own loudest moments, so a quiet hat moves the picture as fully as a kick.
  const rows = S.parts.map((_, i) => { const r = raw.subarray(i * F, (i + 1) * F), top = Math.max(12, Float32Array.from(r).sort()[Math.floor(F * .998)]); return Float32Array.from(r, v => Math.min(1, v / top)); });
  const at = bar => bar * BAR, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
  const ramp = (x, a, b) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
  const level = (part, t) => { const r = rows[id(part)], x = t * RATE, i = Math.floor(x), f = x - i; return i < 0 || i >= F - 1 ? 0 : r[i] * (1 - f) + r[i + 1] * f; };
  // The same, averaged over a window of seconds, for whatever should breathe and not twitch.
  const calm = (part, t, w = .5) => { let s = 0, k = 0; for (let i = 0; i < 9; i++) { const u = (i + .5) / 9, g = Math.sin(Math.PI * u); s += g * level(part, t - w * .5 + w * u); k += g; } return s / k; };
  const own = S.parts.map(() => []); S.notes.forEach(n => own[n[4]].push(n)); own.forEach(l => l.sort((a, b) => a[0] - b[0]));
  const index = (l, t) => { let a = 0, b = l.length; while (a < b) { const m = a + b >> 1; l[m][0] <= t ? a = m + 1 : b = m; } return a - 1; };
  // The last n notes of a part that have already begun, newest first.
  const recent = (part, t, n = 1) => { const l = own[id(part)], i = index(l, t), out = []; for (let k = i; k >= 0 && out.length < n; k--) out.push(l[k]); return out; };
  const since = (part, t) => { const [n] = recent(part, t); return n ? t - n[0] : 1e3; };
  const next = (part, t) => own[id(part)][index(own[id(part)], t) + 1];
  const B = null, state = null;

  const V = {add: (a, b) => a.map((x, i) => x + b[i]), sub: (a, b) => a.map((x, i) => x - b[i]), mul: (a, k) => a.map(x => x * k), dot: (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), len: a => Math.hypot(...a),
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, mix: (a, b, k) => a.map((x, i) => x + (b[i] - x) * k)};
  // World to camera, column by column. The camera looks along its own -z.
  const look = (eye, to, roll = 0) => { const f = V.norm(V.sub(to, eye)); let r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f); if (roll) { const c = Math.cos(roll), s = Math.sin(roll), q = V.add(V.mul(r, c), V.mul(u, s)); u = V.sub(V.mul(u, c), V.mul(r, s)); r = q; }
    return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -V.dot(r, eye), -V.dot(u, eye), V.dot(f, eye), 1]); };

  function engine(canvas) {
    const gl = canvas.getContext('webgl2', {antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true});
    if (!gl) throw new Error('This browser has no WebGL2.');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This device can not draw into half-float textures.');
    gl.getExtension('OES_texture_float_linear');
    const empty = gl.createVertexArray();
    const FULL = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
    const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
`;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); throw new Error(log + '\n' + src.split('\n').map((l, i) => `${i + 1}: ${l}`).filter((_, i) => log.includes(`0:${i + 1}:`)).join('\n')); } return s; };
    function program(fs, vs) {
      const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs ? HEAD + vs : FULL)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const at = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(p, i); at[u.name.replace(/\[0\]$/, '')] = {loc: gl.getUniformLocation(p, u.name), type: u.type, many: u.size > 1}; }
      const put = {[gl.FLOAT]: (l, v, m) => m ? gl.uniform1fv(l, v) : gl.uniform1f(l, v), [gl.INT]: (l, v) => gl.uniform1i(l, v), [gl.INT_VEC2]: (l, v) => gl.uniform2iv(l, v), [gl.FLOAT_VEC2]: (l, v) => gl.uniform2fv(l, v), [gl.FLOAT_VEC3]: (l, v) => gl.uniform3fv(l, v), [gl.FLOAT_VEC4]: (l, v) => gl.uniform4fv(l, v), [gl.FLOAT_MAT4]: (l, v) => gl.uniformMatrix4fv(l, false, v)};
      return {set(values) { gl.useProgram(p); let unit = 0; for (const k in at) { const u = at[k], v = values[k]; if (u.type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v?.tex ?? v ?? null); gl.uniform1i(u.loc, unit++); } else if (v !== undefined) put[u.type](u.loc, v, u.many); } }};
    }
    const texture = (w, h, internal, format, type, data, filter = gl.LINEAR) => { const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return tex; };
    // n colour planes in half floats, which every device with the extension can also blend.
    function target(w, h, n = 1) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const fbo = gl.createFramebuffer(), all = Array.from({length: n}, () => texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null)); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      all.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); gl.drawBuffers(all.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A half-float target is incomplete.');
      return {w, h, tex: all[0], all, fbo, free() { all.forEach(x => gl.deleteTexture(x)); gl.deleteFramebuffer(fbo); }}; }
    const bind = out => { gl.bindFramebuffer(gl.FRAMEBUFFER, out?.fbo ?? null); gl.viewport(0, 0, out?.w ?? canvas.width, out?.h ?? canvas.height); gl.bindVertexArray(empty); };
    const pass = (prog, values, out) => { bind(out); gl.disable(gl.BLEND); prog.set({uRes: [out?.w ?? canvas.width, out?.h ?? canvas.height], ...values}); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    // Points add up like light on film, so nothing needs sorting. In portions, because one very long draw overflows a tiled GPU and takes twice the time.
    const points = (prog, values, out, n, clear = true) => { bind(out); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); prog.set({uRes: [out?.w ?? canvas.width, out?.h ?? canvas.height], ...values}); for (let i = 0; i < n; i += 4e5) gl.drawArrays(gl.POINTS, i, Math.min(4e5, n - i)); gl.disable(gl.BLEND); };
    return {gl, canvas, program, texture, target, pass, points};
  }
  return {S, B, BAR, BEAT, at, clamp, mix, ramp, level, calm, recent, since, next, own, id, state, V, look, engine};
})();
