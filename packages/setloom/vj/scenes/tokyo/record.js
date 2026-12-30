/* SPDX-License-Identifier: AGPL-3.0-only */
// Draws a creation frame by frame and hands every frame to record.mjs, which serves this page and writes the video. scene.html loads it when the address has &moments=.
// A frame is the mean of several moments between the opening and the closing of a shutter, taken in linear light. So a train is blurred as far as it moves in half a frame, and rain falls in streaks.
globalThis.RECORD = async (live, {W, H, fps, moments, from, to, shutter = .5}) => {
  const {renderer} = live.city, gl = renderer.getContext(), first = Math.round(from * fps), count = Math.round((to - from) * fps), state = globalThis.RECORDING = {done: 0, count, failed: null, began: performance.now()};
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, `#version 300 es\nprecision highp float;precision highp sampler2D;${text}`); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const program = text => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}')); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, text)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const add = program('uniform sampler2D uTex;uniform float uPart;out vec4 o;void main(){o=vec4(pow(texelFetch(uTex,ivec2(gl_FragCoord.xy),0).rgb,vec3(2.2))*uPart,1.);}');
  // Two throws of the dice for every pixel of every frame hide the steps of eight bits, above all in the dark sky.
  const print = program('uniform sampler2D uTex;uniform float uFrame;out vec4 o;float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}void main(){vec3 p=vec3(gl_FragCoord.xy,uFrame);o=vec4(pow(texelFetch(uTex,ivec2(gl_FragCoord.xy),0).rgb,vec3(1./2.2))+(hash(p)+hash(p+17.)-1.)/255.,1.);}');
  const texture = (inner, format, type) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, W, H, 0, format, type, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
  const target = t => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('a target is not complete'); return f; };
  const seen = texture(gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE), sum = texture(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), last = texture(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), toSum = target(sum), toLast = target(last), vao = gl.createVertexArray();
  const draw = (p, to, from_, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, W, H); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from_); gl.bindSampler(0, null); gl.uniform1i(gl.getUniformLocation(p, 'uTex'), 0); set(p); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const calm = () => { for (const k of [gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.STENCIL_TEST, gl.BLEND]) gl.disable(k); gl.colorMask(true, true, true, true); };
  const frame = n => {
    const t = (first + n) / fps + 1e-4;
    for (let i = 0; i < moments; i++) {
      live.draw(t + i / moments * shutter / fps); calm();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, seen); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
      if (i) { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); }
      draw(add, toSum, seen, p => gl.uniform1f(gl.getUniformLocation(p, 'uPart'), 1 / moments)); gl.disable(gl.BLEND);
      if (i === moments - 1) draw(print, toLast, sum, p => gl.uniform1f(gl.getUniformLocation(p, 'uFrame'), n % 997));
      if (i < moments - 1) { gl.bindVertexArray(null); renderer.resetState(); }
    }
    const data = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, toLast); gl.pixelStorei(gl.PACK_ALIGNMENT, 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); renderer.resetState(); return data;
  };
  try {
    if (gl.canvas.width !== W || gl.canvas.height !== H) throw new Error(`the canvas has ${gl.canvas.width} × ${gl.canvas.height} pixels`);
    const flying = new Set();
    for (let n = 0; n < count; n++) {
      // As a Blob a frame takes 13 ms to arrive. The bare array takes 200 ms.
      const sent = fetch(`/frame?n=${n}`, {method: 'POST', body: new Blob([frame(n)])}).then(async r => { if (!r.ok) throw new Error(await r.text()); state.done++; }).finally(() => flying.delete(sent)); sent.catch(e => { state.failed = e.message; }); flying.add(sent);
      if (flying.size > 3) await Promise.race(flying); if (state.failed) throw new Error(state.failed);
    }
    await Promise.all(flying); await fetch('/end', {method: 'POST'}); state.took = Math.round((performance.now() - state.began) / 1000);
  } catch (e) { state.failed = e.message; throw e; }
};
