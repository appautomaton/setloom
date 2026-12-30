/* SPDX-License-Identifier: AGPL-3.0-only */
// What every world shares: the song read by role, its harmony, its cuts, a little GLSL, and the lens and print at the end.
globalThis.Kit = (() => {
  const {S, BAR, BEAT, clamp, mix, level, calm, own, id, recent} = Core, BARS = Math.ceil(S.duration / BAR);
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, hsl = ([h, s, l]) => [0, 8, 4].map(n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return lin(l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
  const hash = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }, ease = u => { u = clamp(u); return u * u * (3 - 2 * u); };
  const read = song => {
    const by = {}; song.cast.forEach(([part, role, flavour]) => { by[role] = {part, role, colour: hsl(song.flavours[flavour]), notes: own[id(part)]}; });
    for (const r of Object.values(by)) { r.spans = []; for (const n of r.notes) { const l = r.spans.at(-1), end = n[0] + Math.max(n[1], .3); if (l && n[0] - l[1] < BAR * 2) l[1] = Math.max(l[1], end); else r.spans.push([n[0], end]); } }
    const on = (role, t) => !!by[role]?.spans.some(([s, e]) => t >= s - .05 && t < e + .1);
    // Harmony, bar by bar: the pitch classes that sound longest in the parts that hold notes, and the pitches they are played at.
    const chords = []; for (let b = 0; b < BARS; b++) {
      const w = {}, a = b * BAR, z = a + BAR; for (const [role, k] of [['hold', 1], ['chord', 1], ['line', .7], ['answer', .4], ['low', .5]]) for (const n of by[role]?.notes ?? []) { if (n[0] > z) break; const d = Math.min(z, n[0] + n[1]) - Math.max(a, n[0]); if (d > 0) w[n[2]] = (w[n[2]] || 0) + d * k; }
      const pc = {}; for (const p in w) { const c = pc[p % 12] ??= {w: 0, p: +p, top: 0}; c.w += w[p]; if (w[p] > c.top) { c.top = w[p]; c.p = +p; } } const most = Math.max(0, ...Object.values(pc).map(c => c.w)), set = Object.entries(pc).filter(([, c]) => c.w > most * .22).sort((x, y) => y[1].w - x[1].w).slice(0, 4).map(([k, c]) => ({pc: +k, p: c.p})).sort((x, y) => x.pc - y.pc);
      const key = set.map(x => x.pc).join(), l = chords.at(-1); if (set.length > 1 && l?.key !== key) chords.push({t: a, key, set}); }
    if (!chords.length || chords[0].t > 0) chords.unshift({...(chords[0] ?? {key: '0,4,7', set: [{pc: 0, p: 48}, {pc: 4, p: 52}, {pc: 7, p: 55}]}), t: 0});
    const chord = t => { let i = 0; while (i + 1 < chords.length && chords[i + 1].t <= t + 1e-3) i++; return {i, now: chords[i], was: chords[Math.max(0, i - 1)], next: chords[i + 1], age: t - chords[i].t, left: (chords[i + 1]?.t ?? 1e9) - t}; };
    // Cuts: where parts come and go, on phrases of four bars.
    const change = []; for (let b = 4; b < BARS - 1; b += 4) { let c = 0; for (const r in by) if (on(r, (b + .5) * BAR) !== on(r, (b - .5) * BAR)) c += r === 'beat' ? 3 : 1; change.push([b, c]); }
    const cuts = [0]; change.forEach(([b, c]) => { const gone = b - cuts.at(-1); if (c >= 3 && gone >= 4 || c >= 1 && gone >= 8 || gone >= 16) cuts.push(b); });
    const shot = t => { let sec = 0; while (sec < cuts.length - 1 && cuts[sec + 1] * BAR <= t + 1e-3) sec++; const start = cuts[sec] * BAR, part = Math.floor((t - start) / (BAR * 4) + 1e-3), t0 = start + part * BAR * 4; return {sec, part, t0, u: clamp((t - t0) / (BAR * 4)), seed: hash(sec * 7 + part * 3 + 1), seed2: hash(sec * 5 + part * 11 + 2), first: part === 0, drop: part === 0 && on('beat', start + BAR * .5) && !on('beat', start - BAR * .6)}; };
    const hit = (role, t, k = 6) => { const r = by[role]; if (!r) return 0; const [n] = recent(r.part, t); return n ? Math.exp(-(t - n[0]) * k) * Math.min(1, (t - n[0]) * 90 + .2) * (.6 + .4 * n[3] / 127) : 0; };
    const lv = (role, t) => by[role] ? level(by[role].part, t) : 0, slow = (role, t, w) => by[role] ? calm(by[role].part, t, w) : 0, last = (role, t, n) => by[role] ? recent(by[role].part, t, n) : [];
    const full = t => { let c = 0, n = 0; for (const r in by) { n++; c += on(r, t); } return c / n; };
    const dim = t => ease(t / .8) * (1 - ease((t - S.duration + 2.4) / 2.2));
    return {song, by, on, chords, chord, cuts, shot, hit, lv, slow, last, full, dim, colours: Object.fromEntries(Object.entries(song.flavours).map(([k, v]) => [k, hsl(v)])), list: Object.values(song.flavours).map(hsl)};
  };
  const GLSL = `
const float PI=3.14159265;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`;
  // Triangles or points made from their number alone. blend: 0 none, 1 light adds up, 2 alpha over.
  const draw = (E, prog, values, out, mode, n, {many = 1, blend = 0, clear = true, depth = false} = {}) => { const {gl} = E; gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo); gl.viewport(0, 0, out.w, out.h); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | (out.depth ? gl.DEPTH_BUFFER_BIT : 0)); }
    if (blend) { gl.enable(gl.BLEND); blend === 1 ? gl.blendFunc(gl.ONE, gl.ONE) : gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND); if (depth) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); } else gl.disable(gl.DEPTH_TEST);
    prog.set({uRes: [out.w, out.h], ...values}); gl.drawArraysInstanced(mode, 0, n, many); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); };
  const deep = (E, w, h) => { const {gl} = E, T = E.target(w, h), z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, T.w, T.h); gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z); const free = T.free; T.depth = z; T.free = () => { gl.deleteRenderbuffer(z); free(); }; return T; };
  // Keeps a set of targets at the size of the picture.
  const sized = make => { let key = '', all = null; return (w, h) => { if (key !== w + 'x' + h) { all && Object.values(all).flat().forEach(t => t.free()); all = make(w, h); key = w + 'x' + h; } return all; }; };
  // The lens and the print: depth of field from the circle of confusion in alpha, a bloom of six sizes, and a film curve that keeps hues.
  const print = E => {
    const DOF = E.program(GLSL + `uniform sampler2D uTex;uniform vec2 uRes;uniform float uCoc;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes;vec4 c=texture(uTex,u);float R=uCoc*uRes.y,own=min(abs(c.a),1.)*R;vec3 s=c.rgb;float w=1.;float turn=hash(gl_FragCoord.xy)*6.2832;
for(int i=0;i<52;i++){float d=sqrt((float(i)+.5)/52.)*R,a=float(i)*2.39996+turn;vec4 q=textureLod(uTex,u+d*vec2(cos(a),sin(a))/uRes,0.);float k=min(abs(q.a),1.)*R;if(q.a>c.a)k=min(k,own*1.6);float g=smoothstep(d-1.5,d+1.,k)*(1.+.12*min(luma(q.rgb),6.));s+=q.rgb*g;w+=g;}o=vec4(s/w,c.a);}`);
    const DOWN = E.program(`uniform sampler2D uTex;uniform vec2 uRes;uniform float uFirst;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes,e=.5/uRes;vec3 s=vec3(0.);float w=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec3 c=texture(uTex,u+vec2(x,y)*e*1.3).rgb;float k=uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.;s+=c*k;w+=k;}o=vec4(s/w,1.);}`);
    const UP = E.program(`uniform sampler2D uTex,uBase;uniform vec2 uRes;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes,e=1./uRes;vec3 s=vec3(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)s+=texture(uTex,u+vec2(x,y)*e).rgb*float((2-abs(x))*(2-abs(y)));o=vec4(texture(uBase,u).rgb+s/16.*.82,1.);}`);
    const LAST = E.program(GLSL + `uniform sampler2D uTex,uGlow;uniform vec2 uRes;uniform float uBloom,uGain,uVig,uGrain,uT,uDim,uPale,uSharp;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes,e=1./uRes,q=(gl_FragCoord.xy*2.-uRes)/min(uRes.x,uRes.y);vec3 c=texture(uTex,u).rgb;if(uSharp>0.){vec3 b=(texture(uTex,u+vec2(e.x,0.)).rgb+texture(uTex,u-vec2(e.x,0.)).rgb+texture(uTex,u+vec2(0.,e.y)).rgb+texture(uTex,u-vec2(0.,e.y)).rgb)*.25;c=max(c+(c-b)*uSharp,0.);}
c=mix(c,texture(uGlow,u).rgb*.26,uBloom);c*=uGain*(1.-uVig*smoothstep(.4,2.6,dot(q,q)));
float L=luma(c);c=mix(c,vec3(L),.55*smoothstep(1.2,7.,L));                         // Very bright light burns out to white, as on film.
c=uPale>.5?c*(1.+c*.16)/(1.+c*.24+.02):1.-exp(-c*1.35);c=mix(c,c*c*(3.-2.*c),.22);
c=pow(max(c*uDim+(1.-uDim)*uPale*0.,0.),vec3(1./2.2));float g=hash(gl_FragCoord.xy+fract(uT*7.13)*713.)+hash(gl_FragCoord.xy*1.7+fract(uT*3.7)*311.)-1.;c+=g*uGrain*(1.-.55*luma(c));o=vec4(c,1.);}`);
    const T = sized((w, h) => { const mips = []; for (let i = 0, a = w / 2, b = h / 2; i < 6; i++, a /= 2, b /= 2) mips.push(E.target(a, b)); return {sharp: E.target(w, h), mips, ups: mips.slice(0, 5).map(m => E.target(m.w, m.h))}; });
    return (src, {t, coc = 0, bloom = .25, gain = 1, vig = .25, grain = .035, dim = 1, pale = 0, sharp = 0}, w, h) => {
      const B = T(w, h); let on = src; if (coc) { E.pass(DOF, {uTex: src, uCoc: coc}, B.sharp); on = B.sharp; }
      B.mips.forEach((m, i) => E.pass(DOWN, {uTex: i ? B.mips[i - 1] : on, uFirst: i ? 0 : 1}, m)); let up = B.mips[5]; for (let i = 4; i >= 0; i--) { E.pass(UP, {uTex: up, uBase: B.mips[i]}, B.ups[i]); up = B.ups[i]; }
      E.pass(LAST, {uTex: on, uGlow: up, uBloom: bloom, uGain: gain, uVig: vig, uGrain: grain, uT: t, uDim: dim, uPale: pale, uSharp: sharp}, null);
    };
  };
  // A first programme for a new song from three worlds: one for the calm, one for the full moments and one for everything between. A cut falls
  // where the music turns, and no world stays for more than sixteen bars while another one could take over.
  const draft = (K, [calm_, full_, middle]) => { const out = []; K.cuts.forEach((b, i) => { const end = K.cuts[i + 1] ?? BARS, kind = at => { const f = K.full((at + 1) * BAR); return f < .5 ? calm_ : f > .75 || K.shot(at * BAR + .01).drop ? full_ : middle; }; for (let at = b; at < end; at += 8) { let w = kind(at); const l = out.at(-1), l2 = out.at(-2); if (l?.[1] === w && at - l[0] >= 8 && w !== calm_) w = w === full_ ? middle : full_; if (out.at(-1)?.[1] !== w) out.push([at, w]); } }); return out; };
  const hex = s => s.split(' ').map(h => [0, 2, 4].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255)));
  return {read, draft, hex, GLSL, draw, deep, sized, print, hash, ease, hsl, worlds: {}};
})();
