/* SPDX-License-Identifier: AGPL-3.0-only */
// GUMMY, a template. Soft sweets with real light in them. The shapes are distance fields, so a petal, a dimple or a ripple is one number,
// and that number comes from the song. A body is drawn alone: a ray finds its skin, bends into it, and is followed until it leaves.
globalThis.Gummy = (() => {
  const KIND = {cushion: 0, flower: 1, ring: 2, berry: 3, bean: 4, gem: 5, twist: 6, wheel: 7, pill: 8};
  const COMMON = `
#define PI 3.14159265
flat in vec4 vQ,vForm,vMore;flat in vec3 vC,vS,vTint,vSig,vLean;in vec3 vRay;
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 inv(vec4 q,vec3 v){return rot(vec4(-q.xyz,q.w),v);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
vec2 fold(vec2 p,float n){float s=2.*PI/n,a=atan(p.y,p.x);a=mod(a+s*.5,s)-s*.5;return length(p)*vec2(cos(a),sin(a));}
// Every shape fits in a ball of radius 1 and is thick enough to hold light.
float form(vec3 p){
  int k=int(vForm.x+.5);float n=vForm.y,a=vForm.z;
  if(k==0){vec3 q=abs(p)-vec3(.47);float d=length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.33;vec3 b=abs(p);float m=max(b.x,max(b.y,b.z));vec3 c=b.x==m?vec3(1.22,0.,0.):b.y==m?vec3(0.,1.22,0.):vec3(0.,0.,1.22);return smax(d,.60-length(b-c),.13);}
  if(k==1){float w=clamp(.80*sin(PI/n),.17,.44);vec2 f=fold(p.xy,n);vec3 q=vec3(f.x-(.98-w),f.y,p.z);q.x=q.x<0.?q.x*.52:q.x;float th=min(w*1.05,.33),petal=(length(q/vec3(w,w,th))-1.)*min(w,th);float core=length(p*vec3(1.,1.,.80))-.30;float body=smin(petal,(length(p/vec3(.56,.56,.20))-1.)*.20,.09);return smin(body,core,.045);}
  if(k==2){float g=atan(p.y,p.x);float r=.30*(1.+a*cos(n*g));return (length(vec2(length(p.xy)-.67,p.z))-r)*.86;}
  if(k==3){float d=9.;int m=int(n+.5);for(int i=0;i<m;i++){float f=(float(i)+.5)/n,z=1.-2.*f,g=float(i)*2.39996,s=sqrt(1.-z*z);vec3 c=m<4?vec3(cos(2.*PI*float(i)/n),sin(2.*PI*float(i)/n),0.)*.44:vec3(s*cos(g),s*sin(g),z)*.50;d=smin(d,length(p-c)-(m<4?.50:.46),.09);}return d;}
  if(k==4){p.y+=(p.x*p.x-.25)*.55*a;vec3 q=p;q.x-=clamp(q.x,-.58,.58);return (length(q)-.36-.05*cos(p.x*5.4))*.80;}
  if(k==5){vec3 q=abs(p);float d=max((q.x+q.y+q.z-1.12)*.577,max(q.x,max(q.y,q.z))-.66);vec3 e=q.yzx;d=smax(d,(max(q.x+q.y,max(q.y+q.z,q.z+q.x))-1.02)*.707,.05);return d-.05;}
  if(k==6){p.xy=mat2(cos(p.z*a),sin(p.z*a),-sin(p.z*a),cos(p.z*a))*p.xy;float g=atan(p.y,p.x),r=.36+.085*cos(n*g);float d=length(p.xy)-r;return smax(d,abs(p.z)-.86,.30)*.62;}
  if(k==7){float r=length(p.xy);float d=smax(r-.92,abs(p.z)-.27,.20);vec2 f=fold(p.xy,n);float half_=PI/n;float side=f.x*sin(half_)-abs(f.y)*cos(half_)-.055;float cut=smax(smax(-side,r-.76,.06),.17-abs(p.z),.05);cut=smax(cut,.16-r,.05);return smax(d,-cut,.07)*.9;}
  vec3 q=p;q.x-=clamp(q.x,-.42,.42);return length(q)-.50;
}
// Jelly leans before it stands still: every layer is moved a little further than the one below it.
float shape(vec3 p){float h=dot(p,vLean);vec3 side=vLean.yzx*vec3(1.,-1.,1.);p-=side*h*(1.+.6*abs(h));return form(p)*.90;}
float grit(vec3 p){vec3 i=floor(p),f=fract(p);float d=1.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec3 g=vec3(x,y,z),h=fract(sin(vec3(dot(i+g,vec3(127.1,311.7,74.7)),dot(i+g,vec3(269.5,183.3,246.1)),dot(i+g,vec3(113.5,271.9,124.6))))*43758.5);vec3 r=g+h-f;d=min(d,dot(r,r));}return d;}
vec3 slope(vec3 p){const vec2 e=vec2(1.,-1.)*.009;return e.xyy*shape(p+e.xyy)+e.yyx*shape(p+e.yyx)+e.yxy*shape(p+e.yxy)+e.xxx*shape(p+e.xxx);}
`;
  const VS = `
uniform sampler2D uBody;uniform mat4 uView;uniform vec3 uEye;uniform vec2 uLens;
flat out vec4 vQ,vForm,vMore;flat out vec3 vC,vS,vTint,vSig,vLean;out vec3 vRay;uniform int uFirst;uniform vec3 uRight,uUp,uFwd;
void main(){int b=gl_InstanceID+uFirst,c=gl_VertexID;vec4 a0=texelFetch(uBody,ivec2(0,b),0),a1=texelFetch(uBody,ivec2(1,b),0),a2=texelFetch(uBody,ivec2(2,b),0),a3=texelFetch(uBody,ivec2(3,b),0),a4=texelFetch(uBody,ivec2(4,b),0),a5=texelFetch(uBody,ivec2(5,b),0);vLean=texelFetch(uBody,ivec2(6,b),0).xyz;
  vC=a0.xyz;vQ=a1;vS=a2.xyz;vForm=a3;vTint=a4.xyz;vSig=a5.xyz;vMore=vec4(a0.w,a2.w,a4.w,a5.w);
  float R=max(vS.x,max(vS.y,vS.z))*(1.06+.5*dot(vLean,vLean));vec3 v=(uView*vec4(vC,1.)).xyz;float z=-v.z;vec2 k=vec2((c&1)*2-1,(c>>1)*2-1);
  if(z<R*1.02+.05){gl_Position=vec4(2.);return;}
  // The square that covers the ball as the lens sees it.
  float s=R*z/sqrt(max(z*z-R*R,1e-4))*1.02;vec2 grow=1.+abs(v.xy)/z*R/z*1.5;vec3 q=vec3(v.xy+k*s*grow,v.z);
  gl_Position=vec4(q.xy*uLens/z,0.,1.);vRay=uRight*q.x+uUp*q.y+uFwd*z;}`;
  const FS = COMMON + `
uniform vec3 uEye,uFwd;uniform vec2 uRes;uniform vec4 uFocus;uniform vec4 uLight;uniform vec4 uPL[6];uniform vec3 uPC[6],uRoom,uFloor;uniform sampler2D uBack;uniform float uPixel;
layout(location=0) out vec4 o;layout(location=1) out vec4 oC;
float box(vec3 d,vec3 L,vec3 up,vec2 h,float soft){float t=dot(d,L);if(t<=0.)return 0.;vec3 U=normalize(cross(up,L)),W=cross(L,U);vec2 q=vec2(dot(d,U),dot(d,W))/t,e=smoothstep(h+soft,h-soft,abs(q));return e.x*e.y*(.55+.45*exp(-dot(q/h,q/h)*.9));}
const vec3 KEY=normalize(vec3(-.42,.84,.34)),RIM=normalize(vec3(.80,.28,-.52)),STRIP=normalize(vec3(.55,.05,.83)),TOP=normalize(vec3(.1,.95,-.3));
// The studio: one large window above on the left, a cool strip behind on the right, a narrow one in front, and the colour of the room everywhere else.
vec3 studio(vec3 d,float soft){
  vec3 c=vec3(1.,.95,.88)*3.3*uLight.x*box(d,KEY,vec3(0,0,1),vec2(.72,.50),.04+soft);
  c+=vec3(.80,.88,1.)*3.8*uLight.y*box(d,RIM,vec3(0,1,0),vec2(.22,1.1),.03+soft);
  c+=vec3(1.,.93,.88)*1.5*uLight.z*box(d,STRIP,vec3(0,1,0),vec2(.07,.8),.03+soft);
  return c+uRoom*(.55+.45*d.y)+uFloor*smoothstep(.1,-.9,d.y);}
vec3 toW(vec3 v){return rot(vQ,v*vS);}vec3 toL(vec3 v){return inv(vQ,v)/vS;}
float ms;
float leave(vec3 p,vec3 d,int most){float t=.012*ms;for(int i=0;i<most;i++){float s=-shape(p+d*t)*ms;if(s<.0012*ms){if(i>1)break;s=.02*ms;}t+=max(s,.010*ms);}return t;}
float shade(vec3 p,vec3 L){float a=0.;for(int i=0;i<3;i++)a+=max(-shape(p+L*a),0.)*ms*1.5+.006;return a;}
void main(){
  ms=min(vS.x,min(vS.y,vS.z));vec3 rd=normalize(vRay),oc=uEye-vC;float R=max(vS.x,max(vS.y,vS.z))*(1.05+.5*dot(vLean,vLean)),b=dot(oc,rd),h=b*b-dot(oc,oc)+R*R;if(h<0.)discard;h=sqrt(h);
  vec3 lo=toL(oc),ld=toL(rd);float t=max(-b-h,.02),end=-b+h,near=1e3,at=t;bool hit=false;
  for(int i=0;i<44;i++){float d=shape(lo+ld*t)*ms;if(d<near){near=d;at=t;}if(d<.0010*ms){hit=true;break;}t+=d;if(t>end)break;}
  float cover=hit?1.:1.-smoothstep(0.,1.3,near/(uPixel*at));if(cover<.01)discard;if(!hit)t=at;
  vec3 p=lo+ld*t,n=normalize(rot(vQ,slope(p)/vS));float glow=vMore.y,milk=vMore.z,sugar=vMore.w,seed=vMore.x;
  float spark=0.;if(sugar>.01){vec3 g=p*vS*30.+seed*7.;float d0=grit(g);vec2 e=vec2(.12,0.);vec3 bump=vec3(grit(g+e.xyy)-d0,grit(g+e.yxy)-d0,grit(g+e.yyx)-d0)/.12;n=normalize(n+rot(vQ,bump)*sugar*.55);spark=smoothstep(.32,.0,d0);}
  float facing=dot(n,rd);if(facing>0.){n=normalize(n-rd*(facing+.02));}float cosv=clamp(-dot(n,rd),0.,1.),F=.035+.965*pow(1.-cosv,5.);vec3 refl=reflect(rd,n);
  // Into the sweet, through it, and once more if the far wall throws the light back.
  vec3 w1=refract(rd,n,1./1.36),l1=toL(w1);float T1=leave(p,l1,18);vec3 q=p+l1*T1,n2=normalize(rot(vQ,slope(q)/vS)),out_=refract(w1,-n2,1.36);float T2=0.;
  if(dot(out_,out_)<.01){vec3 w2=reflect(w1,-n2),l2=toL(w2);T2=leave(q-toL(n2)*.01*ms,l2,10);vec3 q2=q+l2*T2;vec3 n3=normalize(rot(vQ,slope(q2)/vS));out_=refract(w2,-n3,1.36);if(dot(out_,out_)<.01)out_=w2;}
  vec3 ext=vSig+milk*.5,kl=toL(KEY),rl=toL(RIM),sum=vec3(0.);float dt=T1/6.;
  for(int i=0;i<6;i++){float s=(float(i)+.5)*dt;vec3 g=p+l1*s;vec3 li=uLight.x*1.55*vec3(1.,.95,.88)*exp(-(ext*1.35+.30)*shade(g,kl))+uLight.y*1.0*vec3(.80,.88,1.)*exp(-(ext*1.5+.35)*shade(g,rl))+(uRoom+uFloor*.6)*.5*exp(-ext*.3*ms);
    li+=glow*mix(vec3(1.),vTint,.7)*2.0*exp(-dot(g,g)*2.2);sum+=li*exp(-ext*s)*milk*dt;}
  vec3 through=exp(-ext*(T1+T2));vec2 uv=gl_FragCoord.xy/uRes;vec3 behind=textureLod(uBack,clamp(uv+vec2(dot(out_-rd,vec3(1,0,0)),(out_-rd).y)*.10,0.,1.),2.6+milk).rgb;
  vec3 col=through*(studio(out_,.10+milk*.12)*.50+behind)+sum*mix(vec3(1.),vTint,.62);
  for(int i=0;i<6;i++){if(uPL[i].w<.001)continue;vec3 L=uPL[i].xyz-(uEye+rd*t);float d2=dot(L,L);if(d2<.05)continue;L/=sqrt(d2);float w=.5+.5*dot(n,L);col+=uPC[i]*uPL[i].w*(w*w*.42*vTint+pow(max(dot(refl,L),0.),36.)*.7)/(.35+d2*1.8);}
  vec3 past=exp(-ext*T1*.55);float far_=clamp(-dot(n,KEY)*.62+.38,0.,1.);far_*=far_;float brim=pow(1.-cosv,1.6);
  col+=pow(vTint,vec3(.72))*past*uLight.x*(far_*(.30+.95*brim))*(1.-sugar*.7)*(1.-.45*max(uRoom.g,0.));
  float up=.5+.5*n.y;col=mix(col,studio(refl,.015),F*(.55+.45*up)*(1.-.7*sugar))+(studio(refl,.03)*.05+studio(refl,.42)*.060)*(1.-.7*sugar);
  if(sugar>.01){float w=clamp(dot(n,KEY)*.6+.4,0.,1.);col=mix(col,(vec3(1.)*uLight.x*w+uRoom)*mix(vec3(1.),vTint,.22),sugar*(.10+.62*spark));}
  float z=dot(uEye+rd*t-uEye,uFwd);col=mix(uRoom*.55,col,exp(-max(z-uFocus.w,0.)*.13));
  float zc=dot(vC-uEye,uFwd);zc+=(z-zc)*.3;float coc=clamp(uFocus.x*abs(zc-uFocus.y)/zc,0.,uFocus.z);o=vec4(min(col,vec3(7.))*cover,cover);oC=vec4(coc*cover,0.,0.,cover);
}`;
  // Where the sweets float: a dark room, or a pale one. Whatever sounds colours the air behind it a little.
  const ROOM = `uniform vec2 uRes;uniform vec3 uRoom,uFloor;uniform vec4 uPL[6];uniform vec3 uPC[6],uEye,uFwd,uRight,uUp;uniform vec2 uLens;uniform float uPale;uniform vec4 uSh[16];uniform vec3 uShC[16];out vec4 o;
void main(){vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y,uv=gl_FragCoord.xy/uRes;float r=length(p*vec2(.55,.8)-vec2(-.25,.25));vec3 dark=uRoom*(.10+1.05*exp(-r*r*1.5)),pale=mix(uRoom*1.0,uRoom*.76,smoothstep(.2,1.7,length(p*vec2(.6,.9)-vec2(-.35,.55))));
  vec3 c=mix(dark,pale,uPale);for(int i=0;i<6;i++){if(uPL[i].w<.001)continue;vec3 v=uPL[i].xyz-uEye;float z=dot(v,uFwd);if(z<.2)continue;vec2 s=vec2(dot(v,uRight),dot(v,uUp))*uLens/z;s.x*=uRes.x/uRes.y;float d=length(p-s)*z*.22;c+=uPC[i]*uPL[i].w*.030*exp(-d*d*1.6)*(1.-uPale*.6);}if(uPale>.01){vec2 a=vec2(uRes.x/uRes.y,1.);vec2 q=(uv*2.-1.)*a;for(int i=0;i<16;i++){if(uSh[i].z<=0.)continue;float d=length(q-uSh[i].xy)/uSh[i].z;float k=exp(-d*d*1.15)*uSh[i].w,core=exp(-d*d*3.2)*uSh[i].w;c*=mix(vec3(1.),mix(vec3(.80),uShC[i]*.55+.42,.75),k*uPale);c+=uShC[i]*uRoom*core*.16*uPale;}}o=vec4(c,1.);}`;
  const COPY = `uniform sampler2D uTex;uniform vec2 uRes;out vec4 o;void main(){o=textureLod(uTex,gl_FragCoord.xy/uRes,0.);}`;
  const BLUR = `uniform sampler2D uTex,uCoc;uniform vec2 uRes;uniform float uMax,uScale;out vec4 o;
void main(){vec2 px=1./uRes;vec4 sum=vec4(0.);float N=clamp(uMax*uMax*.8,20.,110.),cell=uMax*uMax/N,gap=uMax*1.7725/sqrt(N),lod=max(0.,log2(gap/uScale*.9));
  if(textureLod(uTex,gl_FragCoord.xy*px,log2(uMax/uScale)+1.).a<.0004){o=vec4(0.);return;}
  for(float i=0.;i<N;i++){float r=uMax*sqrt((i+.5)/N),a=i*2.39996323;vec2 u=(gl_FragCoord.xy+r*vec2(cos(a),sin(a)))*px;vec4 c=textureLod(uTex,u,lod);if(c.a<.002)continue;float k=max(textureLod(uCoc,u,lod).r/c.a*uScale,gap*.95);sum+=c*smoothstep(k+gap*.6,k-gap*.6,r)*cell/(k*k);}
  vec4 c0=textureLod(uTex,gl_FragCoord.xy*px,0.);float k0=c0.a>.002?textureLod(uCoc,gl_FragCoord.xy*px,0.).r/c0.a*uScale:9.;if(sum.a>1.)sum/=sum.a;o=mix(sum,c0,smoothstep(2.2,.8,k0)*c0.a);}`;
  const DOWN = `uniform sampler2D uTex;uniform vec2 uRes;uniform float uFirst;out vec4 o;void main(){vec2 p=1./uRes,u=gl_FragCoord.xy*p;vec4 s=texture(uTex,u)*4.;for(int i=0;i<4;i++){vec2 d=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.);s+=texture(uTex,u+d*p*.5)*2.;}s/=12.;if(uFirst>.5){float l=max(s.r,max(s.g,s.b));s*=smoothstep(.8,2.6,l);s=min(s,vec4(10.));}o=s;}`;
  const UP = `uniform sampler2D uTex,uAdd;uniform vec2 uRes;out vec4 o;void main(){vec2 p=1./uRes,u=gl_FragCoord.xy*p;vec4 s=vec4(0.);for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)s+=texture(uTex,u+vec2(x,y)*p)*float((2-abs(x))*(2-abs(y)));o=s/16.*.9+texture(uAdd,u);}`;
  const FINAL = `uniform sampler2D uTex,uBloom;uniform vec2 uRes;uniform float uT,uBloomK,uGain,uDim;out vec4 o;
uint h(uint x){x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;return x^(x>>16u);}
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 c=(texture(uTex,u).rgb+texture(uBloom,u).rgb*uBloomK)*uGain*uDim;float top=max(c.r,max(c.g,c.b)),s=.76;if(top>s){float n=1.-(1.-s)*(1.-s)/(top+1.-2.*s);c*=n/top;c=mix(c,vec3(n),1.-1./(.13*(top-n)+1.));}
  c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));uint n=h(uint(gl_FragCoord.x)+h(uint(gl_FragCoord.y)+h(uint(uT*24.))));o=vec4(c+(float(n&65535u)/65535.+float(n>>16u)/65535.-1.)*.009,1.);}`;

  function make(E) {
    const {gl} = E, body = E.program(FS, VS), room = E.program(ROOM), copy = E.program(COPY), blur = E.program(BLUR), down = E.program(DOWN), up = E.program(UP), final = E.program(FINAL), MAX = 64, data = new Float32Array(MAX * 28), seats = E.texture(7, MAX, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST);
    const mips = t => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); };
    const over = (tex, out) => { E.gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo); gl.viewport(0, 0, out.w, out.h); copy.set({uTex: tex, uRes: [out.w, out.h]}); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); };
    let L = null; const fit = (w, h) => { if (L?.w === w && L.h === h) return; L?.all.forEach(x => x.free()); const pic = E.target(w, h), slab = E.target(w, h, 2), half = E.target(w / 2, h / 2), full = E.target(w, h), back = E.target(w / 2, h / 2), pyr = Array.from({length: 6}, (_, i) => [E.target(w >> i + 1, h >> i + 1), E.target(w >> i + 1, h >> i + 1)]); L = {w, h, pic, slab, half, full, back, pyr, all: [pic, slab, half, full, back, ...pyr.flat()]}; };
    return {draw(s, w, h) {
      fit(w, h); const fy = 1 / Math.tan(s.fov * Math.PI / 360), fx = fy * h / w, v = s.view, right = [v[0], v[4], v[8]], upv = [v[1], v[5], v[9]], fwd = [-v[2], -v[6], -v[10]], V = Core.V;
      const list = s.bodies.map(b => ({...b, z: V.dot(V.sub(b.at, s.eye), fwd)})).filter(b => b.z > .1 && b.size > .01).sort((a, b) => b.z - a.z).slice(-MAX);
      list.forEach((b, i) => data.set([...b.at, b.seed, ...b.turn, ...b.scale, b.glow, KIND[b.kind], b.n, b.a, 0, ...b.tint, b.milk, ...b.sig, b.sugar, ...b.lean, 0], i * 28));
      gl.bindTexture(gl.TEXTURE_2D, seats); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 7, MAX, gl.RGBA, gl.FLOAT, data);
      const lamps = list.filter(b => b.glow > .05).map(b => ({k: b.glow * (.25 + b.size * b.size * 1.6), b})).sort((a, b) => b.k - a.k).slice(0, 6), pl = new Float32Array(24), pc = new Float32Array(18); lamps.forEach((l, i) => { pl.set([...l.b.at, Math.min(1.5, l.k)], i * 4); pc.set(l.b.tint.map(x => x ** .7), i * 3); });
      const ap = s.aperture * h, most = h * .06, base = {uEye: s.eye, uFwd: fwd, uRight: right, uUp: upv, uLens: [fx, fy], uPL: pl, uPC: pc, uRoom: s.room, uFloor: s.floor}, coc = z => Math.min(most, ap * Math.abs(z - s.focus) / z);
      const sh = new Float32Array(64), shc = new Float32Array(48); if (s.pale > 0) [...list].sort((a, b) => b.size - a.size).slice(0, 16).forEach((b, i) => { const at = V.add(b.at, [1.0 + (b.at[2] + 3) * .18, -1.5 - (b.at[2] + 3) * .28, 0]), z = Math.max(1, V.dot(V.sub(at, s.eye), fwd) + 1.6), x = V.dot(V.sub(at, s.eye), right), y = V.dot(V.sub(at, s.eye), upv); sh.set([x * fy / z, y * fy / z, b.size * 1.5 * fy / z, .62], i * 4); shc.set(b.tint, i * 3); });
      E.pass(room, {...base, uPale: s.pale, uSh: sh, uShC: shc}, L.pic);
      // Bodies whose blur is alike are drawn together, from the furthest to the nearest, and each group sees the ones behind it through itself.
      const groups = []; for (const b of list) { const c = coc(b.z), side = b.z > s.focus, g = groups.at(-1); if (g && g.side === side && Math.abs(g.c - c) < Math.max(1.2, g.c * .45) && g.n < 9) { g.n++; g.top = Math.max(g.top, c, coc(b.z + b.size), coc(b.z - b.size)); } else groups.push({c, side, n: 1, top: Math.max(c, coc(b.z + b.size), coc(Math.max(.1, b.z - b.size)))}); }
      let first = 0; for (const g of groups) {
        E.pass(copy, {uTex: L.pic}, L.back); mips(L.back.tex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, L.slab.fbo); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        body.set({...base, uBody: seats, uView: v, uRes: [w, h], uFocus: [ap, s.focus, most, s.focus + 2.2], uLight: s.light, uBack: L.back, uPixel: 1 / (fy * h * .5), uFirst: first}); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.n); gl.disable(gl.BLEND); first += g.n;
        if (g.top > 1.2) { L.slab.all.forEach(mips); const small = g.top > h * .008, out = small ? L.half : L.full; E.pass(blur, {uTex: L.slab.all[0], uCoc: L.slab.all[1], uMax: Math.max(1.5, g.top * (small ? .5 : 1)), uScale: small ? .5 : 1, uRes: [out.w, out.h]}, out); over(out.tex, L.pic); } else over(L.slab.all[0], L.pic);
      }
      let src = L.pic; L.pyr.forEach(([a], i) => { E.pass(down, {uTex: src, uFirst: i ? 0 : 1}, a); src = a; }); for (let i = L.pyr.length - 2; i >= 0; i--) { E.pass(up, {uTex: src, uAdd: L.pyr[i][0]}, L.pyr[i][1]); src = L.pyr[i][1]; }
      E.pass(final, {uTex: L.pic, uBloom: src, uT: s.t, uBloomK: .07, uGain: s.gain ?? 1, uDim: s.dim ?? 1}, null); return list.length;
    }};
  }
  return {KIND, make};
})();
