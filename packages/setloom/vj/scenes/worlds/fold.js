/* SPDX-License-Identifier: AGPL-3.0-only */
// FOLD. One sheet of heavy cotton paper, white in front and coloured behind, over a ground of the same white. A note is a cut: its tongue of paper
// stands up from its hinge, shows the colour of its back and throws a shadow. A phrase has its own way of cutting. When the music stops the sheet
// lies flat again, and nothing is left on it.
Kit.worlds.fold = {title: 'Paper', paper: 'white', make(E, K) {
  const {gl} = E, {BAR, BEAT, V, clamp, mix, look} = Core, {hash, ease} = Kit, WIDE = 1.74, HIGH = 1.10, MOST = 1024, ROWS = 18, RIM = 360;
  const LOOKS = {
    white: {front: 'f1ede4', back: 'e8421c', ground: 'ece8df'}, ink: {front: '20347e', back: 'efe9dc', ground: '1c2f74'}, clay: {front: 'c9532f', back: 'f0dccb', ground: 'c24d2a'},
  };

  // ---- Everything is placed by its number. A tongue is flat across and bends along its length: sharply at the hinge, then in a curl.
  const PAPER = `
uniform sampler2D uFlaps;uniform mat4 uCam;const float THICK=.0095,GAP=.062;
struct Flap{vec2 at;float turn,len,wide,a,b,bend,lift,curl,seed,glow;};
Flap flap(int i){vec4 p=texelFetch(uFlaps,ivec2(0,i),0),q=texelFetch(uFlaps,ivec2(1,i),0),r=texelFetch(uFlaps,ivec2(2,i),0);return Flap(p.xy,p.z,p.w,q.x,q.y,q.z,q.w,r.x,r.y,r.z,r.w);}
float reach(Flap f,float v){return f.wide*pow(max(1.-pow(v,f.a),0.),f.b);}
vec2 spun(Flap f,vec2 p){float c=cos(f.turn),s=sin(f.turn);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
// Where a point of the tongue is, and which way it faces. open = 0 is the tongue lying in its own hole.
vec3 on(Flap f,float u,float v,float open,out vec3 n){float y=0.,z=0.,h=v/10.,ph=0.;for(int i=0;i<10;i++){float q=(float(i)+.5)*h;ph=open*(f.lift*smoothstep(0.,.11,q)+f.curl*q);y+=cos(ph)*h;z+=sin(ph)*h;}
ph=open*(f.lift*smoothstep(0.,.11,v)+f.curl*v);n=vec3(spun(f,vec2(0.,-sin(ph))),cos(ph));return vec3(f.at+spun(f,vec2(u*reach(f,v)+f.bend*v*v*f.len,y*f.len)),z*f.len);}
// Steps are small at the hinge, where the paper breaks, and at the tip, where its outline is round.
float along(int k){float q=float(k-5)/${ROWS - 5}.;return k<5?float(k)*.028:.14+.86*(1.-pow(max(1.-q,0.),1.9));}
const vec2 QUAD[6]=vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
float rough(float a){return .0075*sin(a*37.)*sin(a*11.+1.)+.0055*sin(a*83.+2.)+.0035*sin(a*171.)+.002*sin(a*397.);}
// The outline of the sheet, torn as handmade paper is.
vec2 torn(float k){float s=fract(k)*4.,e=fract(s);int side=int(s);vec2 h=vec2(${WIDE},${HIGH}),p=side==0?vec2(-h.x+2.*h.x*e,-h.y):side==1?vec2(h.x,-h.y+2.*h.y*e):side==2?vec2(h.x-2.*h.x*e,h.y):vec2(-h.x,h.y-2.*h.y*e);vec2 q=normalize(p/h/h);return p-q*(.010+rough(k*6.2832*4.));}
`;
  const HOLE = PAPER + `void main(){Flap f=flap(gl_InstanceID);vec2 q=QUAD[gl_VertexID%6];vec3 n;vec3 p=on(f,q.x*2.-1.,along(gl_VertexID/6+int(q.y)),0.,n);gl_Position=f.lift<.004?vec4(2.,2.,2.,1.):uCam*vec4(p,1.);}`;
  const SHEET = PAPER + `out vec3 vP,vN;out vec2 vT;flat out float vK,vG;uniform float uSide;void main(){int seg=gl_VertexID/3,c=gl_VertexID%3;vec2 p=c==0?vec2(0.):torn(float(seg+c-1)/${RIM}.);vP=vec3(p,-uSide*THICK);vN=vec3(0.,0.,1.);vT=p;vK=0.;vG=0.;gl_Position=uCam*vec4(vP,1.);}`;
  const SOLID = PAPER + `out vec3 vP,vN;out vec2 vT;flat out float vK,vG;uniform float uKind;
void main(){vN=vec3(0.,0.,1.);vG=0.;int id=gl_VertexID;
  if(uKind<.5){vec2 q=QUAD[id]*2.-1.;vP=vec3(q*vec2(16.,16.),-GAP);vK=3.;vT=vP.xy+7.3;}                                      // The ground.
  else if(uKind<1.5){vec2 q=QUAD[id%6];vec2 a=torn(float(id/6)/${RIM}.),b=torn(float(id/6+1)/${RIM}.),p=q.x<.5?a:b,d=normalize(b-a);vP=vec3(p,-THICK*q.y);vN=vec3(d.y,-d.x,0.);vK=2.;vT=p;}   // The torn edge.
  else{Flap f=flap(gl_InstanceID);vG=f.glow;const int F=${ROWS * 6};int part=id/F;vec2 q=QUAD[id%6];int row=(id%F)/6;float v=along(row+int(q.y)),open=1.;vec3 n;
    if(part<2){float s=q.x*2.-1.;vP=on(f,s,v,1.,n);float side=part==0?1.:-1.;vP-=n*THICK*(part==0?0.:1.);vN=n*side;vK=part==0?0.:1.;vT=f.at+spun(f,vec2(s*reach(f,v)+f.bend*v*v*f.len,v*f.len))+(part==0?0.:3.1);}
    else{open=part<4?1.:0.;float s=part%2==0?-1.:1.;v=along(row+int(q.x));vP=on(f,s,v,open,n);float e=.012;vec3 m,t=on(f,s,min(v+e,1.),open,m)-on(f,s,max(v-e,0.),open,m);vN=normalize(cross(t,n))*s*(open>.5?1.:-1.);vP-=n*THICK*q.y;vK=2.;vT=vP.xy;}   // The cut edge of the tongue, and of the hole it left.
    if(f.lift<.004){gl_Position=vec4(2.,2.,2.,1.);return;}}
  gl_Position=uCam*vec4(vP,1.);}`;
  const DARK = `void main(){}`;
  // Seen from straight above: how high the paper stands, and how much of its colour every hole gives back.
  const ABOVE = `in vec3 vP,vN;in vec2 vT;flat in float vK,vG;uniform float uWhat;uniform vec3 uBack;out vec4 o;void main(){o=vec4(0.,0.,0.,vP.z);}`, GLOW = `uniform vec3 uBack;flat in float vG;out vec4 o;void main(){o=vec4(uBack*vG,-.062);}`;
  const HOLEGLOW = PAPER + `flat out float vG;void main(){Flap f=flap(gl_InstanceID);vec2 q=QUAD[gl_VertexID%6];vec3 n;vec3 p=on(f,q.x*2.-1.,along(gl_VertexID/6+int(q.y)),0.,n);vG=f.glow;gl_Position=f.lift<.004?vec4(2.,2.,2.,1.):uCam*vec4(p,1.);}`;

  // ---- The light: one long lamp low on the left, a pale room, and what paper gives to paper.
  const SHADE = Kit.GLSL + `in vec3 vP,vN;in vec2 vT;flat in float vK,vG;out vec4 o;uniform sampler2D uLampMap,uTop,uFibre;uniform mat4 uLamp;uniform vec3 uSun,uEye,uFront,uBack,uGround,uKey,uSky;uniform vec4 uTopBox;uniform vec3 uLampSize;uniform float uFocus,uAperture;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float shadow(vec3 p){vec4 q=uLamp*vec4(p,1.);vec3 u=q.xyz*.5+.5;if(any(greaterThan(abs(u.xy-.5),vec2(.498))))return 1.;float turn=ign(gl_FragCoord.xy)*6.2832,n=0.,s=0.;vec2 wide=vec2(.060)/uLampSize.xy;
for(int i=0;i<14;i++){float r=sqrt((float(i)+.5)/14.),a=float(i)*2.39996+turn;float d=textureLod(uLampMap,u.xy+wide*r*vec2(cos(a),sin(a)),0.).r;if(d<u.z){s+=d;n+=1.;}}
if(n<.5)return 1.;float gap=(u.z-s/n)*uLampSize.z*2.;vec2 w=max(vec2(gap*.125),vec2(.0016))/uLampSize.xy;s=0.;for(int i=0;i<30;i++){float r=sqrt((float(i)+.5)/30.),a=float(i)*2.39996+turn;s+=step(u.z,textureLod(uLampMap,u.xy+w*r*vec2(cos(a),sin(a)),0.).r);}return s/30.;}
void main(){
  vec3 n=normalize(vN),v=normalize(uEye-vP);int kind=int(vK+.5);
  vec4 f=texture(uFibre,vT*2.9),f2=texture(uFibre,vT*1.1+.37);vec3 col=kind==0?uFront:kind==1?uBack:kind==2?vec3(.95,.935,.90):abs(vP.x)<${WIDE - .09}&&abs(vP.y)<${HIGH - .09}?uBack:uGround;                                      // Under the sheet lies a second one.
 
  if(kind!=2){vec2 d=(f.xy-.5)*.52+(f2.xy-.5)*.16;vec3 t=abs(n.z)>.6?vec3(1.,0.,0.):vec3(0.,0.,1.),b=normalize(cross(n,t));t=cross(b,n);n=normalize(n+t*d.x+b*d.y);col*=.935+.11*f.z+.04*(f2.z-.5);}else col*=.90+.16*f.z;
  float nl=dot(n,uSun),here=shadow(vP+normalize(vN)*.0035*sign(dot(normalize(vN),uSun))+uSun*.004);
  vec2 top=(vP.xy-uTopBox.xy)/uTopBox.zw*.5+.5;float occ=0.;vec3 near=vec3(0.);for(int i=1;i<7;i++){float l=float(i),r=exp2(l)*uTopBox.w*2./float(textureSize(uTop,0).y);vec4 h=textureLod(uTop,top,l);occ+=clamp((h.a-vP.z)/(r*1.1+.004),0.,1.)*(i<3?.16:.24);near+=h.rgb*(i<3?.10:.20);}
  float open=exp(-occ*1.35),up=n.z*.5+.5;
  vec3 c=col*uKey*max(nl,0.)*here;
  c+=col*uSky*mix(.42,1.,up)*open;
  c+=col*uFront*uKey*.20*(1.-up)*mix(.5,1.,open);                                                                       // The lit sheet lights what hangs over it.
  c+=col*near*uKey*(kind==0?.17:kind==3?.35:kind==2?.09:.4);                                                                     // The coloured backs tint what is near them.
  if((kind==0||kind==1)&&vG>0.&&nl<0.){vec3 through=uFront*mix(vec3(1.,.90,.78),uBack,.30);c+=through*uKey*(-nl)*here*.24;}                      // Light that comes through the paper.
  if(kind==2)c+=col*uKey*.20;                                                                                          // Light runs into the pulp and comes out at the cut.
  float shine=pow(max(dot(reflect(-v,n),uSun),0.),9.)*.030*here;c+=uKey*shine;
  float L=luma(c);if(L>.52)c*=(.52+.50*(1.-exp(-(L-.52)/.50)))/L;                                                             // Film keeps the white of the paper from burning out.
  float far=length(uEye-vP);o=vec4(c,clamp((far-uFocus)/far*uAperture,-1.,1.));}`;
  // The surface: long fibres laid in all directions, pressed and fluffy. xy is its slope, z how pale it is.
  const FIBRE = Kit.GLSL + `uniform vec2 uRes;out vec4 o;float wrap(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=mod(i,n),b=mod(i+1.,n);return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y);}
float strand(vec2 p){float s=0.;for(int k=0;k<3;k++){float n=k==0?11.:k==1?19.:31.;vec2 u=p*n,c=floor(u);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)for(int m=0;m<2;m++){vec2 g=c+vec2(x,y),id=mod(g,n)+float(k)*41.+float(m)*17.;vec2 h=hash2(id),e=hash2(id+9.7);float a=h.x*6.2832,b=(e.x-.5)*2.2;vec2 d=u-g-e;d=mat2(cos(a),-sin(a),sin(a),cos(a))*d;d.y+=b*d.x*d.x*.5;float l=.55+.4*h.y;s+=exp(-pow(d.y/(.030+.018*e.y),2.))*smoothstep(l,l*.7,abs(d.x))*(.35+.65*h.y);}}return s;}
float tall(vec2 p){return strand(p)*.42+wrap(p*90.,90.)*.30+wrap(p*37.,37.)*.34+wrap(p*210.,210.)*.20+wrap(p*13.,13.)*.25;}
void main(){vec2 p=gl_FragCoord.xy/uRes,e=vec2(1./uRes.x,0.);float h=tall(p),x=tall(p+e.xy),y=tall(p+e.yx);o=vec4(.5-(x-h)*2.6,.5-(y-h)*2.6,clamp(h*.62,0.,1.),1.);}`;

  const P = {hole: E.program(DARK, HOLE), dark: E.program(DARK, SOLID), darkSheet: E.program(DARK, SHEET), solid: E.program(SHADE, SOLID), sheet: E.program(SHADE, SHEET), high: E.program(ABOVE, SOLID), highSheet: E.program(ABOVE, SHEET), glow: E.program(GLOW, HOLEGLOW), fibre: E.program(FIBRE)};
  const fibre = (() => { const N = 1024, tex = E.texture(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null), fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); E.pass(P.fibre, {}, {fbo, w: N, h: N}); gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic'); if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.deleteFramebuffer(fbo); return tex; })();
  const flaps = new Float32Array(MOST * 3 * 4), flapTex = E.texture(3, MOST, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST);
  // A target with a depth that can be read and a stencil for the holes.
  const mapOf = N => { const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH24_STENCIL8, N, N); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); return {fbo, tex, w: N, h: N}; };
  const lampMap = mapOf(2048), above = E.target(640, 448); gl.bindTexture(gl.TEXTURE_2D, above.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const T = Kit.sized((w, h) => { const fbo = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH24_STENCIL8, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, d); return {fine: {fbo, w, h, free() { gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); gl.deleteFramebuffer(fbo); }}, flat: E.target(w, h)}; });

  // ---- How a sheet is cut: five ways, each a finished design that covers the sheet. A cut is [x, y, turn, length, half width, shape a, shape b, bend,
  // how far it may stand up, and curl].
  const EDGE = [WIDE - .20, HIGH - .16], within = (x, y, m = 0) => Math.abs(x) < EDGE[0] - m && Math.abs(y) < EDGE[1] - m, wave = (x, y) => .5 + .5 * Math.sin(x * 1.25 + .7 * Math.sin(y * 1.9) + y * .8);
  const CUTS = [
    // Plumage, in staggered rows like the breast of a bird.
    () => { const out = []; for (let j = 0, y = -EDGE[1] + .02; y < EDGE[1] - .10; j++, y += .098) for (let x = -EDGE[0] + (j % 2 ? .056 : 0); x < EDGE[0]; x += .112) { const k = wave(x, y); if (within(x, y + .1)) out.push([x, y, -.42 + .62 * k, .150 + .022 * k, .047, 1.7, .62, .05, .80, 1.0]); } return out; },
    // Shutters: tall and narrow, in four storeys.
    () => { const out = [], H = [.36, .60, .27, .47], gap = .062; let y = -EDGE[1]; for (const h of H) { const k = h * (2 * EDGE[1] - gap * 3) / 1.70; for (let x = -EDGE[0]; x < EDGE[0] - .03; x += .0545) out.push([x, y + k / 2, -Math.PI / 2, .0430, k / 2, 9000, .5, 0, 1.10, .22]); y += k + gap; } return out; },
    // A wing: arcs of feathers round one corner, longer the further out they stand.
    () => { const out = [], X = -EDGE[0] - .10, Y = -EDGE[1] - .10; for (let j = 0, r = .30; r < 3.5; j++) { const L = .095 + .050 * Math.min(r, 2.4), W = .027 + .013 * r, step = W * 2.18 / r; for (let a = .045 + (j % 2) * step / 2; a < 1.55; a += step) { const x = X + r * Math.cos(a), y = Y + r * Math.sin(a); if (within(x, y, .01) && within(x + L * Math.cos(a), y + L * Math.sin(a), -.02)) out.push([x, y, a - Math.PI / 2, L, W, 1.9, .58, -.06, .74, .95]); } r += L * .78; } return out; },
    // Windows on their corners. Each is cut crosswise, and its four points turn out.
    () => { const out = [], S = .205; for (let i = -14; i < 15; i++) for (let j = -14; j < 15; j++) { const x = (i - j) * S * .7071 * 1.055, y = (i + j) * S * .7071 * 1.055; if (within(x, y, .115)) for (let k = 0; k < 4; k++) { const q = k * Math.PI / 2 + Math.PI / 4; out.push([x + Math.sin(q) * S / 2, y - Math.cos(q) * S / 2, q, S / 2 * .97, S / 2 * .95, 1, 1, 0, 1.30, .60]); } } return out; },
    // Reeds in a current: thin crescents, each lying the way the water runs.
    () => { const out = []; for (let j = 0, y = -EDGE[1] + .03; y < EDGE[1] - .12; j++, y += .128) for (let i = 0, x = -EDGE[0] + (j % 3) * .031; x < EDGE[0]; i++, x += .093) { const a = .70 * Math.sin(x * 1.5 + y * 1.0 + .5) + .42 * Math.sin(y * 2.3 - x * .7), l = .21 + .035 * hash(i * 7 + j * 13); if (within(x - Math.sin(a) * l, y + l * Math.cos(a), -.03)) out.push([x, y, a, l, .0245, 1.25, .75, .26 * Math.sin(x * 2.0 + y), .72, 1.05]); } return out; },
  ].map(make => make().slice(0, MOST));
  const SPAN = {}; for (const r in K.by) { const p = K.by[r].notes.map(n => n[2]); SPAN[r] = [Math.min(...p), Math.max(...p) + .01]; }
  // What a note does to the paper. A drum is a gust that runs across the sheet; everything that has a pitch lifts the place where it belongs.
  // [reach, strength, how long it stands after its end, bars it takes to cross the sheet]
  const TOUCH = {run: [.075, 1.0, .55, 1], tick: [.060, .62, .30, 1], line: [.20, 1.05, 1.1, 2], answer: [.17, 1.0, .9, 2], chord: [.34, .60, 1.3, 4], hold: [.62, .50, 1.6, 4], low: [.40, .55, .5, 2]};
  const touches = (t, s) => { const from = K.cuts[s.sec] * BAR - .02, out = []; for (const role in TOUCH) { if (!K.by[role]) continue; const [reach, force, tail, bars] = TOUCH[role]; for (const n of K.last(role, t, 26)) { const age = t - n[0], after = Math.max(0, age - Math.min(n[1], 3)); if (n[0] < from || after > tail * 4) continue;
      const p = (n[2] - SPAN[role][0]) / (SPAN[role][1] - SPAN[role][0]), across = (n[0] / BAR / bars) % 1, x = -1.45 + 2.9 * (role === 'low' ? .15 + .7 * p : across), y = role === 'low' ? -.62 : role === 'tick' ? .72 - .5 * hash(Math.round(n[0] * 8)) : -.74 + 1.48 * p, up = 1 - Math.exp(-age * 12) * Math.cos(age * 16);
      out.push([x, y, 1 / (reach * reach), force * (.55 + .45 * n[3] / 127) * up * Math.exp(-after / tail)]); } } return out; };
  const gusts = t => [['beat', 5.2, .30, 1], ['snap', 6.5, .34, -1]].flatMap(([role, speed, force, way]) => K.by[role] ? K.last(role, t, 3).map(n => [(t - n[0]) * speed - 1.9, force * (.5 + .5 * n[3] / 127) * Math.exp(-(t - n[0]) * 2.2), way]) : []);

  function cut(t, s) {
    const all = CUTS[(s.sec * 2 + s.part) % CUTS.length], from = K.cuts[s.sec] * BAR, to = (K.cuts[s.sec + 1] ?? 1e9) * BAR, touch = touches(t, s), gust = gusts(t);
    // The whole field breathes with the parts that hold their notes, and lies flat when nothing plays.
    const breath = .30 * Math.min(1, K.full(t) * 1.6) + .55 * K.slow('hold', t, 1.6) + .45 * K.slow('chord', t, 1.2) + .35 * K.slow('low', t, .8); let n = 0;
    for (const c of all) {
      const [x, y] = c, late = (x / WIDE + 1) * .5; let k = breath * (.16 + .34 * (.5 + .5 * Math.sin(x * 2.1 - y * 1.4 - t * .55 + 1.6 * Math.sin(y * 1.3 + t * .21))));
      for (const [a, b, r, f] of touch) { const d = ((x - a) ** 2 + (y - b) ** 2) * r; if (d < 5) k += f * Math.exp(-d); }
      for (const [at, f, way] of gust) { const d = (way * x + .25 * y - at) * 4.5; if (d > -5 && d < 5) k += f * Math.exp(-d * d); }
      k = 1.12 * (1 - Math.exp(-k * 1.15)) * ease((t - from - late * BEAT) / (BEAT * .8) + .15) * ease((to - t - .02 - BEAT * .8 * (1 - late)) / (BEAT * .9)); const lift = c[8] * k, curl = c[9] * k;
      flaps.set([c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], Math.max(lift, .0045), curl, n, clamp(Math.sin(Math.min(1.5, lift + curl * .5)))], n++ * 12);
    }
    return n;
  }

  // ---- Where one stands. [aim x, aim y, distance, lean from upright, turn, lens in degrees, aperture], at the start and at the end of a phrase.
  const VIEWS = [
    [[0, -.02, 5.3, .26, -.08, 27, .35], [.03, -.02, 4.95, .34, .03, 27, .35]],
    [[-.50, -.22, 2.35, .80, .42, 28, 1.0], [.10, -.14, 2.25, .86, .22, 28, 1.0]],
    [[.25, .10, 3.0, .22, .18, 26, .5], [-.10, .04, 2.75, .30, .30, 26, .5]],
    [[.55, .02, 1.45, 1.00, -.60, 27, 1.5], [.05, .10, 1.40, 1.04, -.36, 27, 1.5]],
  ];
  const lens = (fov, asp, near, far) => { const f = 1 / Math.tan(fov * Math.PI / 360); return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]); };
  const times = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

  return {fps: 60, draw(t, w, h) {
    const {fine, flat} = T(w, h), s = K.shot(t), L = LOOKS[Kit.worlds.fold.paper] ?? LOOKS.white, [front, back, ground] = Kit.hex(`${L.front} ${L.back} ${L.ground}`), asp = w / h, count = cut(t, s);
    gl.bindTexture(gl.TEXTURE_2D, flapTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, MOST, gl.RGBA, gl.FLOAT, flaps);
    const [a, b] = VIEWS[(s.sec + s.part * 3) % VIEWS.length], g = a.map((v, i) => mix(v, b[i], s.u)), [ax, ay, away, lean, turn, fov, aperture] = g, far = away * clamp(1.45 / asp * (away > 3 ? 1.12 : .8), 1, 1.22), aim = [ax, ay, .04], eye = [ax + far * Math.sin(lean) * Math.sin(turn), ay - far * Math.sin(lean) * Math.cos(turn), .04 + far * Math.cos(lean)];
    // The camera of the kit keeps y upright, so the sheet is seen with its own y as up.
    const f = V.norm(V.sub(aim, eye)), r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f), view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -V.dot(r, eye), -V.dot(u, eye), V.dot(f, eye), 1]), cam = times(lens(fov, asp, .2, 24), view);
    // What the picture shows of the sheet, for the lamp and for the look from above.
    const k = Math.tan(fov * Math.PI / 360), seen = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const d = V.add(V.add(f, V.mul(r, x * k * asp)), V.mul(u, y * k)), q = d[2] < -.05 ? -eye[2] / d[2] : 9; return [eye[0] + d[0] * q, eye[1] + d[1] * q]; }), lim = (v, m) => clamp(v, -m, m), x0 = lim(Math.min(...seen.map(p => p[0])) - .18, WIDE + .35), x1 = lim(Math.max(...seen.map(p => p[0])) + .18, WIDE + .35), y0 = lim(Math.min(...seen.map(p => p[1])) - .18, HIGH + .35), y1 = lim(Math.max(...seen.map(p => p[1])) + .18, HIGH + .35);
    const box = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2], sun = V.norm([-.80 + .08 * Math.sin(t * .05), .40 + .08 * Math.cos(t * .043), .56]), side = V.norm(V.cross([0, 0, 1], sun)), rise = V.cross(sun, side), dots = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [-.07, .34].map(z => [V.dot(side, [x, y, z]), V.dot(rise, [x, y, z]), V.dot(sun, [x, y, z])])), lo = [0, 1, 2].map(i => Math.min(...dots.map(d => d[i]))), hi = [0, 1, 2].map(i => Math.max(...dots.map(d => d[i]))), half = hi.map((v, i) => (v - lo[i]) / 2), mid = hi.map((v, i) => (v + lo[i]) / 2);
    const lamp = new Float32Array(16); for (let c = 0; c < 3; c++) { lamp[c * 4] = side[c] / half[0]; lamp[c * 4 + 1] = rise[c] / half[1]; lamp[c * 4 + 2] = -sun[c] / half[2]; } lamp[12] = -mid[0] / half[0]; lamp[13] = -mid[1] / half[1]; lamp[14] = mid[2] / half[2]; lamp[15] = 1;
    const top = new Float32Array([1 / box[2], 0, 0, 0, 0, 1 / box[3], 0, 0, 0, 0, -.5, 0, -box[0] / box[2], -box[1] / box[3], 0, 1]), F = ROWS * 6, all = {uFlaps: flapTex};
    const go = (p, v, n, many = 1) => { if (!many) return; p.set({...all, ...v}); gl.drawArraysInstanced(gl.TRIANGLES, 0, n, many); }, onto = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbo); gl.viewport(0, 0, o.w, o.h); };
    // The holes are drawn into the stencil, and the sheet everywhere else.
    const holes = (camera, draw) => { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.REPLACE, gl.REPLACE); gl.disable(gl.DEPTH_TEST); gl.colorMask(false, false, false, false); go(P.hole, {uCam: camera}, F, count); gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); draw(); gl.disable(gl.STENCIL_TEST); };
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0);
    onto(lampMap); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); holes(lamp, () => go(P.darkSheet, {uCam: lamp, uSide: 0}, RIM * 3)); go(P.dark, {uCam: lamp, uKind: 2}, F * 2, count);
    // From above: holes first, then whatever stands higher.
    onto(above); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, -.062); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0, 0, 0, 0); go(P.highSheet, {uCam: top, uSide: 0}, RIM * 3); go(P.glow, {uCam: top, uBack: back}, F, count); gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.FUNC_ADD, gl.MAX); gl.blendFuncSeparate(gl.ZERO, gl.ONE, gl.ONE, gl.ONE); go(P.high, {uCam: top, uKind: 2}, F, count); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindTexture(gl.TEXTURE_2D, above.tex); gl.generateMipmap(gl.TEXTURE_2D);
    const light = {uCam: cam, uLamp: lamp, uLampMap: lampMap.tex, uTop: above.tex, uFibre: fibre, uTopBox: box, uLampSize: half, uSun: sun, uEye: eye, uFront: front, uBack: back, uGround: ground, uKey: [1.66, 1.58, 1.47], uSky: [.27, .287, .315], uFocus: V.len(V.sub(eye, aim)), uAperture: aperture * 2.2};
    onto(fine); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); holes(cam, () => go(P.sheet, {...light, uSide: 0}, RIM * 3)); go(P.solid, {...light, uKind: 1}, RIM * 6); go(P.solid, {...light, uKind: 2}, F * 6, count); go(P.solid, {...light, uKind: 0}, 6);
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fine.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    return {tex: flat, coc: aperture > .6 ? .016 : 0, bloom: .05, gain: 1.10, vig: .20, pale: 1, grain: .014};
  }};
}};
