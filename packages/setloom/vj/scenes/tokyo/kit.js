/* SPDX-License-Identifier: AGPL-3.0-only */
// What every part of Tokyo stands on: the table of light, the shading that all of them share, a small modeller, and the list of what stands where.
// Units are metres and seconds. x goes to the right, y up, z towards the camera. A face looks towards +z when its turn is 0, towards +x at a quarter turn.
globalThis.Tokyo = (() => {
  // ---- Light. Everything that a time of day changes is in this table, so another hour needs no new geometry.
  // sun: the direction to it. sunC, zenith, horizon: light in linear RGB. haze: colour and how much of the distance it takes per metre. lit: how many windows have a lamp on.
  const LIGHT = {
    day: {sun: [-.56, .70, .60], sunC: [3.50, 3.12, 2.55], zenith: [.080, .34, 1.20], horizon: [.40, .82, 1.62], fill: [.40, .53, .80], bounce: [.33, .30, .255], haze: [.52, .80, 1.22, .00050], expo: 1.14, lit: .22, lamp: 1.0, sign: .55, led: 1.7, wet: 0},
    dusk: {sun: [-.80, .16, .52], sunC: [2.3, 1.05, .42], zenith: [.055, .085, .24], horizon: [.80, .46, .34], fill: [.24, .27, .46], bounce: [.10, .075, .06], haze: [.46, .33, .36, .00060], expo: 1.45, lit: .62, lamp: 1.5, sign: 1.6, led: 2.0, wet: 0},
    // Long after midnight. The lamps do everything, and the sky only gives back a little of the city. night: 1 takes the programs with NIGHT in them, see below.
    night: {
      sun: [-.3, .6, .7], sunC: [0, 0, 0], zenith: [.0056, .0050, .0049], horizon: [.046, .037, .0290], fill: [.0145, .0128, .0120], bounce: [.0108, .0087, .0069], haze: [.024, .0196, .0158, .0010],
      expo: 1.6, lit: 0, lamp: 1.7, sign: .62, led: 1.0, wet: 0, eve: 1, shine: 1, band: [0, 0, 0, 0], steep: 13, nook: .8, night: 1,
      // The film. toe: how much darker the dark is than the light. knee: how early bright things stop growing brighter. shadows, highlights: what the two ends of the curve are multiplied with.
      // halation: how strong the glare round a lamp is, reach: how wide, in halves of a pixel, flare: its colour. damp: how much light hangs in the air round lanterns and tubes. vivid: how far colours stand from grey, 1 as they are.
      // rainlight: how bright rain is where it falls through the light of a lamp. The README has a second look, made of nothing but these values.
      vivid: 1.03, toe: 1.32, knee: .80, shadows: [1, 1, 1], highlights: [1, 1, 1], halation: .42, reach: 9, flare: [1, 1, 1], grain: .012, vignette: .05, damp: 1, rainlight: 1,
    },
    // Ten past six. The sun is gone, the sky is still blue, and the lamps are as bright as the last band of light at the horizon. eve: how much the lamps of the street light each other. band: that last light.
    blue: {sun: [-.2, .06, -1], sunC: [0, 0, 0], zenith: [.057, .164, .530], horizon: [.271, .466, .882], fill: [.240, .378, .718], bounce: [.101, .108, .139], haze: [.240, .378, .680, .00120], expo: 1.2, lit: 0, lamp: 3.3, sign: 1.32, led: 1.5, wet: 1, eve: 1, shine: 1, band: [1.75, 1.24, .82, .02], steep: 26, nook: .5},
  };

  // ---- GLSL that all materials share.
  const HEAD = `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler3D;precision highp sampler2DShadow;
uniform mat4 projectionMatrix,viewMatrix;uniform vec3 cameraPosition;uniform float uT;
float hash(float n){vec3 q=fract(vec3(n)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 hash4(vec2 p){vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099));q+=dot(q,q.wzxy+33.33);return fract((q.xxyz+q.yzzw)*q.zywx);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// How far something has grown: fast at first, then it settles and never swings back.
float ease(float a,float take){float x=clamp(a/max(take,1e-3),0.,1.);x=1.-x;return 1.-x*x*x*x;}
`;
  const SHADE = `
uniform vec3 uSun,uSunC,uZen,uHor,uFill,uBounce;uniform vec4 uHaze;uniform float uExpo,uWet;uniform vec4 uGlow;
uniform sampler2D uFieldC,uFieldD,uFieldN,uSpots;uniform float uEve,uShine,uRich,uRaw,uSteep,uOpenK,uNose;uniform vec4 uBand,uMist,uVeil,uPlane,uHalo,uFoot;
uniform sampler2DShadow uNear,uMid;uniform mat4 uNearM,uMidM;uniform vec2 uNearG,uMidG;uniform sampler3D uOpen;uniform vec3 uOpenO,uOpenS;uniform vec3 uBoxA[4],uBoxB[4];uniform int uBoxes;uniform sampler2DArray uStuff;
// The surfaces of stuff.js. In the mirror of a wet street at night nobody can make them out, so there every wall is plain.
#ifdef MIRROR
vec4 stuff(vec3 at){return vec4(.5,0.,.5,.5);}
#else
vec4 stuff(vec3 at){return texture(uStuff,at);}
#endif
// The lamps of the city: the root of the colour that somebody gave each of them, and how far it is on. White says that a lamp keeps the colour it has, and any other colour takes the place of that,
// as bright as the strongest part of the old one.
uniform sampler2D uLamp;
vec4 lampAt(float id){vec4 l=texelFetch(uLamp,ivec2(int(mod(id,256.)),int(id/256.)),0);return vec4(l.rgb*l.rgb,l.a);}
bool given(vec3 tone){return min(tone.r,min(tone.g,tone.b))<.999;}
vec3 toned(vec3 own,vec3 tone){return given(tone)?tone*max(own.r,max(own.g,own.b)):own;}
// How far the lights in a train are on, and in which colour. At night they follow its head lamps.
#ifdef NIGHT
#define ABOARD(i) uAboard[i]
#else
#define ABOARD(i) 1.
#endif
// Eight looks in two rings: the sun is not a point, and leaves have no hard shadow.
float pcf(sampler2DShadow m,vec3 q,float r){float s=0.;for(int i=0;i<4;i++){vec2 a=i==0?vec2(.31,.95):i==1?vec2(-.95,.31):i==2?vec2(-.31,-.95):vec2(.95,-.31);s+=texture(m,vec3(q.xy+a*r*.95,q.z))*.14+texture(m,vec3(q.xy+vec2(a.x-a.y,a.x+a.y)*.7071*r*2.3,q.z))*.11;}return s;}
// Trains and moving cars are not in the map that is drawn once. Each is a box, and a box throws a shadow that can be worked out.
int own=0;// what is itself such a box leaves its own out
float moving(vec3 P){float s=0.;for(int i=0;i<uBoxes;i++){if(i+1==own)continue;vec3 a=(uBoxA[i]-P)/uSun,b=(uBoxB[i]-P)/uSun,n=min(a,b),f=max(a,b);s=max(s,clamp((min(f.x,min(f.y,f.z))-max(max(n.x,max(n.y,n.z)),.02))*14.,0.,1.));}return s;}
#ifdef NIGHT
float sunAt(vec3 P,vec3 N){return 0.;}
#else
float sunAt(vec3 P,vec3 N){if(uSunC.x<=0.)return 0.;float s=1.;vec3 q=(uNearM*vec4(P+N*uNearG.y,1.)).xyz;if(all(lessThan(abs(q.xy-.5),vec2(.496)))&&q.z<1.)s=pcf(uNear,q,uNearG.x);else{q=(uMidM*vec4(P+N*uMidG.y,1.)).xyz;if(all(lessThan(abs(q.xy-.5),vec2(.496)))&&q.z<1.)s=pcf(uMid,q,uMidG.x);}return s*(1.-moving(P));}
#endif
// ---- What the lamps give. Far lamps come from a grid that glow.js mixes from the eight strongest of every cell; near ones are worked out here from their true shape, so that light lies tight around a sign.
vec3 gC,gD;const vec3 GREY=vec3(.2126,.7152,.0722);
#ifdef NIGHT
// ---- The lanterns beside the avenue. They are worked out here and not in the grid: with their true falloff, and with the shadows of everything that stands round them.
// Each has five pictures of what it sees, down and to the four sides. They lie in the map that belongs to the sun by day, four to a row.
uniform vec4 uKey[3];uniform vec3 uKeyC[3],uAboard[4];
vec3 kC,kD;
float lantern(int i,vec3 d,float grain){
  vec3 a=abs(d);bool down=a.y>=max(a.x,a.z),along=a.x>a.z;
  float m=down?a.y:max(a.x,a.z);
  int face=down?0:along?(d.x>0.?1:2):(d.z>0.?3:4),tile=i*5+face;
  vec2 u=(down?vec2(d.x,-d.z):along?vec2(sign(d.x)*d.z,d.y):vec2(-sign(d.z)*d.x,d.y))/m;
  vec2 at=(vec2(tile%4,tile/4)+clamp(u*.485+.5,.012,.988))*.25;
  vec3 q=vec3(at,60.*(1.-.35/m)/(60.-.35)-.00004);
  return grain>0.?pcf(uNear,q,grain):texture(uNear,q);}
void lanterns(vec3 P,vec3 N){
  kC=kD=vec3(0.);
  if(P.z<-60.)return;
  for(int i=0;i<3;i++){
    vec3 d=P+N*.05-uKey[i].xyz;float r2=dot(d,d);
    if(uKey[i].w<=0.||r2>2300.||d.y>-.05)continue;
    float r=sqrt(r2),down=-d.y/r,e=down*down/(1.+3.1416*r2)*smoothstep(2300.,700.,r2);
    float strong=e*uKey[i].w;
    if(strong<.0015)continue;
#ifdef MIRROR
    e*=lantern(i,d,0.);
#else
    e*=lantern(i,d,strong>.03?.00055:0.);
#endif
    kC+=uKeyC[i]*e;kD-=d/r*dot(uKeyC[i],GREY)*e;}
  kD/=max(length(kD),1e-6);}
#endif
#ifdef NIGHT
// Set for what works out the tubes close to it on its own, see rail.js.
bool exact=false;
#endif
float slice(float z){return z>10.?(48.-z)*.5:z>-32.?29.-z:61.+log(1.+(-32.-z)*.075)*13.8274;}
void spot(int id,vec3 P){vec4 a=texelFetch(uSpots,ivec2(id,0),0),b=texelFetch(uSpots,ivec2(id,1),0);
#ifdef NIGHT
  if(exact&&b.w<-.5)return;
#endif
  float cs=cos(a.w),sn=sin(a.w);vec3 d=P-a.xyz,l=vec3(d.x*cs-d.z*sn,d.y,d.x*sn+d.z*cs),h=clamp(l,-b.xyz,b.xyz),w=h*.72-l;float r=distance(h,l),s=1.-smoothstep(1.2,3.,r);if(s<=0.)return;
  vec4 c=texelFetch(uSpots,ivec2(id,2),0);vec3 L=texelFetch(uSpots,ivec2(id,3),0).rgb;float m=max(length(w),.05);w/=m;w=vec3(w.x*cs+w.z*sn,w.y,-w.x*sn+w.z*cs);float e=-dot(w,c.xyz);e=b.w>1.5?1.:b.w>.5?abs(e):max(e,0.);e=e*c.w/(c.w+3.1416*m*m)*s;gC+=L*(e+1.5*exp(-r*1.6)*step(1.5,c.w)*s);gD+=w*dot(L,GREY)*e;}// The second part is what the edges of a sign and the dust before a wall give back. It has no direction.
void gather(vec3 P,vec3 N){gC=gD=vec3(0.);
#ifdef NIGHT
  lanterns(P,N);
#endif
  if(uShine<=0.)return;vec3 q=P+N*.45;float s=clamp(slice(q.z),0.,99.99),k=floor(s),f=s-k;vec2 u=q.xy-vec2(-44.,-1.5),v=clamp(u,vec2(0.),vec2(96.,40.)),A=vec2(980.,462.);
  vec2 a=(vec2(mod(k,10.)*98.+1.,floor(k*.1)*42.+1.)+v)/A,b=(vec2(mod(k+1.,10.)*98.+1.,floor((k+1.)*.1)*42.+1.)+v)/A;float in_=smoothstep(4.,0.,max(abs(u.x-48.)-48.,abs(u.y-20.)-20.));gC=mix(textureLod(uFieldC,a,0.).rgb,textureLod(uFieldC,b,0.).rgb,f)*in_;gD=mix(textureLod(uFieldD,a,0.).rgb,textureLod(uFieldD,b,0.).rgb,f)*in_;
  k=floor(s+.5);vec4 n=texelFetch(uFieldN,ivec2(vec2(mod(k,10.)*98.+1.,floor(k*.1)*42.+1.)+clamp(floor(v),vec2(0.),vec2(95.,39.))),0)*255.+.5;for(int i=0;i<4;i++){int id=int(n[i]);if(id<1)break;spot(id,P);}
#ifdef NIGHT
  // The windows of a train. The tubes hang above them, so their light falls outwards and down: on the ballast, the parapet and the nearest wires. Close by one still counts the windows in it.
  for(int i=0;i<uBoxes;i++){
    if(i+1==own)continue;
    vec3 a=uBoxA[i],b=uBoxB[i];float side=P.z>.5*(a.z+b.z)?1.:-1.,out_=(P.z-(side>0.?b.z:a.z))*side;if(out_<=0.||out_>14.)continue;
    vec3 w=vec3(clamp(P.x,a.x+.6,b.x-.6),clamp(P.y,a.y+.96,a.y+1.92),side>0.?b.z:a.z)-P;float r=length(w);if(r>14.)continue;
    float along=mod(P.x-a.x,20.)-10.,beat=1.+.75*cos(along*1.2902)*exp(-r*r*.22),down=mix(1.,.22,smoothstep(0.,2.2,-w.y));
    float e=out_/max(r,.05)*beat*down/(.55+1.5*r)*smoothstep(14.,6.,r);
    vec3 L=vec3(.80,1.,.90)*uGlow.y*2.6*uShine*ABOARD(i);gC+=L*e;gD+=w/max(r,.05)*dot(L,GREY)*e;}
#else
  // The train is a band of light that moves.
  for(int i=0;i<uBoxes;i++){if(i+1==own)continue;vec3 a=uBoxA[i],b=uBoxB[i],c=vec3(clamp(P.x,a.x,b.x),a.y+1.35,clamp(P.z,a.z,b.z)),w=c-P;float r=length(w);if(r>16.)continue;w/=max(r,.05);vec3 L=vec3(1.,.94,.82)*uGlow.y*.62*uShine*ABOARD(i);float e=(.12+.88*abs(w.z))*.85/(.85+2.6*r)*smoothstep(16.,8.,r);gC+=L*e;gD+=w*dot(L,GREY)*e;}
#endif
  // And its two lamps throw a cone along the rails.
  for(int i=0;i<uBoxes;i++){if(i+1==own)continue;float f=i==0?1.:-1.,x=(P.x-(f>0.?uBoxB[i].x:uBoxA[i].x))*f;if(x<0.||x>42.)continue;vec2 q=vec2(P.y-uBoxA[i].y-.75,P.z-.5*(uBoxA[i].z+uBoxB[i].z));float w=.55+x*.12,e=exp(-dot(q,q)/(w*w))*smoothstep(0.,1.6,x)*exp(-x*.065)*uNose;vec3 L=vec3(1.,.86,.62)*uGlow.y*1.1*ABOARD(i);gC+=L*e;gD+=normalize(vec3(-f,.12-q.x*.05,-q.y*.06))*dot(L,GREY)*e;}}
vec3 bulbs(vec3 N){float l=max(dot(gC,GREY),1e-5);vec3 d=gD/l;float m=min(length(d),1.);vec3 c=gC*mix(.30,max(dot(N,d)/max(m,1e-3),0.),m);
#ifdef NIGHT
  c+=kC*max(dot(N,kD),0.);
#endif
  return c;}
#ifdef NIGHT
// What a surface that is not quite dull gives back of the lamps themselves.
float shine(vec3 N,vec3 V,vec3 L,float a){float h=max(dot(N,normalize(L+V)),0.),d=h*h*(a*a-1.)+1.;return a*a/(d*d)*.25;}
vec3 glint(vec3 N,vec3 V,float rough){
#ifdef MIRROR
  return vec3(0.);
#endif
  if(rough>.72)return vec3(0.);
  float a=max(rough*rough,.02),l=dot(gC,GREY),g=length(gD);
  vec3 c=kC*min(shine(N,V,kD,a),12.)*smoothstep(0.,.2,dot(N,kD));
  if(g>1e-5)c+=gC*(g/max(l,1e-5))*min(shine(N,V,gD/g,max(a,.10)),4.)*smoothstep(0.,.3,dot(N,gD/g));
  return c;}
// Paper with a tube behind it: every colour is a little tired, and white is the white of paper.
vec3 paper(vec3 c,vec3 tone){return mix(vec3(dot(c,GREY)),c,.55)*toned(vec3(1.,.88,.70),tone);}
#endif
// How much of the sky a place sees towards the camera, up, right and left. Worked out once for the whole block.
vec4 openAt(vec3 P,vec3 N){gather(P,N);vec3 q=(P+N*1.1-uOpenO)/uOpenS;vec4 v=mix(vec4(.70,.95,.70,.70),texture(uOpen,clamp(q,vec3(0.),vec3(1.))),uOpenK);vec3 far=max(max(-q,q-1.),0.)*uOpenS;return mix(v,vec4(.62,.92,.6,.6),smoothstep(0.,10.,max(far.x,max(far.y,far.z))));}
// A lamp in the mist lights the mist: what a look gathers on its way past it, as far as it goes.
vec3 halo(vec3 d,float far){if(uHalo.w<=0.)return vec3(0.);vec3 o=uHalo.xyz-cameraPosition;float t=dot(o,d),h=max(length(o-d*t),.10);return vec3(1.,.66,.34)*uHalo.w*(atan((far-t)/h)+atan(t/h))/h*exp(-h*.24);}
// It is never quite even, and drifts.
vec3 veil(vec3 d){return uMist.rgb*(1.+.75*pow(max(dot(d,uSun),0.),4.)*(1.-uEve))*(uVeil.y>0.?.955+.09*noise(d.xy*vec2(5.,13.)+uT*vec2(.022,.005)):1.);}
#ifdef NIGHT
// The glow of the city over its own roofs: warm, faint, and gone a hand above them. The clouds that carry it are not quite even.
vec3 glow(float h,float cloud){return mix(uZen,uHor,exp(-max(h,0.)*uSteep)*cloud);}
vec3 sky(vec3 d){
  float h=max(d.y,0.),k=noise(vec2(d.x*5.,h*17.)+3.)*.6+noise(vec2(d.x*13.,h*41.)+9.)*.4;
  vec3 c=glow(h,.80+.40*k);
  return mix(c,veil(d),uVeil.y*exp(-h*uVeil.z))+halo(d,900.);}
#else
vec3 sky(vec3 d){float h=max(d.y,0.);vec3 c=mix(uHor,uZen,1.-exp(-h*uSteep));c=mix(c,uHaze.rgb,exp(-h*34.)*.8*(1.-uEve));
  if(uEve>0.){c=mix(c,vec3(.078,.136,.271),smoothstep(.075,.20,h)*uEve);float az=d.x/max(-d.z,.05)-uBand.w,west=step(0.,-d.z)*(.30+.70*exp(-az*az*16.))*uEve;c=mix(c,vec3(.74,.89,1.07),exp(-h*20.)*.80*west);c=mix(c,uBand.rgb,exp(-h*30.)*.95*west);}
  float s=max(dot(d,uSun),0.);c+=uSunC*(.030*pow(s,9.)+.05*pow(s,90.));return mix(c,veil(d),uVeil.y*exp(-h*uVeil.z))+halo(d,900.);}
#endif
// The light of the sky and what streets and walls give back.
vec3 dome(vec3 N,vec4 v,float ao){vec3 n2=N*N;float side=N.x>0.?v.z:v.w,see=n2.z*(N.z>0.?v.x:.35*v.x)+n2.y*(N.y>0.?v.y:.10)+n2.x*side;vec3 up=mix(uHor*.62+uFill*.25,uFill*1.06,.5+.5*N.y)*(.55+.45*N.y);
  return (up*see+uBounce*(.34+.66*(1.-see))*(.80-.42*N.y)*(.35+.65*v.y))*ao+bulbs(N)*ao;}
// What stands far away takes the colour of the air. What is not there yet is morning mist: it begins at some distance, lies low, and takes everything.
// What it has taken completely looks like the sky behind it, or the end of the ground would be an edge.
vec3 air(vec3 c,vec3 P){vec3 w=P-cameraPosition;float d=length(w),a=1.-exp(-max(d-130.,0.)*uHaze.w*(.65+.35*exp(-max(P.y,0.)*.012)));vec3 z=uHaze.rgb;
#ifdef NIGHT
  z=mix(z,glow(w.y/d,1.)*.85,smoothstep(350.,1100.,d));
#else
  if(uEve>0.){float az=w.x/max(-w.z,1.)-uBand.w;z=mix(z,uHor*.45+uBand.rgb*.31,.7*exp(-az*az*16.)*step(0.,-w.z)*exp(-max(P.y-20.,0.)*.012)*uEve);z=mix(z,sky(w/d)*.80,smoothstep(350.,1100.,d)*uEve);}
#endif
  c=mix(c,z,a);
  if(uVeil.y>0.){float m=(1.-exp(-pow(max(d-uVeil.x,0.)*uMist.a,1.4)))*exp(-max(P.y-uVeil.w,0.)*.07)*min(uVeil.y*1.6,1.);if(uFoot.w>0.&&P.z<uFoot.x){float g=(uFoot.x-P.z)*uFoot.y,up=max(P.y-max(-25.-P.z,0.)*.08,0.);m=max(m,uFoot.w*(1.-exp(-g*g))*exp(-up*up*uFoot.z));}vec3 q=w/d,v=veil(q)+halo(q,d);float k=smoothstep(.70,.97,m);if(k>0.)v=mix(v,sky(q),k);c=mix(c,v,m)+halo(q,d)*(1.-m);}return c;}
// In the mirror a picture also keeps how high above the ground each thing is, because wet asphalt draws out what is high and leaves sharp what touches it.
float over(vec3 P){return uRaw>.5?clamp(dot(vec4(P,1.),uPlane),0.,60.):1.;}
// Exposure and the curve of the film. It is laid on before the edges are smoothed, so that a bright edge before a dark wall stays clean.
#ifdef NIGHT
// At night the brightest thing is a hundred times brighter than what it lights. The curve bends early, so that a lamp still has a colour and what is black still has a form.
uniform vec3 uFilm;uniform vec3 uShadows,uHighlights;// the two tints are given as what they differ from white
vec3 film(vec3 c){
  if(uRaw>.5)return min(max(c,0.),vec3(40.));
  c=max(c,0.)*uExpo;float L=dot(c,GREY);
  c=pow(max(mix(vec3(L),c,uFilm.z),0.),vec3(uFilm.x));c=c/(c+uFilm.y)*1.02;
  c+=c*mix(uShadows,uHighlights,smoothstep(.02,.55,dot(c,GREY)));
  // The dark half of the picture has few steps, so a grain finer than one of them keeps the sky even.
  return pow(clamp(c,0.,1.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.;}
#else
vec3 film(vec3 c){if(uRaw>.5)return min(max(c,0.),vec3(9.));c=max(c,0.)*uExpo;float L=dot(c,vec3(.2126,.7152,.0722));c=pow(max(mix(vec3(L),c,1.04),0.),vec3(1.35));c=c/(c*.641+1.383);return pow(clamp(c,0.,1.),vec3(1./2.2));}
#endif
// What a window sees of the street behind the camera: buildings with their backs to the sun, and the sky over them.
#ifdef NIGHT
// At night that is a dark row of roofs under the glow.
vec3 across(vec3 P,vec3 r){
#ifdef MIRROR
  return uBounce;
#endif
  bool side=abs(r.x)>abs(r.z);float far=side?14.:46.,x=(side?P.z+r.z/abs(r.x)*far:P.x+r.x/max(abs(r.z),.05)*far)/11.,y=P.y+r.y/max(side?abs(r.x):abs(r.z),.05)*far;
  float k=hash(floor(x)*1.7+3.),top=7.+15.*k*k+(side?9.:0.);
  return mix(glow(r.y,1.),uBounce*.5,smoothstep(top+.35,top-.35,y)*step(r.y,.9));}
#else
vec3 across(vec3 P,vec3 r){float side=step(abs(r.z),abs(r.x)),far=side<.5?46.:14.;vec2 h=side<.5?vec2(P.x+r.x/max(abs(r.z),.05)*far,P.y+r.y/max(abs(r.z),.05)*far):vec2(P.z+r.z/abs(r.x)*far,P.y+r.y/abs(r.x)*far);
  float b=floor(h.x/11.),x=fract(h.x/11.),k=hash(b*1.7+3.),top=7.+15.*k*k+side*9.,in_=smoothstep(top+.35,top-.35,h.y)*step(r.y,.9);vec3 s=sky(normalize(vec3(r.x,max(r.y,0.),abs(r.z)+.001)));
  float win=smoothstep(.30,.36,fract(h.y/3.3))*smoothstep(.92,.86,fract(h.y/3.3))*smoothstep(.08,.13,fract(x*4.))*smoothstep(.94,.88,fract(x*4.));vec3 w=(uFill*.36+uBounce*.62)*(.40+.62*hash(b+9.))*mix(1.,.38,win);w=mix(w,uSunC*uSun.y*vec3(.115,.112,.105)+uFill*.08,smoothstep(1.2,-1.,h.y));if(uEve<0.){vec2 g=vec2(x*9.,h.y/3.3),q=fract(g);w+=uEve*smoothstep(.16,.24,q.x)*smoothstep(.84,.76,q.x)*smoothstep(.34,.42,q.y)*smoothstep(.86,.78,q.y)*step(.76,hash(vec2(b*7.,0.)+floor(g)))*mix(vec3(.36,.22,.11),vec3(.30,.29,.26),step(.6,hash(b+31.)));}return mix(s,w,in_);}
#endif
float ggx(vec3 N,vec3 V,float rough){vec3 H=normalize(uSun+V);float a=max(rough*rough,.012),h=max(dot(N,H),0.),d=h*h*(a*a-1.)+1.;return a*a/(d*d)*.25;}
// Puts it together for a solid surface. The last argument comes from openAt.
vec3 light(vec3 P,vec3 N,vec3 V,vec3 albedo,float rough,float metal,float ao,float sun,vec4 see){float l=max(dot(N,uSun),0.),f=pow(1.-clamp(dot(N,V),0.,1.),5.);vec3 F=mix(vec3(.04),albedo,metal)+(1.-rough)*(1.-.04)*f*.8;
  vec3 c=albedo*(1.-metal*.85)*(uSunC*sun*l*.94+dome(N,see,ao));vec3 r=reflect(-V,N);vec3 env=mix(across(P,r),(uHor*.55+uFill*.3+uBounce*.5),clamp(rough*1.5+uEve*.4,0.,1.))*mix(.4,1.,see.x)*ao;c+=F*(env*(1.-rough*.55)+uSunC*sun*l*min(ggx(N,V,rough),9.));
#ifdef NIGHT
  c+=F*glint(N,V,rough)*ao;
#endif
  return c;}
`;

  // ---- The table of materials for everything that is modelled. [colour, roughness, metal, layer of stuff.js, how many metres one repeat has, relief, what it does]
  // What it does: 0 solid, 1 a printed panel from the atlas, 2 a light box, 3 an LED screen, 4 glass with something dark behind it, 5 a lamp, 6 a leaf, 7 solid and in the colour of the piece.
  const STUFF = {
    paint: ['#ffffff', .62, 0, 1, 1.6, .35, 7], gloss: ['#ffffff', .28, 0, 1, 3, .06, 7], steelpaint: ['#ffffff', .48, .0, 12, 2.2, .3, 7], concrete: ['#aaa69d', .9, 0, 0, 3.4, .9, 0], rough: ['#8f8b83', .95, 0, 8, 2.4, 1, 0], white: ['#cdcdc7', .5, 0, 1, 2, .2, 0],
    ivory: ['#d2cdbd', .55, 0, 1, 2, .2, 0], zinc: ['#a3a8aa', .42, .55, 12, 1.4, .3, 0], alu: ['#c4c7c8', .34, .75, 12, 2, .1, 0], steel: ['#c3c4c3', .36, .55, 13, 1.2, .12, 0], dark: ['#26272a', .6, 0, 1, 2, .2, 0], black: ['#0c0c0d', .75, 0, 1, 2, .1, 0], rust: ['#6d4a36', .85, .1, 12, 1.1, .8, 0],
    grey: ['#7d8082', .6, 0, 1, 2, .3, 0], rubber: ['#171718', .88, 0, 1, 1, .2, 0], wood: ['#8a6847', .7, 0, 11, 1.6, .7, 0], railtop: ['#d8dadb', .16, .95, 1, 1, 0, 0], print: ['#ffffff', .5, 0, 1, 2, .05, 1], box: ['#ffffff', .22, 0, 1, 2, .0, 2], led: ['#ffffff', .4, 0, 1, 2, 0, 3],
    glass: ['#0d1214', .05, 0, 1, 1, 0, 4], lamp: ['#fff1d8', .3, 0, 1, 1, 0, 5], leaf: ['#ffffff', .55, 0, 1, 1, 0, 6], red: ['#b3261c', .4, 0, 1, 2, .1, 0], amber: ['#e0a018', .4, 0, 1, 2, .1, 0], roof: ['#8e938d', .9, 0, 8, 3, .6, 0], stone: ['#8b857c', .95, 0, 10, 1.6, 1, 0], gold: ['#c9a14a', .35, .8, 1, 1, 0, 0], tileroof: ['#4b5055', .55, 0, 1, 1, .2, 0],
    asphalt: ['#ffffff', .92, 0, 7, 2.6, .8, 7], paving: ['#ffffff', .85, 0, 15, 2.0, .7, 7], mark: ['#ffffff', .7, 0, 7, 2.6, 0, 9], carpaint: ['#ffffff', .3, 0, 1, 1, 0, 10], cast: ['#ffffff', .9, 0, 0, 3.2, .8, 7],
    bark: ['#6f6458', .95, 0, 8, .7, 1, 0], orange: ['#d9591f', .45, 0, 1, 2, .1, 0], vendred: ['#a8221c', .35, 0, 1, 2, .05, 0], go: ['#12b48c', .25, 0, 1, 2, 0, 5],
    amberlens: ['#4a3208', .2, 0, 1, 2, 0, 0], redlens: ['#4a0f0b', .2, 0, 1, 2, 0, 0], tail: ['#d42e1a', .3, 0, 1, 1, 0, 5], net: ['#ffffff', .9, 0, 1, 2, .1, 7], beam: ['#ffe2b4', .3, 0, 1, 1, 0, 5],
    carglass: ['#0b0d0e', .05, 0, 1, 1, 0, 11], sage: ['#2f6b55', .3, 0, 1, 3, 0, 0],
    mirror: ['#d8dde0', .04, 1, 1, 1, 0, 4], cabin: ['#10140f', .05, 0, 1, 1, 0, 8], shutter: ['#ffffff', .5, .1, 9, 1.2, 1, 7], rib: ['#ffffff', .5, .1, 5, 1.2, 1, 7],
    // The railway at night, see rail.js. 12 stands in the light of a train, 13 is its lamps, 14 the windows of its other side, 15 its steel. Relief 1: too fine for a wide picture, so a strap grows pale there, and steel that is pressed into ribs.
    lining: ['#c9cabf', .6, 0, 1, 1, 0, 12], innerdoor: ['#8f9391', .4, 0, 1, 1, 0, 12], moquette: ['#25463a', .95, 0, 1, 1, 0, 12], cabinfloor: ['#4d4f4c', .6, 0, 1, 1, 0, 12], grab: ['#b9bdbd', .2, .8, 1, 1, 0, 12], strap: ['#d8d3c2', .4, 0, 1, 1, 1, 12],
    blind: ['#8a8673', .9, 0, 1, 1, 0, 12], soot: ['#141516', .9, 0, 1, 1, 0, 12], coat: ['#161b26', .9, 0, 1, 1, 0, 12], coatgrey: ['#4a4e52', .9, 0, 1, 1, 0, 12], coatbrown: ['#4b3a2b', .9, 0, 1, 1, 0, 12], coatred: ['#520c0a', .9, 0, 1, 1, 0, 12],
    trousers: ['#191a1e', .9, 0, 1, 1, 0, 12], skin: ['#86604f', .7, 0, 1, 1, 0, 12], hair: ['#0b0909', .5, 0, 1, 1, 0, 12], screen: ['#cfe4ff', .3, 0, 1, 1, 0, 13], lampglass: ['#ffffff', .3, 0, 1, 1, 0, 13], farpane: ['#0a0e0f', .05, 0, 1, 1, 0, 14],
    // 16 is concrete and 17 steel that stand close to a tube: `plate` in the colour of the piece, `iron` for pipes, trays and boxes.
    raw: ['#a09e97', .9, 0, 0, 3.4, .9, 16], plate: ['#ffffff', .5, 0, 12, 1.7, 1, 17], iron: ['#565b5c', .45, 0, 12, 1.4, 0, 17], cable: ['#131415', .6, 0, 1, 1, 0, 17],
    // The ground floors along the hill at night, see frontage.js. 18 is a wall that has stood in the rain, 19 a rolled shutter, 20 what lies in a lit room, 21 water along the kerb.
    mortar: ['#ffffff', .8, 0, 6, 3.2, .7, 18], tiles: ['#ffffff', .6, 0, 3, 1.2, .5, 18], mosaic: ['#ffffff', .6, 0, 2, 1.6, .5, 18], bricks: ['#ffffff', .8, 0, 4, 2.3, .8, 18], boards: ['#ffffff', .8, 0, 11, 1.8, .7, 18],
    slats: ['#ffffff', .5, .1, 12, 1, 1, 19], inside: ['#ffffff', .8, 0, 1, 1, 0, 20], runnel: ['#ffffff', .1, 0, 1, 1, 0, 21],
    ribbed: ['#c3c6c7', .4, 1, 13, 1, 1, 15], brushed: ['#c3c6c7', .3, 1, 13, 1, 0, 15],
  };
  const NAMES = Object.keys(STUFF);
  const srgb = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, rgb = c => Array.isArray(c) ? c : [1, 3, 5].map(i => srgb(parseInt(c.slice(i, i + 2), 16) / 255));

  // ---- The modeller. A part is made once out of boxes, bars, pipes and turned or pushed profiles, and then stands in as many places as wanted.
  const V = {add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]};
  class Model {
    constructor() { this.e = []; this.p = []; this.n = []; this.m = []; this.u = []; this.i = []; this.now = 0; this.ao = 1; this.moves = []; }
    // Everything made after this is out of that stuff.
    of(name) { this.now = NAMES.indexOf(name); if (this.now < 0) throw new Error(`There is no stuff called ${name}`); return this; }
    dim(ao) { this.ao = ao; return this; }
    // What is made inside `f` is moved, and turned about the axis y, x or z.
    at([x, y, z], f, turn = 0, axis = 'y') { this.moves.push([x, y, z, Math.cos(turn), Math.sin(turn), axis]); f(this); this.moves.pop(); return this; }
    vertex(p, n, uv = [0, 0], ao = 1) { for (let k = this.moves.length - 1; k >= 0; k--) { const [x, y, z, c, s, a] = this.moves[k]; if (a === 'y') { p = [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; n = [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c]; } else if (a === 'x') { p = [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; n = [n[0], n[1] * c - n[2] * s, n[1] * s + n[2] * c]; } else { p = [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; n = [n[0] * c - n[1] * s, n[0] * s + n[1] * c, n[2]]; } p = [p[0] + x, p[1] + y, p[2] + z]; } this.p.push(...p); this.n.push(n[0], n[1], n[2], ao * this.ao); this.m.push(this.now); this.e.push(0, 0, 0); this.u.push(...uv); return this.p.length / 3 - 1; }
    // Four corners, anticlockwise when seen from outside.
    quad(a, b, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], ao = [1, 1, 1, 1]) { const n = V.norm(V.cross(V.sub(b, a), V.sub(d, a))), k = [a, b, c, d].map((p, i) => this.vertex(p, n, uv[i], ao[i])); this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); return this; }
    // Centred over (x, z), standing on y. `open` leaves out faces nobody sees: any of l r d u b f. `soft` rounds the edges with one strip.
    box(x, y, z, w, h, d, {open = '', soft = 0, foot = 1} = {}) {
      const X = w / 2, Z = d / 2; if (soft > 0) return this.at([x, y, z], () => this.soft(w, h, d, Math.min(soft, w * .45, h * .45, d * .45)));
      const P = (a, b, c) => [x + a * X, y + b * h, z + c * Z], q = (s, a, b, c, e, ao) => open.includes(s) || this.quad(a, b, c, e, undefined, ao), low = [foot, foot, 1, 1];
      q('f', P(-1, 0, 1), P(1, 0, 1), P(1, 1, 1), P(-1, 1, 1), low); q('b', P(1, 0, -1), P(-1, 0, -1), P(-1, 1, -1), P(1, 1, -1), low); q('r', P(1, 0, 1), P(1, 0, -1), P(1, 1, -1), P(1, 1, 1), low); q('l', P(-1, 0, -1), P(-1, 0, 1), P(-1, 1, 1), P(-1, 1, -1), low); q('u', P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)); q('d', P(-1, 0, -1), P(1, 0, -1), P(1, 0, 1), P(-1, 0, 1)); return this;
    }
    soft(w, h, d, r) { // A box whose edges and corners are cut by one narrow face each, with round normals: enough for a line of light along every edge.
      const X = w / 2, Z = d / 2, C = {}, key = (a, b, c, k) => { const id = `${a}${b}${c}${k}`; if (C[id] === undefined) { const p = [a * (X - (k === 0 ? 0 : r)), (b > 0 ? h - (k === 1 ? 0 : r) : (k === 1 ? 0 : r)), c * (Z - (k === 2 ? 0 : r))], n = [k === 0 ? a : 0, k === 1 ? b : 0, k === 2 ? c : 0]; C[id] = this.vertex(p, n); } return C[id]; };
      const face = (list, n) => { const g = list.map(i => this.p.slice(i * 3, i * 3 + 3)), m = this.moves.length ? null : 0; let k = list; const c = V.cross(V.sub(g[1], g[0]), V.sub(g[2], g[0])), at = list[0] * 4, w0 = [this.n[at], this.n[at + 1], this.n[at + 2]]; let s = [0, 0, 0]; for (const i of list) s = V.add(s, this.n.slice(i * 4, i * 4 + 3)); if (V.dot(c, s) < 0) k = [...list].reverse(); for (let i = 2; i < k.length; i++) this.i.push(k[0], k[i - 1], k[i]); };
      for (const s of [-1, 1]) { face([key(s, -1, -1, 0), key(s, -1, 1, 0), key(s, 1, 1, 0), key(s, 1, -1, 0)]); face([key(-1, s, -1, 1), key(1, s, -1, 1), key(1, s, 1, 1), key(-1, s, 1, 1)]); face([key(-1, -1, s, 2), key(1, -1, s, 2), key(1, 1, s, 2), key(-1, 1, s, 2)]); }
      for (const a of [-1, 1]) for (const b of [-1, 1]) { face([key(a, b, -1, 0), key(a, b, 1, 0), key(a, b, 1, 1), key(a, b, -1, 1)]); face([key(a, -1, b, 0), key(a, 1, b, 0), key(a, 1, b, 2), key(a, -1, b, 2)]); face([key(-1, a, b, 1), key(1, a, b, 1), key(1, a, b, 2), key(-1, a, b, 2)]); for (const c of [-1, 1]) face([key(a, b, c, 0), key(a, b, c, 1), key(a, b, c, 2)]); }
      return this;
    }
    // A bar from a to b, w wide and h high. `up` says which way its height goes.
    bar(a, b, w, h = w, up = [0, 1, 0], caps = false) { const t = V.norm(V.sub(b, a)); if (Math.abs(V.dot(t, up)) > .97) up = Math.abs(t[1]) > .9 ? [0, 0, 1] : [0, 1, 0]; const s = V.norm(V.cross(t, up)), u = V.cross(s, t), c = (o, i, j) => V.add(o, V.add(V.mul(s, i * w / 2), V.mul(u, j * h / 2))), R = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) { const [i, j] = R[k], [e, f] = R[(k + 1) % 4]; this.quad(c(a, i, j), c(b, i, j), c(b, e, f), c(a, e, f)); } if (caps) { this.quad(c(a, -1, 1), c(a, 1, 1), c(a, 1, -1), c(a, -1, -1)); this.quad(c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)); } return this; }
    // A pipe through points. It keeps its section turned the same way, so that it does not twist in a bend.
    pipe(points, r, sides = 6, caps = false) { let side = null; const rings = points.map((p, i) => { const t = V.norm(V.sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)])); if (!side) side = V.norm(V.cross(t, Math.abs(t[1]) > .9 ? [0, 0, 1] : [0, 1, 0])); side = V.norm(V.sub(side, V.mul(t, V.dot(side, t)))); const u = V.cross(t, side), R = typeof r === 'function' ? r(i / (points.length - 1)) : r; return Array.from({length: sides + 1}, (_, k) => { const a = k / sides * Math.PI * 2, n = V.add(V.mul(side, Math.cos(a)), V.mul(u, Math.sin(a))); return this.vertex(V.add(p, V.mul(n, R)), n); }); });
      for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) this.i.push(rings[i - 1][k], rings[i - 1][k + 1], rings[i][k + 1], rings[i - 1][k], rings[i][k + 1], rings[i][k]);
      if (caps) for (const [at, p, sgn] of [[0, points[0], -1], [rings.length - 1, points.at(-1), 1]]) { const q = points[at + (at ? -1 : 1)], n = V.norm(V.sub(p, q)), R = typeof r === 'function' ? r(at ? 1 : 0) : r, c = this.vertex(p, n), base = rings[at].map(i => this.p.slice(i * 3, i * 3 + 3)); const saved = this.moves; this.moves = []; const o = base.map(b => this.vertex(b, this.n.slice(c * 4, c * 4 + 3))); this.moves = saved; for (let k = 0; k < sides; k++) sgn > 0 ? this.i.push(c, o[k], o[k + 1]) : this.i.push(c, o[k + 1], o[k]); } return this; }
    // Turns a profile of [radius, height] about the upright axis. Where two points share a place the edge stays hard.
    lathe(profile, sides = 12) { for (let i = 1; i < profile.length; i++) { const [r0, y0] = profile[i - 1], [r1, y1] = profile[i]; if (r0 === r1 && y0 === y1) continue; const l = Math.hypot(r1 - r0, y1 - y0), nr = (y1 - y0) / l, ny = -(r1 - r0) / l, a = [], b = []; for (let k = 0; k <= sides; k++) { const t = k / sides * Math.PI * 2, c = Math.cos(t), s = -Math.sin(t); a.push(this.vertex([r0 * c, y0, r0 * s], [nr * c, ny, nr * s])); b.push(this.vertex([r1 * c, y1, r1 * s], [nr * c, ny, nr * s])); } for (let k = 0; k < sides; k++) this.i.push(a[k], a[k + 1], b[k + 1], a[k], b[k + 1], b[k]); } return this; }
    // Pushes an outline in x and y, anticlockwise, from z0 to z1. Only for outlines that a fan from the first point fills.
    push(outline, z0, z1, {round = false, ends = 'both'} = {}) { const N = outline.length, nor = outline.map((p, i) => { const q = outline[(i + 1) % N], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0]; });
      for (let i = 0; i < N; i++) { const p = outline[i], q = outline[(i + 1) % N]; let a = nor[i], b = nor[i]; if (round) { a = V.norm(V.add(nor[(i + N - 1) % N], nor[i])); b = V.norm(V.add(nor[i], nor[(i + 1) % N])); } const k = [this.vertex([p[0], p[1], z1], a), this.vertex([p[0], p[1], z0], a), this.vertex([q[0], q[1], z0], b), this.vertex([q[0], q[1], z1], b)]; this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); }
      for (const [z, n] of [[z1, 1], [z0, -1]]) { if (ends !== 'both' && ends !== (n > 0 ? 'front' : 'back')) continue; const k = outline.map(p => this.vertex([p[0], p[1], z], [0, 0, n])); for (let i = 2; i < N; i++) n > 0 ? this.i.push(k[0], k[i - 1], k[i]) : this.i.push(k[0], k[i], k[i - 1]); } return this; }
    // A smooth sheet: f(u, v) gives a point, and its normals come from its neighbours.
    sheet(f, a, b, {flip = false, uv = null, wrap = false} = {}) { const at = [], k = []; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) at.push(f(i / a, j / b)); const g = (i, j) => at[Math.min(Math.max(j, 0), b) * (a + 1) + (wrap ? (i + a) % a : Math.min(Math.max(i, 0), a))]; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { let du = V.sub(g(i + 1, j), g(i - 1, j)); if (Math.hypot(...du) < 1e-7) { const l = j ? j - 1 : j + 1; du = V.sub(g(i + 1, l), g(i - 1, l)); } let n = V.norm(V.cross(du, V.sub(g(i, j + 1), g(i, j - 1)))); if (flip) n = V.mul(n, -1); k.push(this.vertex(at[j * (a + 1) + i], n, uv ? uv(i / a, j / b) : [0, 0])); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const q = [k[j * (a + 1) + i], k[j * (a + 1) + i + 1], k[(j + 1) * (a + 1) + i + 1], k[(j + 1) * (a + 1) + i]]; flip ? this.i.push(q[0], q[2], q[1], q[0], q[3], q[2]) : this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); } return this; }
    // A flat piece that shows a picture of the atlas. `rect` is what Signs.rect gives.
    // It also notes where on the picture a corner is and how many lamps stand along it, so that light can fall on it from its upper edge.
    panel(x, y, z, w, h, [u0, v0, u1, v1]) { this.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]); const n = Math.max(2, Math.round(w / 1.8)); this.e.splice(-12, 12, 0, 0, n, 255, 0, n, 255, 255, n, 0, 255, n); return this; }
  }

  // ---- Parts that are used in many places are registered under a name, with the axes along which they grow.
  const parts = {};
  const part = (name, make, grow = 'xyz') => { parts[name] = {make, grow, mesh: null}; };

  // Random numbers that are the same every time.
  const dice = seed => { let s = (seed * 2654435761 ^ 0x9e3779b9) >>> 0; const r = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; r.in = (a, b) => a + (b - a) * r(); r.of = list => list[Math.floor(r() * list.length)]; r.yes = p => r() < p; return r; };
  return {LIGHT, HEAD, SHADE, STUFF, NAMES, rgb, V, Model, parts, part, dice};
})();
