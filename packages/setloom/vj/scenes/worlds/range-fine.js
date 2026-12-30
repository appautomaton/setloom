/* SPDX-License-Identifier: AGPL-3.0-only */
// RANGE, the fine one. The song as a country one flies through. Ahead lies the future: the mountains are as high as the music will be loud, and the
// valley leads through this very second. So a drop stands on the horizon before it is heard. range-land.js makes the country, and this file prints it in
// one ink, like the photogravures of the first climbers. The nearer the ground, the finer the breaks one sees in the rock and the wind ridges on the snow.
Kit.worlds['range-fine'] = {title: 'Range', ink: 'black', make(E, K) {
  const {gl} = E, {V, clamp, mix} = Core, L = Kit.land(E, K), {WIDE, LONG, CELL, ORG, LEVELS, SPEED, path} = L, FAR = 42, SIDE = 1024;
  const INKS = {black: '08090b 3a4145 a2a8aa f3efe4', sepia: '0e0704 53382a b69f88 f5ebda', indigo: '040a18 23406a 93a9c0 f0efe8'};

  // ---- Two tiles that repeat without a seam: broken rock, and snow that the wind has cut. Height, slope in both ways, and tone.
  const TILE = `uniform vec2 uRes;out vec4 o;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float n(vec2 p,vec2 per){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x),mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+vec2(1,1),per)),f.x),f.y);}
`, MAIN = `void main(){vec2 u=gl_FragCoord.xy/uRes,e=vec2(1./uRes.x,0.);vec2 a=high(u);o=vec4(a.x,(high(u+e).x-high(u-e).x)/(2.*e.x),(high(u+e.yx).x-high(u-e.yx).x)/(2.*e.x),a.y);}`;
  // Every piece of rock is a plane of its own, tilted by chance, and it ends where the next one begins. Large pieces carry smaller ones. Beds run across.
  // The step from one piece to the next is as steep as it gets, but no steeper, or one would see a net of black lines and not the pieces.
  const ROCK = E.program(TILE + `
vec3 piece(vec2 u,vec2 per,float s){vec2 p=u*per,i=floor(p),f=p-i;float d=9.,b=9.;vec3 r=vec3(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(x,y),c=mod(i+o,per)+s,q=o+.15+.7*h2(c)-f;float k=max(abs(q.x+.35*q.y),abs(q.y-.2*q.x))+.25*length(q);if(k<d){b=d;d=k;vec2 t=h2(c+7.)-.5;r=vec3(h1(c+3.)*.8+dot(q,t)*2.6,0.,h1(c+9.));}else if(k<b)b=k;}r.y=b-d;return r;}
vec2 high(vec2 u){vec2 w=u+.012*vec2(n(u*7.,vec2(7.)),n(u*7.+3.,vec2(7.)));w+=.0035*vec2(n(u*31.,vec2(31.)),n(u*31.+3.,vec2(31.)));vec3 a=piece(w,vec2(5.,8.),0.),b=piece(w,vec2(13.,21.),20.),c=piece(w,vec2(34.,55.),50.),d=piece(w,vec2(89.,144.),90.);
  float bed=n(vec2(w.x*3.,w.y*19.),vec2(3.,19.)),line=n(vec2(w.x*5.,w.y*61.),vec2(5.,61.));float h=.110*a.x+.030*b.x+.0070*c.x+.0016*d.x+.020*bed+.003*line;
  return vec2(h,.42*bed+.22*b.z+.2*c.z+.16*line);}` + MAIN.replace('a.y);}', 'a.y);o.yz*=1.5/max(1.5,length(o.yz));}'));
  const SNOW = E.program(TILE + `
float cut(vec2 p,vec2 per){float a=n(p,per),r=1.-abs(2.*a-1.);return r*r;}
vec2 high(vec2 u){vec2 w=u+.03*vec2(n(u*5.,vec2(5.)),n(u*5.+2.,vec2(5.)));float a=n(w*vec2(3.,7.),vec2(3.,7.)),b=cut(w*vec2(6.,23.)+3.,vec2(6.,23.)),c=cut(w*vec2(15.,53.)+9.,vec2(15.,53.)),d=n(u*vec2(90.,190.),vec2(90.,190.)),m=smoothstep(.38,.78,n(u*4.+7.,vec2(4.))*.7+.3*n(u*9.+7.,vec2(9.)));
  return vec2(.036*a+(.0115*b+.0040*c)*(.04+.96*m*m)+.0006*d,m);}` + MAIN);
  const tile = p => { const t = L.store(SIDE, SIDE, gl.RGBA16F, 11, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT), wide = gl.getExtension('EXT_texture_filter_anisotropic'), to = L.into(t, SIDE, SIDE); E.pass(p, {}, to); gl.bindTexture(gl.TEXTURE_2D, t); if (wide) gl.texParameterf(gl.TEXTURE_2D, wide.TEXTURE_MAX_ANISOTROPY_EXT, 4); gl.generateMipmap(gl.TEXTURE_2D); gl.deleteFramebuffer(to.fbo); return t; }, rock = tile(ROCK), snow = tile(SNOW);

  const VIEW = E.program(Kit.GLSL + `
uniform vec2 uRes;uniform sampler2D uLand,uWet,uRock,uSnow;uniform highp sampler2D uTop;uniform vec3 uEye,uF,uR,uU,uSun,uInk[4];uniform float uTan,uT,uMist,uLamp;out vec4 o;
const vec2 SIZE=vec2(${WIDE}.,${LONG}.),ORG=vec2(${ORG.map(v => v.toFixed(4)).join()});const float CELL=${CELL.toFixed(5)};
float px;
// Banks of mist lie in the valleys and drift. Some looks along the ray find them between the ranges.
float bank(vec3 p){float n=noise(p.xz*.42+vec2(uT*.035,-uT*.02))*.65+noise(p.xz*1.13+vec2(-uT*.05,uT*.03))*.35;float top_=uMist*(.10+.95*n);return exp(-max(p.y-top_*.55,0.)*(5.2-1.6*n))*(.15+1.1*n*n);}
float mist(vec3 a,vec3 d,float t){float s=0.;for(int i=0;i<5;i++){float k=(float(i)+.6)/5.;k*=k;float q=k*t;s+=bank(a+d*q)*(2.*sqrt(k)/5.)*smoothstep(1.5,7.,q);}return s*t;}
float sky(vec3 d){float up=d.y+.05*(fbm(d.xz/max(d.y+.35,.1)*1.6+uT*.004)-.5);return .80-.30*smoothstep(-.02,.62,up)+.10*exp(-max(d.y,0.)*9.);}
float shade(vec3 p,vec3 d,float t){
  vec2 uv=(p.xz-ORG)/CELL/SIZE;float lod=log2(max(t*px/CELL*1.1,.5));vec4 M=textureLod(uLand,uv,max(lod,0.)),B=textureLod(uLand,uv,max(lod+1.,2.2));float broad=textureLod(uLand,uv,max(lod,4.2)).r,wet=textureLod(uWet,uv,max(lod,.6)).r;
  vec3 n=normalize(vec3(-M.y,1.,-M.z)),nb=normalize(vec3(-B.y,1.,-B.z));float open=smoothstep(.40,.60,M.w),hollow=clamp((broad-M.r)*2.4,-1.,1.);
  // The rock is looked at from the two sides, never from above, so nothing is drawn out on a steep face. Each size of break is a fifth of the one before.
  vec2 w=pow(abs(nb.xz)+.02,vec2(5.));w/=w.x+w.y;vec3 g=vec3(0.);float tone=0.,deep=0.,size=2.9,amp=1.;vec2 a=vec2(p.z,p.y+.16*p.z+.10*p.x),b=vec2(p.x+4.7,p.y+.10*p.x+.16*p.z);
  for(int i=0;i<3;i++){float seen=smoothstep(.5,3.,size/(t*px)*.02);if(seen<=0.)break;vec4 A=w.x>.04?texture(uRock,a/size):vec4(0.),C=w.y>.04?texture(uRock,b/size):vec4(0.);g+=amp*(w.x*vec3(0.,A.z,A.y)+w.y*vec3(C.y,C.z,0.));float k=w.x*A.a+w.y*C.a;tone+=(k-.5)*(i==0?.6:.4);deep+=(w.x*A.r+w.y*C.r-.10)*amp;size*=.20;amp*=.62;a+=.37;b+=.61;}
  g*=smoothstep(.90,.66,nb.y);deep*=smoothstep(.90,.66,nb.y);g-=n*dot(g,n);vec3 r=normalize(n-g*1.05);
  // Snow lies where the ground is flat enough, on every ledge and in every gully, and it ends sharply.
  float lie=mix(n.y,r.y,.34)+.42*(wet-.34)*smoothstep(.25,.5,n.y)+.16*hollow+.03*tone,edge=.012+.6*fwidth(lie);float white=smoothstep(.625-min(edge,.08),.625+min(edge,.08),lie);
  // The wind comes down the valley and cuts the snow into ridges, larger ones and small ones on them.
  vec2 q=mat2(.94,.34,-.34,.94)*p.xz;vec4 s1=texture(uSnow,q.yx/3.4),s2=texture(uSnow,q.yx/.83+.3);vec2 sg=(s1.zy+.55*s2.zy)*smoothstep(.62,.9,n.y);sg=mat2(.94,-.34,.34,.94)*sg;vec3 sn=normalize(nb*.55+n*.45-vec3(sg.x,0.,sg.y)*1.05);float cloud=.62+.38*smoothstep(.36,.60,noise(p.xz*.23+vec2(uT*.05,-uT*.035)));open*=cloud;
  float sun=max(dot(sn,uSun),0.)*open,flat_=uSun.y;float cold=.36+.13*sn.y+.05*dot(sn,vec3(.5,.2,-.5))-.10*max(hollow,0.);float snow=cold+(.98-cold)*min(1.,pow(sun/flat_,.8)*.78*uLamp);
  float lit=max(dot(r,uSun),0.)*open;float stone=.018+.085*r.y+.15*pow(max(dot(normalize(r+n*.6),normalize(vec3(.62,.30,-.72))),0.),1.6)+.60*lit+.12*tone*(.30+lit)+.30*clamp(deep,-.12,.10)-.07*max(hollow,0.)+.05*max(-hollow,0.);
  float c=mix(max(stone,.012),snow,white);
  float far=1.-exp(-t*.034),m=1.-exp(-mist(uEye,d,t)*.30);c=mix(c,sky(vec3(d.x,.03,d.z))-.03,far*.84);return mix(c,.93,m);}
// Leaps from square to square of the land. Whatever ridge it passes by less than a pixel is remembered, so that every crest has a soft edge.
float find(vec3 e,vec3 d,out float edge,out float part){
  vec2 q0=(e.xz-ORG)/CELL-.5,qd=d.xz/CELL;qd+=vec2(abs(qd.x)<1e-5?1e-5:0.,abs(qd.y)<1e-5?1e-5:0.);float t=.05;int L=3;edge=-1.;part=1.;vec2 dir=step(0.,qd);
  for(int i=0;i<170;i++){
    vec2 q=q0+qd*t;float s=float(1<<L);ivec2 c=ivec2(floor(q/s));if(c.x<0||c.y<0||c.x>=int(SIZE.x/s)||c.y>=int(SIZE.y/s)||t>${FAR}.)return -1.;
    vec2 x=((vec2(c)+dir)*s-q0)/qd;float te=max(min(x.x,x.y),t)+2e-5*(1.+t),y0=e.y+d.y*t,y1=e.y+d.y*te,low=min(y0,y1),m=texelFetch(uTop,c,L).r;int least=int(clamp(log2(t*px/CELL),0.,3.));
    if(low>m+(L<=least?t*px:0.)){if(d.y>0.&&y0>9.)return -1.;t=te;L=min(L+1,${LEVELS - 1});continue;}
    if(L>least){L--;continue;}
    float a=y0-textureLod(uLand,(q+.5)/SIZE,float(L)).r,b=y1-textureLod(uLand,(q0+qd*te+.5)/SIZE,float(L)).r;if(a<=0.)return t;if(b<0.)return mix(t,te,a/(a-b));
    float k=min(a,b)/(t*px);if(k<part&&(edge<0.||t<edge*1.06)){part=k;edge=t;}t=te;}
  return t;}
void main(){
  px=2.*uTan/min(uRes.x,uRes.y);vec2 q=(gl_FragCoord.xy*2.-uRes)/min(uRes.x,uRes.y);vec3 d=normalize(uF+uTan*(q.x*uR+q.y*uU));float edge,part,t=find(uEye,d,edge,part);
  float tone=t>0.?shade(uEye+d*t,d,t):mix(sky(d),.93,1.-exp(-mist(uEye,d,${FAR}.)*.30*smoothstep(.25,.0,d.y)));
  if(edge>0.&&part<1.&&(t<0.||t>edge*1.02))tone=mix(shade(uEye+d*edge,d,edge),tone,clamp(part,0.,1.));
  tone=clamp(tone,0.,1.);tone=mix(tone,tone*tone*(3.-2.*tone),.30);
  vec3 c=mix(uInk[0],uInk[1],smoothstep(0.,.36,tone));c=mix(c,uInk[2],smoothstep(.30,.72,tone));c=mix(c,uInk[3],smoothstep(.62,1.,tone));o=vec4(c,0.);}`);
  const T = Kit.sized((w, h) => ({a: E.target(w, h)}));
  return {fps: 60, draw(t, w, h) {
    const {a} = T(w, h), s = K.shot(t), plan = (s.part + s.sec) % 3, z = t * SPEED, asp = w / h, side = s.seed < .5 ? -1 : 1, kick = K.hit('beat', t, 5);
    const [y, dy, ahead, fov, off] = [[1.75 + .15 * s.u, -.02, 8, 42, 0], [2.9 - .2 * s.u, -.17, 10, 40, .4], [1.35 + .1 * s.u, .07, 7, 46, -.2]][plan];
    const x = path(z) + off * side + .12 * Math.sin(t * .31), eye = [x, y, z], f = V.norm([(path(z + ahead) - x) / ahead + .05 * side, dy, 1]), roll = -.05 * (path(z + 3) - 2 * path(z) + path(z - 3)), r0 = V.norm([f[2], 0, -f[0]]), u0 = V.cross(f, r0), up = u0[1] < 0 ? V.mul(u0, -1) : u0, r = V.norm(V.add(r0, V.mul(up, roll))), u = V.norm(V.sub(up, V.mul(r0, roll)));
    E.pass(VIEW, {uLand: L.land, uTop: L.top, uWet: L.wet, uRock: rock, uSnow: snow, uEye: eye, uF: f, uR: r, uU: u, uTan: Math.tan((asp < 1 ? fov * .8 : fov) * Math.PI / 360), uT: t, uSun: L.sun, uMist: .45 + .8 * K.slow('hold', t, 1.8), uLamp: 1 + .22 * kick, uInk: new Float32Array(Kit.hex(INKS[Kit.worlds['range-fine'].ink] ?? INKS.black).flat())}, a);
    return {tex: a, bloom: .02, gain: 1.05, vig: .08, pale: 1, grain: .016, sharp: .12};
  }};
}};
