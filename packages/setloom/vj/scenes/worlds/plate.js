/* SPDX-License-Identifier: AGPL-3.0-only */
// PLATE. A clamped metal plate sounds a chord, and a hundred and sixty thousand grains of sand hop over it until they lie where it is still (Chladni, 1787).
// The sand of every chord starts where the chord before left it. Its way is worked out once, as the places between ten hops, and kept in a texture, so any
// second can be drawn by itself: a grain is somewhere on the arc between two of those places.
Kit.worlds.plate = {title: 'Plate', make(E, K, options = {}) {
  const {gl} = E, {BAR, V, look, clamp} = Core, {ease, hash} = Kit;
  const SIDE = 512, ROWS = 320, GRAINS = SIDE * ROWS, HOPS = 10, MAP = 1.06, SIZE = .0030, HITS = 10, SHADE = 2048, TALL = .5, CLAMP = .058;

  // ---- What the plate does at a tone.
  const J = (m, x) => { let s = 0; for (let i = 0; i <= 64; i++) { const a = Math.PI * i / 64; s += (i % 64 ? 1 : .5) * Math.cos(m * a - x * Math.sin(a)); } return s / 64; };
  const slope = (m, x) => m ? (J(m - 1, x) - J(m + 1, x)) / 2 : -J(1, x);
  // The rim of the plate is free, so of all waves only those fit that arrive there level. This is the one nearest to a wanted fineness.
  const fits = (m, want) => { let best = want, gap = 1e9; for (let k = Math.max(1.2, want - 3.2), d = slope(m, k); k < want + 3.2; k += .1) { const e = slope(m, k + .1); if (d * e <= 0) { let a = k, b = k + .1; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; slope(m, a) * slope(m, c) <= 0 ? b = c : a = c; } if (Math.abs(a - want) < gap) { gap = Math.abs(a - want); best = a; } } d = e; } return best; };
  // The bass says how fine the figure is, the chord says in how many parts the plate swings.
  const figure = (chord, bass, square, again = 0) => {
    const pcs = chord.set.map(x => x.pc), root = pcs.includes(bass % 12) ? bass % 12 : pcs[0], want = 10.5 + clamp((bass - 27) / 11) * 11.5, rest = pcs.filter(p => p !== root), above = rest.map(p => (p - root + 12) % 12);
    if (square) {
      const r = want * 2 / Math.PI * .92, pairs = []; for (let m = 0; m < 14; m++) for (let n = m + 1; n < 15; n++) pairs.push([m, n, Math.abs(Math.hypot(m, n) - r)]); pairs.sort((a, b) => a[2] - b[2]);
      const a = pairs[((above[0] ?? 0) + again) % 3], b = pairs[3 + ((above[1] ?? 1) + again * 2) % 5], sign = root % 2 ? 1 : -1; return {square: 1, waves: [[a[0], a[1], sign, 1], [b[0], b[1], sign, .55 + .1 * ((above[2] ?? 0) % 4)]]};
    }
    const m = 2 + (root * 7 + (above[0] ?? 0) + again * 2) % 5, n = m * 2 <= want * .8 ? m * 2 : 0, turn = hash(root + bass * .31 + again * .7) * 6.2832;
    return {square: 0, waves: [[m, 1, turn], [n, .62 + .1 * ((above[1] ?? 0) % 4), turn * 2 + ((above[2] ?? 0) % 2) * Math.PI], [0, .30 * ((above[0] ?? 0) % 3), 0]].map(([m, w, a]) => { const k = fits(m, want); let top = 0; for (let j = 0; j < 100; j++) top = Math.max(top, Math.abs(J(m, k * j / 100))); return {m, w: w / top, a, k}; })};
  };

  // How far a place swings. The same sum is worked out for the whole plate in FIELD.
  const swings = (f, x, z) => { if (f.square) { const a = (x / .9 + 1) * Math.PI / 2, b = (z / .9 + 1) * Math.PI / 2; return f.waves.reduce((s, [m, n, g, w]) => s + w * (Math.cos(m * a) * Math.cos(n * b) + g * Math.cos(n * a) * Math.cos(m * b)), 0); } const r = Math.hypot(x, z), a = Math.atan2(z, x); return f.waves.reduce((s, {m, w, k, a: b}) => s + w * J(m, k * r) * Math.cos(m * a + b), 0); };
  // The still line nearest to a point, along a direction. The lens is focused on it.
  const nearest = (f, [x, z], [dx, dz], far = .3) => { let best = null, was = swings(f, x - dx * far, z - dz * far); for (let i = -far + .01; i <= far; i += .01) { const now = swings(f, x + dx * i, z + dz * i); if (now * was <= 0 && Math.abs(i) < Math.abs(best ?? 9) && Math.hypot(x + dx * i, z + dz * i) > .09) best = i; was = now; } return [x + dx * (best ?? 0), z + dz * (best ?? 0)]; };

  const COMMON = `
const float MAP=${MAP},CLAMP=${CLAMP};
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 rnd(uint i,uint k){return vec3(pcg(uvec3(i,k,i*7u+k)))/4294967295.;}
vec2 onto(vec2 p){return p/(2.*MAP)+.5;}
`;
  const SHAPE = `
uniform float uSquare;
const float HALF=.90,ROUND=.05;
float rim(vec2 p){if(uSquare>.5){vec2 a=abs(p)-HALF+ROUND;return length(max(a,0.))+min(max(a.x,a.y),0.)-ROUND;}return length(p)-1.;}
vec2 keep(vec2 p){float d=rim(p)+.016;if(d>0.){vec2 e=vec2(.002,0.);p-=(d+min(d,.05))*normalize(vec2(rim(p+e)-rim(p-e),rim(p+e.yx)-rim(p-e.yx))+1e-6);}float r=length(p),m=CLAMP+.012;return r<m?p*m/max(r,1e-4):p;}
`;

  // ---- The way of the sand, worked out once for a chord. A pixel is a grain, and its colour is its place.
  const FIELD = E.program(COMMON + `uniform sampler2D uWaves;uniform vec4 uM[3];uniform float uSquare,uGain;uniform vec2 uRes;out vec4 o;
float f(vec2 p){float s=0.;if(uSquare>.5){vec2 q=(p/.90+1.)*1.5707963;for(int i=0;i<2;i++){vec4 m=uM[i];s+=m.w*(cos(m.x*q.x)*cos(m.y*q.y)+m.z*cos(m.y*q.x)*cos(m.x*q.y));}return s*uGain;}
float r=length(p),a=atan(p.y,p.x);vec4 w=texture(uWaves,vec2((r/1.1*255.+.5)/256.,.5));for(int i=0;i<3;i++)s+=w[i]*cos(uM[i].x*a+uM[i].y);return s*uGain;}
void main(){vec2 p=(gl_FragCoord.xy/uRes-.5)*2.*MAP,e=vec2(.004,0.);o=vec4(f(p),(f(p+e)-f(p-e))/.008,(f(p+e.yx)-f(p-e.yx))/.008,1.);}`);
  const STEP = COMMON + SHAPE + `uniform highp sampler2D uP;uniform sampler2D uField;uniform float uSeed,uK;uniform vec2 uRes;out vec4 o;
uint id(){ivec2 c=ivec2(gl_FragCoord.xy);return uint(c.x+c.y*${SIDE});}
vec2 newton(vec2 p){vec4 f=texture(uField,onto(p));vec2 g=f.yz;return keep(p-clamp(f.x*g/(dot(g,g)+1.2),-.07,.07));}`;
  const START = E.program(STEP + `void main(){vec3 r=rnd(id(),91u);vec2 p=uSquare>.5?(r.xy*2.-1.)*.88:sqrt(r.x)*.98*vec2(cos(r.y*6.2832),sin(r.y*6.2832));o=vec4(keep(p),0.,1.);}`);
  // A grain hops as far as the plate throws it, in any direction at first and more and more downhill. Where the plate is still, nothing throws it any more.
  const HOP = E.program(STEP + `void main(){vec2 p=texelFetch(uP,ivec2(gl_FragCoord.xy),0).rg;vec3 r=rnd(id(),uint(uSeed*977.+uK*31.));vec4 f=texture(uField,onto(p));float s=uK/float(${HOPS});
vec2 g=f.yz,down=-sign(f.x)*g/(length(g)+.5);float a=r.x*6.2832,far=abs(f.x)/(length(g)+.8);vec2 any=vec2(cos(a),sin(a));
float loud=min(abs(f.x)*.9,1.)+.10*(1.-s);p+=any*loud*(1.-s)*(1.-s)*(.05+.26*r.y*r.y*r.y)+down*min(far,.16)*(.15+.6*s)*(.4+r.z);o=vec4(keep(p),0.,1.);}`);
  const LINE = E.program(STEP + `void main(){vec2 p=texelFetch(uP,ivec2(gl_FragCoord.xy),0).rg;for(int i=0;i<9;i++)p=newton(p);o=vec4(p,0.,1.);}`);
  // On its line the sand makes a ridge that is as wide as the sand there needs to lie at the angle of rest. A few grains never get there.
  const REST = E.program(STEP + `uniform highp sampler2D uWas;uniform sampler2D uLoad;void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec2 q=texelFetch(uP,c,0).rg,was=texelFetch(uWas,c,0).rg;vec3 r=rnd(id(),uint(uSeed*977.)+7u),e=rnd(id(),5u);
vec2 g=normalize(texture(uField,onto(q)).yz+1e-4);float load=texture(uLoad,onto(q)).r,wide=sqrt(max(load,0.))*uK;wide=clamp(wide,.006,.09);
float mid=max(min(r.x,r.y),min(max(r.x,r.y),r.z)),turn=e.x*6.2832;vec2 p=q+vec2(cos(turn),sin(turn))*mid*wide*.62;if(e.y>.965)p=q+g*(r.x-.5)*wide*2.2+(r.yz-.5)*.03;if(e.z>.988)p=mix(q,was,.75)+(r.xy-.5)*.10;o=vec4(keep(p),0.,1.);}`);
  const SLIDE = E.program(STEP + `uniform sampler2D uHeap;void main(){vec2 p=texelFetch(uP,ivec2(gl_FragCoord.xy),0).rg,u=onto(p),e=vec2(1./${SIDE}.,0.);vec3 r=rnd(id(),uint(uK)+60u);
vec2 g=vec2(texture(uHeap,u+e).r-texture(uHeap,u-e).r,texture(uHeap,u+e.yx).r-texture(uHeap,u-e.yx).r)/(4.*MAP/${SIDE}.);float l=length(g);p-=g/max(l,1e-4)*clamp(l-.60,0.,1.)*.014*r.x;o=vec4(keep(p),0.,1.);}`);
  const SPLAT = E.program(`out vec4 o;void main(){o=vec4(1.);}`, COMMON + `uniform highp sampler2D uP;void main(){vec2 p=texelFetch(uP,ivec2(gl_VertexID%${SIDE},gl_VertexID/${SIDE}),0).rg;gl_Position=vec4(p/MAP,0.,1.);gl_PointSize=1.;}`);
  const BLUR = E.program(`uniform sampler2D uTex;uniform vec2 uRes,uWay;uniform float uWide,uGain;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes;float s=0.,w=0.;for(int i=-12;i<13;i++){float g=exp(-.5*float(i*i)/(uWide*uWide));s+=g*texture(uTex,u+float(i)*uWay/uRes).r;w+=g;}o=vec4(s/w*uGain,0.,0.,1.);}`);

  const plane = (w, h, internal = gl.RG16F, format = gl.RG, filter = gl.NEAREST) => { const tex = E.texture(w, h, internal, format, gl.HALF_FLOAT, null, filter), fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return {tex, fbo, w, h}; };
  const single = () => plane(SIDE, SIDE, gl.R16F, gl.RED, gl.LINEAR), bare = gl.createVertexArray();
  const step = [0, 1, 2].map(() => plane(SIDE, ROWS)), soft = [single(), single(), single()], way = plane(SIDE, ROWS * (HOPS + 1)), piles = [single(), single()], fields = [0, 1].map(() => plane(SIDE, SIDE, gl.RGBA16F, gl.RGBA, gl.LINEAR)), waves = E.texture(256, 1, gl.RGBA16F, gl.RGBA, gl.FLOAT, new Float32Array(1024));
  const texel = 2 * MAP / SIDE, HEAP = .92 * SIZE ** 3 / texel ** 2;     // How much one grain raises the sand on one texel.
  const bake = (fig, out) => {
    const m = new Float32Array(12); let gain = 1;
    if (fig.square) fig.waves.forEach((w, i) => m.set(w, i * 4)); else { const d = new Float32Array(1024); fig.waves.forEach(({m: n, w, a, k}, i) => { m.set([n, a], i * 4); for (let j = 0; j < 256; j++) d[j * 4 + i] = w * J(n, k * j / 255 * 1.1); }); gl.bindTexture(gl.TEXTURE_2D, waves); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 1, 0, gl.RGBA, gl.FLOAT, d); gain = 1.3; }
    E.pass(FIELD, {uWaves: waves, uM: m, uSquare: fig.square, uGain: gain}, out);
  };
  const count = (from, out, wide, gain) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, soft[0].fbo); gl.viewport(0, 0, SIDE, SIDE); gl.bindVertexArray(bare); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); SPLAT.set({uP: from}); gl.drawArrays(gl.POINTS, 0, GRAINS); gl.disable(gl.BLEND);
    E.pass(BLUR, {uTex: soft[0], uWay: [1, 0], uWide: wide, uGain: 1}, soft[1]); E.pass(BLUR, {uTex: soft[1], uWay: [0, 1], uWide: wide, uGain: gain}, out);
  };
  const save = (from, k) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindTexture(gl.TEXTURE_2D, way.tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, ROWS * k, 0, 0, SIDE, ROWS); };
  // From the places in `from`, or from sand strewn evenly, to the figure in `field`. Gives the texture that holds the end.
  const wander = (from, field, seed, square, keepWay) => {
    const all = {uField: field, uSquare: square, uSeed: seed}; let a = 0; if (from) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindTexture(gl.TEXTURE_2D, step[0].tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, SIDE, ROWS); } else E.pass(START, all, step[0]);
    if (keepWay) save(step[0], 0); for (let k = 1; k < HOPS; k++) { E.pass(HOP, {...all, uP: step[a], uK: k}, step[1 - a]); a = 1 - a; if (keepWay) save(step[a], k); }
    const last = step[a], line = step[1 - a], end = plane(SIDE, ROWS), other = step[2]; E.pass(LINE, {...all, uP: last}, line); count(line, soft[2], 4, 1);
    // Counts for a texel, times the width of the blur, are grains for a length. Two flat sides at the angle of rest hold (width / 2)^2 * slope of them.
    E.pass(REST, {...all, uP: line, uWas: last, uLoad: soft[2], uK: Math.sqrt(4 * Math.sqrt(2 * Math.PI) * 4 * texel * HEAP / .62)}, end);
    // Where lines cross there is too much sand for that, and it slides until no side is steeper.
    for (let k = 0; k < 4; k++) { count(end, soft[2], 1.8, HEAP); E.pass(SLIDE, {...all, uP: end, uHeap: soft[2], uK: k}, other); count(other, soft[2], 1.8, HEAP); E.pass(SLIDE, {...all, uP: other, uHeap: soft[2], uK: k + 9}, end); }
    if (keepWay) save(end, HOPS); return end;
  };

  // ---- The song as a row of plates and figures. It is worked out for the bars that are asked for and goes round.
  const bassAt = (a, z) => { const n = K.by.low?.notes.filter(n => n[0] >= a - .01 && n[0] < z - .01).map(n => n[2]).sort((x, y) => x - y) ?? []; return n[n.length >> 1]; };
  const shots = []; { const seen = new Set(); let turn = 0; for (let b = 0; b * BAR < Core.S.duration; b++) { const t = b * BAR + .01, s = K.shot(t), key = s.sec + '/' + s.part; if (seen.has(key)) continue; seen.add(key); const calm = !K.on('beat', t + BAR); shots.push({key, t0: s.t0, sec: s.sec, part: s.part, calm, name: s.drop ? 'whole' : calm ? ['macro', 'drift'][s.part % 2] : ['rake', 'edge', 'whole', 'macro', 'over', 'rim'][turn++ % 6]}); } }
  const shotAt = t => { const s = K.shot(t), at = shots.find(x => x.key === s.sec + '/' + s.part); return {...s, ...at}; };
  // The plate changes with the sections of the song: round, square, round.
  const squareAt = t => K.shot(t).sec % 2 ? 0 : 1;
  let rows = null; const FROM = options.from ?? 0, TILL = options.till ?? Core.S.duration;
  const list = () => {
    const at = [], edges = new Set([FROM]); K.chords.forEach(c => { if (c.t > FROM && c.t < TILL) edges.add(c.t); }); K.cuts.forEach(b => { const t = b * BAR; if (t > FROM && t < TILL && squareAt(t + .01) !== squareAt(t - .01)) edges.add(t); });
    let bass = 31; for (const t of [...edges].sort((a, b) => a - b)) { const c = K.chord(t + .01), square = squareAt(t + .01), b = bassAt(c.now.t, c.next?.t ?? 1e9); if (b) bass = b; at.push({t, chord: c, bass, square, age0: c.age - .01}); }
    // A chord that comes back swings in another way than the last time. A plate that comes in with a cut has the sand of the chord before.
    const times = {}; at.forEach((r, i) => { const key = r.chord.now.key + '/' + r.bass; r.again = at[i - 1]?.chord.now === r.chord.now ? at[i - 1].again : times[key] = (times[key] ?? -1) + 1; });
    at.forEach((r, i) => { let p = at[(i + at.length - 1) % at.length]; r.fresh = !i || p.square !== r.square; if (p.chord.now === r.chord.now) p = at[(i + at.length - 2) % at.length]; r.now = figure(r.chord.now, r.bass, r.square, r.again); r.was = figure(p.chord.now, p.bass, r.square, p.again); }); return at;
  };
  const rowAt = t => { let i = 0; while (i + 1 < rows.length && rows[i + 1].t <= t + 1e-3) i++; return i; };
  let ready = -1;
  // Where the sand of a chord starts and ends. Each asks for the one before it, back to the last cut to another plate.
  const start = i => { const r = rows[i]; if (r.start) return r.start; if (!r.fresh) return r.start = end(i - 1); bake(r.was, fields[0]); return r.start = wander(null, fields[0], i + .37, r.square); };
  const end = i => { const r = rows[i]; if (r.end) return r.end; const from = start(i); bake(r.now, fields[1]); return r.end = wander(from, fields[1], i + 1.11, r.square); };
  const drop = x => { gl.deleteTexture(x.tex); gl.deleteFramebuffer(x.fbo); };
  const prepare = i => {
    if (ready === i) return; const r = rows[i], from = start(i); bake(r.now, fields[1]); const to = wander(from, fields[1], i + 1.11, r.square, true); if (r.end) drop(to); else r.end = to;
    bake(r.was, fields[0]); count(from, piles[0], 1.5, HEAP); count(r.end, piles[1], 1.5, HEAP); ready = i;
  };

  // ---- How it looks.
  const BENT = `
uniform sampler2D uWas,uNow;uniform vec2 uBow;uniform float uAge;
float spread(vec2 p){return clamp((uAge-distance(p,uBow)*.28-.04)/.98,0.,1.);}
float pile(vec2 p){vec2 u=onto(p);float a=spread(p);return mix(texture(uWas,u).r*(1.-smoothstep(0.,.55,a)),texture(uNow,u).r,smoothstep(.35,1.,a));}
`;
  const SHADOW = `
uniform highp sampler2D uShade;uniform vec2 uSun;uniform vec3 uRoi;
float lit(vec2 p,float z,float bias,float wide,float turn){vec2 u=(p+uSun*z-uRoi.xy)/uRoi.z*.5+.5;if(any(greaterThan(abs(u-.5),vec2(.495))))return 1.;float s=0.;for(int i=0;i<TAPS;i++){float a=float(i)*2.39996+turn,r=sqrt((float(i)+.5)/float(TAPS))*wide;float h=(1.-texture(uShade,u+r*vec2(cos(a),sin(a))/uRoi.z*.5).r)*${TALL.toFixed(2)};s+=1.-smoothstep(bias,bias*1.7,h-z);}return s/float(TAPS);}
`;
  // Where a grain is at this moment. `place` gives its place on the plate, its height, how far it has turned and how high it is above what it lay on.
  const MOVE = COMMON + `
uniform highp sampler2D uWay;uniform sampler2D uField;uniform vec4 uKick[2],uHit[${HITS}];uniform float uReach[${HITS}],uHum,uT,uTwist,uDust;uniform vec2 uSnap;` + BENT + `
const float G=6.;
vec2 stop(int id,int k){return texelFetch(uWay,ivec2(id%${SIDE},id/${SIDE}+${ROWS}*k),0).rg;}
float arc(float u){return u>0.&&u<1.?4.*u*(1.-u):0.;}
void place(int id,vec3 a,vec3 b,vec3 c,out vec2 p,out float z,out float hop,out float turn){
float dust=step(.93,a.z),late=distance(stop(id,0),uBow)*.28+.08*b.x,span=.98*(.72+.42*b.y),u=clamp((uAge-late)/span,0.,1.),h=float(${HOPS})*pow(u,1.25);int k=min(int(h),${HOPS - 1});float f=h-float(k);
vec2 from=stop(id,k),to=stop(id,k+1);p=mix(from,to,f);float rank=c.x,top=smoothstep(.25,.9,rank),low=pile(p);z=low*rank;hop=0.;turn=0.;
if(u>0.&&u<1.){float d=span*(pow(float(k+1)/float(${HOPS}),.8)-pow(float(k)/float(${HOPS}),.8));vec3 q=rnd(uint(id),uint(k)+40u);hop=4.*f*(1.-f)*(G*d*d/8.*(.35+2.*q.x*q.x*q.x+7.*pow(q.y,24.))+length(to-from)*.22);turn=h*3.;z=mix(z,low,.3);}
// The kick throws up what lies on top. A grain comes down a little beside its place and hops back.
for(int i=0;i<2;i++){vec4 w=uKick[i];if(w.y<=0.)continue;vec3 q=rnd(uint(id),uint(w.z));float d1=.10+.26*q.x*q.x*w.y,d2=.08+.05*q.y,t=w.x-.02*q.z,th=q.y*6.2832,loose=step(.68,q.z)*top*w.y;if(loose<=0.)continue;vec2 off=vec2(cos(th),sin(th))*(.004+.045*pow(fract(q.z*17.3),3.))*loose;float e=t<=0.?0.:t<d1?t/d1:1.-clamp((t-d1)/d2,0.,1.);p+=off*e;hop+=(arc(t/d1)*G*d1*d1/8.+arc((t-d1)/d2)*G*d2*d2/14.)*loose;turn+=5.*clamp(t/(d1+d2),0.,1.);}
// A struck point sends a ring over the plate, and the sand jumps as it passes.
for(int i=0;i<${HITS};i++){vec4 w=uHit[i];if(w.w<=0.)continue;float r=distance(p,w.xy),d=.13+.12*b.z*b.z,t=(w.z-r/1.7)/d;if(t>0.&&t<1.){float much=w.w*exp(-r*uReach[i])*top*step(.22,b.x);hop+=arc(t)*(G*d*d/8.*(.6+2.4*c.y*c.y)+.10*exp(-r*r*160.)*c.y*c.y)*much;p+=(p-w.xy)/max(r,.02)*arc(t)*(.010+.035*b.y*b.y)*much;turn+=t*4.*min(much,1.);}}
if(uSnap.y>0.){float r=(uSquare>.5?.9-max(abs(p.x),abs(p.y)):1.-length(p)),d=.12+.10*c.y,t=(uSnap.x-r/2.6)/d;hop+=arc(t)*G*d*d/8.*uSnap.y*exp(-r*2.4)*top*1.3;}
// While the bass holds, whatever does not lie on a still line trembles.
vec4 n=texture(uField,onto(p));float w=9.+7.*b.y;hop+=uHum*min(abs(n.x),1.)*arc(fract(uT*w+b.z))*(.010+.030*dust*a.x)*top;
hop+=uDust*arc(fract(b.x+uT*11.))*step(.8,c.y)*.006*top;}
`;
  const GRAIN = near => [`
flat in vec4 vTone;flat in vec3 vPile;flat in vec3 vLight;flat in mat3 vTurn;flat in vec3 vEye;
uniform vec3 uKey,uFill,uL1,uL2,uAir;uniform mat4 uView;uniform float uGlint;out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;q.y=-q.y;` + (near ? `
q*=1.22;if(dot(q,q)>1.12)discard;float in_=-9.,out_=9.,next=-9.;vec3 n=vec3(0.,0.,1.),m=n;vec3 e=vec3(vTone.w*7.1,vTone.w*13.7,vTone.w*3.3);
for(int i=0;i<14;i++){float y=1.-(float(i)+.5)*.142857,r=sqrt(1.-y*y),a=float(i)*2.39996+e.x*float(i%3);vec3 d=vTurn*vec3(cos(a)*r,y,sin(a)*r);float s=.77+.23*fract(e.y*float(i+1)+e.z),k=s-dot(d.xy,q);
if(d.z>1e-3){float z=k/d.z;if(z<out_){next=out_;m=n;out_=z;n=d;}else if(z<next){next=z;m=d;}}else if(d.z<-1e-3)in_=max(in_,k/d.z);else if(k<0.)discard;}
if(in_>out_)discard;n=normalize(mix(n,m,.5*exp(-(next-out_)*9.)));float round_=sqrt(max(0.,1.-dot(q,q)*.9));n=normalize(n+vec3(q,round_)*.30);float gap=mix(.35,1.,smoothstep(.05,.75,round_));` : `vec3 n=vTurn[0];n.z=abs(n.z)+.35;n=normalize(n);float gap=1.;`) + `
vec3 w=n*mat3(uView),V=vEye;float sh=vLight.x*gap,ao=vLight.y*gap,a=max(dot(w,uL1),0.),A=clamp(dot(vPile,uL1)*.92+.08,0.,1.);
float through=pow(max(dot(uL1,-V),0.),3.)*.35+.06;                               // Quartz lets some of the light behind it through.
vec3 c=vTone.rgb*(uKey*sh*(mix(a,A,.5)+through)+uFill*ao*(.30+.70*max(dot(w,uL2),0.))+uAir*ao);
vec3 h1=normalize(uL1+V),h2=normalize(uL2+V);float g=pow(max(dot(w,h1),0.),90.)*sh;c+=uKey*g*uGlint*(vTone.w>.82?6.:.6)+uFill*pow(max(dot(w,h2),0.),60.)*uGlint*.5*ao;
o=vec4(c,vLight.z);}`, `#define TAPS 4
uniform mat4 uView;uniform float uTan,uAsp,uFocus,uAper,uSquare,uLeast;uniform float uTall;uniform vec3 uEye,uSandA,uSandB,uSandC,uSandD,uL1;` + MOVE + SHADOW + `
flat out vec4 vTone;flat out vec3 vPile;flat out vec3 vLight;flat out mat3 vTurn;flat out vec3 vEye;
void main(){int id=gl_VertexID;uint i=uint(id);vec3 a=rnd(i,1u),b=rnd(i,2u),c=rnd(i,3u),e=rnd(i,4u);vec2 p;float z,hop,turn;place(id,a,b,c,p,z,hop,turn);
float d=${SIZE.toFixed(4)}*(.62+.62*e.x+.35*e.y*e.y*e.y);z+=hop+d*.45;vec3 w=vec3(p.x,z,p.y);vec4 v=uView*vec4(w,1.);float dist=-v.z;
gl_Position=vec4(v.x/(uTan*uAsp),v.y/uTan,dist-.04,dist);float px=d*uTall/(uTan*dist)*.5;gl_PointSize=min(max(px*${near ? '1.22' : '1.0'},uLeast),160.);
float low=pile(p),deep=low*(1.-c.x);if(dist<.10||(deep>.014&&hop<=0.&&uAge>2.))gl_Position=vec4(2.,2.,2.,1.);
vec2 s=vec2(.006,0.);vPile=normalize(vec3(pile(p-s)-pile(p+s),.012,pile(p-s.yx)-pile(p+s.yx)));
float air=smoothstep(0.,.012,hop);vPile=normalize(mix(vPile,vec3(0.,1.,0.),air));
float ao=mix(.30,1.,smoothstep(.15,.95,c.x+air))*mix(1.,.72,smoothstep(.02,.0,low)*(1.-air));
vLight=vec3(lit(p,z,d*.38,d*.9,e.z*6.28),ao,clamp((dist-uFocus)/dist*uAper,-1.,1.));vEye=normalize(uEye-w);
vec3 t=mix(uSandA,uSandB,e.y);t*=.72+.5*a.x;t=mix(t,uSandC*(.7+.6*b.x),step(.90,a.y));if(a.y>.985)t=uSandD*(.6+.8*b.x);vTone=vec4(t,b.z);
float th=(e.x+turn*.4+uTwist*(.25+.5*a.x))*6.2832,ph=acos(e.y*2.-1.),l=a.x*6.2832;vec3 k=vec3(sin(ph)*cos(l),sin(ph)*sin(l),cos(ph));float C=cos(th),S=sin(th);
vTurn=mat3(C+k.x*k.x*(1.-C),k.x*k.y*(1.-C)+k.z*S,k.x*k.z*(1.-C)-k.y*S,k.x*k.y*(1.-C)-k.z*S,C+k.y*k.y*(1.-C),k.y*k.z*(1.-C)+k.x*S,k.x*k.z*(1.-C)+k.y*S,k.y*k.z*(1.-C)-k.x*S,C+k.z*k.z*(1.-C));}`];
  const FINE = E.program(...GRAIN(true)), FAR = E.program(...GRAIN(false));
  // The sand as the lamp sees it, laid out on the plate: a texel is the spot whose light a grain takes, and its depth is how high the grain is.
  const CAST = E.program(`flat in vec2 vSun;flat in float vLong;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;q.y=-q.y;float a=dot(q,vSun),b=dot(q,vec2(-vSun.y,vSun.x))*vLong;if(a*a+b*b>1.)discard;o=vec4(1.);}`, `uniform float uSquare;uniform vec2 uSun;uniform vec3 uRoi;flat out vec2 vSun;flat out float vLong;` + MOVE + `
void main(){int id=gl_VertexID;uint i=uint(id);vec3 a=rnd(i,1u),b=rnd(i,2u),c=rnd(i,3u),e=rnd(i,4u);vec2 p;float z,hop,turn;place(id,a,b,c,p,z,hop,turn);float d=${SIZE.toFixed(4)}*(.62+.62*e.x+.35*e.y*e.y*e.y);z+=hop+d*.45;
float l=length(uSun);vSun=uSun/max(l,1e-3);vLong=sqrt(1.+l*l);vec2 q=(p+uSun*z-uRoi.xy)/uRoi.z;gl_Position=vec4(q,1.-2.*z/${TALL.toFixed(2)},1.);gl_PointSize=max(d*vLong/uRoi.z*.5*${SHADE}.,1.5);if(any(greaterThan(abs(q),vec2(1.05)))||c.x<.3&&hop<=0.)gl_Position=vec4(2.,2.,2.,1.);}`);

  const METAL = E.program(`#define TAPS 10
` + Kit.GLSL + COMMON + BENT + SHADOW + `
in vec3 vP,vN;in float vKind;uniform sampler2D uField,uFieldWas;uniform vec3 uEye,uMetal,uAir,uKey,uFill,uL1,uSand;uniform vec3 uLC[2],uLU[2],uLV[2],uLK[2];uniform vec2 uLS[2],uSwing;uniform mat4 uView;
uniform vec4 uHit[${HITS}];uniform float uReach[${HITS}],uFocus,uAper,uSquare,uRough,uSoft,uStreak;out vec4 o;
vec3 lamps(vec3 p,vec3 r,float s){vec3 c=uAir*(.35+.65*max(r.y,0.));for(int i=0;i<2;i++){vec3 n=normalize(cross(uLU[i],uLV[i]));float t=dot(uLC[i]-p,n)/dot(r,n);if(!(t>0.))continue;vec3 h=p+r*t-uLC[i];vec2 a=vec2(abs(dot(h,uLU[i])),abs(dot(h,uLV[i]))),e=vec2(s*t+.02),k=1.-smoothstep(uLS[i]-e,uLS[i]+e,a);c+=uLK[i]*k.x*k.y*(1.-.35*dot(a/uLS[i],a/uLS[i])*.5);}return c;}
void main(){vec3 d=normalize(vP-uEye),N=normalize(vN);vec2 p=vP.xz;bool top=vKind<.5&&N.y>.99;float r=length(p),turn=hash(gl_FragCoord.xy)*6.2832;
vec3 T=uSquare>.5&&vKind<.5?vec3(0.,0.,1.):vec3(p/max(r,1e-3),0.).xzy;if(!top)T=normalize(cross(N,vec3(-p.y,0.,p.x)/max(r,1e-3)));
float w=uSquare>.5&&vKind<.5?p.y:r,along=uSquare>.5&&vKind<.5?p.x:abs(atan(p.y,p.x)),px=max(fwidth(w),1e-5);
float g1=(noise(vec2(w*310.,along*.9))-.5)*(1.-smoothstep(.2,.9,px*310.)),g2=(noise(vec2(w*1150.,along*3.+3.))-.5)*(1.-smoothstep(.2,.9,px*1150.)),g3=(noise(vec2(w*60.,along*.4+9.))-.5),g4=(noise(vec2(w*150.,along*1.3+5.))-.5)*(1.-smoothstep(.2,.9,px*150.)),groove=g1*.55+g2*.8+g3*.16+g4*.22;
float ao=1.,sh=1.,low=0.;vec2 wave=vec2(0.);
if(top){wave=texture(uField,onto(p)).yz*uSwing.x+texture(uFieldWas,onto(p)).yz*uSwing.y;wave*=smoothstep(CLAMP,.3,r);
for(int i=0;i<${HITS};i++){vec4 h=uHit[i];if(h.w<=0.)continue;vec2 v=p-h.xy;float l=length(v),x=l-h.z*1.7;wave+=v/max(l,.02)*sin(x*46.)*exp(-x*x*150.-l*uReach[i])*h.w*.075;}
N=normalize(vec3(-wave.x,1.,-wave.y));sh=lit(p,0.,.0007,uSoft,turn);low=pile(p);ao=1.-.55*smoothstep(.004,.024,pile(p+uSun*.004)+low);float bolt=length(p)-CLAMP;ao*=.35+.65*smoothstep(-.005,.05,bolt);}
vec3 c=vec3(0.);float sum=0.;for(int i=0;i<9;i++){float x=(float(i)+fract(turn*3.7))/9.*2.-1.,k=exp(-x*x*2.2);vec3 n=normalize(N+T*(x*uRough+groove*.10));vec3 l=reflect(d,n);l.y=top?abs(l.y):l.y;c+=k*lamps(vP,l,.035+uRough*.16);sum+=k;}c/=sum;
float facing=max(dot(-d,N),0.),fres=pow(1.-facing,5.);vec3 F=uMetal+(1.-uMetal)*fres*.6;
if(top){vec3 l=reflect(d,N);float hit=0.;for(int i=1;i<9;i++){float s=float(i*i)*.0022*(1.+fract(turn*5.1)*.25);vec2 q=p+l.xz*s;float h=pile(q)+.001;float k=1.-smoothstep(h-.002-.10*s,h+.001+.10*s,l.y*s);hit=max(hit,k*smoothstep(.004,.009,h));}
c=mix(c,uSand*(uKey*.10+uFill*.25+uAir),hit*.85);}
c*=F*(.86+.5*groove)*mix(.34,1.,sh)*ao;
// The grooves throw each lamp into a streak across the whole plate, at right angles to themselves.
vec3 along_=normalize(cross(N,T)),h1=normalize(uL1-d),h2=normalize(normalize(uLC[1])-d);float s1=dot(h1,along_),s2=dot(h2,along_),wide1=exp(-s1*s1*uStreak),wide2=exp(-s2*s2*uStreak);
c+=uMetal*(uKey*(max(dot(N,uL1),0.)*.10+wide1*.30)*mix(.12,1.,sh)+uFill*(.02+wide2*.75))*ao*(.82+1.9*groove);
if(vKind>1.5){vec2 h=abs(p);float a=max(h.x*.866+h.y*.5,h.y)-.0165;if(a<0.){vec2 q=abs(p+d.xz/max(-d.y,.05)*.018);float b=max(q.x*.866+q.y*.5,q.y)-.0165;c=b<0.?c*.05:c*.22+uKey*uMetal*.05;}}
vec4 v=uView*vec4(vP,1.);o=vec4(c,clamp((-v.z-uFocus)/-v.z*uAper,-1.,1.));}`, `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aKind;uniform mat4 uView;uniform float uTan,uAsp;out vec3 vP,vN;out float vKind;
void main(){vP=aP;vN=aN;vKind=aKind;vec4 v=uView*vec4(aP,1.);gl_Position=vec4(v.x/(uTan*uAsp),v.y/uTan,-v.z-.04,-v.z);}`);
  const ROOM = E.program(Kit.GLSL + `uniform vec2 uRes;uniform vec3 uTop,uLow;uniform float uFar;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes;vec2 q=(u-vec2(.5,.62))*vec2(uRes.x/uRes.y,1.);o=vec4(mix(uTop,uLow,smoothstep(0.,1.1,length(q)))+(hash(gl_FragCoord.xy)-.5)*.0015,uFar);}`);

  // ---- The plate and its screw as triangles: an outline, and a profile that says how far inside it and how high each edge lies.
  const mesh = square => {
    const v = [], ring = (outline, rows, kind) => { const n = outline.length; for (let j = 0; j + 1 < rows.length; j += 2) for (let i = 0; i < n; i++) { const at = (o, [inset, y, up]) => { const l = Math.hypot(1, up); return [o[0] - o[2] * inset, y, o[1] - o[3] * inset, up > 90 ? 0 : o[2] / l, up > 90 ? 1 : up / l, up > 90 ? 0 : o[3] / l, kind]; }, a = outline[i], b = outline[(i + 1) % n], q = [at(a, rows[j]), at(b, rows[j]), at(b, rows[j + 1]), at(a, rows[j + 1])]; v.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); } };
    const circle = (r, n = 256) => Array.from({length: n}, (_, i) => { const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); return [r * c, r * s, c, s]; }), H = .90, R = .05, box = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([x, z], q) => Array.from({length: 13}, (_, i) => { const a = (q + i / 12) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); return [x * (H - R) + R * c, z * (H - R) + R * s, c, s]; }));
    const FLAT = 99, plate = square ? box : circle(1), c = .011, fan = plate.map(([x, z, a, b]) => [x - a * c, z - b * c]); fan.forEach(([x, z], i) => { const [X, Z] = fan[(i + 1) % fan.length]; for (const [a, b] of [[0, 0], [x, z], [X, Z]]) v.push(a, 0, b, 0, 1, 0, 0); });
    ring(plate, [[c, 0, 1.0], [0, -c, 1.0], [0, -c, 0], [0, -.022, 0]], 0);
    ring(circle(CLAMP, 96), [[0, 0, 0], [0, .005, 0], [0, .005, .8], [.003, .008, .8], [.003, .008, FLAT], [.030, .008, FLAT]], 1);
    ring(circle(.034, 96), [[0, .008, 0], [0, .032, 0], [0, .032, 1], [.004, .036, 1], [.004, .036, FLAT], [.034, .036, FLAT]], 2);
    const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); }); gl.bindVertexArray(null); return {vao, n: v.length / 7};
  };
  const plates = [mesh(false), mesh(true)];

  const shade = {fbo: gl.createFramebuffer(), tex: gl.createTexture()}, S = SHADE; gl.bindTexture(gl.TEXTURE_2D, shade.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, SHADE, SHADE); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, shade.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade.tex, 0); gl.drawBuffers([gl.NONE]);
  // Four samples for a pixel, so that the edge of the plate and grains smaller than a pixel don't flicker.
  const many = (w, h) => { const fbo = gl.createFramebuffer(), c = gl.createRenderbuffer(), z = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); [[c, gl.RGBA16F, gl.COLOR_ATTACHMENT0], [z, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([b, f, at]) => { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); }); return {fbo, w, h, free() { gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(z); gl.deleteFramebuffer(fbo); }}; };
  const T = Kit.sized((w, h) => ({many: many(w, h), one: E.target(w, h), lens: E.target(w, h)}));
  // The lens. Every look into the circle takes the mean of the part of the circle it stands for, so that a glint out of focus is an even disc.
  const LENS = E.program(Kit.GLSL + `uniform sampler2D uTex;uniform vec2 uRes;uniform float uWide;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes;vec4 c=texelFetch(uTex,ivec2(gl_FragCoord.xy),0);float R=uWide*uRes.y,own=abs(c.a)*R;vec3 s=c.rgb;float w=1.,turn=hash(gl_FragCoord.xy)*.9;float near=max(own,max(abs(textureLod(uTex,u,5.).a),abs(textureLod(uTex,u,3.).a))*R);near=min(near*1.25+.5,R);if(near<1.){o=c;return;}
float lod=max(log2(near/7.),0.);w=1./(1.+own*own*.35);s*=w;for(int i=0;i<48;i++){float d=sqrt((float(i)+.5)/48.)*near,a=float(i)*2.39996+turn;vec4 q=textureLod(uTex,u+d*vec2(cos(a),sin(a))/uRes,lod);float k=abs(q.a)*R;if(q.a>c.a+.02)k=min(k,own*1.4);float g=smoothstep(d-1.-.35*k,d+1.,k)/(1.+k*k*.05);s+=q.rgb*g;w+=g;}o=vec4(s/w,1.);}`);

  // ---- Material and light.
  const hex = Kit.hex, grey = v => [v, v, v];
  const LOOKS = {
    steel: {metal: [.23, .235, .25], sand: hex('efe8da d8c19c 8f857a 57180f'), top: grey(.0024), low: grey(.0005), air: grey(.0045), key: [1, .955, .89], fill: [.86, .92, 1], rough: .17, glint: 1, pale: 0},
    aluminium: {metal: [.60, .61, .62], sand: hex('1c1c1f 2c2c30 46464b b9b6b0'), top: [.52, .53, .54], low: [.20, .205, .215], air: grey(.26), key: [1, .98, .95], fill: [.85, .92, 1], rough: .20, glint: 1.5, pale: 1},
    cinnabar: {metal: [.23, .235, .25], sand: hex('e4401b c9270f a01a0c e9dfd0'), top: grey(.0024), low: grey(.0005), air: grey(.0045), key: [1, .97, .93], fill: [.75, .84, 1], rough: .17, glint: .7, pale: 0},
  };
  // A photographer walks round the plate and hangs the light anew for every picture. `s` is the side, -1 or 1, `u` how far the four bars have gone, `fit` how much
  // further back the camera goes in a window narrower than the plate needs. `lamp` stands low and models the sand: its middle, what it faces, half its sides. `card` is only there for the
  // metal to reflect. `roi` is the part of the plate that has shadows. The option `view` holds one of them.
  const VIEWS = {
    whole: (s, u, fit) => ({eye: [.10 * s, 3.05 * fit(1.04), .62 * fit(1.04)], to: [0, 0, .035], roll: s * (.10 - .22 * u), fov: 40.5, aper: .4, coc: 0, lamp: [-2.3 * s, .72, -1.5], face: [-.05 * s, 0, 0], size: [1.8, .34], key: 3.6, card: [1.3 * s, 3.3, -1.3], spread: [.8, .55], shine: 4.6, rough: .24, streak: 60, roi: [0, 0, 1.1]}),
    over: (s, u, fit) => ({eye: [s * (1.05 - .35 * u), 1.75 * fit(1.3), 2.10 * fit(1.3)], to: [.02 * s, 0, .07], fov: 33.5, aper: 1.1, coc: .010, lamp: [-.5 * s, 1.0, -2.4], face: [0, 0, 0], size: [2.4, .30], key: 3.4, roi: [0, 0, 1.1]}),
    rake: (s, u) => ({eye: [s * (.55 - .5 * u), .40, 1.18], to: [s * (.10 - .16 * u), 0, .18], fov: 38, aper: 1.8, coc: .018, lamp: [-.35 * s, .75, -2.3], face: [0, .05, 0], size: [2.0, .26], key: 3.4, roi: [0, .05, 1.1]}),
    macro: (s, u) => ({eye: [s * (.46 - .22 * u), .24, .86], to: [s * (.20 - .22 * u), .01, .30], fov: 28, aper: 1.9, coc: .026, lamp: [-.9 * s, .62, -1.7], face: [0, .05, 0], size: [1.4, .22], key: 3.3, roi: [s * .1, .15, .75]}),
    drift: (s, u) => ({eye: [s * (-.30 + .40 * u), .26, .80], to: [s * (-.12 + .26 * u), .0, .24], fov: 32, aper: 3.0, coc: .028, lamp: [1.1 * s, .60, -1.8], face: [0, .05, 0], size: [1.5, .22], key: 3.1, roi: [0, .1, .8]}),
    edge: (s, u) => ({eye: [s * (.16 - .34 * u), .20, 1.66], to: [s * (.04 - .14 * u), .095, .78], fov: 31, aper: 3.0, coc: .026, lamp: [-.7 * s, .80, -1.9], face: [0, .1, 0], size: [1.8, .26], key: 3.8, card: [0, 1.9, 2.1], spread: [2.2, .5], shine: 1.6, roi: [0, .45, .75]}),
    rim: (s, u) => ({eye: [s * (1.16 - .10 * u), .22, .92 - .30 * u], to: [s * .62, .0, .28 - .12 * u], fov: 34, aper: 2.8, coc: .026, lamp: [-1.7 * s, .70, -1.3], face: [0, .05, 0], size: [1.6, .24], key: 3.4, roi: [s * .4, .2, .8]}),
  };
  const place = (pitch, k) => { const a = pitch % 12 * 7 / 12 * 2 * Math.PI + k, r = clamp((pitch - 40) / 44, .12, .92); return [r * Math.cos(a), r * Math.sin(a)]; };

  // Where the lens looks for the figure before and for this one. It stays there while the camera moves, and is pulled over as the sand settles.
  const shotSpot = (row, name, side, fit) => { const key = (options.view ?? name) + side; if (row.spot !== key) { row.spot = key; const v = (VIEWS[options.view] ?? VIEWS[name])(side, .5, fit), d = V.norm([v.to[0] - v.eye[0], 0, v.to[2] - v.eye[2]]); row.spots = [row.was, row.now].map(f => { const [x, z] = nearest(f, [v.to[0], v.to[2]], [d[0], d[2]]); return [x, .012, z]; }); } return row.spots; };

  // A note strikes where its pitch lies, at the sand nearest to it.
  const struck = (note, row, k) => { row.struck ??= new Map(); let at = row.struck.get(note); if (!at) { const [x, z] = place(note[2], k), r = Math.hypot(x, z), [a, b] = nearest(row.now, [x, z], [x / r, z / r], Math.min(.25, 1 - r)); row.struck.set(note, at = [a, b]); } return at; };

  return {
    set(next) { Object.assign(options, next); },
    draw(t, w, h) {
      rows ??= list(); const i = rowAt(t); prepare(i);
      const row = rows[i], age = t - row.t + Math.max(0, row.age0), haste = Math.max(1, 1.85 / ((rows[i + 1]?.t ?? 1e9) - row.t)), s = shotAt(t), side = hash(s.sec * 7 + s.part * 3 + 1) < .5 ? -1 : 1, asp = w / h, fit = needs => Math.max(1, needs / asp), L = LOOKS[options.metal] ?? LOOKS.steel, view = VIEWS[options.view] ?? VIEWS[s.name], shot = view(side, ease(s.u) * .5 + s.u * .5, fit);
      const eye = shot.eye, m = look(eye, shot.to, shot.roll ?? 0), tan = Math.tan(shot.fov * Math.PI / 360), at = shotSpot(row, s.name, side, fit), ahead = V.norm(V.sub(shot.to, eye)), focus = shot.coc ? V.mix(...at, ease((age - .25) / 1.1)).reduce((sum, v, j) => sum + (v - eye[j]) * ahead[j], 0) : V.len(V.sub(shot.to, eye));
      const n = V.norm(V.sub(shot.face, shot.lamp)), U = V.norm(V.cross([0, 1, 0], n)), W = V.cross(n, U), away = V.norm([-shot.lamp[0] * .8 + side * .6, 0, 1]), fillAt = shot.card ?? [away[0] * 2.4, 1.5, away[2] * 1.6], fn = V.norm(V.mul(fillAt, -1)), FU = V.norm(V.cross([0, 1, 0], fn)), FW = V.cross(fn, FU), L1 = V.norm(shot.lamp), L2 = V.norm(fillAt), sun = [-L1[0] / L1[1], -L1[2] / L1[1]];
      const kicks = K.last('beat', t, 2), kick = new Float32Array(8); kicks.forEach((k, j) => kick.set([t - k[0], .55 + .45 * k[3] / 127, Math.round(k[0] * 50) % 9973 + 100, 0], j * 4));
      const hit = new Float32Array(HITS * 4), reach = new Float32Array(HITS); let q = 0; const strike = (role, n, force, far, k) => { for (const x of K.last(role, t, n)) { const a = t - x[0]; if (a < 1.5 && q < HITS) { hit.set([...struck(x, rows[rowAt(x[0])], k), a, force * (.5 + .5 * x[3] / 127) * (1 - ease((a - 1) / .5))], q * 4); reach[q++] = far; } } };
      strike('line', 3, 2.1, 1.0, .4); strike('answer', 2, 1.6, 1.4, 2.1); strike('chord', 2, 1.4, 1.5, 4.0); strike('run', 3, 1., 7, 1.2);
      const snap = K.last('snap', t)[0], ticks = K.last('tick', t)[0], ago = ticks ? t - ticks[0] : 9, tick = Math.exp(-ago * 9) * Math.min(1, ago * 60), low = K.lv('low', t), before = K.last('beat', t)[0], ka = before ? Math.exp(-(t - before[0]) * 5) : 0;
      const swell = Math.exp(-age * 1.1), swing = [Math.cos(t * 23) * (.0022 * low + .0050 * Math.min(1, age * 3) * swell + .0020 * ka), Math.cos(t * 19 + 1) * .005 * Math.exp(-age * 5)];
      const bow = hash(i * 3.7 + .2) * 6.2832, key = L.key.map(v => v * shot.key * .86), fill = L.fill.map(v => v * (L.pale ? 1.2 : .34));
      const base = {uWay: way, uField: fields[1], uFieldWas: fields[0], uWas: piles[0], uNow: piles[1], uBow: [Math.cos(bow), Math.sin(bow)], uAge: age * haste, uKick: kick, uHit: hit, uReach: reach, uSnap: snap && t - snap[0] < 1 ? [t - snap[0], .6 + .4 * snap[3] / 127] : [0, 0], uHum: low, uT: t, uTwist: ticks ? Core.own[Core.id(K.by.tick.part)].indexOf(ticks) % 97 + 1 - Math.exp(-ago * 12) : 0, uDust: tick, uSquare: row.square, uSun: sun, uRoi: shot.roi,
        uView: m, uTan: tan, uAsp: asp, uFocus: focus, uAper: shot.aper, uEye: eye, uKey: key, uFill: fill, uL1: L1, uL2: L2, uAir: L.air, uShade: shade};
      gl.bindVertexArray(bare); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindFramebuffer(gl.FRAMEBUFFER, shade.fbo); gl.viewport(0, 0, S, S); gl.clear(gl.DEPTH_BUFFER_BIT); CAST.set(base); gl.drawArrays(gl.POINTS, 0, GRAINS);
      const B = T(w, h); gl.disable(gl.DEPTH_TEST); E.pass(ROOM, {uTop: L.top, uLow: L.low, uFar: Math.min(1, shot.aper * .5)}, B.many); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
      const plate = plates[row.square]; gl.bindVertexArray(plate.vao); METAL.set({...base, uMetal: L.metal, uSand: L.sand[0], uLC: new Float32Array([...shot.lamp, ...fillAt]), uLU: new Float32Array([...U, ...FU]), uLV: new Float32Array([...W, ...FW]), uLS: new Float32Array([...shot.size, ...(shot.spread ?? [.9, .9])]), uLK: new Float32Array([...key.map(v => v * (shot.band ?? 1.15) * (L.pale ? .8 : 1)), ...fill.map(v => v * (shot.shine ?? .16) * (L.pale ? .55 : 1))]), uSwing: swing, uStreak: (shot.streak ?? 26) * (row.square ? .22 : 1), uRough: shot.rough ?? L.rough, uSoft: .003 + .004 * shot.roi[2]}); gl.drawArrays(gl.TRIANGLES, 0, plate.n);
      gl.bindVertexArray(bare); (shot.coc > .015 ? FINE : FAR).set({...base, uTall: h, uSandA: L.sand[0], uSandB: L.sand[1], uSandC: L.sand[2], uSandD: L.sand[3], uGlint: L.glint, uLeast: 1.2}); gl.drawArrays(gl.POINTS, 0, GRAINS); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B.many.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B.one.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      let seen = B.one; if (shot.coc) { gl.bindTexture(gl.TEXTURE_2D, B.one.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); E.pass(LENS, {uTex: B.one, uWide: shot.coc}, B.lens); gl.bindTexture(gl.TEXTURE_2D, B.one.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); seen = B.lens; }
      return {tex: seen, coc: 0, bloom: L.pale ? .06 : .14, gain: L.pale ? 1 : 1.1, vig: .25, grain: .016, pale: L.pale, sharp: 0};
    },
  };
}};
