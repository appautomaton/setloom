/* SPDX-License-Identifier: AGPL-3.0-only */
// The country of RANGE, made once. Land rises where the music will be loud, and water takes it down again, the more of it the more water has gathered
// and the steeper it runs. After some hundred rounds that leaves what it leaves in nature: gullies that join, spurs between them, and sharp crests. It is
// done first on a coarse map and then on two finer ones. `land` holds height, slope and the light of the sun, `wet` how much water comes by, and `top`
// the highest point of every square, of every four squares, and so on.
Kit.land = (E, K, {SPEED = .84, WIDE = 1024, CELL = .030, LEVELS = 7, SUN = [-.90, .40, .02]} = {}) => {
  const {gl} = E, {BAR, S, V, clamp} = Core, LONG = Math.ceil((S.duration * SPEED + 48) / CELL / 128) * 128, ORG = [-WIDE * CELL / 2, -4], sun = V.norm(SUN);

  // ---- How loud the music is, for every part and for all of them, smoothed over a bar.
  const RATE = 6, W = Math.ceil(S.duration * RATE), ROWS = ['low', 'chord', 'hold', 'beat', 'line', 'run', 'answer', 'snap'], loud = new Float32Array(W * 9); ROWS.forEach((r, j) => { const v = Float32Array.from({length: W}, (_, i) => K.lv(r, i / RATE)), wide = Math.round(BAR * RATE * .9); let top = .05; for (let i = 0; i < W; i++) { let s = 0, w = 0; for (let k = -wide; k <= wide; k++) { const q = Math.exp(-((k / wide) ** 2) * 3.2); s += q * (v[clamp(i + k, 0, W - 1)] || 0); w += q; } loud[j * W + i] = s / w; top = Math.max(top, s / w); } for (let i = 0; i < W; i++) loud[j * W + i] /= top; });
  { let top = .01; for (let i = 0; i < W; i++) { let s = 0; for (let j = 0; j < 8; j++) s += loud[j * W + i]; loud[8 * W + i] = s; top = Math.max(top, s); } for (let i = 0; i < W; i++) loud[8 * W + i] = (loud[8 * W + i] / top) ** 1.5; }
  const sound = E.texture(W, 9, gl.R32F, gl.RED, gl.FLOAT, loud);

  const EARTH = Kit.GLSL + `
const vec2 ORG=vec2(${ORG.map(v => v.toFixed(4)).join()});
float path(float z){return 2.3*sin(z*.19+.4)+.85*sin(z*.43+1.9);}
`;
  // What the ground is before any water: how fast it rises, how hard it is, how steep it can stand, and where the glacier lies that takes everything away.
  const GROUND = E.program(EARTH + `
uniform sampler2D uSound;uniform float uSpan,uSpeed,uCell;out vec4 o;
float ridged(vec2 p){float s=0.,a=.6,w=1.;for(int i=0;i<4;i++){float n=1.-abs(noise(p)*2.-1.);n*=n;s+=a*n*w;w=clamp(n*1.6,0.,1.);p=mat2(1.55,1.25,-1.25,1.55)*p+vec2(7.1,3.3);a*=.46;}return s;}
float loudAt(vec2 p){float x=p.y/uSpeed/uSpan;return .72*texture(uSound,vec2(x,8.5/9.)).r+.28*texture(uSound,vec2(x,clamp(p.x/20.+.5,.07,.93)*8./9.)).r;}
vec2 cell(vec2 p){vec2 i=floor(p),f=p-i;float d=9.;vec2 id=vec2(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(x,y),q=o+hash2(i+o)-f;float k=dot(q,q);if(k<d){d=k;id=i+o;}}return id;}
void main(){vec2 p=ORG+gl_FragCoord.xy*uCell,q=p+.5*(vec2(noise(p*.45),noise(p*.45+9.))-.5);float d=abs(p.x-path(p.y)),half_=1.35+1.1*noise(vec2(p.y*.31,p.x>path(p.y)?3.:8.))*noise(vec2(p.y*.11,5.))*2.;
  float wall=smoothstep(half_,half_+2.6,d)*smoothstep(15.3,12.4,abs(p.x)),E=wall*(.16+3.5*loudAt(p))*(.30+1.05*ridged(q*.23+3.7));
  vec2 id=cell(p*2.3+.6*vec2(noise(p*3.),noise(p*3.+4.)));float block=hash(id+3.);
  o=vec4(E,exp((noise(p*1.7+20.)-.5)*1.5+(noise(p*6.+2.)-.5)*.9),mix(.9,1.75,block)*(.85+.3*noise(p*9.)),d<half_?.035*noise(p*.8)+.05*noise(vec2(d*1.3,p.y*.2)):-1.);}`);
  const FIRST = E.program(`uniform sampler2D uGround;out vec4 o;void main(){vec4 g=texelFetch(uGround,ivec2(gl_FragCoord.xy),0);o=vec4(g.w>=0.?g.w:g.x*.55+.05,.001,1.,0.);}`);
  const ERODE = E.program(EARTH + `
uniform sampler2D uOld,uGround;uniform float uCell,uDt;out vec4 o;
void main(){ivec2 c=ivec2(gl_FragCoord.xy),m=textureSize(uOld,0)-1;vec4 g=texelFetch(uGround,c,0);float h=texelFetch(uOld,c,0).r,A=uCell*uCell,S=0.,best=0.,to=h,far=uCell,cap=1e9;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){if(x==0&&y==0)continue;ivec2 q=clamp(c+ivec2(x,y),ivec2(0),m);vec4 n=texelFetch(uOld,q,0);float l=uCell*(x*y==0?1.:1.41421),s=(h-n.r)/l;
    if(s>0.){float s2=s*s;S+=s2*s2;}else{float s2=s*s;A+=n.g*s2*s2/max(n.b,s2*s2);}
    if(s>best){best=s;to=n.r;far=l;}}
  if(g.w>=0.||c.x==0||c.x==m.x){o=vec4(max(g.w,0.),A,1e9,0.);return;}
  // Low down the ground can only stand as steep as loose stones, and the higher, the steeper, so that towers rise out of long aprons.
  float stand=g.z*mix(.52,1.75,smoothstep(.10,.80,h/(g.x*.95+.25)));for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)if(x!=0||y!=0)cap=min(cap,texelFetch(uOld,clamp(c+ivec2(x,y),ivec2(0),m),0).r+stand*uCell*(x*y==0?1.:1.41421));
  // Beds of harder and softer rock lie on one another, a little tilted, so steps and ledges stay.
  vec2 p=ORG+gl_FragCoord.xy*uCell;float bed=(h+.10*p.x+.05*p.y+.10*noise(p*1.3))*5.5,hard=mix(.55,1.9,smoothstep(.25,.75,noise(vec2(bed,3.))));
  float F=uDt*g.y*hard*pow(A,.45)/far;h=(h+uDt*g.x*.20+F*to)/(1.+F);h=min(h,mix(h,cap,.65));o=vec4(h,A,max(S,1e-12),0.);}`);
  const FINER = E.program(EARTH + `uniform sampler2D uOld,uGround;uniform vec2 uRes;uniform float uCell;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes;vec4 a=texture(uOld,u),g=texelFetch(uGround,ivec2(gl_FragCoord.xy),0);vec2 p=ORG+gl_FragCoord.xy*uCell;o=vec4(g.w>=0.?g.w:a.r+uCell*.7*(noise(p/uCell*.37)-.5)*smoothstep(0.,.4,a.r),a.g,a.b,0.);}`);

  const store = (w, h, inner, levels, filter, wrap = gl.CLAMP_TO_EDGE) => { const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, levels, inner, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter === gl.NEAREST_MIPMAP_NEAREST ? gl.NEAREST : filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap); return tex; };
  const spent = [], into = (tex, w, h, level = 0) => { const fbo = gl.createFramebuffer(); spent.push(fbo); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, level); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('The land can not be stored.'); return {fbo, tex, w: w >> level, h: h >> level}; };
  let now = null; for (const [part, rounds, dt] of [[4, 340, .5], [2, 130, .3], [1, 46, .16]]) {
    const w = WIDE / part, h = LONG / part, cell = CELL * part, ground = into(store(w, h, gl.RGBA16F, 1, gl.NEAREST), w, h), two = [0, 1].map(() => into(store(w, h, gl.RGBA32F, 1, gl.LINEAR), w, h)); let k = 0;
    E.pass(GROUND, {uSound: sound, uSpan: S.duration, uSpeed: SPEED, uCell: cell}, ground); if (now) E.pass(FINER, {uOld: now.tex, uGround: ground.tex, uCell: cell}, two[0]); else E.pass(FIRST, {uGround: ground.tex}, two[0]);
    for (let i = 0; i < rounds; i++) { E.pass(ERODE, {uOld: two[k].tex, uGround: ground.tex, uCell: cell, uDt: dt}, two[1 - k]); k = 1 - k; if (i % 40 === 39) gl.flush(); }
    if (now) gl.deleteTexture(now.tex); gl.deleteTexture(ground.tex); gl.deleteTexture(two[1 - k].tex); now = two[k];
  }

  // A crest that is sharper than a square of the land would come out as a row of teeth, so it gets the width of two.
  const SOFTEN = E.program(`uniform sampler2D uFrom;out vec4 o;void main(){ivec2 c=ivec2(gl_FragCoord.xy),m=textureSize(uFrom,0)-1;float s=0.;const float W[3]=float[3](1.,2.,1.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)s+=W[x+1]*W[y+1]*texelFetch(uFrom,clamp(c+ivec2(x,y),ivec2(0),m),0).r;o=vec4(s/16.);}`);
  const LIGHT = E.program(`uniform sampler2D uHigh;uniform vec2 uRes;uniform vec3 uSun;out vec4 o;const float CELL=${CELL.toFixed(5)};
float H(vec2 q){return texture(uHigh,q/uRes).r;}
void main(){vec2 q=gl_FragCoord.xy;float h=H(q);vec2 g=vec2(H(q+vec2(1,0))-H(q-vec2(1,0)),H(q+vec2(0,1))-H(q-vec2(0,1)))/(2.*CELL);vec2 d=normalize(uSun.xz);float rise=uSun.y/length(uSun.xz),open=1.,s=1.2;
  for(int i=0;i<64;i++){float up=h+.004+rise*s*CELL-H(q+d*s);open=min(open,.5+up/(s*CELL)*9.);s*=1.07;s+=.5;if(open<0.)break;}
  o=vec4(h,g,clamp(open,0.,1.));}`);
  const HIGHEST = E.program(`uniform sampler2D uFrom;uniform int uLevel;out vec4 o;void main(){ivec2 c=ivec2(gl_FragCoord.xy),m=textureSize(uFrom,max(uLevel,0))-1;float h=-9.;for(int k=0;k<4;k++){ivec2 q=(uLevel<0?c:c*2)+ivec2(k&1,k>>1);h=max(h,texelFetch(uFrom,min(q,m),max(uLevel,0)).r);}o=vec4(h);}`);
  const WET = E.program(`uniform sampler2D uFrom;out vec4 o;void main(){o=vec4(clamp(log2(texelFetch(uFrom,ivec2(gl_FragCoord.xy),0).g/.0009)/14.,0.,1.));}`);
  const raw = store(WIDE, LONG, gl.R32F, 1, gl.LINEAR), land = store(WIDE, LONG, gl.RGBA16F, LEVELS, gl.LINEAR_MIPMAP_LINEAR), top = store(WIDE, LONG, gl.R32F, LEVELS, gl.NEAREST_MIPMAP_NEAREST), wet = store(WIDE, LONG, gl.R8, LEVELS, gl.LINEAR_MIPMAP_LINEAR), on = (t, l) => into(t, WIDE, LONG, l);
  E.pass(SOFTEN, {uFrom: now.tex}, on(raw)); E.pass(LIGHT, {uHigh: raw, uSun: sun}, on(land)); E.pass(WET, {uFrom: now.tex}, on(wet)); for (const t of [land, wet]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
  E.pass(HIGHEST, {uFrom: raw, uLevel: -1}, on(top)); for (let k = 1; k < LEVELS; k++) { gl.bindTexture(gl.TEXTURE_2D, top); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, k - 1); E.pass(HIGHEST, {uFrom: top, uLevel: k - 1}, on(top, k)); } gl.bindTexture(gl.TEXTURE_2D, top); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, LEVELS - 1);
  spent.forEach(f => gl.deleteFramebuffer(f)); for (const t of [raw, now.tex]) gl.deleteTexture(t);
  return {land, top, wet, sun, SPEED, WIDE, LONG, CELL, ORG, LEVELS, store, into, path: z => 2.3 * Math.sin(z * .19 + .4) + .85 * Math.sin(z * .43 + 1.9)};
};
