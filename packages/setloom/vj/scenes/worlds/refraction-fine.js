/* SPDX-License-Identifier: AGPL-3.0-only */
// REFRACTION, the fine one. A round of cut glass hangs on a thread in a window. The low sun of an afternoon goes through it and falls on a limewashed
// wall. Every ray is followed through both faces of the glass, in many colours, so the folds, the shadow and the thin spectrum at their edges are where
// a real glass would put them. A phrase hangs up another glass, a chord turns it on its thread, a note of the tune is a drop of water that runs over it
// in rings, and the kick pulls the focus.
Kit.worlds['refraction-fine'] = {title: 'Refraction', glass: 'clear', make(E, K) {
  const {gl} = E, {BAR, V, clamp, mix} = Core, {hash, ease} = Kit, GRID = 220, FINE = GRID * 2, MOST = 13;
  // What the glass lets through over the length of one radius.
  const TINTS = {clear: [.985, .990, .982], amber: [.99, .52, .06], rose: [1, .30, .46]};

  // ---- The glass. It is one radius wide on each side of its thread, and lies between its front, which is cut, and its back.
  const GLASS = `
uniform int uKind;uniform float uN,uLow,uT;uniform vec4 uDrop[6];
float dome(vec2 p,float h){return h*(1.-dot(p,p));}
// Grooves with round edges, as a stone wheel leaves them. x counts them, and their depth is 1.
float groove(float x){float c=.5+.5*cos(x);return c*c*(1.6-.6*c);}
// The rim: flat facets, ground at one angle all around. Each of them is a prism and throws a strip of the spectrum far to its own side.
float rim(vec2 p,float n,float at,float steep){float k=6.2831853/n,a=mod(atan(p.y,p.x),k)-.5*k,d=length(p)*cos(a)-at;return -steep*(sqrt(d*d+.00002)+d)*.5;}
float front(vec2 p){float r=length(p),h=.09+rim(p,uN,.80,.62),in_=smoothstep(.84,.62,r);
  if(uKind==0){float a=atan(p.y,p.x);h-=.042*in_*smoothstep(.05,.30,r)*groove(a*uN*.5)*(.35+.65*r);}
  else if(uKind==1){h+=.030*cos(p.x*(5.5+uN*.2)+.5*sin(p.y*1.7))*in_;}
  else if(uKind==2){h+=.020*cos(r*11.-1.1*sin(atan(p.y,p.x)*2.+.6))*in_+.05*exp(-r*r/.03);}
  else{float k=2.9;vec2 q=vec2(p.x+p.y,p.x-p.y)*k;h-=.040*(groove(q.x)+groove(q.y))*in_;}
  return h;}
float back(vec2 p){float h=.05-dome(p,.055);h+=.024*(sin(p.x*2.3+p.y*1.1+1.)+sin(p.y*2.9-p.x*1.7+2.4))*(.7+.5*uLow)+.0011*sin(p.x*12.+2.2*sin(p.y*4.3+1.))*sin(p.y*3.1+p.x*2.);       // Old glass is never quite even.
  for(int i=0;i<6;i++){vec4 d=uDrop[i];if(d.w<=.002)continue;float x=length(p-d.xy)-d.z;h+=d.w*.0085*cos(x*34.)*exp(-x*x*60.);}
  return h;}
`;
  const TRACE = E.program(GLASS + `
uniform vec2 uRes;uniform vec3 uS;uniform float uTurn,uTip,uFar,uIor,uDn;layout(location=0) out vec4 oA;layout(location=1) out vec4 oB;
vec3 into(vec3 v){float c=cos(uTurn),s=sin(uTurn);v=vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z);c=cos(uTip);s=sin(uTip);return vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);}
vec3 outof(vec3 v){float c=cos(uTip),s=sin(uTip);v=vec3(v.x,c*v.y+s*v.z,-s*v.y+c*v.z);c=cos(uTurn);s=sin(uTurn);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}
float pass_(float a,float b,float n1,float n2){float x=(n1*a-n2*b)/(n1*a+n2*b),y=(n1*b-n2*a)/(n1*b+n2*a);return 1.-.5*(x*x+y*y);}   // Fresnel
// Where a ray that meets the front at p falls on the wall, how far it went in the glass, and how much of it is left.
vec4 ray(vec3 p,vec3 N,vec3 d,float n){
  vec3 r=refract(d,N,1./n);float left=pass_(-dot(d,N),-dot(r,N),1.,n),s=.12;for(int i=0;i<3;i++)s=(back(p.xy+r.xy*s)-p.z)/r.z;vec3 b=p+r*s;if(dot(b.xy,b.xy)>1.)return vec4(0.,0.,s,0.);
  float e=.0015,h=back(b.xy);vec3 M=normalize(vec3(h-back(b.xy+vec2(e,0.)),h-back(b.xy+vec2(0.,e)),e));vec3 o=refract(r,-M,n);if(dot(o,o)<.5)return vec4(0.,0.,s,0.);left*=pass_(dot(r,M),dot(o,M),n,1.);
  vec3 w=outof(b),v=outof(o);if(v.z<.12)return vec4(0.,0.,s,0.);w+=v*((uFar-w.z)/v.z);return vec4(w.xy-uS.xy/uS.z*uFar,s,left);}
void main(){
  vec2 g=(gl_FragCoord.xy-.5)/(uRes-1.)*2.-1.,q;if(abs(g.x)>abs(g.y))q=g.x*vec2(cos(.785398*g.y/g.x),sin(.785398*g.y/g.x));else q=abs(g.y)<1e-6?vec2(0.):g.y*vec2(cos(1.570796-.785398*g.x/g.y),sin(1.570796-.785398*g.x/g.y));q*=.997;
  float e=.0015,h=front(q);vec3 N=-normalize(vec3(front(q+vec2(e,0.))-h,front(q+vec2(0.,e))-h,e)),p=vec3(q,-h),d=into(uS);vec4 a=ray(p,N,d,uIor),b=ray(p,N,d,uIor+uDn);
  vec3 w=outof(p),x=normalize(vec3(uS.z,0.,-uS.x)),y=cross(uS,x);oA=vec4(a.xy,b.w>0.?(b.xy-a.xy):vec2(0.));oB=vec4(dot(w,x),dot(w,y),a.z,min(a.w,b.w));}`);
  // How much every bundle is spread on its way: the ratio of its two areas, with its sign, which turns over at a fold.
  const SPREAD = E.program(`uniform sampler2D uA,uB;out vec4 o;void main(){ivec2 c=ivec2(gl_FragCoord.xy),m=textureSize(uA,0)-1,l=max(c-ivec2(1,0),0),r=min(c+ivec2(1,0),m),d=max(c-ivec2(0,1),0),u=min(c+ivec2(0,1),m);
vec2 a=texelFetch(uA,r,0).xy-texelFetch(uA,l,0).xy,b=texelFetch(uA,u,0).xy-texelFetch(uA,d,0).xy,e=texelFetch(uB,r,0).xy-texelFetch(uB,l,0).xy,f=texelFetch(uB,u,0).xy-texelFetch(uB,d,0).xy;float k=e.x*f.y-e.y*f.x;o=vec4((a.x*b.y-a.y*b.x)/(abs(k)>1e-9?k:1e-9),0.,0.,1.);}`);
  const LIGHT = E.program(`in vec2 vOld;in float vSpread,vOk,vLeft;in vec3 vThrough;flat in vec3 vBand;uniform float uPx,uSlant;out vec4 o;
void main(){if(vOk<.999)discard;vec2 x=dFdx(vOld),y=dFdy(vOld);float I=abs(x.x*y.y-x.y*y.x)*uPx,J=1./max(abs(vSpread),.004);I=clamp(J,I*.62,I*1.6);o=vec4(vBand*vThrough*min(I,40.)*vLeft*uSlant,1.);}`, `
uniform sampler2D uA,uB,uC;uniform vec2 uView,uPan;uniform vec3 uTint,uBand[${MOST}];uniform float uMany;out vec2 vOld;out float vSpread,vOk,vLeft;out vec3 vThrough;flat out vec3 vBand;
// Ten to thirteen colours stand for all of them, so they may not drift further apart than the sun is wide. Neighbours among them take other rays, half a mesh
// apart, so that the corners of the mesh never line up along a fold.
void main(){ivec2 c=ivec2(gl_VertexID%${GRID},gl_VertexID/${GRID})*2+ivec2(gl_InstanceID&1,(gl_InstanceID>>1)&1);vec4 a=texelFetch(uA,c,0),b=texelFetch(uB,c,0);float f=float(gl_InstanceID)/(uMany-1.)*2.-1.;vOld=b.xy;vSpread=texelFetch(uC,c,0).r;vOk=b.w>0.&&dot(a.xy,a.xy)<60.?1.:0.;vLeft=b.w;
vThrough=pow(uTint,vec3(b.z*7.));vBand=uBand[gl_InstanceID];gl_Position=vec4(vOk>.5?(a.xy+a.zw*f*min(1.,.105/max(length(a.zw),1e-4))-uPan)*uView:vec2(0.),0.,1.);}`);
  // The sun is a disc and not a point, and so is every point of light it throws.
  const DISC = E.program(`uniform sampler2D uTex;uniform vec2 uRes;uniform float uR;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 s=texture(uTex,u).rgb*.9;float w=.9;for(int i=0;i<18;i++){float r=sqrt((float(i)+.5)/18.),a=float(i)*2.39996323,k=1.-.45*r*r;s+=k*texture(uTex,u+uR*r*vec2(cos(a),sin(a))/uRes).rgb;w+=k;}o=vec4(s/w,1.);}`);

  // ---- The wall: lime put on with a wide brush, crosswise. Slope, tone and height of a piece that repeats, made once.
  const LIME = E.program(`uniform vec2 uRes;out vec4 o;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p,vec2 per){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(mod(i,per)),h2(mod(i+vec2(1,0),per)),f.x),mix(h2(mod(i+vec2(0,1),per)),h2(mod(i+vec2(1,1),per)),f.x),f.y);}
float high(vec2 u){float s=0.,a=.5;for(int i=0;i<6;i++){float k=5.*exp2(float(i));s+=a*n(u*k+float(i)*7.3,vec2(k));a*=.56;}
  vec2 a1=vec2(u.x+u.y,u.y-u.x)+.05*s;float b=n(a1*vec2(3.,17.)+3.,vec2(6.,34.)),c=n(vec2(a1.y,a1.x)*vec2(3.,15.)+9.,vec2(6.,30.));return s*.62+.10*b+.10*c+.022*n(u*220.,vec2(220.));}
void main(){vec2 u=gl_FragCoord.xy/uRes,e=vec2(1./uRes.x,0.);float h=high(u);o=vec4((high(u+e)-h)/e.x,(high(u+e.yx)-h)/e.x,h,1.);}`);
  const LIMES = 1024, lime = (() => { const t = E.target(LIMES, LIMES); E.pass(LIME, {}, t); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT); return t; })();
  const WALL = E.program(`uniform sampler2D uTex,uLime;uniform vec2 uRes,uView,uPan,uSlantXY;uniform vec4 uPatch;uniform vec3 uSun,uSky,uWarm;uniform float uTurn,uTip,uFar,uSoft;uniform vec3 uS;out vec4 o;
vec3 into(vec3 v){float c=cos(uTurn),s=sin(uTurn);v=vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z);c=cos(uTip);s=sin(uTip);return vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);}
void main(){vec2 u=gl_FragCoord.xy/uRes,p=(u*2.-1.)/uView+uPan;vec3 L=texture(uTex,u).rgb;
  vec4 A=texture(uLime,p*.31+.13),B=texture(uLime,p*.83+.41);vec2 slope=A.xy*.31*.8+B.xy*.83*.55;float tone=.5*A.z+.5*B.z;float cloud=texture(uLime,p*.067+.2,1.).z;
  // The window: a wide opening that is far away, so its edge is soft, and its shadow runs down as the sun does.
  vec2 w=vec2(p.x,p.y-uSlantXY.x*p.x);vec4 e=vec4(w.x-uPatch.x,uPatch.z-w.x,w.y-uPatch.y,uPatch.w-w.y);vec4 s=smoothstep(-uSlantXY.y,uSlantXY.y,e);float sun=s.x*s.y*s.z*s.w;
  // The shadow of the glass and of its thread, looked up along the ray that would have come here.
  vec3 d=into(uS),q=into(vec3(p,0.));q-=d*(q.z/d.z);float rim=(length(q.xy)-1.)*length(vec2(length(p)/max(length(q.xy),.2)));float free_=smoothstep(-uSoft,uSoft,rim);
  float thread=1.-.62*smoothstep(.024,.004,abs(p.x-.0))*smoothstep(-.02,.02,p.y-.98*cos(uTip));sun*=free_*thread;
  float relief=1.+dot(slope,-normalize(uS.xy))*.055;vec3 bounce=uWarm*exp(-.28*dot(p,p));
  vec3 lit=(uSun*(sun*relief+L*mix(relief,1.,.3))+uSky*(1.+.10*u.y)+bounce)*vec3(.90,.875,.83)*(1.+.13*(tone-.5)+.16*(cloud-.5));o=vec4(lit,0.);}`);

  // ---- The colours: the matching functions of the eye, weighted so that all of them together are white.
  const bell = (x, m, a, b) => Math.exp(-.5 * ((x - m) / (x < m ? a : b)) ** 2), eye_ = l => [1.056 * bell(l, 599.8, 37.9, 31) + .362 * bell(l, 442, 16, 26.7) - .065 * bell(l, 501.1, 20.4, 26.2), .821 * bell(l, 568.8, 46.9, 40.5) + .286 * bell(l, 530.9, 16.3, 31.1), 1.217 * bell(l, 437, 11.8, 36) + .681 * bell(l, 459, 26, 13.8)];
  const colours = n => { const all = Array.from({length: n}, (_, i) => { const [x, y, z] = eye_(655 - i / (n - 1) * 215); return [3.2406 * x - 1.5372 * y - .4986 * z, -.9689 * x + 1.8758 * y + .0415 * z, .0557 * x - .2040 * y + 1.0570 * z].map(v => Math.max(0, v)); }), sum = [0, 1, 2].map(k => all.reduce((s, c) => s + c[k], 0)), out = new Float32Array(MOST * 3); out.set(all.flatMap(c => c.map((v, k) => v / sum[k]))); return out; }, FEW = 10, few = colours(FEW), most = colours(MOST);

  // ---- The mesh of rays. Neighbours share their corners, so every ray is followed once, and the mesh is walked in narrow columns, so that a corner is
  // still at hand when the next row asks for it.
  const mesh = gl.createVertexArray(), COUNT = (GRID - 1) ** 2 * 6; { const at = new Uint32Array(COUNT); let n = 0; for (let left = 0; left < GRID - 1; left += 12) for (let y = 0; y < GRID - 1; y++) for (let x = left; x < Math.min(GRID - 1, left + 12); x++) { const i = y * GRID + x; at.set([i, i + 1, i + GRID, i + GRID, i + 1, i + GRID + 1], n); n += 6; } gl.bindVertexArray(mesh); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, at, gl.STATIC_DRAW); gl.bindVertexArray(null); }
  const exact = n => { const all = Array.from({length: n}, () => E.texture(FINE, FINE, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST)), fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); all.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); gl.drawBuffers(all.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return {w: FINE, h: FINE, tex: all[0], all, fbo}; }, traced = exact(2), spread = exact(1);
  // The sun is some pixels wide, so the light needs fewer pixels than the wall it falls on.
  const T = Kit.sized((w, h) => { const k = Math.max(.72, Math.min(1, 1.22 - w * h * 2.4e-7)); return {light: E.target(w * k, h * k), soft: E.target(w * k, h * k), wall: E.target(w, h)}; });

  // A chord turns the glass. It swings on its thread and comes to rest, and every turn adds to the one before.
  const angle = c => { const k = c.set.reduce((s, x) => s * 12 + x.pc, 0); return (hash(k * .37) < .5 ? -1 : 1) * (.14 + .52 * hash(k * .91 + 3)); }, swing = a => a <= 0 ? 0 : 1 - Math.exp(-a * 1.7) * (Math.cos(a * 2.7) + .63 * Math.sin(a * 2.7));
  const turned = t => { const {i} = K.chord(t), from = Math.max(0, i - 4); let x = angle(K.chords[from]); for (let k = from + 1; k <= i; k++) x += (angle(K.chords[k]) - angle(K.chords[k - 1])) * swing(t - K.chords[k].t); return x; };
  // How close one stands, where the glass hangs in the picture, and where the window ends.
  const PLANS = [{half: 1.62, at: [-.62, .05], patch: [-9, -9, 1.75, 9]}, {half: 1.72, at: [-.34, .12], shut: 1}, {half: 1.75, at: [.62, .22], patch: [-1.75, -1.32, 9, 9]}, {half: 1.35, at: [-.25, .05], shut: 1}];
  return {fps: 60, draw(t, w, h) {
    const B = T(w, h), many = w * h > 1.2e6 ? MOST : FEW, s = K.shot(t), asp = w / h, n = s.sec + s.part, plan = PLANS[n % 4], kind = [0, 3, 2, 1][n % 4], c = K.chord(t), half = plan.half * (1 - .05 * s.u) / Math.min(1, Math.max(.62, asp / 1.6)), view = [1 / (half * asp), 1 / half];
    const kick = K.hit('beat', t, 4.2) , far = 3.5 * (1 - .13 * kick), S = V.norm([.46 + .0007 * t, -.30, .84]), tip = .05 * Math.sin(t * .31), turn = turned(t) + .035 * Math.sin(t * .47) + Math.atan2(S[0], S[2]) * .6;
    const pan = [plan.at[0] * half * -.62 * clamp((asp - .5) / 1.1) + .05 * (s.u - .5), plan.at[1] * half * -.62 - .03 * (s.u - .5)];
    const drops = []; for (const r of ['line', 'answer']) K.last(r, t, 3).forEach(k => { const age = t - k[0], q = k[0] * 7.31 + k[2], a = hash(q) * 6.28, d = .75 * Math.sqrt(hash(q + 5)); if (age < 3.2 && drops.length < 24) drops.push(d * Math.cos(a), d * Math.sin(a), age * .46 + .01, Math.exp(-age * 1.35) * Math.min(1, age * 12) * (.45 + .75 * k[3] / 127)); }); while (drops.length < 24) drops.push(0);
    const own = {uKind: kind, uN: [8, 6, 9, 7][n % 4], uLow: K.slow('hold', t, 1.4), uT: t, uDrop: new Float32Array(drops), uS: S, uTurn: turn, uTip: tip, uFar: far};
    E.pass(TRACE, {...own, uIor: 1.560, uDn: -.023}, traced); E.pass(SPREAD, {uA: traced.all[0], uB: traced.all[1]}, spread);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.light.fbo); gl.viewport(0, 0, B.light.w, B.light.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(mesh);
    LIGHT.set({uA: traced.all[0], uB: traced.all[1], uC: spread, uView: view, uPan: pan, uTint: TINTS[Kit.worlds['refraction-fine'].glass] ?? TINTS.clear, uBand: many === MOST ? most : few, uMany: many, uPx: (B.light.h * view[1] / 2) ** 2, uSlant: 1 / S[2]});
    gl.drawElementsInstanced(gl.TRIANGLES, COUNT, gl.UNSIGNED_INT, 0, many); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    const px = B.light.h * view[1] / 2, sun = .0024 * 3.5 / S[2] ** 1.5;
    E.pass(DISC, {uTex: B.light, uR: Math.max(1.7, sun * px)}, B.soft);
    const loud = (.90 + .10 * K.full(t) + .10 * kick) * (plan.shut ? 1.9 : 1);          // In a dark room the eye opens.
    E.pass(WALL, {uTex: B.soft, uLime: lime, uView: view, uPan: pan, uSlantXY: [-.34, .085], uPatch: plan.patch ?? [99, 0, 98, 0], uSun: [1.0, .59, .25].map(v => v * loud), uSky: plan.shut ? [.036, .040, .054] : [.075, .072, .088], uWarm: plan.shut ? [.070, .036, .014] : [.070, .040, .018], uTurn: turn, uTip: tip, uFar: far, uSoft: sun * 1.1, uS: S}, B.wall);
    return {tex: B.wall, gain: 1, bloom: .16, vig: .16, pale: 0, grain: .012};
  }};
}};
