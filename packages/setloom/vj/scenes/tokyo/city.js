/* SPDX-License-Identifier: AGPL-3.0-only */
// The city: takes walls, parts, signs and wires, lights them once, and draws them for any second. A picture depends on nothing but the second and the camera.
Tokyo.pass = renderer => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const mesh = new THREE.Mesh(g), scene = new THREE.Scene(), camera = new THREE.Camera(); mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;
  return {material: (fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position;out vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more}),
    draw(material, target = null, layer = 0) { mesh.material = material; renderer.setRenderTarget(target, layer); renderer.render(scene, camera); }, free: () => g.dispose()};
};
Tokyo.city = (() => {
  const {HEAD, SHADE, LIGHT, STUFF, NAMES, Model, parts, rgb} = Tokyo, ROW = 512, LAMPS = 256;
  // ---- Everything modelled is drawn by one material. Where a piece stands, when it is born, its colour and its size are four texels in a list.
  const STAND = `uniform sampler2D uList;uniform float uRun[5];uniform vec4 uGo[12];uniform float uSlant[12];in vec3 position;in vec4 normal;in vec4 aMat;in vec2 uv;in float aId;
struct Piece{vec3 at;float turn;vec3 size;float born;vec3 tint;float take;float seed;float lamp;vec3 axes;float run;float gone;};
Piece piece(){int i=int(aId+.5);ivec2 k=ivec2((i%${ROW})*5,i/${ROW});vec4 a=texelFetch(uList,k,0),b=texelFetch(uList,k+ivec2(1,0),0),c=texelFetch(uList,k+ivec2(2,0),0),d=texelFetch(uList,k+ivec2(3,0),0),e=texelFetch(uList,k+ivec2(4,0),0);float m=d.z;Piece q=Piece(a.xyz,a.w,b.xyz,b.w,c.rgb,c.w,d.x,d.y,vec3(mod(m,2.),mod(floor(m*.5),2.),mod(floor(m*.25),2.)),d.w,e.x);
  // What drives stands where the second puts it.
  if(q.run>4.5){vec4 g=uGo[int(q.run)-5];float c2=cos(g.w),s2=sin(g.w);q.at=g.xyz+vec3(q.at.x*c2+q.at.z*s2,q.at.y,-q.at.x*s2+q.at.z*c2);q.turn+=g.w;}return q;}
// A piece grows along its axes: a pipe upwards, a sign out of its wall, a rail along its length.
vec3 stand(Piece q,out float grown){grown=ease(uT-q.born,q.take)*ease(q.gone-uT,q.take);vec3 p=position*q.size*mix(vec3(1.),vec3(grown),q.axes);float c=cos(q.turn),s=sin(q.turn);vec3 w=q.at+vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);if(q.run>4.5){float k=uSlant[int(q.run)-5];w.y+=(uGo[int(q.run)-5].z-w.z)*k;}else w.x+=uRun[int(q.run)];return w;}
`;
  const SOLID_V = `${HEAD}${STAND}out vec3 vW,vN,vL,vO;out float vAo;out vec2 vUv;flat out vec4 vTint;flat out vec2 vLamp;out vec2 vLamp2;flat out int vMat,vRun;
#ifdef NIGHT
flat out float vMark;
#endif
void main(){Piece q=piece();float g;vW=stand(q,g);float c=cos(q.turn),s=sin(q.turn);vec3 n=normalize(normal.xyz/q.size);vO=n;vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);vL=position*q.size+vec3(q.seed*3.7,q.seed*7.1,q.seed*5.3);vAo=normal.w;vUv=uv;vTint=vec4(q.tint,q.seed);vLamp=vec2(q.lamp,g);vLamp2=vec2(aMat.y*aMat.w,aMat.z)/255.;vMat=int(aMat.x+.5);vRun=int(q.run);
#ifdef NIGHT
  // The last byte of a corner: 255 for the paper of a lantern, 254 for a cloth, 253 for what has another shape at night. For a sign it is the number of lamps along it.
  vMark=aMat.w;if(aMat.w==253.)g=0.;
#endif
  gl_Position=g<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const SOLID_C = `${HEAD}${STAND}void main(){float g;Piece q=piece();vec3 w=stand(q,g);gl_Position=g<=0.||q.run>.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.);}`;
  const SOLID = `${HEAD}${SHADE}in vec3 vW,vN,vL,vO;in float vAo;in vec2 vUv;flat in vec4 vTint;flat in vec2 vLamp;in vec2 vLamp2;flat in int vMat,vRun;out vec4 o;uniform sampler2D uTable,uSigns;
float stripes(float x,float k,float w){float a=x-w*.5,b=x+w*.5;return clamp((k*floor(b)+min(fract(b),k)-k*floor(a)-min(fract(a),k))/w,0.,1.);}
// The railway and the ground under it. Cars have a program of their own and no need of this, and without it they are ready sooner.
#if defined(NIGHT)&&defined(RAIL)
${Tokyo.rail.NIGHT}
#endif
uniform sampler2D uPool;uniform vec2 uView;uniform vec4 uCar[8];uniform float uCarL[8],uCarS[8];uniform float uRain;uniform vec3 uPuddle;
// ---- Ground after rain. Two mirror pictures lie side by side in uPool, one as sharp as a puddle and one drawn out as wet asphalt does it; below for the flat street, above for the one that climbs.
vec3 mirror(vec2 u,float dull,float hill){u=clamp(u,vec2(.002),vec2(.998));return texture(uPool,(u+vec2(dull,hill))*.5).rgb;}
vec3 beams(vec3 P){vec3 c=vec3(0.);for(int i=0;i<8;i++){if(uCarL[i]<=0.)continue;vec2 d=P.xz-uCar[i].xy;float a=dot(d,uCar[i].zw)-1.7*uCarS[i],b=dot(d,vec2(-uCar[i].w,uCar[i].z)),w=.95+max(a,0.)*.17;c+=vec3(1.,.84,.60)*uCarL[i]*smoothstep(.2,3.2,a)*exp(-a*.17)*exp(-pow(max(abs(b)-.25,0.)/w,2.))*9.;
#ifdef NIGHT
  // Behind it the road is red.
  a=-a-3.3*uCarS[i];if(a>-.6&&a<7.&&abs(b)<4.)c+=vec3(1.,.028,.014)*uCarL[i]*smoothstep(-.6,.5,a)*exp(-max(a,0.)*.75)*exp(-b*b/(.8+a*a*.3))*.55;
#endif
}return c;}
// What a car takes from the ground: the light under it, the sun beside it, and on the avenue the light of the shops, which comes from behind it.
vec3 parked(vec3 P){vec3 s=vec3(1.);for(int i=0;i<8;i++){if(uCarL[i]<0.)continue;vec2 d=P.xz-uCar[i].xy;if(dot(d,d)>90.)continue;vec2 w=uCar[i].zw,q=vec2(dot(d,w),dot(d,vec2(-w.y,w.x))),e=abs(q)-vec2(1.62,.66)*uCarS[i];s.x=min(s.x,mix(.16,1.,smoothstep(-.30,.75,length(max(e,0.))+min(max(e.x,e.y),0.))));
  if(P.z>0.){vec2 g=vec2(d.x,d.y-clamp(d.y,0.,2.6));e=abs(vec2(dot(g,w),dot(g,vec2(-w.y,w.x))))-vec2(1.75,.70)*uCarS[i];s.z=min(s.z,mix(.10,1.,max(smoothstep(-.35,.55+.25*max(d.y,0.),max(e.x,e.y)),smoothstep(.8,3.8,d.y))));}
  if(uSun.y>.02){vec2 m=uSun.xz/uSun.y;vec2 a=q+vec2(dot(m,w),dot(m,vec2(-w.y,w.x)))*.85*uCarS[i];e=abs(a)-vec2(1.6,.72)*uCarS[i];s.y=min(s.y,smoothstep(-.10,.16,max(e.x,e.y)));}}return s;}
float bend(float z){float k=max((-70.-z)/166.,0.);return 27.*k*k;}
vec3 wet(vec3 P,vec3 G,vec3 N,vec3 V,vec3 k,float grain,float damp,float sun,vec4 see,float ao){
  // The street that climbs is seen so flat that a round spot turns into a line across it. So everything on it is laid out along its length, and stands upright in the picture.
  float hill=smoothstep(-19.,-31.,P.z),X=P.x-bend(P.z),pool,track=0.;vec3 car=parked(P);sun*=car.y;ao*=car.x;
  float flatly=noise(P.xz*vec2(.13,.24)+3.)*.52+noise(P.xz*vec2(.42,.80)+7.)*.30+noise(P.xz*vec2(1.9,2.7)+3.)*.18;pool=smoothstep(.50,.63,flatly);
  float up1=noise(vec2(X*13.,P.z*.85))*.5+noise(vec2(X*31.,P.z*1.9)+7.)*.5,up2=noise(vec2(X*2.3,P.z*.11)+3.)*.55+noise(vec2(X*6.1,P.z*.31)+11.)*.45;
  if(hill>0.){track=max(exp(-pow((abs(X-8.5)-.76)/.27,2.)),exp(-pow((abs(X-14.5)-.76)/.27,2.)));float low=smoothstep(.55,.72,noise(vec2(X*.42,P.z*.040)+5.)*.6+up2*.4)*.62+track*.30*smoothstep(.35,.60,up2);pool=mix(pool,low,hill);}pool=max(pool,.90*smoothstep(.95,.45,car.z))*damp;
#if defined(NIGHT)&&defined(RAIL)&&!defined(MIRROR)
  // Whoever stands under the bridge sees the road itself. It lies in shallow waves, with a rut for every wheel and a gutter along each wall, and water stands only where it is low. Round that the stones stick out of the film of
  // water and break up what it mirrors. Three pieces were dug up and filled again; their edges are sealed with tar, and the rest has begun to crack. Farther away than forty metres nothing of it is left.
  float near=smoothstep(44.,26.,distance(cameraPosition,P))*(1.-hill),dull_=0.;vec2 stir=vec2(0.);
  if(near>0.){
    vec2 p=P.xz,wp=max(fwidth(p),vec2(1e-4));float wm=max(wp.x,wp.y);
    float street_=smoothstep(4.,-1.,p.y),rut=street_*max(exp(-pow((abs(p.x-8.5)-.76)/.28,2.)),exp(-pow((abs(p.x-14.5)-.76)/.28,2.))),gutter=street_*max(smoothstep(5.7,5.0,p.x),smoothstep(17.3,18.0,p.x));
    vec3 a_=vec3(length(max(abs(p-vec2(7.9,-5.1))-vec2(1.5,1.7),0.)),length(max(abs(p-vec2(12.75,-5.))-vec2(.42,9.),0.)),length(max(abs(p-vec2(14.6,6.1))-vec2(2.1,1.3),0.)));
    vec3 b_=vec3(max(abs(p.x-7.9)-1.5,abs(p.y+5.1)-1.7),max(abs(p.x-12.75)-.42,abs(p.y+5.)-9.),max(abs(p.x-14.6)-2.1,abs(p.y-6.1)-1.3));
    float edge=min(b_.x,min(b_.y,b_.z)),patch_=smoothstep(wm,-wm,edge),tar=mark(edge,.024,wm);
    float low=noise(p*vec2(.17,.31)+3.)*.54+noise(p*vec2(.52,.95)+7.)*.27+noise(p*vec2(2.3,3.3)+3.)*.12+noise(p*vec2(8.,10.))*.05+rut*.07+gutter*.13-patch_*.05;
    float stands=smoothstep(-.012,.016,low-mix(.80,.555,damp));
    float bent=noise(p*1.05+vec2(noise(p*2.9),noise(p*2.9+9.))*.6),crack=mark(bent-.5,.007,fwidth(bent))*smoothstep(.52,.62,noise(p*.23+11.))*(1.-patch_);
    pool=mix(pool,stands*damp,near);dull_=near*(1.-stands);
    k*=mix(1.,(1.-.30*patch_)*(1.-.65*max(tar,crack))*mix(.30+2.2*grain*grain+.6*grain,1.1,patch_*.5),near);
    // Where the stones are finer than a pixel they only make the picture duller.
    float fine=smoothstep(.12,.03,wp.y);stir=near*(1.-stands)*fine*(vec2(noise(p*vec2(41.,11.)),noise(p*vec2(33.,8.)+4.))-.5)*vec2(1.2,3.2);}
#endif
  k=mix(k,k*k*.75+k*.16,damp);k*=mix(1.,.90+.22*up1,hill)*(1.-.52*uEve*(1.-damp));
  vec3 c=k*(uSunC*sun*max(dot(N,uSun),0.)*.94+dome(N,see,ao)+beams(P)*uShine)*mix(1.,car.z,uShine);if(damp<=0.)return c;
  float f=.02+.98*pow(1.-clamp(dot(G,V),0.,1.),5.);vec2 u=gl_FragCoord.xy/uView,w=vec2(noise(P.xz*vec2(2.1,1.1)+5.),noise(P.xz*vec2(1.7,1.3)+9.))-.5;
#if defined(NIGHT)&&defined(RAIL)&&!defined(MIRROR)
  w+=stir;
#endif
  if(uRain>0.){// Drops: one ring after the other in every cell of the ground.
    vec2 g=P.xz*1.7,i=floor(g);float h=hash(i),t=fract(uT*1.15+h*9.),r=length(fract(g)-.5-(vec2(hash(i+3.),hash(i+7.))-.5)*.5);w+=uRain*vec2(1.,2.2)*sin((r-t*.42)*70.)*smoothstep(.05,.0,abs(r-t*.42))*(1.-t)*step(h,.62)*.8;}
  vec2 q=u+mix(w*vec2(.004,.012)+(grain-.5)*vec2(.0,.010),(vec2(up1,up2)-.5)*vec2(.0022,.016),hill),q2=u+mix(w*vec2(.0008,.0030),(vec2(up1,up2)-.5)*vec2(.0010,.0040),hill);
  // Whatever shakes the ground sends quick waves over the water, two long ones and a short one that is left out where it would be finer than a pixel.
  // At rest nothing here is touched, not even by a product with 1, which would round differently.
  if(uPuddle.z!=1.){
    float bent=5.*noise(P.xz*.45+2.),a=dot(P.xz,vec2(3.1,1.2))+bent-uT*29.,b=dot(P.xz,vec2(-2.3,1.9))-bent+uT*23.,e=dot(P.xz,vec2(9.,13.))+bent*3.-uT*53.;
    vec2 run=max(uPuddle.z-1.,0.)*(vec2(sin(a),sin(b))+.7*sin(e)*(1.-smoothstep(.5,1.8,fwidth(e))));
    q=u+(q-u)*mix(1.,uPuddle.z,.6)+run*vec2(.0010,.0030);q2=u+(q2-u)*mix(1.,uPuddle.z,.6)+run*vec2(.0003,.0009);}
  vec3 dull=hill<=0.?mirror(q,1.,0.):hill>=1.?mirror(q,1.,1.):mix(mirror(q,1.,0.),mirror(q,1.,1.),hill),sharp=hill<=0.?mirror(q2,0.,0.):hill>=1.?mirror(q2,0.,1.):mix(mirror(q2,0.,0.),mirror(q2,0.,1.),hill);
  float rough=mix(.52+.5*grain,(.42+.62*up1)*(.72+.5*up2),hill);
#if defined(NIGHT)&&defined(RAIL)&&!defined(MIRROR)
  rough=mix(rough,.08+.80*grain,dull_);
#endif
  return c*(1.-f*damp*mix(.45,.9,pool))+mix(dull*rough*mix(1.,1.22,hill),sharp*.94,pool*.92)*f*damp*mix(1.,car.x,.75);}
#ifdef NIGHT
flat in float vMark;uniform vec4 uAbove;
#define LIT(c) paper(c,tone)
// A light box: tubes behind a sheet of milky plastic. It is brightest along them, falls off to the frame, and has yellowed where thirty summers have reached under the edge. In a wide box the tubes lie, two
// above each other and end to end; in a narrow one they stand. No two of them are equally old.
float around(float x,float w){return exp(-x*x/(w*w));}
vec3 boxed(vec2 q,float n,vec2 p,float seed){
  bool wide=n>2.5;float u=q.x/n,at=wide?q.x:q.y*3.,row=wide?q.y:u,i=floor(at),f=at-i,end=smoothstep(0.,.09,f)*smoothstep(1.,.91,f);
  float a=around(row-.27,.17)*mix(.88,1.06,hash(i*3.1+seed)),b=around(row-.74,.17)*mix(.88,1.06,hash(i*5.7+seed+4.)),rim=smoothstep(0.,.16,q.y)*smoothstep(1.,.84,q.y)*smoothstep(0.,wide?.16/n:.2,u)*smoothstep(1.,wide?1.-.16/n:.8,u);
  float dust=.90+.13*noise(p*vec2(1.3,2.1))+.05*noise(p*7.),k=(.50+.62*(a+b)*mix(.80,1.,end))*mix(.60,1.,rim)*dust;return k*mix(vec3(1.02,.86,.62),vec3(1.),.35+.65*rim*smoothstep(.0,.8,a+b));}
// Paper on rings of bamboo with a bulb in the middle. Where the look goes straight to the bulb the paper burns, at the sides it goes through more of it and through the shadow of the rings.
vec3 lantern_(vec3 c,vec3 N,vec3 V,float h,float px,vec3 tone,vec3 p){
  float f=max(dot(N,V),0.),r=h*17.,x=abs(fract(r)-.5),soft=clamp(px*17./.74,0.,.5),ring=smoothstep(.40-soft*.4,.47+soft*.3,x)*mix(1.,.5,soft*2.);
  float core=exp(-pow((h-.44)*2.5,2.))*pow(f,2.2),paper_=.17+.44*pow(f,1.2)*exp(-pow((h-.46)*1.7,2.))+.95*core;vec3 warm=mix(vec3(1.),vec3(1.25,.80,.42),core);
  return c*warm*paper_*(1.-.46*ring)*(.93+.14*noise(p.xy*vec2(23.,60.)))*(given(tone)?tone*1.2:vec3(1.))*1.5;}
#else
#define LIT(c) (c)*tone
#endif
#if defined(NIGHT)&&defined(RAIL)
${Tokyo.frontage?.NIGHT ?? ''}
#endif
void main(){own=vRun;vec4 a=texelFetch(uTable,ivec2(vMat,0),0),b=texelFetch(uTable,ivec2(vMat,1),0);vec3 N=normalize(vN),V=normalize(cameraPosition-vW),c=a.rgb;float rough=a.w,metal=b.x,does=b.w,ao=vAo;
#if defined(NIGHT)&&defined(RAIL)
  ${Tokyo.frontage?.EARLY ?? ''}
  if(does>11.5&&does<14.5){// Inside a train. Its own lamps are all the light there is, so the lamps of the city need not be asked.
    vec3 q=cabinAt(vW,vRun),L=cabinLamp(vRun),in_;
#ifdef MIRROR
    in_=does>13.5?vec3(.03):does>12.5?L*4.:c*L*.5;
#else
    if(does>13.5){float px=length(fwidth(q))*.7;vec3 r=reflect(-V,N);in_=cabinBack(q,r,px)*L*(.36+.64*pow(1.-clamp(dot(N,V),0.,1.),5.))+uHor*.12;}
    else if(does>12.5)in_=c*L*5.;
    else{c*=.97+.06*noise(vL.xy*2.3+vL.z*3.7);
      // A strap that is hardly wider than a pixel takes the tone of what is round it, or the row of them would glitter while the train passes.
      if(texelFetch(uTable,ivec2(vMat,2),0).x>.5)c*=1.-.72*smoothstep(.0095,.019,max(length(dFdx(vW)),length(dFdy(vW))));
      in_=c*(1.-metal*.7)*cabinLight(q,N)*L*ao+(rough<.45?mix(vec3(.05),c,metal)*cabinGlint(q,N,V,metal>.5?26.:9.)*L*1.3:vec3(0.));}
    in_+=c*(uFill*.25+uHor*.10);
#endif
    o=vec4(film(air(in_*vec3(.92,1.,.96),vW)),over(vW));return;}
#endif
#ifdef NIGHT
  exact=does>15.5&&does<17.5;
#endif
  vec4 mine=lampAt(vLamp.x);float lamp=mine.a;vec3 tone=mine.rgb;vec4 see=openAt(vW,N);float sun=uSunC.x>0.&&(dot(N,uSun)>0.||does==6.)?sunAt(does==6.?vW+uSun*.40:vW,N):0.;
  if(does==4.){// Glass, with something dark or something light far behind it.
    vec3 r=reflect(-V,normalize(N+(vec3(noise(vL.xy*1.3),noise(vL.yz*1.1+5.),noise(vL.zx*1.2+9.))-.5)*.03)),m=across(vW,r)*mix(.4,1.,see.x);float f=mix(.07+.93*pow(1.-clamp(dot(N,V),0.,1.),5.),.92,metal);vec3 in_=c*(dome(N,see,1.)*2.+uSunC*sun*max(dot(N,uSun),0.)*.6);o=vec4(film(air(mix(in_*(1.-metal),m,f)+uSunC*sun*min(ggx(N,V,.10),6.)*.25,vW)),over(vW));return;}
  if(does==8.){// The glass of a train. The look goes on through the car: seats along both sides, poles beside the doors, straps, and the street behind the windows of the other side.
    vec3 r=reflect(-V,normalize(N+vec3(noise(vL.xy*vec2(.9,1.7))-.5,noise(vL.xy*vec2(1.1,1.3)+7.)-.5,0.)*.012)),m=across(vW,r);float f=.09+.91*pow(1.-clamp(dot(N,V),0.,1.),5.),s=sign(vO.z);vec3 d=vec3(-V.x*sign(N.z),-V.y,-abs(V.z)),q=vec3(vL.x*s,vL.y,1.44);float w=max(length(dFdx(vL)),length(dFdy(vL))),far=2.80/max(-d.z,.05),ty=d.y<0.?(1.13-q.y)/min(d.y,-1e-3):(3.25-q.y)/max(d.y,1e-3);bool side_=far<ty;vec3 h=q+d*min(far,ty);
    float px=mod(h.x+4.87*.5,4.87)-2.435,door=smoothstep(.66,.64,abs(px)),a=abs(px)-1.18,win=smoothstep(.0,.04,a)*smoothstep(1.86,1.90,h.y)*smoothstep(2.70,2.66,h.y),dw=smoothstep(.06,.10,abs(px))*smoothstep(.56,.52,abs(px))*smoothstep(1.78,1.82,h.y)*smoothstep(2.62,2.58,h.y);vec3 day=uFill*.16+uHor*.10,out_=uHor*.34+uFill*.45+uBounce*1.1;vec3 lampC=mix(vec3(1.,.97,.90)*.42,vec3(1.,.93,.80)*.92,uEve)*uGlow.y*ABOARD(vRun-1);
#ifdef NIGHT
    lampC*=vec3(.46,.62,.62);
#endif
   out_*=1.-.7*uEve;
    vec3 c2;if(side_){c2=mix(vec3(.66,.66,.63),vec3(.50,.52,.52),door)*(day+lampC);c2=mix(c2,vec3(.10,.20,.15)*(day*1.6+lampC),(1.-door)*smoothstep(2.02,1.98,h.y));c2=mix(c2,out_*(.55+.45*smoothstep(1.9,2.6,h.y+.3*noise(vec2(h.x*.7+vW.x*.2,3.)))),max(win*(1.-door),dw*door)*.86);}else c2=d.y>0.?vec3(.72)*(day+lampC)+vec3(1.,.97,.9)*uGlow.y*1.6*ABOARD(vRun-1)*smoothstep(.10,.06,abs(abs(h.z)-.6)):vec3(.20,.19,.18)*day;
    // Seats on the near side, seen from behind, and what hangs from the ceiling.
    vec3 q1=q+d*(.35/max(-d.z,.05));float p1=abs(mod(q1.x+2.435,4.87)-2.435),seat=smoothstep(.95,.97,p1)*smoothstep(1.98,1.95,q1.y);c2=mix(c2,vec3(.07,.13,.10)*(day*1.5+lampC*.6),seat*.9);vec3 q2=q+d*(.62/max(-d.z,.05));float sx=mod(q2.x,.42)-.21,ringY=q2.y-2.62,strap=smoothstep(w,0.,abs(sx)-.012)*step(2.70,q2.y)+smoothstep(w+.008,0.,abs(length(vec2(sx,ringY))-.055)-.008);c2=mix(c2,vec3(.80,.80,.76)*(day*1.4+lampC),clamp(strap,0.,1.)*.8*smoothstep(.05,.015,w)*step(.9,abs(mod(q2.x+2.435,4.87)-2.435)));float pole=smoothstep(w,0.,abs(abs(mod(q2.x+2.435,4.87)-2.435)-.86)-.016);c2=mix(c2,vec3(.75)*(day*1.6+lampC),pole*.8*smoothstep(.08,.02,w));
    o=vec4(film(air(mix(c2*mix(vec3(.72,.80,.76),vec3(.94,.90,.82),uEve),m,f),vW)),over(vW));return;}
#if defined(NIGHT)&&defined(RAIL)
  ${Tokyo.frontage?.DRAW ?? ''}
  if(does>14.5){
    if(does>16.5&&texelFetch(uTable,ivec2(vMat,2),0).x>.5)c*=vTint.rgb;
#ifdef MIRROR
    o=vec4(film(air(c*dome(N,see,ao)*.7,vW)),over(vW));return;
#else
    if(does>15.5){o=vec4(film(air(does>16.5?oldPaint(vW,N,V,c,see,ao):rawConcrete(vW,N,V,c,see,ao),vW)),over(vW));return;}
    o=vec4(film(air(sheetSteel(vW,vL,N,V,c,texelFetch(uTable,ivec2(vMat,2),0).x,ao,see),vW)),over(vW));return;
#endif
  }
#endif
  if(does==9.){// Paint on the road, worn by wheels.
    vec4 s=stuff(vec3(vW.xz/2.6,7.)),t=stuff(vec3(vW.xz/vec2(5.1,3.3),12.));float keep=smoothstep(.98,.55,s.r*.7+t.r*.55+.22*noise(vW.xz*1.7));vec3 k=mix(vec3(.12)*(s.r*2.),vTint.rgb*c*(.80+.4*s.r),keep);o=vec4(film(air(wet(vW,N,N,V,k,s.r,uWet*.9,sun,see,ao),vW)),over(vW));return;o=vec4(film(air(light(vW,N,V,k,.7,0.,ao,sun,see),vW)),over(vW));return;}
#ifdef CAR
  if(does==10.){// The paint of a car: colour under a clear coat, and holes where the wheels turn.
    if(dot(vUv,vUv)<1.)discard;vec3 k=vTint.rgb;float low=smoothstep(.75,.25,vL.y);k=mix(k,vec3(.16,.145,.125),low*.30*(.5+noise(vL.xz*3.)));vec3 q=light(vW,N,V,k,.55,0.,ao,sun,see);vec3 r=reflect(-V,N);float f=.060+.90*pow(1.-clamp(dot(N,V),0.,1.),5.);q+=f*mix(uSunC*.10+uFill*.10,across(vW,r),smoothstep(-.02,.05,r.y))*ao*mix(.5,1.,see.x)+uSunC*sun*min(ggx(N,V,.12),14.)*.20;o=vec4(film(air(q,vW)),over(vW));return;}
#endif
  if(does==11.){// The glass of a car: the seats stand dark before the windows of the other side.
    vec3 r=reflect(-V,N),m=across(vW,r)*mix(.55,1.,see.x);float f=.075+.92*pow(1.-clamp(dot(N,V),0.,1.),5.);vec3 q=vL-vec3(vTint.w*3.7,vTint.w*7.1,vTint.w*5.3),d=refract(-V,N,.8);float back=1.2/max(abs(d.z),.25);vec3 h=q+vec3(0.,d.y*back,0.);float tall=smoothstep(2.,2.2,vL.y),lo=mix(.98,1.42,tall),hi=mix(1.54,2.40,tall),win=smoothstep(lo-.03,lo+.03,h.y)*smoothstep(hi+.03,hi-.03,h.y);float px=length(dFdx(vL)),sx=fract(q.x*1.12+.2),seat=smoothstep(.27,.23,abs(sx-.5))*smoothstep(lo+.36,lo+.32,q.y+abs(sx-.5)*.3);
    vec3 in_=mix(vec3(.030,.031,.033),(uHor*.42+uBounce*.5)*vec3(.62,.70,.68),win*.55*step(.2,abs(N.z)));in_=mix(in_,vec3(.022),seat*.85)+vec3(.045)*uSunC*sun*max(dot(N,uSun),0.)*(1.-win*.5);o=vec4(film(air(mix(in_,m,f)+uSunC*sun*min(ggx(N,V,.09),7.)*.22,vW)),over(vW));return;}
#ifdef NIGHT
  // A street lamp is far brighter than anything it lights, and in the mirror that brightness is what draws its long streak. A signal or a tail lamp keeps its colour.
  if(does==5.){
    bool small=min(c.r,c.g)<.6;float peak=small?4.:uRaw>.5?40.:9.;
    vec3 glow_=given(tone)?pow(tone,vec3(1.5))*peak:c*(small?vec3(4.,2.2,1.3):uRaw>.5?vec3(40.,24.,11.):vec3(9.,4.4,1.7));
    o=vec4(film(air(c*dome(N,see,ao)+glow_*lamp,vW)),over(vW));return;}
#endif
  if(does==5.){float on=step(.001,uGlow.x*step(.4,uGlow.x))+lamp;o=vec4(film(air(c*(dome(N,see,ao)*.6+uSunC*sun*max(dot(N,uSun),0.)*.5)+toned(c*on*1.7,tone),vW)),over(vW));return;}
  if(does==6.){// A leaf lets the sun through and turns yellow in it.
    vec3 t3=vTint.rgb;c=max(t3.r,max(t3.g,t3.b))-min(t3.r,min(t3.g,t3.b))<.3*t3.g?vec3(.066,.100,.030):t3;if(!gl_FrontFacing)N=-N;float h=hash(vUv*91.+vTint.w);c*=vec3(.70+.60*h,.76+.48*h,.70+.4*h);float front=max(dot(N,uSun),0.),through=max(-dot(N,uSun),0.)*.55+.18;c=mix(c,vec3(dot(c,vec3(.3,.6,.1))),.22);float wax=.035+.25*pow(1.-abs(dot(N,V)),4.);vec3 lit=c*(uSunC*sun*(front*.85)+dome(N,see,ao))+c*vec3(1.30,1.18,.50)*uSunC*sun*through*ao*.42+(uHor*.5+uFill*.3)*wax*ao*.45+uSunC*sun*ggx(N,V,.42)*.020*ao;o=vec4(film(air(lit,vW)),over(vW));return;}
  if(does>0.&&does<4.){vec4 s=texture(uSigns,vUv);c=s.rgb*s.rgb*(s.rgb*.305+.682)+s.rgb*.012;// from sRGB, near enough
    float on=min(1.,step(.18+.5*hash(floor((vLamp.y)*22.)+vTint.w),vLamp.y))*step(.35,vLamp.y);// A tube stutters before it stays on.
#ifdef NIGHT
    if(vMark>254.5){vec3 q=light(vW,N,V,c*.8,.6,0.,ao,sun,see),k=mix(vec3(dot(c,GREY)),c,1.12);o=vec4(film(air(q+lantern_(max(k,0.),N,V,vLamp2.y,length(dFdy(vL)),tone,vL)*lamp*uGlow.z,vW)),over(vW));return;}
    if(vMark>253.5){// Cloth before a lit window: the light comes through it, less where it is folded and least where the hem lies double.
      if(!gl_FrontFacing)N=-N;float h=vLamp2.y,hem=smoothstep(.062,.055,h)+.7*smoothstep(.945,.955,h),weave=.93+.14*noise(vL.xy*vec2(140.,60.)),thin=pow(abs(N.z),7.)*(1.+.6*N.x);c=c*weave;
      vec3 q=light(vW,N,V,c*.9,.85,0.,ao,sun,see);o=vec4(film(air(q+LIT(c)*lamp*uGlow.z*(.07+.50*thin)*(1.-.55*hem),vW)),over(vW));return;}
#endif
#ifdef NIGHT
    if(does==1.&&any(equal(vec4(vLamp.x),uAbove))){// A painted board with nothing in it but the light of the tube over its head.
      vec3 q=light(vW,N,V,c*(.86+.2*noise(vL.xy*vec2(9.,1.2))),.5,0.,ao,sun,see);float x=vLamp2.x/max(vMark,1.)*2.-1.;o=vec4(film(air(q+LIT(c)*lamp*uGlow.z*(.10+.62*vLamp2.y*vLamp2.y)*(1.-.55*x*x),vW)),over(vW));return;}
#endif
    if(does==1.){float d=noise(vL.xy*2.3)*.5+noise(vL.xy*vec2(9.,1.2))*.5;c=mix(c,vec3(dot(c,vec3(.33))),.06)*(.90+.14*d);vec3 q=light(vW,N,V,c,.55,0.,ao,sun,see);vec2 e=vLamp2;o=vec4(film(air(q+LIT(c)*lamp*uGlow.z*mix(1.,(.42+.58*e.y)*(.80+.20*cos(e.x*6.2832)),uEve)*1.05,vW)),over(vW));}
    else if(does==2.){vec3 q=light(vW,N,V,c*.92,.24,0.,ao,sun,see);
#ifdef NIGHT
      vec3 tubes=boxed(vLamp2,vMark,vL.xy,vTint.w);
#else
      float tubes=mix(1.,.90+.10*cos(vLamp2.x*6.2832)+.05*(noise(vL.xy*.6)-.5),uEve);
#endif
      o=vec4(film(air(q+LIT(c)*mix(uGlow.z*on+lamp*1.1,lamp*uGlow.z,uEve)*tubes,vW)),over(vW));}
    else{float w=max(length(dFdx(vL)),length(dFdy(vL))),near=smoothstep(.030,.008,w);float dot_=mix(1.,1.55*stripes(vL.x/.03,.72,w/.03)*stripes(vL.y/.03,.72,w/.03),near);vec3 q=light(vW,N,V,vec3(.018),.5,0.,ao,sun,see);
#ifdef NIGHT
      o=vec4(film(air(q+LIT(c)*dot_*uGlow.w*lamp,vW)),over(vW));
#else
      o=vec4(film(air(q+LIT(c)*dot_*uGlow.w*(1.+lamp*.6)*smoothstep(.2,1.,vLamp.y),vW)),over(vW));
#endif
    }
    return;}
  if(does==7.)c*=vTint.rgb;
  // The surface lies on it as if projected from the side it faces.
  vec3 q=abs(vO);vec2 t=q.x>q.y&&q.x>q.z?vL.zy:q.y>q.z?vL.xz:vL.xy;vec4 s=stuff(vec3(t/b.z,b.y)),veil=stuff(vec3((vW.xy+vW.zz)/vec2(4.1,7.),14.));c*=s.r*2.;c*=.93+.14*noise(vL.xz*.7+vL.y);
  if(b.y>11.5&&b.y<12.5){float old=smoothstep(.50,.80,noise(vL.xy*.55+vL.z*.7+3.)*.6+noise(vL.zy*1.9+vL.x)*.4);c=mix(c,vec3(.17,.085,.045)*(.6+s.r),s.g*old*.75);}if(q.y<.6)c=mix(c,c*vec3(.52,.49,.45),veil.g*veil.b*.55);else if(N.y>0.)c=mix(c,c*vec3(.70,.67,.62),s.g*.5);
  vec3 flat_=N;vec3 bump=vec3(s.ba*2.-1.,0.)*texelFetch(uTable,ivec2(vMat,2),0).x*.45,X=normalize(cross(abs(N.y)>.8?vec3(0.,0.,1.):vec3(0.,1.,0.),N));N=normalize(N+X*bump.x+cross(N,X)*bump.y);
#ifndef MIRROR
  float damp=texelFetch(uTable,ivec2(vMat,2),0).y;if(damp>0.&&vO.y>.9){damp*=uWet;o=vec4(film(air(wet(vW,flat_,N,V,c,s.r,damp,sun,see,ao),vW)),over(vW));return;}
#endif
  if(metal>.4)N=normalize(N+(vec3(noise(vL.xy*vec2(.8,1.9)),noise(vL.xy*vec2(1.3,2.7)+7.),noise(vL.zy*1.7+3.))-.5)*.09);
  o=vec4(film(air(light(vW,N,V,c,rough,metal,ao,sun,see),vW)),over(vW));}`;

  // ---- Wires. A wire is thinner than a pixel, so it is drawn one pixel wide and as pale as it is thin.
  const WIRE_V = `${HEAD}in vec4 aFrom,aTo;in vec2 position;in vec4 aHow;uniform vec2 uView;out float vA;out vec3 vW;out float vSide;flat out float vWide;
void main(){float g=ease(uT-aHow.z,aHow.w),t=position.x*g;vec3 a=mix(aFrom.xyz,aTo.xyz,t);a.y-=aFrom.w*4.*t*(1.-t);float t2=min(t+.02,1.),t1=max(t2-.04,0.);vec3 b1=mix(aFrom.xyz,aTo.xyz,t1),b2=mix(aFrom.xyz,aTo.xyz,t2);b1.y-=aFrom.w*4.*t1*(1.-t1);b2.y-=aFrom.w*4.*t2*(1.-t2);
  mat4 M=projectionMatrix*viewMatrix;vec4 c=M*vec4(a,1.),c1=M*vec4(b1,1.),c2=M*vec4(b2,1.);vec2 d=normalize((c2.xy/c2.w-c1.xy/c1.w)*uView+1e-6),n=vec2(-d.y,d.x);float px=aTo.w*projectionMatrix[1][1]*uView.y*.5/c.w,wide=max(px,1.);vA=min(px,1.)*step(1e-4,g);vWide=wide;vSide=position.y*(wide*.5+1.);c.xy+=n*vSide*2./uView*c.w;vSide*=1.;vW=a;gl_Position=g<=0.?vec4(2.,2.,2.,1.):c;}`;
  const WIRE = `${HEAD}${SHADE}in float vA,vSide;in vec3 vW;flat in float vWide;out vec4 o;void main(){float a=clamp(vWide*.5+.5-abs(vSide),0.,1.)*vA;vec3 N=vec3(0.,.45,.89);
#ifdef NIGHT
#define RUBBER vec3(.011,.010,.010)
#else
#define RUBBER vec3(.030,.031,.034)
#endif
  vec3 c=RUBBER*(dome(N,openAt(vW,N),1.)*1.3+uSunC*.75);
#ifdef NIGHT
  c+=RUBBER*gC*.5;// It is round, so it also catches what comes from behind it, such as the windows of a train.
#endif
o=vec4(film(air(c,vW)),a);}`;
  // ---- Luminous tubes. Each is a strip that always turns its face to the camera and is shaded as the round glass it stands for. It is never thinner than a pixel; what it would be too thin for, it
  // loses in brightness, so that a tube two hundred metres away stays a fine even line.
  const TUBE_V = `${HEAD}in vec2 position;in vec4 aFrom,aTo,aHow;uniform vec2 uView;out vec3 vW;out vec2 vP;flat out vec3 vOwn,vLong;flat out float vThin,vLamp;
void main(){
  float grown=ease(uT-aHow.w,.5),long_=distance(aFrom.xyz,aTo.xyz),y=position.x*long_*grown;
  vec3 along=(aTo.xyz-aFrom.xyz)/long_,at=aFrom.xyz+along*y,look=cameraPosition-at,side=normalize(cross(along,look));
  float depth=max(-(viewMatrix*vec4(at,1.)).z,.1),pixel=2.*depth/(projectionMatrix[1][1]*uView.y),wide=max(aFrom.w,pixel*.75);
  vThin=aFrom.w/wide;vP=vec2(position.y,y);vW=at+side*position.y*wide;vLong=along;vOwn=aHow.rgb;vLamp=aTo.w;
  gl_Position=grown<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const TUBE = `${HEAD}${SHADE}in vec3 vW;in vec2 vP;flat in vec3 vOwn,vLong;flat in float vThin,vLamp;out vec4 o;
void main(){
  vec3 V=normalize(cameraPosition-vW),S=normalize(cross(vLong,V)),F=cross(S,vLong);float x=clamp(vP.x,-1.,1.),round_=sqrt(1.-x*x);
  vec4 mine=lampAt(vLamp),see;vec3 N=normalize(S*x+F*round_),hue=pow(given(mine.rgb)?mine.rgb:vOwn,vec3(1.35));see=openAt(vW,N);
  // The glass itself is white. Its light is even across and falls off just before the edge.
  vec3 c=vec3(.42,.43,.42)*dome(N,see,1.);
  // A tube thinner than a pixel is drawn as wide as one. It loses less by that than it should, as on film, where such a line always burns wider than it is.
  float peak=uRaw>.5?20.:14.;
  c+=hue*peak*mine.a*pow(vThin,.6)*mix(.62,1.,smoothstep(0.,.55,round_));
  o=vec4(film(air(c,vW)),over(vW));}`;
  // ---- The air behind everything, and the print at the end.
  const SKY = `${HEAD}${SHADE}in vec2 vUv;out vec4 o;uniform mat4 uBack;void main(){vec4 a=uBack*vec4(vUv*2.-1.,1.,1.);vec3 d=normalize(a.xyz/a.w-cameraPosition);vec2 q=d.xy/max(d.z*-1.,.05);float c=noise(q*vec2(5.,31.)+3.)*.5+noise(q*vec2(13.,70.)+9.)*.3+noise(q*vec2(31.,150.))*.2;vec3 s=sky(d);
#ifdef NIGHT
  s*=smoothstep(-.10,-.03,d.y);// Under the horizon is the ground, also where a gap between two stones lets one look through it.
#else
  s=mix(s,uHaze.rgb*1.12+uSunC*.05,smoothstep(.60,.95,c)*.16*smoothstep(.02,.08,d.y)*(1.-uEve));if(uEve>0.){float az=q.x-uBand.w,k=noise(vec2(q.x*7.+q.y*20.,q.y*150.)+4.)*.55+noise(vec2(q.x*19.-q.y*30.,q.y*330.)+11.)*.30+noise(vec2(q.x*47.,q.y*700.))*.15,m=smoothstep(.50,.80,k)*smoothstep(.012,.03,d.y)*smoothstep(.095,.045,d.y);s=mix(s,mix(vec3(.30,.36,.52),vec3(.86,.60,.48),exp(-d.y*26.)*exp(-az*az*14.)),m*.34);}
#endif
  o=vec4(film(s),uRaw>.5?60.:1.);}`;
  const PRINT = `precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uTex,uShade;uniform vec2 uTo;uniform float uSharp,uNook,uGrain,uVignette;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 tap(vec2 u){vec3 c=texture(uTex,u).rgb;return c*c;}
void main(){// The picture is larger than the canvas. Each pixel is a weighted mean of what lies under it, as wide as a pixel of the canvas.
  vec2 r=1./uTo;vec3 c=vec3(0.);float w=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 d=vec2(x,y)*.5;float k=exp(-dot(d,d)*2.6);c+=tap(vUv+d*r)*k;w+=k;}c/=w;vec3 b=(tap(vUv+vec2(r.x,0.))+tap(vUv-vec2(r.x,0.))+tap(vUv+vec2(0.,r.y))+tap(vUv-vec2(0.,r.y)))*.25;
  c=sqrt(max(c+clamp((c-b)*uSharp,-.05,.05),0.));vec2 e=1.6/uTo;vec4 d=(texture(uShade,vUv+e*vec2(.4,1.))+texture(uShade,vUv+e*vec2(-1.,.4))+texture(uShade,vUv+e*vec2(-.4,-1.))+texture(uShade,vUv+e*vec2(1.,-.4)))*.25;c*=1.-uNook*d.a;c=1.-(1.-c)*(1.-min(d.rgb,.8));vec2 q=(vUv*2.-1.)*vec2(uTo.x/uTo.y,1.);c*=1.-uVignette*smoothstep(.8,3.6,dot(q,q));float L=dot(c,vec3(.3,.6,.1));c+=(hash(gl_FragCoord.xy)-.5)*uGrain*(1.-.5*L);o=vec4(c,1.);}`;

  const NOOK = `precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uDeep;uniform vec4 uLens,uVeil,uMist,uFoot,uStand;
// Contact shade. One over the distance is straight on every flat wall, so what lies deeper than the mean of two opposite neighbours lies in a corner. It needs no directions and no
// chance, and therefore stands as still as the wall itself.
// The neighbours are whole pixels, so that both of a pair are exactly as far away.
float inv(ivec2 p){return (uLens.x-texelFetch(uDeep,p,0).r*2.+1.)*uLens.y;}
float nook(vec2 u){ivec2 size=textureSize(uDeep,0),p=ivec2(u*vec2(size)),most=size-1,c=p;float o=inv(p);for(int i=0;i<4;i++){// A post is thinner than two pixels. The wall behind it is what has a corner.
    ivec2 q=clamp(c+ivec2[4](ivec2(3,1),ivec2(-3,-1),ivec2(-1,3),ivec2(1,-3))[i],ivec2(0),most);float a1=inv(q);if(a1<o&&1./a1-1./o<2.5){o=a1;p=q;}}float d=1./o;if(o<1./520.)return 0.;float left=uVeil.y>0.?mix(1.,exp(-pow(max(d-uVeil.x,0.)*uMist.a,1.4)*1.6),min(uVeil.y*1.6,1.)):1.;if(uFoot.w>0.){float z=uStand.y-d,up=max(uStand.x+d*(u.y*2.-1.+uStand.w)/uStand.z-max(-25.-z,0.)*.08,0.),g=max(uFoot.x-z,0.)*uFoot.y;left*=1.-uFoot.w*(1.-exp(-g*g*2.))*exp(-up*up*uFoot.z);}if(left<.02)return 0.;float s=0.,full=uLens.z*o*float(size.y),k=min(full,70.);for(int i=0;i<20;i++){float x=(float(i)+.5)/20.,R=.06+.80*x*sqrt(x),a0=float(i)*2.39996;ivec2 q=ivec2(round(vec2(cos(a0),sin(a0))*R*k));R*=k/full;// from close by a smaller piece is looked at, so that twenty looks are enough
    if(q==ivec2(0))continue;float a=(inv(clamp(p+q,ivec2(0),most))-o)*d*d,b=(inv(clamp(p-q,ivec2(0),most))-o)*d*d,far=R*1.8;a=a>far?0.:max(a,-R);b=b>far?0.:max(b,-R);s+=clamp((a+b)*.5/R-.02,0.,.8);}return s/20.*left;}
uniform sampler2D uLight;uniform float uGlare,uReach;uniform vec3 uFlare;
#ifdef NIGHT
// The air of a damp night. What a look gathers from the light of a lantern on its way past it, as far as it goes; a lantern shines down, so there is little of it above.
uniform mat4 uBack;uniform vec3 uEye;uniform vec4 uAir[20];uniform vec3 uAirC[20];uniform float uDamp;
uniform int uTubes;uniform vec4 uTubeA[32];uniform vec3 uTubeB[32],uTubeC[32];
vec3 damp(vec2 u){
  ivec2 size=textureSize(uDeep,0);float depth=1./inv(ivec2(u*vec2(size)));
  vec4 a=uBack*vec4(u*2.-1.,1.,1.);vec3 d=normalize(a.xyz/a.w-uEye),c=vec3(0.);float far=min(depth/max(-d.z,.05),900.);
  for(int i=0;i<20;i++){
    if(uAir[i].w<=0.)continue;
    vec3 o=uAir[i].xyz-uEye;float t=dot(o,d);vec3 q=o-d*t;float h=length(q)+.22;
    if(h>16.)continue;
    c+=uAirC[i]*uAir[i].w*(atan((far-t)/h)+atan(t/h))/h*exp(-h*.22)*(.10+.90*smoothstep(-.15,.95,q.y/h));}
  // A tube lights the air all along: tight round the glass, and only a breath of it farther out.
  for(int i=0;i<uTubes;i++){
    vec3 A=uTubeA[i].xyz,B=uTubeB[i]-A,w=uEye-A;float b=dot(d,B),e=dot(B,w),l=dot(B,B),near=dot(d,w);
    float s=clamp((e-b*near)/max(l-b*b,1e-4),0.,1.),t=clamp(b*s-near,0.,far),h=length(w+d*t-B*s);
    c+=uTubeC[i]*(26.*exp(-h*19.)+2.6*exp(-h*3.2)+.38*exp(-h*1.));}
  return c*uDamp;}
#endif
// Beside the shade it keeps the glare of lamps that are brighter than the film can hold: narrow, and only from them.
void main(){vec3 g=vec3(0.);if(uGlare>0.){vec2 r=vec2(1./(uLens.w*1.778),1./uLens.w);float w=0.;for(int i=0;i<18;i++){float x=(float(i)+.5)/18.,a=float(i)*2.39996,k=exp(-x*3.2);vec3 c=texture(uLight,vUv+vec2(cos(a),sin(a))*r*x*uReach).rgb;g+=c*smoothstep(.90,1.,max(c.r,max(c.g,c.b)))*k;w+=k;}g*=uGlare/w*uFlare;}
#ifdef NIGHT
  g+=damp(vUv);
#endif
  o=vec4(g,min(nook(vUv)*1.8,.62));}`;

  function make(canvas, {light = 'day', samples = 4, over = 2, near = 4096, mid = 2048, fine = 1024, sheet = 0, from = {}} = {}) {
    // Surfaces and signs are worked out once for a canvas, also when several cities follow each other on it.
    const shop = canvas.tokyo ??= {}, renderer = shop.renderer ??= new THREE.WebGLRenderer({canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true}); renderer.autoClear = false; renderer.info.autoReset = false; renderer.setPixelRatio(1);
    const pass = Tokyo.pass(renderer), trash = [], keep = x => (trash.push(x), x), v3 = (...a) => ({value: new THREE.Vector3(...a)}), v2 = () => ({value: new THREE.Vector2()}), v3s = n => ({value: Array.from({length: n}, () => new THREE.Vector3())}), memory = {};
    const depthMap = size => { const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter; const t = new THREE.WebGLRenderTarget(size, size, {depthTexture: depth, format: THREE.RedFormat}); keep(depth); return keep(t); };
    const mapNear = depthMap(near), mapMid = depthMap(mid); memory.shadows = (near * near + mid * mid) * 5;
    const stuff = shop.stuff ??= Tokyo.stuff.bake(renderer, fine); memory.surfaces = stuff.bytes;
    const lamps = new Uint8Array(LAMPS * LAMPS), lit = new Uint8Array(LAMPS * LAMPS * 4), lampMap = keep(new THREE.DataTexture(lit, LAMPS, LAMPS, THREE.RGBAFormat, THREE.UnsignedByteType)); lit.fill(255); for (let i = 3; i < lit.length; i += 4) lit[i] = 0; lampMap.needsUpdate = true;
    const table = new Float32Array(NAMES.length * 4 * 3); NAMES.forEach((name, i) => { const [c, rough, metal, layer, metres, relief, does] = STUFF[name]; table.set([...rgb(c), rough], i * 4); table.set([metal, layer, metres, does], (NAMES.length + i) * 4); table.set([relief, {7: 1, 15: .8}[layer] ?? 0, 0, 0], (NAMES.length * 2 + i) * 4); }); const tableMap = keep(new THREE.DataTexture(table, NAMES.length, 3, THREE.RGBAFormat, THREE.FloatType)); tableMap.needsUpdate = true;
    const signs = shop.signs ??= Tokyo.signs.texture(sheet); if (!shop.sent) { signs.needsUpdate = true; shop.sent = true; } memory.signs = (signs.image.width ?? 1) * (signs.image.height ?? 1) * 4 * 4 / 3;
    const blank3 = new THREE.Data3DTexture(new Uint8Array([200, 235, 200, 200]), 1, 1, 1); blank3.needsUpdate = true; keep(blank3);
    const blank2 = keep(new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat)); blank2.needsUpdate = true;
    const U = {uT: {value: 1e6}, uSun: v3(), uSunC: v3(), uZen: v3(), uHor: v3(), uFill: v3(), uBounce: v3(), uHaze: {value: new THREE.Vector4()}, uExpo: {value: 1}, uWet: {value: 0}, uGlow: {value: new THREE.Vector4()}, uNear: {value: mapNear.depthTexture}, uMid: {value: mapMid.depthTexture}, uNearM: {value: new THREE.Matrix4()}, uMidM: {value: new THREE.Matrix4()}, uNearG: v2(), uMidG: v2(),
      uOpen: {value: blank3}, uOpenO: v3(0, 0, 0), uOpenS: v3(1, 1, 1), uBoxA: {value: Array.from({length: 4}, () => new THREE.Vector3())}, uBoxB: {value: Array.from({length: 4}, () => new THREE.Vector3())}, uBoxes: {value: 0}, uRun: {value: new Float32Array(5)}, uStuff: {value: stuff.texture}, uBook: {value: keep(Tokyo.facade.book())}, uLamp: {value: lampMap}, uTable: {value: tableMap}, uSigns: {value: signs}, uList: {value: null}, uView: v2(),
      uFieldC: {value: blank2}, uFieldD: {value: blank2}, uFieldN: {value: blank2}, uSpots: {value: blank2}, uPool: {value: blank2}, uEve: {value: 0}, uRaw: {value: 0}, uSteep: {value: 9}, uBand: {value: new THREE.Vector4()}, uCar: {value: Array.from({length: 8}, () => new THREE.Vector4())}, uCarL: {value: new Float32Array(8).fill(-1)}, uCarS: {value: new Float32Array(8).fill(1)}, uRain: {value: 0}, uGo: {value: Array.from({length: 12}, () => new THREE.Vector4(0, -99, 0, 0))}, uSlant: {value: new Float32Array(12)}, uShine: {value: 0}, uRich: {value: 0}, uOpenK: {value: 1}, uNose: {value: 0}, uMist: {value: new THREE.Vector4(1, 1, 1, 0)}, uVeil: {value: new THREE.Vector4()}, uPlane: {value: new THREE.Vector4()}, uHalo: {value: new THREE.Vector4(0, 0, 0, 0)}, uFoot: {value: new THREE.Vector4()},
      // Only the night reads these: the lanterns beside the avenue, how far the lights in each train are on, and every lantern that lights the air round it. glow.js fills them.
      uKey: {value: Array.from({length: 3}, () => new THREE.Vector4())}, uKeyC: v3s(3), uAboard: {value: Array.from({length: 4}, () => new THREE.Vector3(1, 1, 1))}, uAir: {value: Array.from({length: 20}, () => new THREE.Vector4())}, uAirC: v3s(20),
      // What only the night's film has, and how bright rain is in lamp light: city.hour sets them.
      uFilm: v3(), uShadows: v3(), uHighlights: v3(), uRainlight: {value: 1},
      // The reflections on wet ground: how long they are drawn out, how far they blur, and how much they ripple. 1 is the street as it is. Above 1 a ripple also runs.
      uPuddle: v3(1, 1, 1), uTubes: {value: 0},
      // The rooms of rooms.js: their picture for the camera of the moment, the colour of the street that lies on their glass, and in w whether there is a picture.
      uAbove: {value: new THREE.Vector4(-1, -1, -1, -1)}, uInside: {value: blank2}, uWindow: {value: new THREE.Vector4()}, uTubeA: {value: Array.from({length: 32}, () => new THREE.Vector4())}, uTubeB: v3s(32), uTubeC: v3s(32)};
    const plain = (vertexShader, fragmentShader, more) => keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: U, ...more})), DARK = 'precision highp float;out vec4 o;void main(){o=vec4(1.);}';
    const M = {wall: plain(Tokyo.facade.VERTEX, Tokyo.facade.FRAGMENT), wallCast: plain(Tokyo.facade.CAST, DARK, {side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2}), solid: plain(SOLID_V, SOLID, {defines: {RAIL: ''}}), leaves: plain(SOLID_V, SOLID, {side: THREE.DoubleSide, defines: {RAIL: ''}}), car: plain(SOLID_V, SOLID, {defines: {CAR: ''}}), solidCast: plain(SOLID_C, DARK, {side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2}), tube: plain(TUBE_V, TUBE, {side: THREE.DoubleSide}), wire: plain(WIRE_V, WIRE, {transparent: true, depthWrite: false, side: THREE.DoubleSide})};
    const sky = pass.material(SKY, {...U, uBack: {value: new THREE.Matrix4()}}), print = pass.material(PRINT, {uTex: {value: null}, uShade: {value: null}, uTo: v2(), uSharp: {value: .55}, uNook: {value: 1}, uGrain: {value: 0}, uVignette: {value: 0}}), corners = pass.material(NOOK, {uVeil: U.uVeil, uMist: U.uMist, uFoot: U.uFoot, uStand: {value: new THREE.Vector4()}, uDeep: {value: null}, uLight: {value: null}, uGlare: {value: 0}, uReach: {value: 9}, uFlare: v3(1, 1, 1), uLens: {value: new THREE.Vector4()}}); keep(sky);
    // The same at night, with the air round the lanterns.
    const damp = keep(pass.material(NOOK, {
      ...corners.uniforms, uBack: {value: new THREE.Matrix4()}, uEye: v3(), uAir: U.uAir, uAirC: U.uAirC, uTubes: U.uTubes, uTubeA: U.uTubeA, uTubeB: U.uTubeB, uTubeC: U.uTubeC, uDamp: {value: 0},
    }, {defines: {NIGHT: ''}}));
    keep(print); keep(corners);

    // ---- What stands in the city.
    const walls = [], pieces = [], wires = [], tubes = [], own = new Model(), ownId = [], late = new Model(), lateId = [], puts = {}, moves = []; let lampCount = 1, movers = [], glow = null;
    const city = {renderer, U, light, walls, pieces, wires, memory, Model, lamps, spots: [], blocks: [], houses: []};
    // Something changes between two seconds, so the shadows are drawn anew there.
    const moving = (born, take) => { if (Number.isFinite(born)) moves.push([born, born + take]); };
    // `room`: {name, own}, one of the rooms of rooms.js stands behind the glass at night, and `own` is the colour of its lamps. Only for a wall that falls and does not turn.
    const interiors = []; let rooms = null, boards = 0;
    // A painted sign that at night has only the tube above it, by its lamp. Four at most.
    city.above = lamp => { U.uAbove.value.setComponent(boards++, lamp); };
    // A wall. at: the lower left corner as seen from outside. `opens`: when the shutters of its shops roll up. `shuts`: when they come down again, 0 for never. `falls`: it comes down from above. Returns the number of its first window, for city.lamp.
    city.wall = ({at, turn = 0, w, h, style, floor, bays, margin, tint = [.6, .6, .57], tint2 = tint, born = -1e6, step = .12, seed = 0, lid = false, depth = 0, opens = 0, shuts = 0, falls = false, room = null}) => { const page = Tokyo.facade.pages.indexOf(style); if (page < 0) throw new Error(`There is no facade called ${style}`); const s = {...Tokyo.facade.PLAIN, ...Tokyo.facade.BOOK[style]}, f = floor ?? s.floor, m = margin ?? s.margin, n = bays ?? Math.max(1, Math.round((w - 2 * m) / s.bay)), first = lampCount; if (!lid) lampCount += n * Math.ceil(h / f + .01);
      walls.push({o: [...at, turn], s: [w, h, page, seed], b: [born, step, first % (LAMPS * LAMPS), n], c: [m, f, lid ? 1 : 0, lid ? depth : shuts], t: [...rgb(tint), opens], u: [...rgb(tint2), falls ? room ? 2 : 1 : 0]}); moving(born, step * Math.ceil(h / f)); if (room) interiors.push({...room, at, first, bays: n}); return {first, seed, bays: n, floors: Math.round(h / f), bay: (w - 2 * m) / n, floor: f, margin: m}; };
    const AXES = {none: 0, x: 1, y: 2, xy: 3, z: 4, xz: 5, yz: 6, xyz: 7};
    const record = ({at = [0, 0, 0], turn = 0, size = 1, tint = '#ffffff', born = -1e6, take = .45, seed = 0, grow = 'xyz', lamp, run = 0, gone = 1e7}) => { const s = Array.isArray(size) ? size : [size, size, size], id = lamp === true ? lampCount++ : lamp ?? 0; pieces.push([...at, turn, ...s, born, ...rgb(tint), take, seed, id, AXES[grow], run, gone, 0, 0, 0]); moving(born, take); return {index: pieces.length - 1, lamp: id}; };
    // A registered part, as often as wanted.
    city.put = (name, o) => { const p = parts[name]; if (!p) throw new Error(`There is no part called ${name}`); const r = record({grow: p.grow, ...o}); (puts[name] ??= []).push(r.index); return r; };
    // A piece that exists once: `f` models it on the spot. `night` models what stands there in its place when the night with its own programs is on.
    city.build = (o, f, night) => {
      const r = record({grow: 'none', ...o}), a = own.p.length / 3; f(own); own.ao = 1; for (let i = a; i < own.p.length / 3; i++) { ownId.push(r.index); if (night) own.e[i * 3 + 2] = 253; }
      if (night) { const b = late.p.length / 3; night(late); for (let i = b; i < late.p.length / 3; i++) lateId.push(r.index); } return r;
    };
    city.wire = (a, b, {sag = .3, thick = .012, born = -1e6, take = .5} = {}) => { wires.push([...a, sag, ...b, thick, 0, 0, born, take]); };
    // A luminous tube from one place to another, straight. `way` is where its light goes, `round` when it hangs free and shines all about. `rgb` is its own colour, `r` how thick the glass is,
    // `power` how much it gives to what is near; with 0 it is only glass and lights nothing. With `body` it lies in a narrow white rail behind it. Returns its lamp.
    city.tube = (a, b, {rgb = [.80, 1, .90], r = .017, lamp = lampCount++, power = 1, way, round = false, body = true, tint = '#c9cdca', born = -1e6} = {}) => {
      const d = [0, 1, 2].map(i => b[i] - a[i]), long = Math.hypot(...d), flat = Math.hypot(d[0], d[2]), upright = Math.abs(d[1]) > flat;
      const to = way ?? (upright ? [0, 0, 1] : [0, -1, 0]), middle = [0, 1, 2].map(i => (a[i] + b[i]) / 2), turn = upright ? 0 : Math.atan2(-d[2], d[0]);
      tubes.push({from: [...a, r], to: [...b, lamp], how: [...rgb, born]});
      if (power > 0) city.spot({at: middle, turn, half: [upright ? r : flat / 2, upright ? long / 2 : Math.max(r, Math.abs(d[1]) / 2), r], way: to, round, rgb, lamp, power: power * 9, area: Math.min(1.4, .24 * long), tube: [a, b]});
      if (body && !round) {
        const back = k => p => p.map((v, i) => v - to[i] * k), along = d.map(v => v / long), out = (p, k) => p.map((v, i) => v + along[i] * k);
        city.build({at: [0, 0, 0], tint, born, take: .4}, m => {
          m.of('gloss').bar(back(r + .030)(out(a, -.05)), back(r + .030)(out(b, .05)), .062, .034, to, true);
          m.of('grey'); for (const [p, s] of [[a, -1], [b, 1]]) m.bar(back(.004)(out(p, s * .045)), back(.004)(out(p, s * .001)), .034, .062, to, true);
        });
      }
      return {lamp};
    };
    // A lamp, a window or a sign lights up for as long as somebody keeps it on. Levels from 0 to 1. `rgb` is the colour of its light, from 0 to 1 and linear; white or undefined gives it back its own.
    // Called with a level alone, the lamp keeps the colour it has, so that whoever dims it need not know who coloured it. The texture keeps the root of the colour, so that a deep red has enough
    // steps, and the level beside it.
    let lampsDirty = false; const WHITE = [1, 1, 1], byte = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
    city.lamp = (id, level, ...colour) => {
      const v = byte(level), o = id * 4; if (lamps[id] !== v) { lamps[id] = lit[o + 3] = v; lampsDirty = true; }
      if (!colour.length) return;
      const [rgb = WHITE] = colour;
      for (let k = 0; k < 3; k++) { const c = rgb[k] === 1 ? 255 : byte(Math.sqrt(rgb[k])); if (lit[o + k] !== c) { lit[o + k] = c; lampsDirty = true; } }
    };
    // The colour of a lamp, or null when it has its own.
    const tone = city.tone = id => { const o = id * 4; return Math.min(lit[o], lit[o + 1], lit[o + 2]) === 255 ? null : [0, 1, 2].map(k => (lit[o + k] / 255) ** 2); };
    // The lights inside a train follow its head lamp. `CABIN` is the colour that city.js gives them at night.
    const CABIN = [.80, 1, .90]; city.aboard = (run, lamp) => {
      const v = lamp ? lamps[lamp] / 255 : 1, c = lamp ? tone(lamp) : null; U.uAboard.value[run - 1].set(...c ? c.map((x, k) => v * x / CABIN[k]) : [v, v, v]);
    };
    // Something that shines on its surroundings: see glow.js. And a block that stands in the way of light, from corner to corner.
    city.spot = o => { city.spots.push({turn: 0, way: [Math.sin(o.turn ?? 0), 0, Math.cos(o.turn ?? 0)], power: 1, ...o}); }; city.block = (...b) => { city.blocks.push(b); };
    // The lamps of a moving car: where it is, where it looks, how bright.
    city.beam = (i, x, z, dx, dz, level, size = 1) => { U.uCar.value[i].set(x, z, dx, dz); U.uCarL.value[i] = level; U.uCarS.value[i] = size; };
    // Puts everything of a run from 5 on somewhere: a place on the ground, where it looks, and how steep the ground is.
    city.go = (run, x, y, z, turn, slant = 0) => { U.uGo.value[run - 5].set(x, y, z, turn); U.uSlant.value[run - 5] = slant; };
    // Moves everything that was put with that run (1 to 4) along x, and says which box throws its shadow.
    city.run = (run, x, box) => { U.uRun.value[run] = x; if (box) { U.uBoxA.value[run - 1].set(...box[0]); U.uBoxB.value[run - 1].set(...box[1]); U.uBoxes.value = Math.max(U.uBoxes.value, run); } };
    // Whatever moves by itself, such as the train: its meshes, and update(t).
    city.mover = m => { movers.push(m); return m; };

    city.keep = keep;
    // ---- From lists to buffers.
    const scene = new THREE.Scene(), shade = new THREE.Scene(); for (const s of [scene, shade]) s.matrixWorldAutoUpdate = false; const groups = {}; let far = 0;
    const mesh = (g, m, to, group) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; to.add(o); if (group) (groups[group] ??= []).push(o); return o; };
    const pack = (model, ids) => { const g = keep(new THREE.BufferGeometry()), n = model.p.length / 3, nor = new Int8Array(n * 4), mat = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(model.n[i * 4 + k] * 127); nor[i * 4 + 3] = Math.round(model.n[i * 4 + 3] * 127); mat[i * 4] = model.m[i]; for (let k = 0; k < 3; k++) mat[i * 4 + 1 + k] = model.e[i * 3 + k]; }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(model.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(model.u), 2)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(model.i) : new Uint16Array(model.i), 1)); if (ids) g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(ids), 1)); return g; };
    const instanced = (base, attributes, count) => { const g = keep(new THREE.InstancedBufferGeometry()); for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a); g.setIndex(base.index); for (const [k, [a, n]] of Object.entries(attributes)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, n)); g.instanceCount = count; g.boundingSphere = new THREE.Sphere(); return g; }; city.pack = pack; city.instanced = instanced;
    city.finish = () => {
      const clock = performance.now();
      // The list of pieces.
      const rows = Math.max(1, Math.ceil(pieces.length / ROW)), data = new Float32Array(ROW * 5 * 4 * rows); pieces.forEach((p, i) => data.set(p, i * 20)); U.uList.value = keep(new THREE.DataTexture(data, ROW * 5, rows, THREE.RGBAFormat, THREE.FloatType)); U.uList.value.needsUpdate = true; memory.list = data.byteLength;
      // Walls from the nearest to the farthest, so that what is hidden costs nothing.
      if (walls.length) { const order = [...walls].sort((a, b) => b.o[2] - a.o[2]), flat = k => new Float32Array(order.flatMap(w => w[k])), quad = keep(new THREE.BufferGeometry()); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); quad.setIndex([0, 1, 2, 0, 2, 3]); const g = instanced(quad, {aO: [flat('o'), 4], aS: [flat('s'), 4], aB: [flat('b'), 4], aC: [flat('c'), 4], aT: [new Float32Array(order.flatMap(w => w.t)), 4], aU: [new Float32Array(order.flatMap(w => w.u)), 4]}, walls.length); mesh(g, M.wall, scene, 'walls').renderOrder = 2; mesh(g, M.wallCast, shade); }
      // A program that leaves out pixels keeps the GPU from skipping what is hidden, so only the cars, whose wheels need holes, are drawn with that one.
      // A part that stands in few places is copied into the one mesh of single pieces. That saves a draw call, and costs a few kilobytes.
      const names = Object.keys(puts); for (const name of names) { const p = parts[name]; if (!p.mesh) { p.mesh = new Model(); p.make(p.mesh); } }
      const paint = NAMES.indexOf('carpaint'), car = n => parts[n].mesh.m.includes(paint), single = names.filter(n => !parts[n].both && !car(n) && puts[n].length * parts[n].mesh.p.length / 3 < 9000), many = names.filter(n => !single.includes(n));
      for (const n of single) { const a = parts[n].mesh; for (const id of puts[n]) { const k = own.p.length / 3; for (const [to, list] of [[own.p, a.p], [own.n, a.n], [own.m, a.m], [own.u, a.u], [own.e, a.e]]) for (const v of list) to.push(v); for (const i of a.i) own.i.push(i + k); for (let i = 0; i < a.p.length / 3; i++) ownId.push(id); } }
      city.counts = {pieces: pieces.length, walls: walls.length, wires: wires.length, windows: lampCount}; memory.meshes = 0;
      if (own.p.length) { const g = pack(own, ownId); memory.meshes += own.p.length / 3 * 32 + own.i.length * 4; mesh(g, M.solid, scene, 'pieces'); mesh(g, M.solidCast, shade); }
      if (late.p.length) { const o = mesh(pack(late, lateId), M.solid, scene); o.userData.late = true; o.visible = dark; }
      for (const n of many) { const base = parts[n].geometry ?? pack(parts[n].mesh), g = instanced(base, {aId: [new Float32Array(puts[n]), 1]}, puts[n].length); memory.meshes += parts[n].mesh.p.length / 3 * 28 + parts[n].mesh.i.length * 2; mesh(g, parts[n].both ? M.leaves : car(n) ? M.car : M.solid, scene, n); mesh(g, M.solidCast, shade); }
      if (wires.length) { const N = 14, p = [], ix = []; for (let i = 0; i <= N; i++) p.push(i / N, -1, i / N, 1); for (let i = 0; i < N; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); const b = keep(new THREE.BufferGeometry()); b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 2)); b.setIndex(ix); const flat = i => new Float32Array(wires.flatMap(w => w.slice(i, i + 4))); mesh(instanced(b, {aFrom: [flat(0), 4], aTo: [flat(4), 4], aHow: [flat(8), 4]}, wires.length), M.wire, scene, 'wires').renderOrder = 60; }
      if (tubes.length) {
        const strip = keep(new THREE.BufferGeometry()), all = (k, n = 4) => [new Float32Array(tubes.flatMap(q => q[k])), n];
        strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, 1, 1, 1, -1]), 2)); strip.setIndex([0, 1, 2, 0, 2, 3]);
        mesh(instanced(strip, {aFrom: all('from'), aTo: all('to'), aHow: all('how')}, tubes.length), M.tube, scene, 'tubes').renderOrder = 3;
      }
      for (const m of movers) for (const x of m.meshes ?? []) { x.object = mesh(x.geometry, x.material ?? M.solid, scene, m.name ?? 'movers'); x.object.renderOrder = x.order ?? 0; }
      moves.sort((a, b) => a[0] - b[0]); city.use(city.light); if (dark) warmUp(); city.openness(); lamplight(); city.took = performance.now() - clock; return city;
    };

    // The grid of lamp light for this hour. It is worked out when it is needed for the first time.
    const grids = {}; const lamplight = () => {
      if (!Tokyo.glow || !city.spots.length) return;
      const a = performance.now(), had = grids[dark]; glow = grids[dark] ??= Tokyo.glow.make(city, pass, city.spots, city.blocks, dark); glow.use();
      if (!had) city.glowTook = performance.now() - a;
    };
    // ---- Night. It has programs of its own, the same source with NIGHT defined. So it pays for no sun, no shadows of a sun and no evening sky, and no other hour changes when the
    // night does. What the wet street mirrors has a third set, with MIRROR defined: the same light on plain walls.
    let dark = false; const SETS = {night: {NIGHT: ''}, mirror: {NIGHT: '', MIRROR: ''}}, sets = new Map();
    // The same material with other defines. It shares the uniforms.
    const cousin = (m, defines) => {
      const {uniforms} = m; m.uniforms = {}; const n = keep(m.clone());
      m.uniforms = n.uniforms = uniforms; n.defines = {...m.defines, ...defines}; return n;
    };
    const wear = set => {
      for (const o of scene.children) {
        if (o.userData.late) o.visible = set !== 'day'; const day = o.userData.day ??= o.material; if (!sets.has(day)) sets.set(day, {day});
        o.material = sets.get(day)[set] ??= cousin(day, SETS[set]);
      }
    };
    // The driver makes several programs side by side if it hears of all of them at once, and it goes on while the light is worked out. Asked for one by one, as each is first drawn, they take five times as long.
    const warmUp = () => { for (const set of ['mirror', 'night']) { wear(set); renderer.compile(scene, camera); } };
    const switchTo = night => {
      dark = night; mapped = false; drawnAt = null; wear(dark ? 'night' : 'day');
      glass?.dispose(); pool?.dispose(); glass = pool = null;
    };
    // What a lantern sees, for the shadows in its light: straight down and to the four sides, a little more than a quarter turn each. Drawn once, into the map that the sun needs by
    // day. Every side is [ahead, right, up], in the order in which `lantern` in kit.js looks them up.
    const SIDES = [
      [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
    ];
    const lantern = new THREE.PerspectiveCamera(), CLOSE = .35, EDGE = CLOSE / .97; lantern.matrixAutoUpdate = lantern.matrixWorldAutoUpdate = false;
    lantern.projectionMatrix.makePerspective(-EDGE, EDGE, EDGE, -EDGE, CLOSE, 60); lantern.projectionMatrixInverse.copy(lantern.projectionMatrix).invert();
    const lanternShadows = () => {
      const tile = near / 4; mapNear.scissorTest = true;
      (glow?.keys ?? []).forEach(({at}, i) => SIDES.forEach(([ahead, right, up], j) => {
        const k = i * 5 + j; mapNear.viewport.set(k % 4 * tile, Math.floor(k / 4) * tile, tile, tile); mapNear.scissor.copy(mapNear.viewport);
        lantern.matrixWorld.set(...[0, 1, 2].flatMap(n => [right[n], up[n], -ahead[n], at[n]]), 0, 0, 0, 1); lantern.matrixWorldInverse.copy(lantern.matrixWorld).invert();
        renderer.setRenderTarget(mapNear); renderer.clear(true, true, false); renderer.render(shade, lantern);
      }));
      mapNear.scissorTest = false; mapNear.viewport.set(0, 0, near, near); renderer.setRenderTarget(null);
    };

    // ---- Light that does not change.
    const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 1), HALF = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), X = new THREE.Vector3();
    city.near = [[-52, -1, -62], [52, 46, 26]]; city.mid = [[-190, -1, -420], [190, 95, -40]]; Object.assign(city, from);
    const fit = ([a, b], way, size = 512) => { X.set(...way).normalize(); const c = [0, 1, 2].map(i => (a[i] + b[i]) / 2); eye.position.set(c[0] + X.x * 600, c[1] + X.y * 600, c[2] + X.z * 600); eye.up.set(0, Math.abs(X.y) > .98 ? 0 : 1, Math.abs(X.y) > .98 ? -1 : 0); eye.lookAt(...c); eye.updateMatrixWorld(true); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < 8; i++) { X.set(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]).applyMatrix4(eye.matrixWorldInverse); [X.x, X.y, X.z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
      // The grid of the map stays where it is in the city: its size changes in few steps, and its lines always pass through the origin. Otherwise every shadow would crawl while the camera goes back.
      const wide = 1.19 ** Math.ceil(Math.log(Math.max(hi[0] - lo[0], hi[1] - lo[1]) * 1.01) / Math.log(1.19)), grain = wide / size; X.set(0, 0, 0).applyMatrix4(eye.matrixWorldInverse); const mid = [0, 1].map(k => { const m = (lo[k] + hi[k]) / 2, o = [X.x, X.y][k]; return o + Math.round((m - o) / grain) * grain; });
      eye.left = mid[0] - wide / 2; eye.right = mid[0] + wide / 2; eye.bottom = mid[1] - wide / 2; eye.top = mid[1] + wide / 2; eye.near = -hi[2] - 160; eye.far = -lo[2] + 1; eye.updateProjectionMatrix(); return wide; };
    const shadows = () => { for (const [map, box, to, grain, size] of [[mapNear, city.shade ?? city.near, U.uNearM, U.uNearG, near], [mapMid, city.mid, U.uMidM, U.uMidG, mid]]) { const wide = fit(box, U.uSun.value.toArray(), size); to.value.multiplyMatrices(HALF, eye.projectionMatrix).multiply(eye.matrixWorldInverse); grain.value.set(.95 / size, wide / size * 1.6); renderer.setRenderTarget(map); renderer.clear(true, true, false); renderer.render(shade, eye); } renderer.setRenderTarget(null); };
    // How open the sky is at every point of a grid over the near block, in four directions. It is looked at from many sides once, and every look adds its share.
    city.openness = () => {
      const S = [80, 40, 64], lo = [city.near[0][0], -1, city.near[0][2]], hi = [city.near[1][0], 51, city.near[1][2]], DIRS = 40, look = depthMap(1024), acc = keep(new THREE.WebGL3DRenderTarget(S[0], S[1], S[2], {type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false}));
      const m = pass.material(`precision highp float;precision highp sampler2DShadow;in vec2 vUv;out vec4 o;uniform sampler2DShadow uMap;uniform mat4 uM;uniform vec3 uLo,uHi,uWay;uniform float uZ;uniform vec4 uAll;void main(){vec3 p=mix(uLo,uHi,vec3(vUv,uZ));vec3 q=(uM*vec4(p,1.)).xyz;q.z-=.0004;float s=any(greaterThan(abs(q.xy-.5),vec2(.5)))?1.:texture(uMap,q);vec4 w=max(vec4(uWay.z,uWay.y,uWay.x,-uWay.x),0.)*(.7+.3*(1.-uWay.y));o=s*w/uAll;}`, {uMap: {value: look.depthTexture}, uM: {value: new THREE.Matrix4()}, uLo: v3(...lo), uHi: v3(...hi), uWay: v3(), uZ: {value: 0}, uAll: {value: new THREE.Vector4()}}, {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true});
      const ways = Array.from({length: DIRS}, (_, i) => { const y = .06 + .94 * (i + .5) / DIRS, a = i * 2.39996, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; }), all = [0, 0, 0, 0]; for (const [x, y, z] of ways) [z, y, x, -x].forEach((v, k) => { all[k] += Math.max(v, 0) * (.7 + .3 * (1 - y)); }); m.uniforms.uAll.value.set(...all);
      const at = U.uT.value; U.uT.value = 1e6; for (let z = 0; z < S[2]; z++) { renderer.setRenderTarget(acc, z); renderer.setClearColor(0, 0); renderer.clear(true, false, false); }
      for (const way of ways) { fit([[lo[0] - 12, -1, lo[2] - 25], [hi[0] + 12, 60, hi[2]]], way); renderer.setRenderTarget(look); renderer.clear(true, true, false); renderer.render(shade, eye); m.uniforms.uM.value.multiplyMatrices(HALF, eye.projectionMatrix).multiply(eye.matrixWorldInverse); m.uniforms.uWay.value.set(...way); for (let z = 0; z < S[2]; z++) { m.uniforms.uZ.value = (z + .5) / S[2]; pass.draw(m, acc, z); } }
      U.uT.value = at; U.uOpen.value = acc.texture; U.uOpenO.value.set(...lo); U.uOpenS.value.set(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); memory.open = S[0] * S[1] * S[2] * 8; m.dispose(); renderer.setRenderTarget(null);
    };
    let drawnAt = null, hang = 1, sunAt = '', mapped = false; city.hour = L => { if (!!L.night !== dark) switchTo(!!L.night); X.set(...L.sun).normalize(); U.uSun.value.copy(X); const now = L.sun.join() + (Math.max(...L.sunC) > .002); if (now !== sunAt) { sunAt = now; drawnAt = null; } city.sunny = Math.max(...L.sunC) > .002; U.uSunC.value.set(...L.sunC); U.uZen.value.set(...L.zenith); U.uHor.value.set(...L.horizon); U.uFill.value.set(...L.fill); U.uBounce.value.set(...L.bounce); U.uHaze.value.set(...L.haze); U.uExpo.value = L.expo; U.uWet.value = L.wet; U.uGlow.value.set(L.lit, L.lamp, L.sign, L.led);
      U.uEve.value = L.eve ?? 0; U.uShine.value = L.shine ?? L.eve ?? 0; U.uSteep.value = L.steep ?? 9; print.uniforms.uNook.value = L.nook ?? 1; corners.uniforms.uGlare.value = (L.halation ?? .42) * U.uShine.value; corners.uniforms.uReach.value = L.reach ?? 9; corners.uniforms.uFlare.value.set(...L.flare ?? [1, 1, 1]);
      print.uniforms.uGrain.value = L.grain ?? .012; print.uniforms.uVignette.value = L.vignette ?? .05; U.uFilm.value.set(L.toe ?? 1.32, L.knee ?? .80, L.vivid ?? 1.03); U.uRainlight.value = L.rainlight ?? 1; hang = L.damp ?? 1;
      U.uShadows.value.set(...L.shadows ?? [1, 1, 1]).subScalar(1); U.uHighlights.value.set(...L.highlights ?? [1, 1, 1]).subScalar(1); U.uBand.value.set(...L.band ?? [0, 0, 0, 0]); };
    city.use = name => { city.light = name; city.hour(LIGHT[name]); };

    // ---- A picture.
    // The sky is drawn after the city, only where nothing stands, and the wires after it, because they let it through.
    sky.vertexShader = 'in vec3 position;out vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,1.,1.);}'; sky.depthTest = true; sky.depthFunc = THREE.LessEqualDepth; { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); mesh(g, sky, scene).renderOrder = 50; }
    // ---- The mirror in the wet street. The city is drawn a second time as an eye under the ground would see it, once for the flat street and once for the one that climbs, and only where there is ground.
    let glass = null, pool = null; const under = new THREE.PerspectiveCamera(), R4 = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeScale(-1, 1, 1); under.matrixAutoUpdate = under.matrixWorldAutoUpdate = false;
    // slopes: [height at z0, metres it climbs for every metre to the back, z0, the corners of its ground, the parts that never show in it and need not be drawn]
    city.slopes = [[0, 0, 0, [[-60, 0, -9], [60, 0, -9], [60, 0, 60], [-60, 0, 60]]]];
    // The corners of a ground as the camera sees them. What lies behind the camera is cut off there, or it would come back on the wrong side of the picture.
    const CUT = .1, project = p => new THREE.Vector4(...p, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix), seen = ground => {
      const all = ground.map(project), front = all.filter(q => q.w > CUT);
      return [...front, ...all.filter(q => q.w <= CUT).flatMap(q => front.map(p => p.clone().lerp(q, (p.w - CUT) / (p.w - q.w))))];
    };
    // Somebody who walks in the street stands so close that three things count which nobody sees from farther away. The two grounds are drawn a little beyond the line where they meet, because
    // there one mirror turns into the other. What lies under a ground is cut off, or it would stand before the mirrored world. And the mirror needs more pixels.
    // On the far side of the avenue that is so up to three metres above the ground. From the middle of it on, up to twelve, so that a camera can rise out of the street without a jump.
    let walking = false; const nothing = new THREE.Scene(), REACH = 7, beyond = (ground, rise) => ground.flatMap(([x, y, z]) => [[x, y - rise * REACH, z + REACH], [x, y + rise * REACH, z - REACH]]);
    const floorAt = z => Math.max(...city.slopes.map(([y0, rise, z0]) => y0 + rise * Math.max(0, z0 - z)));
    const cutBelow = (n, d) => {
      const P = under.projectionMatrix, C = new THREE.Vector4(...n, .02 - d).applyMatrix4(under.matrixWorld.clone().transpose()), side = C.clone().applyMatrix4(under.projectionMatrixInverse.clone().transpose());
      const far = new THREE.Vector4(Math.sign(side.x), Math.sign(side.y), 1, 1).applyMatrix4(under.projectionMatrixInverse), e = P.elements; C.multiplyScalar(2 / C.dot(far));
      e[2] = C.x; e[6] = C.y; e[10] = C.z + 1; e[14] = C.w;
    };
    // What stands low keeps its outline: light from far above is not drawn across a car, because the car is in the way.
    const smear = keep(pass.material(`precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec4 uPart;uniform vec2 uGrain;uniform vec3 uPuddle;
// What blurs beyond the usual spreads to both sides, each look to its own place, and is taken from a smaller copy of the picture, so that no look shows the lamp once more.
vec2 wide(int i){return vec2((uPuddle.y-1.)*sin(float(i)*2.4+1.)*uGrain.x*2.5,0.);}
void main(){vec2 q0=vec2(1.-vUv.x,vUv.y);vec3 c=vec3(0.);float w=0.;
      if(uPart.x>1.5){// At night a lamp is so bright that its streak runs far down the asphalt. Close to it the looks lie close together.
        float own_=textureLod(uTex,q0,0.).a,far=uPuddle.x*.17/14.*float(textureSize(uTex,0).y);
        for(int i=-14;i<15;i++){
          float x=float(i)/14.,k=exp(-abs(x)*3.4)*(.15+abs(x));
          // Where two looks lie farther apart than a lamp is high, each takes the mean of what lies between them, or the streak would fall into dashes.
          float lod=max(uPart.y*log2(max(2.*abs(x)*far,1.)),log2(max(uPuddle.y,1.))*1.4);
          vec4 q=textureLod(uTex,clamp(q0+vec2(x*uGrain.x*1.5,x*abs(x)*.17*uPuddle.x)+wide(i),vec2(.001),vec2(.999)),lod);
          float r=.05+min(q.a,own_+.6)*.30,l=k*smoothstep(r*1.5,r*.6,abs(x));
          c+=min(q.rgb,vec3(40.))*l;w+=k;}
        o=vec4(c/w,1.);return;}
      if(uPart.x<.5){for(int i=-1;i<2;i++){c+=textureLod(uTex,q0+vec2(0.,float(i))*uGrain*.7*uPuddle.y+wide(i)*.3,log2(max(uPuddle.y,1.))).rgb;w+=1.;}}else{float own_=texture(uTex,q0).a;for(int i=-12;i<13;i++){float x=float(i)/12.,k=exp(-x*x*2.6);for(int j=-1;j<2;j++){vec4 q=texture(uTex,clamp(q0+vec2(float(j)*uGrain.x*1.5+x*uGrain.x*.8,x*.075*uPuddle.x)+wide(i),vec2(.001),vec2(.999)));float r=.06+min(q.a,own_+.05)*.42,l=k*smoothstep(r*1.4,r*.7,abs(x));c+=min(q.rgb,vec3(4.))*l;w+=l;}}}o=vec4(c/max(w,1e-3),1.);}`, {uTex: {value: null}, uPart: {value: new THREE.Vector4()}, uGrain: v2(), uPuddle: U.uPuddle}));
    const mirrors = () => {
      const {x: long, y: soft} = U.uPuddle.value;
      // Smaller copies of the mirror cost time. Only long or soft reflections look at them, and only a camera in the street sees any so long. The first picture makes them once, or the texture has gaps.
      if (dark) { glass.texture.generateMipmaps = walking || long > 1 || soft > 1 || !glass.whole; glass.whole = true; }
      U.uPool.value = blank2; U.uRaw.value = 1; if (dark) wear('mirror'); const W = glass.width, H = glass.height; U.uView.value.set(W, H); city.slopes.forEach(([y0, rise, z0, ground, absent = []], i) => { const l = Math.hypot(1, rise), n = [0, 1 / l, rise / l], d = (y0 + rise * z0) / l; R4.set(1, 0, 0, 0, 0, 1 - 2 * n[1] * n[1], -2 * n[1] * n[2], 2 * d * n[1], 0, -2 * n[1] * n[2], 1 - 2 * n[2] * n[2], 2 * d * n[2], 0, 0, 0, 1);
      under.matrixWorld.multiplyMatrices(R4, camera.matrixWorld); under.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, R4); under.projectionMatrix.multiplyMatrices(FLIP, camera.projectionMatrix); under.projectionMatrixInverse.copy(under.projectionMatrix).invert(); sky.uniforms.uBack.value.multiplyMatrices(under.matrixWorld, under.projectionMatrixInverse);
      // Only the part of the picture in which this ground lies, and a little above and below it for the drawn-out light.
      const drawn = [.01 * Math.max(1, soft), .085 * Math.max(1, long)], frame = points => {
        const q = [0, 1].map(k => points.map(Y => Y.getComponent(k) / Y.w * .5 + .5));
        return [q.map((v, k) => Math.max(0, Math.min(1, ...v) - drawn[k])), q.map((v, k) => Math.min(1, Math.max(0, ...v) + drawn[k]))];
      };
      // The corners alone make a larger frame when some of them lie behind the camera, or a wrong one. The larger one stays as it always was.
      let [a, b] = frame(seen(walking ? beyond(ground, rise) : ground));
      if (!walking) { const [c, e] = frame(ground.map(project)); if (a.every((v, k) => c[k] <= v && e[k] >= b[k])) [a, b] = [c, e]; }
      if (b[0] <= a[0] || b[1] <= a[1]) return; if (walking) cutBelow(n, d);
      rooms?.draw(under, U.uWindow, W, H, 2, true);
      U.uPlane.value.set(n[0], n[1], n[2], -d); const box = [(1 - b[0]) * W, a[1] * H, (b[0] - a[0]) * W, (b[1] - a[1]) * H].map(Math.round); glass.scissorTest = false; renderer.setRenderTarget(glass); renderer.clear(true, true, false);
      // Only the frame is drawn, and only the frame would reach the texture. The streaks read beyond it, where the picture before would still stand after a cut. A scene without anything in it brings the
      // empty target there. By day and at blue hour it stays as it was, because the prints hold it.
      if (dark) { const {generateMipmaps} = glass.texture; glass.texture.generateMipmaps = false; renderer.render(nothing, under); glass.texture.generateMipmaps = generateMipmaps; }
      glass.scissorTest = true; glass.scissor.set(...box); renderer.setRenderTarget(glass); const gone = [...absent, ...dark ? ['works', 'wires'] : []].flatMap(n => groups[n] ?? []).filter(o => o.visible); for (const o of gone) o.visible = false; city.detail(0); renderer.render(scene, under); city.detail(city.fine); for (const o of gone) o.visible = true;
      smear.uniforms.uTex.value = glass.texture; smear.uniforms.uGrain.value.set(1 / W, 1 / H); for (const dull of [0, 1]) { smear.uniforms.uPart.value.set(dull && dark ? 2 : dull, walking ? 1 : Math.min(1, Math.max(0, long - 1) * 2), 0, 0); pool.viewport.set(dull * W / 2, i * H / 2, W / 2, H / 2); pool.scissorTest = true; pool.scissor.set(Math.floor((dull + a[0]) * W / 2), Math.floor((i + a[1]) * H / 2), Math.ceil((b[0] - a[0]) * W / 2) + 1, Math.ceil((b[1] - a[1]) * H / 2) + 1); pass.draw(smear, pool); } }); U.uRaw.value = 0; U.uPool.value = pool.texture; if (dark) wear('night'); };
    // A large picture needs fewer samples for each of its pixels, because it already has more pixels for every edge. That saves a third of the graphics memory.
    let target = null, dim = null, size = [0, 0]; const camera = new THREE.PerspectiveCamera(); camera.matrixAutoUpdate = false; city.camera = camera;
    city.size = (w, h, k = over) => { if (size[0] === w && size[1] === h && size[2] === k) return; size = [w, h, k]; const each = w * h > 1.5e6 ? Math.min(2, samples) : samples; renderer.setSize(w, h, false); glass?.dispose(); pool?.dispose(); glass = pool = null; target?.depthTexture?.dispose(); target?.dispose(); { const d = new THREE.DepthTexture(Math.round(w * k), Math.round(h * k), THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; target = new THREE.WebGLRenderTarget(Math.round(w * k), Math.round(h * k), {samples: each, depthTexture: d, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); } dim?.dispose(); dim = new THREE.WebGLRenderTarget(Math.round(w / 2), Math.round(h / 2), {depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); memory.picture = target.width * target.height * (8 + 8 * each); };
    // eye: where the camera is. at: what stands in the middle. tall: how many metres high the picture is at that distance. The film stays upright and is shifted instead of the camera
    // being tilted, as with a lens for buildings, so all walls stay straight. `turn` looks to the side by an angle.
    city.look = ({eye: e, at, tall, turn = 0, tilt = 0}) => { const c = camera; c.position.set(...e); c.rotation.set(tilt, turn, 0, 'YXZ'); c.updateMatrix(); c.updateMatrixWorld(true); X.set(...at).applyMatrix4(c.matrixWorldInverse); walking = e[1] - floorAt(e[2]) < (e[2] < 25 ? 12 : 3); const d = Math.max(-X.z, .1), n = walking ? d < 20 ? .3 : 1.2 : Math.max(.5, d * .1), f = 6000, k = n / d, h = tall / 2, w = h * size[0] / size[1]; c.near = n; c.far = f; c.projectionMatrix.makePerspective((X.x - w) * k, (X.x + w) * k, (X.y + h) * k, (X.y - h) * k, n, f, c.coordinateSystem); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); };
    // The part of the list of changes that is over by t. While something grows, every second has shadows of its own.
    const phase = t => { let done = 0; for (const [a, b] of moves) { if (t < a) break; if (t < b) return `at ${t}`; done++; } return done; };
    // How many of the leaves are quite round, from 0 to 1. The farther the camera goes back, the fewer have to be.
    city.fine = 1; city.detail = k => { for (const o of groups.treeB ?? []) { const core = parts.treeB.mesh.core, n = o.geometry.index.count; o.geometry.setDrawRange(0, core + Math.floor((n - core) / 6 * k) * 6); } };
    city.draw = t => { city.detail(city.fine);
      U.uT.value = t; U.uView.value.set(target.width, target.height); for (const m of movers) m.update?.(t, city); if (lampsDirty) { lampMap.needsUpdate = true; lampsDirty = false; } if (glow !== grids[dark] || !glow) lamplight(); const now = dark ? phase(t) : city.sunny ? `${phase(t)} ${city.shade}` : 'none'; if (now !== drawnAt) { if (dark) lanternShadows(); else if (city.sunny || !mapped) { shadows(); mapped = true; } drawnAt = now; }
      glow?.update(U.uShine.value); if (dark && interiors.length && Tokyo.rooms) (rooms ??= Tokyo.rooms.make(city, interiors)).light(); for (const m of movers) m.lit?.(t, dark); if (U.uWet.value > 0) { const share = walking ? .9 : dark ? .5 : .64; if (glass?.share !== share) { glass?.dispose(); pool?.dispose(); const W = Math.round(size[0] * share), H = Math.round(size[1] * share), o = {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}; glass = new THREE.WebGLRenderTarget(W, H, {...o, samples: 2, ...dark ? {generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter} : {}}); glass.share = share; pool = new THREE.WebGLRenderTarget(W, H, {...o, depthBuffer: false}); memory.mirror = W * H * (8 + 8 + 12 * 2); } mirrors(); }
      if (dark) rooms?.draw(camera, U.uWindow, target.width, target.height, target.samples);
      U.uView.value.set(target.width, target.height); renderer.setRenderTarget(target); renderer.clear(false, true, false); sky.uniforms.uBack.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); 
      renderer.render(scene, camera); corners.uniforms.uDeep.value = target.depthTexture; corners.uniforms.uLight.value = target.texture; { const e = camera.projectionMatrix.elements; corners.uniforms.uLens.value.set(-e[10], 1 / e[14] * -1, e[5] * .5, size[1]); const w = camera.matrixWorld.elements; corners.uniforms.uStand.value.set(w[13], w[14], e[5], e[9]); } if (dark) { damp.uniforms.uBack.value.copy(sky.uniforms.uBack.value); damp.uniforms.uEye.value.copy(camera.position); damp.uniforms.uDamp.value = (.00030 + .00030 * U.uRain.value) * hang; } pass.draw(dark ? damp : corners, dim); print.uniforms.uTex.value = target.texture; print.uniforms.uShade.value = dim.texture; print.uniforms.uTo.value.set(size[0], size[1]); pass.draw(print, null);
    };
    city.only = name => { for (const [k, list] of Object.entries(groups)) for (const o of list) o.visible = !name || k === name || Array.isArray(name) && name.includes(k); }; city.groups = groups;
    city.finishGpu = () => { const px = new Uint8Array(4), gl = renderer.getContext(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    // Milliseconds a picture takes, the lowest of many rounds, because whatever else the machine does can only add to it. The pictures are drawn without a gap and read back at the end.
    city.cost = (t, {rounds = 12, each = 10} = {}) => { let best = 1e9; city.draw(t); city.finishGpu(); for (let r = 0; r < rounds; r++) { const a = performance.now(); for (let i = 0; i < each; i++) city.draw(t); city.finishGpu(); best = Math.min(best, (performance.now() - a) / each); } return +best.toFixed(2); };
    city.stats = t => { renderer.info.reset(); city.draw(t); return {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, megabytes: Object.fromEntries(Object.entries(memory).map(([k, v]) => [k, +(v / 1048576).toFixed(1)]))}; };
    city.materials = M; city.print = print; city.rooms = () => rooms;
    // `all` also gives back what the canvas keeps for the next city.
    city.free = all => { trash.forEach(x => x.dispose()); target?.dispose(); dim?.dispose(); glass?.dispose(); pool?.dispose(); rooms?.free(); pass.free(); if (all) { shop.stuff.free(); shop.signs.dispose(); renderer.dispose(); delete canvas.tokyo; } };
    return city;
  }
  return make;
})();
