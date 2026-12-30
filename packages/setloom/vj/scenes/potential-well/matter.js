/* SPDX-License-Identifier: AGPL-3.0-only */
// One substance for the whole song: millions of grains of light. A grain is only a number. From that number and the second
// of the song it works out where it stands, so nothing is stored, nothing is simulated, and any second can be drawn alone.
//
//   importance   A grain is thrown with a simple law and then weighed with |psi|^2, so every cloud is the exact density.
//   lens         Each grain passes the lens at its own point of the aperture, which gives true depth of field.
//   shutter      Each grain is exposed at its own moment while the shutter is open, which gives true motion blur.
//   shadow       A first pass from the lamp stores how much matter the light has met, as a Fourier series in depth.
//   ball         The one red thing is made of the same grains, bound so tightly that they shine.
//   print        The film is developed at the very end, as light on black or as ink on paper.
globalThis.Matter = (() => {
  const FORM = {none: 0, well: 1, cloud: 2, orbital: 3, wall: 4, relief: 5, rays: 6};
  const GRAIN = `
uniform vec4 uQ[16];uniform ivec2 uForm;uniform float uMix,uT,uBeat,uShutter,uN,uGain,uPx,uDust;uniform vec2 uRes;
uniform mat4 uView0,uView1,uLamp;uniform vec4 uLens,uBall0,uBall1;uniform vec3 uGlow;uniform vec4 uWave[8],uKick[4];uniform vec3 uLit;uniform float uFaders[110],uHits[110],uCue,uIdle;uniform vec3 uKey;uniform float uStir;uniform vec2 uThread;
uniform sampler2D uDeep0,uDeep1;
const float TAU=6.28318531,PI=3.14159265;
int SLOT;float T,OPEN;
struct G{vec3 p;float w;float k;vec3 n;};
const vec3 NONE=vec3(0.);
vec4 Q(int i){return uQ[SLOT*8+i];}
uvec4 pcg(uvec4 v){v=v*1664525u+1013904223u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;v^=v>>16u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;return v;}
vec4 rnd(uint s){return (vec4(pcg(uvec4(uint(gl_VertexID),s,uint(gl_VertexID)>>9,91u)))+.5)/4294967296.;}
vec4 rnd(uint i,uint s){return (vec4(pcg(uvec4(i,s,i>>5,37u)))+.5)/4294967296.;}
vec3 ball(vec2 u){float z=2.*u.x-1.,r=sqrt(max(0.,1.-z*z));return vec3(z,r*cos(TAU*u.y),r*sin(TAU*u.y));}
vec3 bell(vec4 u,float v){float a=sqrt(-2.*log(u.x)),b=sqrt(-2.*log(u.z));return vec3(a*cos(TAU*u.y),a*sin(TAU*u.y),b*cos(TAU*u.w));}
// A slow, smooth, divergence-free stir. Grains drift through it like smoke.
vec3 stir(vec3 p){return vec3(sin(p.y*1.31+T*.21)+.5*sin(p.z*2.7-T*.3),sin(p.z*1.17+T*.17+2.)+.5*sin(p.x*2.3+T*.26),sin(p.x*1.43-T*.19+4.)+.5*sin(p.y*2.9+T*.33));}
mat2 spin(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}

// ---- The well. The energy of the bond over its length is a Morse curve: a wall on the left, a long shoulder on the right.
float morse(float x){float e=1.-exp(-.5*x);return 3.1*e*e;}
// The bound states of the well, as standing waves. A higher note has more nodes.
float bound(float x,float n){float s=x*.62-.35,g=exp(-s*s*.5/(1.+n*.18));return g*cos(n*(s*1.05)-n*PI*.5);}
// One point of one thread. u runs from its left end to its right end. ds is how long a step of u is, reach how wide the ribbon is there.
G strand(uint nth,float u,float lines,out float ds,out float reach){
  vec4 q=Q(0),q1=Q(1);
  // Four wide ribbons of thread. A ribbon folds over itself slowly, and where it folds the threads pile up into a bright edge.
  float i=float(nth),j=mod(i,4.),s=(floor(i/4.)+.5)/(lines/4.);vec4 h=rnd(nth,5u);
  float cutL=.34,x=u<cutL?q1.x*(1.-u/cutL):q1.y*(u-cutL)/(1.-cutL),r=max(x,0.),l=max(-x,0.),wide=u<cutL?-q1.x/cutL:q1.y/(1.-cutL);
  // Narrow at the bottom, where every thread has to pass, and wide on the walls.
  float w=q.y*(.15+.20*r+.012*r*r+.26*l+.08*l*l),c=s*2.-1.,ph=j*1.7;
  float yo=w*(.62*c*(j<2.?1.:-.7)+.42*sin(2.7*c+.36*x+ph+(T+uIdle)*.06)+.17*sin(5.1*c-.52*x+2.*ph-(T+uIdle)*.08)+.05*sin(13.*c+.9*x)+(j-1.5)*.52*sin(.33*x+.9*ph+.4));
  float zo=w*q.w*(cos(2.2*c+.31*x+ph)+.45*sin(3.9*c-.44*x+1.3*ph)+.35*(j-1.5));
  float slope=3.1*(1.-exp(-.5*x))*exp(-.5*x),run=sqrt(1.+slope*slope);vec2 nrm=vec2(-slope,1.)/run;
  // Every note of the tune is a standing wave, and each thread answers a little later than the last.
  float lift=0.;for(int k=0;k<8;k++){vec4 v=uWave[k];float age=T-v.x;if(age<0.||v.w<=0.)continue;float late=age-.12*(.5+.5*c);if(late<0.)continue;lift+=v.w*bound(x,v.z)*exp(-late*2.6)*(1.-exp(-late*50.))*cos(late*(9.+3.*v.z)+c*1.1+h.z*.25);}
  lift*=.7+.6*sin(4.*c+ph);
  float lone=(.30+.55*h.y*h.y+3.*pow(h.x,14.))*(.55+.45*sin(7.*c+ph*2.)+1.5*smoothstep(.94,1.,abs(c)));
  float off=yo+lift+(h.w-.5)*.035*(.3+w),ends=smoothstep(q1.x,q1.x+.6,x)*(1.-smoothstep(q1.y-1.5,q1.y,x));
  ds=run*wide;reach=w;return G(vec3(x+nrm.x*off,morse(x)+nrm.y*off,zo),lone*ends*.05,.10+.55*h.z*h.z,NONE);
}
// As grains there are only the dust around the threads and a little glitter on them. The threads themselves are drawn as lines.
G well(){
  vec4 b=rnd(2u);float lines=Q(0).z,ds,reach;uint id=uint(gl_VertexID),all=uint(lines),nth=id%all;vec4 h=rnd(nth,5u);
  G g=strand(nth,fract(float(id/all)*.61803399+h.y*7.),lines,ds,reach);float air=step(b.w,uDust);
  g.p+=bell(rnd(3u),0.)*(.10+.30*reach)*air;g.w*=ds*mix(1.-.95*uThread[SLOT],.35,air);return g;
}

// ---- The molecule: one orbital made of two atoms, helium on the left and hydrogen on the right.
vec3 NA,NB;float ZA,ZB,CA,CB;
float SOFT=1e-4;
float psi(vec3 p,out vec3 g){vec3 a=p-NA,b=p-NB;float ra=sqrt(dot(a,a)+SOFT*SOFT),rb=sqrt(dot(b,b)+SOFT*SOFT),ea=CA*exp(-ZA*ra),eb=CB*exp(-ZB*rb),s=ea+eb;g=-(ZA*ea*a/ra+ZB*eb*b/rb)/s;return s;}
void atoms(float R,float W){NA=vec3(-.40*R,0.,0.);NB=vec3(.60*R,0.,0.);ZA=1.42/W;ZB=1.02/W;float far=smoothstep(2.2,4.6,R);CA=.95*pow(ZA,1.5);CB=mix(.74,.52,far)*pow(ZB,1.5);}
G cloud(){
  vec4 a=rnd(11u),b=rnd(12u),c=rnd(13u),e=rnd(14u);vec4 q=Q(0),q1=Q(1),q2=Q(2),q3=Q(3),q4=Q(4),q5=Q(5);
  float w=1.,k=0.;vec3 at=vec3(0.);
  atoms(q.x,q1.x);
  float za=ZA*1.5,zb=ZB*1.5,pa=.52;bool he=a.x<pa;
  float r=-log(a.y*a.z*a.w)/(he?za:zb);vec3 p=(he?NA:NB)+r*ball(b.xy);
  // Without the cusp: the same cloud built from Gaussians, one, two, then three to an atom.
  if(q.w>0.){int n=int(b.z*3.);float on=clamp(q.w-1.-float(n),0.,1.),sz=n==0?1.15:n==1?.52:.2;vec3 g=(he?NA:NB)+bell(e,0.)*sz*q1.x*.8;p=mix(p,g,step(.001,min(q.w,1.)));w*=on*(n==0?1.:n==1?.75:.5)*1.6;}
  vec3 g;float s=psi(p,g);
  if(q.w<=0.){float da=length(p-NA),db=length(p-NB);w*=s*s/(pa*za*za*za*exp(-za*da)+(1.-pa)*zb*zb*zb*exp(-zb*db))*2.6*8./8.;}
  // Shells: slide the grain along the slope of the density until it rests on the nearest level.
  if(q.y>0.&&c.w<q.y){float st=q3.w;for(int n=0;n<3;n++){float f=log(psi(p,g)),to=(floor(f/st+q5.z)+.5-q5.z)*st;p-=g*(f-to)/max(dot(g,g),.05);}
    if(c.z<q.z){float ph=atan(p.z,p.y),m=uint(floor(log(psi(p,g))/st+q5.z)+64.)%2u==0u?90.:64.,rr=length(p.yz);ph=(floor(ph/TAU*m)+.5)/m*TAU;p.yz=rr*vec2(cos(ph),sin(ph));k+=.2;}}
  // A hit on one of the nuclei lights the matter round it.
  w*=1.+q5.x*7.*exp(-3.2*length(p-NA))+q5.y*9.*exp(-3.2*length(p-NB));
  // Slabs: the density read off plane by plane, on a finer and finer grid.
  if(q1.y>0.){float d=1./q1.y;float cx=(floor(p.x/d)+.5)*d;p.x=cx+(c.y-.5)*.012;w*=1.+5.*exp(-pow((cx-q4.w)*2.2,2.));}
  // The blade: it lights the plane it cuts, from right to left, and then the upper half leaves.
  if(q4.z>-90.){float in_=smoothstep(q4.z-.15,q4.z+.15,p.x),sk=c.y<.16?1.:0.;p.y=mix(p.y,p.y*.012,sk*in_);w*=1.+sk*in_*1.6+sk*22.*exp(-pow((p.x-q4.z)*5.,2.));if(p.y>.02){p.y+=q4.x*(1.+.8*p.y);w*=q4.y;}}
  // Two electrons keep away from each other: the cloud leaves a hollow round the one we look at, and nothing is lost.
  if(q2.w>0.){vec3 d=p-q2.xyz;float l=length(d)+1e-4,o=q2.w;p=q2.xyz+d/l*pow(l*l*l+o*o*o,1./3.);w*=1.+1.2*exp(-pow((length(p-q2.xyz)-o*1.12)/(.18*o+.02),2.));}
  // The guess and its errors: five prints that do not yet lie on top of one another.
  if(q1.w>0.){float gi=floor(e.w*5.);vec4 h=rnd(uint(gi),71u),h2=rnd(uint(gi)+7u,72u);vec3 ax=ball(h.xy);p.xy=spin((h2.x-.5)*2.4*q1.w)*p.xy;p.xz=spin((h2.y-.5)*2.4*q1.w)*p.xz;p=p*(1.+(h2.z-.5)*q1.w)+ax*q1.w*1.9;
    // One print leads. The others are fainter and cooler, so five prints never add up to one grey.
    float on=min(1.,q1.w*2.2);w*=mix(1.,gi<.5?2.5:1.05-.17*gi,on);k=mix(k,gi<.5?.05:.45+.13*gi,on);}
  if(q1.z>0.)p+=bell(rnd(15u),0.)*q1.z*(.3+.8*c.x*c.x)+stir(p*1.7)*q1.z*.5;
  // Copies of the same molecule, one for every place.
  if(q3.x>0.){vec3 dim=q3.z<.5?vec3(6.,3.,1.):vec3(9.,7.,7.);vec4 f=rnd(16u);vec3 c3=floor(f.xyz*dim);float order=q3.z<.5?c3.x+c3.y*6.:length((c3-(dim-1.)*.5)*vec3(.8,1.2,1.));w*=clamp(q3.x-order,0.,1.);at=(c3-(dim-1.)*.5)*vec3(1.5,1.,1.4)*q3.y;}
  vec3 nn=NONE;if(c.w<q.y&&q1.y<=0.)nn=-normalize(g);
  if(c.w<q.y)w*=1.-.93*uThread[SLOT]*exp(-q1.z*1.2);
  return G(p+at,w,k,nn);
}

// ---- A chord as a superposition. Every note of it is one state of the electron, and the states interfere as time goes by.
float angular(int i,vec3 n){float x=n.x,y=n.y,z=n.z;
  if(i==0)return 1.;if(i==1)return 1.732*y;if(i==2)return 1.732*x;if(i==3)return 1.118*(3.*y*y-1.);if(i==4)return 3.873*x*y;if(i==5)return 1.9365*(x*x-z*z);
  if(i==6)return 1.3229*y*(5.*y*y-3.);if(i==7)return 10.247*x*y*z;if(i==8)return 5.1235*y*(x*x-z*z);if(i==9)return 2.0917*x*(x*x-3.*z*z);
  if(i==10)return .375*(35.*y*y*y*y-30.*y*y+3.);if(i==11)return 6.275*x*y*(x*x-3.*z*z);return 2.2185*(x*x*(x*x-3.*z*z)-z*z*(3.*x*x-z*z));}
float turns(int i){return i==0?0.:i<3?1.:i<6?2.:i<10?3.:4.;}
// A surface where the wave has one strength. Along a ray only one number is unknown, so a few steps of Newton find it.
// The grains draw it in lines, some down and some around, the way glass is engraved.
G petal(vec4 a,vec4 b,ivec4 id,vec4 am,vec4 ph,float size,float lines,float solid,vec2 pick){
  float l=turns(id.x);if(l<.5)l=.55;
  float cy=1.-2.*a.x,sy=sqrt(max(0.,1.-cy*cy)),f=(floor(a.y*lines)+.5)/lines*TAU+1.5*cy;vec3 n=vec3(sy*cos(f),cy,sy*sin(f));
  vec2 s=vec2(0.);for(int i=0;i<4;i++)if(am[i]!=0.)s+=am[i]*angular(id[i],n)*vec2(cos(ph[i]),sin(ph[i]));
  float A=length(s)+1e-6,kap=(l+1.)/size,r0=l/kap,sh=pick.x+floor(b.y*pick.y),cut=sh==0.?.16:sh==1.?.62:sh==2.?1.35:2.5;
  float e=log(A*.42)+cut,k=.5-.5*s.x/A;
  if(e<=0.&&b.z>=1.)return G(n*r0,0.,k,NONE);if(e<=0.||b.z<solid){float g=-log(a.z*a.w*b.w*(fract(b.y*4.)+1e-4))/(1.6*kap);return G(n*g,A*A*.14*step(b.z,.5),k,NONE);}
  bool outer=b.w<.72;float thr=fract(floor(a.y*lines)*.61803399);float r=outer?r0*(1.+sqrt(2.*e/l)+.7*e/l):r0*exp(-sqrt(2.*e/l)-e/l*.6);
  for(int i=0;i<4;i++){float F=l*log(r/r0)-kap*(r-r0)+e;r-=F/(l/r-kap);r=max(r,.004);}
  // Which way the surface faces, from how the wave changes along two small steps to the side.
  vec3 t1=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),t2=cross(n,t1),n1=normalize(n+t1*.02),n2=normalize(n+t2*.02);vec2 s1=vec2(0.),s2=vec2(0.);
  for(int i=0;i<4;i++)if(am[i]!=0.){vec2 e2=am[i]*vec2(cos(ph[i]),sin(ph[i]));s1+=e2*angular(id[i],n1);s2+=e2*angular(id[i],n2);}
  vec3 nn=-normalize(n*(l/r-kap)+(t1*log((length(s1)+1e-6)/A)+t2*log((length(s2)+1e-6)/A))/(.02*r));
  return G(n*r,sy*(.35+r)*(sh==0.?1.6:sh==1.?1.:sh==2.?.6:.34)*(.45+1.1*thr*thr)*1.1,k,nn);
}
G orbital(){
  vec4 a=rnd(21u),b=rnd(22u);uint id=uint(gl_VertexID),n=uint(Q(0).x),all=n*8u,i=id%all;vec4 h=rnd(i,26u);float band=float(i/n);
  a.x=fract(float(id/all)*.61803399+h.x);a.y=(float(i%n)+.5)/float(n);b.y=(mod(band,4.)+b.y)/4.;b.w=band<4.||band==4.||band==5.?.2:.9;
  G g=petal(a,b,ivec4(Q(4)+.5),Q(5),Q(6),1.55,Q(0).x,Q(0).z,vec2(0.,4.));if(b.z>=Q(0).z)g.w*=1.-.95*uThread[SLOT];return g;
}

// ---- The wall: 110 functions, 22 wide and 5 high. Together they will be the molecule.
G wall(){
  uint i=uint(rnd(31u).x*110.);vec4 a=rnd(32u),b=rnd(33u),h=rnd(i,34u),h2=rnd(i,36u);
  float col=float(i%22u),row=float(i/22u);int kind=1+int(h.x*12.);
  float age=uFaders[int(i)],on=age<0.?0.:1.-exp(-age*7.),hit=uHits[int(i)];hit=(hit<0.?0.:exp(-hit*3.5))+(age<0.?0.:.7*exp(-age*6.));
  int two=kind<3?3-kind:kind<6?(kind==3?4:3):kind<10?(kind==6?8:6):(kind==10?11:10);
  G g=petal(a,b,ivec4(kind,two,0,0),vec4(1.,h2.x<.45?.75:0.,0.,0.),vec4(0.,1.57*floor(h2.y*2.),0.,0.),mix(.20,.29,h.y),40.,0.,vec2(1.,2.));
  float t=h.z*6.28+T*(.25+.5*h.w)*(h.w>.5?1.:-1.);vec3 p=g.p;p.xz=spin(t)*p.xz;p.xy=spin(h2.z*3.+.4*sin(t))*p.xy;vec3 fn=g.n;fn.xz=spin(t)*fn.xz;fn.xy=spin(h2.z*3.+.4*sin(t))*fn.xy;
  p*=mix(2.6,1.,on)+.30*hit;
  return G(vec3((col-10.5)*1.05,(row-2.)*1.05,0.)+p,g.w*on*(1.+3.*hit)*(1.2+1.6*h.y)*3.,g.k,fn);
}

// ---- The density as a landscape: its height over the plane through both nuclei, in fine lines.
G furrow(float i,float n,float u){
  vec4 q=Q(0);float z=((i+.5)/n-.5)*6.4,x=(u-.5)*13.;
  atoms(q.x,1.);SOFT=q.w+1e-4;vec3 g;float s=psi(vec3(x,0.,z),g),up=s*s*1.5;up=up/(1.+up*.16);
  float mine=clamp(q.y*1.35-abs(z)*.11,0.,1.);mine=mine*mine*(3.-2.*mine);
  float ring=0.;for(int k=0;k<8;k++){vec4 v=uWave[k];float age=T-v.x;if(age<0.||v.w<=0.)continue;float d=length(vec2(x-v.y,z));ring+=v.w*sin((d-age*3.4)*5.)*exp(-pow((d-age*3.4)*1.1,2.))*exp(-age*1.3);}
  float h=up*mine+ring*.35,slope=length(g)*2.*up*mine*1.25,edge=smoothstep(6.5,3.,abs(x))*smoothstep(3.3,1.6,abs(z));
  return G(vec3(x,h*1.25-1.,z),edge*(.35+1.4*smoothstep(0.,.8,h))*sqrt(1.+min(slope*slope,30.)),.6*smoothstep(1.,0.,h),NONE);
}
G relief(){vec4 a=rnd(41u),b=rnd(42u);float n=Q(0).z;G g=furrow(floor(a.x*n),n,a.y);g.p+=(b.xyz-.5)*mix(.012,.10,uThread[SLOT]);g.w*=1.-.92*uThread[SLOT];return g;}

// ---- Counting up to the answer: straight lines through one point, as many as there are functions in the set.
G rays(){
  vec4 a=rnd(51u),b=rnd(52u);vec4 q=Q(0);float n=max(1.,q.x),i=floor(a.x*n);vec4 h=rnd(uint(i),53u);
  float f=(i+.5)/n*PI+q.w,r=(a.y*2.-1.);r=sign(r)*pow(abs(r),1.6)*q.y;vec3 d=vec3(cos(f),sin(f),(h.x-.5)*1.1);
  return G(d*r+(b.xyz-.5)*.010,(.35+1.3*h.y*h.y)*pow(abs(r)/q.y+.02,.375)*exp(-abs(r)*.10)*q.z*q.y*.12,.35*h.z,NONE);
}

G shape(int f){
  G g;if(f==1)g=well();else if(f==2)g=cloud();else if(f==3)g=orbital();else if(f==4)g=wall();else if(f==5)g=relief();else if(f==6)g=rays();else return G(vec3(0.),0.,0.,NONE);
  vec4 q=Q(7);vec3 p=g.p*q.x;p.xz=spin(q.y)*p.xz;p.yz=spin(q.z)*p.yz;p.y+=q.w;g.p=p;p=g.n;p.xz=spin(q.y)*p.xz;p.yz=spin(q.z)*p.yz;g.n=p;return g;
}
`;
  const SHADE = `
float lampOn(vec3 p){vec4 c=uLamp*vec4(p,1.);vec2 lu=c.xy*.5+.5;float d=clamp(c.z*.5+.5,0.,1.);vec4 m=textureLod(uDeep0,lu,0.),m2=textureLod(uDeep1,lu,0.);
  float met=m.x*d*.5;for(int k=1;k<4;k++){float K=TAU*float(k);vec2 ab=k==1?m.yz:k==2?vec2(m.w,m2.x):m2.yz;met+=(ab.x*sin(K*d)+ab.y*(1.-cos(K*d)))/K;}
  return uLit.x+uLit.y*exp(-max(met*2.,0.)*uLit.z);}
vec3 eyeOf(mat4 v){return -vec3(dot(v[0].xyz,v[3].xyz),dot(v[1].xyz,v[3].xyz),dot(v[2].xyz,v[3].xyz));}
`;
  // ---- The threads of the well as real lines, thin as a hair where they are sharp. A line that is out of focus is as wide as its blur and as
  // much fainter, and the wider it is the fewer of them are drawn, so that a soft ribbon costs no more than a sharp one.
  // How many steps a line has, and how many lines a form is made of: [steps, lines, and for the shells of the molecule meridians, levels, prints, copies].
  const inside = q => q[1] > 0 && q[2] > 0 && !q[3] && !q[5] && q[18] < -90;
  const LINES = {
    [FORM.well]: q => [150, q[2]], [FORM.relief]: q => [170, 300], [FORM.orbital]: q => [96, 1344],
    [FORM.cloud]: q => { if (!inside(q)) return null; const copies = q[12] > 0 ? (q[14] < .5 ? 18 : 441) : 1, prints = q[7] > 0 ? 5 : 1, M = copies > 18 ? 9 : copies > 1 ? 40 : prints > 1 ? 56 : 132, V = copies > 18 ? 3 : copies > 1 ? 7 : prints > 1 ? 8 : 11; return [copies > 18 ? 26 : 72, M * V * prints * copies * 2, [M, V, prints, copies]]; },
  };
  // The point on the axis between the two atoms where the cloud is thinnest. Shells below that density hold both atoms, the others hold one each.
  const saddle = q => { const R = q[0], W = q[4], za = 1.42 / W, zb = 1.02 / W, u = clamp01((R - 2.2) / 2.4), far = u * u * (3 - 2 * u), ca = .95 * za ** 1.5, cb = (.74 + (.52 - .74) * far) * zb ** 1.5, f = x => ca * Math.exp(-za * Math.abs(x + .4 * R)) + cb * Math.exp(-zb * Math.abs(x - .6 * R)); let a = -.4 * R, b = .6 * R; for (let i = 0; i < 40; i++) { const m = a + (b - a) / 3, n = b - (b - a) / 3; f(m) < f(n) ? b = n : a = m; } return [(a + b) / 2, Math.log(f((a + b) / 2))]; }, clamp01 = x => Math.min(1, Math.max(0, x));
  const THREAD = `
uniform int uSlot,uKind;uniform vec4 uCount;uniform vec2 uSaddle;uniform float uSteps,uLines;flat out float vK;out vec4 vC;out vec3 vV;out float vX;
vec3 shaken(vec3 p,inout float w){for(int i=0;i<4;i++){vec4 k=uKick[i];float age=T-k.x;if(age<0.||k.y<=0.)continue;vec3 d=p-uBall1.xyz;float l=length(d)+1e-3,o=(l-age*k.z)/k.w,push=k.y*exp(-o*o)*exp(-age*3.2);p+=d/l*push;w*=1.+push*1.5;}return p;}
vec3 placed(vec3 p){vec4 q=Q(7);p*=q.x;p.xz=spin(q.y)*p.xz;p.yz=spin(q.z)*p.yz;p.y+=q.w;return p;}
// One meridian of one shell of the molecule. From a point inside, the way out is walked in steps that can never pass the shell.
G shell(uint nth,float u){
  vec4 q=Q(0),q1=Q(1),q2=Q(2),q3=Q(3),q5=Q(5);uint M=uint(uCount.x),V=uint(uCount.y),P=uint(uCount.z),C=uint(uCount.w);
  uint m=nth%M;nth/=M;uint lv=nth%V;nth/=V;uint side=nth%2u;nth/=2u;uint print=nth%P;nth/=P;uint copy=nth;G none=G(vec3(0.),0.,0.,NONE);
  atoms(q.x,q1.x);float st=q3.w;vec3 g;float ta=log(psi(NA,g)),tb=log(psi(NB,g)),top=floor(max(ta,tb)/st+q5.z-.5),L=(top-float(lv)+.5-q5.z)*st;
  vec3 from;if(L<uSaddle.y){if(side==1u)return none;from=vec3(uSaddle.x,0.,0.);}else{if((side==0u?ta:tb)<=L)return none;from=side==0u?NA:NB;}
  float ph=(float(m)+.5*float(lv&1u))/float(M)*TAU,th=PI*clamp(u,.004,.996);vec3 d=vec3(cos(th),sin(th)*cos(ph),sin(th)*sin(ph)),p=from;
  for(int i=0;i<9;i++)p+=d*max(log(psi(p,g))-L,0.)/ZA;
  float s=psi(p,g),rho=length(p.yz),w=s*s*2.6*.0398*q.y*st/length(g)*TAU*rho/float(M),k=(top-float(lv))<-99.?0.:mod(top-float(lv),2.)<.5?.0:.35;vec3 nn=-normalize(g);
  // The same light on every step: what a step is long, divided by the number of lines, is what the grains of it would have been.
  w*=uLines*(1.+q5.x*7.*exp(-3.2*length(p-NA))+q5.y*9.*exp(-3.2*length(p-NB)));
  if(q2.w>0.){vec3 e=p-q2.xyz;float l=length(e)+1e-4,o=q2.w;p=q2.xyz+e/l*pow(l*l*l+o*o*o,1./3.);w*=1.+1.2*exp(-pow((length(p-q2.xyz)-o*1.12)/(.18*o+.02),2.));}
  if(q1.w>0.){float gi=float(print);vec4 h=rnd(print,71u),h2=rnd(print+7u,72u);vec3 ax=ball(h.xy);mat2 A=spin((h2.x-.5)*2.4*q1.w),B=spin((h2.y-.5)*2.4*q1.w);p.xy=A*p.xy;p.xz=B*p.xz;nn.xy=A*nn.xy;nn.xz=B*nn.xz;p=p*(1.+(h2.z-.5)*q1.w)+ax*q1.w*1.9;
    float on=min(1.,q1.w*2.2);w*=mix(1.,gi<.5?2.5:1.05-.17*gi,on)/float(P);k=mix(k,gi<.5?.05:.45+.13*gi,on);}
  // Disorder bends the lines, and the grains around them carry the rest of it.
  if(q1.z>0.){p+=stir(p*1.7)*q1.z*.5+stir(p*4.3+3.)*q1.z*.12;w*=exp(-q1.z*1.2);}
  if(q3.x>0.){vec3 dim=q3.z<.5?vec3(6.,3.,1.):vec3(9.,7.,7.);uint cx=uint(dim.x),cy=uint(dim.y);vec3 c3=vec3(float(copy%cx),float(copy/cx%cy),float(copy/(cx*cy)));float order=q3.z<.5?c3.x+c3.y*6.:length((c3-(dim-1.)*.5)*vec3(.8,1.2,1.));w*=clamp(q3.x-order,0.,1.)/float(C);p+=(c3-(dim-1.)*.5)*vec3(1.5,1.,1.4)*q3.y;}
  return G(p,w,k,nn);
}
// One point of one line of whatever form it is. The weight is that of a grain thrown evenly over u.
G line(uint nth,float u){
  float ds,reach;if(uKind==1){G g=strand(nth,u,uLines,ds,reach);g.w*=ds;return g;}
  if(uKind==5)return furrow(float(nth),uLines,u);
  if(uKind==2){vec4 q=Q(7);G a=shell(nth,u),b=shell(nth,min(u+.004,1.));a.w*=length(b.p-a.p)/.004;return a;}
  float n=uLines/8.;uint band=nth/uint(n);vec4 a=vec4(mix(.0015,.9985,u),(float(nth%uint(n))+.5)/n,.5,.5),b=vec4(.5,(float(band%4u)+.5)/4.,1.,band<4u?.2:.9);return petal(a,b,ivec4(Q(4)+.5),Q(5),Q(6),1.55,n,0.,vec2(0.,4.));
}
void main(){
  SLOT=uSlot;T=uT-uShutter*.5;float u=float(gl_VertexID/2)/(uSteps-1.),e=1./(uSteps-1.)*.5;uint nth=uint(gl_InstanceID);gl_Position=vec4(2.,2.,2.,1.);vC=vec4(0.);vV=vec3(0.);vX=0.;vK=0.;
  float ua=clamp(u-e,0.,1.),ub=clamp(u+e,0.,1.);G a=line(nth,ua),b=line(nth,ub),g=a;g.w=.5*(a.w+b.w);g.n=.5*(a.n+b.n);float rest=1.;if(a.w<=0.||b.w<=0.)g.w=0.;
  vec3 pa=placed(shaken(a.p,rest)),pb=placed(shaken(b.p,g.w)),p=.5*(pa+pb);vec4 va=uView1*vec4(pa,1.),vb=uView1*vec4(pb,1.),v=.5*(va+vb);float far=-v.z;
  vec2 k=uLens.xy*uRes*.5,sa=va.xy/max(-va.z,.05)*k,sb=vb.xy/max(-vb.z,.05)*k,d=sb-sa;float px=max(length(d),1e-3);vec2 n=vec2(-d.y,d.x)/px;
  float coc=uLens.w*abs(far-uLens.z)/max(far,.05)*uRes.y*.5,fine=uRes.y/1080.*.62,half_=sqrt(max(fine,.55)*max(fine,.55)+coc*coc),keep=min(1.,7./half_),rank=rnd(nth,8u).x;
  float here=smoothstep(keep*1.12+.02,keep*.88-.02,rank)/keep;if(keep>=1.)here=1.;
  // Silk: a thread is brightest where it runs across the light, and the light wanders along the ribbon as it turns.
  vec3 t=normalize(pb-pa),eye=normalize(eyeOf(uView1)-p),hv=normalize(eye+uKey);float th=dot(t,hv),sheen=pow(max(1.-th*th,0.),24.);
  vec3 nn=g.n;nn.xz=spin(Q(7).y)*nn.xz;nn.yz=spin(Q(7).z)*nn.yz;float face=min(length(nn),1.),shape=1.;if(face>.01){nn/=length(nn);float key=clamp(dot(nn,uKey)*.6+.4,0.,1.),edge=1.-abs(dot(nn,eye));shape=mix(1.,.10+2.1*key*key*key+.5*edge*edge*edge,face);}
  float lit=lampOn(p)*shape*(uKind==1?.62+1.25*sheen:.8+.7*sheen)*clamp(exp(-(far-uLens.z)*uCue),.08,2.6);vec3 to=p-uBall1.xyz;float near=dot(to,to),red=uGlow.x/(near+uGlow.y)*exp(-near*uGlow.z);
  float light=g.w*uGain*here*uRes.x*uRes.y/uLines*min((ub-ua)/px,.05*(ub-ua)/max(length(pb-pa),1e-4))/(1.023*half_)*smoothstep(.08,.9,far);
  vX=(gl_VertexID&1)==0?-1.35:1.35;vK=half_;vV=v.xyz;vC=vec4(light*lit*(1.-g.k),light*lit*g.k,light*red,1.);
  gl_Position=vec4(v.xy*uLens.xy+n*half_*vX/(uRes*.5)*far,0.,far);
}`;
  // What is behind the ball is hidden by it, as softly as the ball is out of focus.
  const THREAD_INK = `uniform vec4 uBall1,uLens;uniform mat4 uView1;flat in float vK;in vec4 vC;in vec3 vV;in float vX;out vec4 o;
void main(){float k=exp(-3.*vX*vX);if(uBall1.w>0.){vec3 b=(uView1*vec4(uBall1.xyz,1.)).xyz;if(-vV.z>-b.z){float l=length(vV.xy*(b.z/vV.z)-b.xy)/uBall1.w,s=.03+uLens.w*abs(-b.z-uLens.z)/(uLens.y*uBall1.w);k*=smoothstep(.96-s,1.+s,l);}}o=vec4(vC.rgb*k,0.);}`;
  const MAIN = `
flat out vec3 vC;flat out float vS;
void main(){
  vec4 z=rnd(91u),z2=rnd(92u);OPEN=z.x;T=uT-uShutter*z.x;
  SLOT=0;G g=shape(uForm.x);
  if(uMix>0.){SLOT=1;G h=shape(uForm.y);float e=clamp(uMix*1.6-z2.x*.6,0.,1.);e=e*e*(3.-2.*e);float mid=4.*e*(1.-e);g.p=mix(g.p,h.p,e)+stir(g.p*.6+z2.x*2.)*mid*uStir;g.w=mix(g.w,h.w,e);g.k=mix(g.k,h.k,e);g.n=mix(g.n,h.n,e);}
  vec4 spot=mix(uBall0,uBall1,z.x);
  // A kick is a shell of pressure that starts at the ball and runs through everything.
  for(int i=0;i<4;i++){vec4 k=uKick[i];float age=T-k.x;if(age<0.||k.y<=0.)continue;vec3 d=g.p-spot.xyz;float l=length(d)+1e-3,o=(l-age*k.z)/k.w;float push=k.y*exp(-o*o)*exp(-age*3.2);g.p+=d/l*push;g.w*=1.+push*1.5;}
#ifdef LAMP
  vec4 c=uLamp*vec4(g.p,1.);gl_Position=vec4(c.xy,0.,1.);gl_PointSize=2.;vS=1.;
  float d=clamp(c.z*.5+.5,0.,1.);vC=vec3(d,g.w*uGain,0.);
#else
  vec4 v=mix(uView0*vec4(g.p,1.),uView1*vec4(g.p,1.),z.x);float far=-v.z;
  gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vC=vec3(0.);vS=1.;if(far<.08||g.w<=0.)return;
  // What is behind the ball is hidden, as softly as the ball itself thins out.
  vec3 bv=mix((uView0*vec4(spot.xyz,1.)).xyz,(uView1*vec4(spot.xyz,1.)).xyz,z.x);if(spot.w>0.&&far>-bv.z){float t=bv.z/v.z;float l=length(v.xyz*t-bv)/spot.w,blur=uLens.w*abs(-bv.z-uLens.z)/(uLens.y*spot.w);if(z.w<1.-smoothstep(.62-blur,1.02+blur,l))return;}
  float coc=uLens.w*abs(far-uLens.z)/far,px=coc*uRes.y*.5;vec2 j=sqrt(z.y)*vec2(cos(TAU*z.z),sin(TAU*z.z))*coc;
  // Far out of focus, fewer and larger grains overlap into an even haze. Many small ones would look like sand.
  float fine=clamp(uPx+px*.22,uPx,uPx*4.),size=clamp(uPx+px*.46,uPx,uPx*9.),keep=fine/size;if(z2.y>keep)return;
  float lit=lampOn(g.p);
  // A surface turned to the lamp is bright, one seen from its edge glows, and what is further away is dimmer.
  float face=length(g.n);if(face>.01){vec3 e0=normalize(vec3(-dot(uView1[0].xyz,uView1[3].xyz),-dot(uView1[1].xyz,uView1[3].xyz),-dot(uView1[2].xyz,uView1[3].xyz))-g.p),nn=g.n/face;float key=clamp(dot(nn,uKey)*.6+.4,0.,1.),edge=1.-abs(dot(nn,e0));lit*=mix(1.,.10+2.1*key*key*key+.5*edge*edge*edge,face);}
  lit*=clamp(exp(-(far-uLens.z)*uCue),.08,2.6);
  vec3 to=g.p-spot.xyz;float near=dot(to,to);float red=uGlow.x/(near+uGlow.y)*exp(-near*uGlow.z);
  float e=g.w*uGain/keep*uRes.x*uRes.y/uN/(size*size*.2487)*smoothstep(.08,.9,far);
  gl_Position=vec4(v.xy*uLens.xy/far+j*vec2(uRes.y/uRes.x,1.),0.,1.);gl_PointSize=size;vS=size;
  vC=vec3(e*lit*(1.-g.k),e*lit*g.k,e*red);
#endif
}`;
  // ---- The ball: red thread, wound around a light. Every turn lies on the ball in its own direction, in three layers. It rolls when the
  // ball rolls, so one sees it turn, and it passes the same lens as everything else.
  const TURNS = 520, ROUND_ = 72;
  const BALL = `
uniform float uRoll;out vec2 vC;out float vX;
vec3 wind(float i,float a){vec4 h=rnd(uint(i),201u),h2=rnd(uint(i),202u);vec3 n=ball(vec2(h.x,h.y+T*.004*(h.z-.5))),s=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),t=cross(n,s);
  float R=1.-.30*h2.y*h2.y*h2.y,off=(h.w-.5)*1.5;float q=sqrt(1.-off*off);vec3 p=(n*off+(s*cos(a)+t*sin(a))*q)*R*(1.+.006*sin(a*3.+h.x*40.));p.xy=spin(uRoll)*p.xy;return p;}
void main(){
  T=uT+uIdle;float i=float(gl_InstanceID),a=float(gl_VertexID/2)/${ROUND_}.*TAU,e=TAU/${ROUND_}.*.5;vec3 q=wind(i,a-e),r=wind(i,a+e),p=.5*(q+r),eye=normalize(eyeOf(uView1)-uBall1.xyz);gl_Position=vec4(2.,2.,2.,1.);vC=vec2(0.);vX=0.;
  vec4 va=uView1*vec4(uBall1.xyz+q*uBall1.w,1.),vb=uView1*vec4(uBall1.xyz+r*uBall1.w,1.),v=.5*(va+vb);float far=-v.z;if(far<.08)return;
  vec2 k=uLens.xy*uRes*.5,sa=va.xy/-va.z*k,sb=vb.xy/-vb.z*k,d=sb-sa;float px=max(length(d),1e-3),coc=uLens.w*abs(far-uLens.z)/far*uRes.y*.5,fine=max(uRes.y/1080.*.60,.55),half_=sqrt(fine*fine+coc*coc),R=uBall1.w*uLens.y/far*uRes.y*.5;
  // The near side covers the far side. The lamp stands where it stands for the threads of the well, and silk shines across its length.
  float s=dot(p,eye),behind=mix(1.,.16,smoothstep(.15,-.35,s)),deepIn=smoothstep(.45,1.,length(p));vec3 n=normalize(p),t=normalize(r-q),hv=normalize(eye+normalize(uKey+eye*.35));float th=dot(t,hv),sheen=pow(max(1.-th*th,0.),30.)*smoothstep(-.1,.6,dot(n,uKey)),lamp=.35+.65*smoothstep(-.7,.8,dot(n,uKey));
  float bright=pow(rnd(uint(i),203u).x,2.5);
  float rim=max(s,0.);
  float light=(.25+1.3*bright)*behind*(.25+.75*rim)*(lamp*lamp*.9+5.2*sheen*deepIn)*min(length(r-q)*R/px,2.2)*R/${TURNS}./(1.023*half_)*3.0;
  vX=(gl_VertexID&1)==0?-1.35:1.35;vC=vec2(light,light*(.25+1.6*sheen));gl_Position=vec4((v.xy/far*k+vec2(-d.y,d.x)/px*half_*vX)/(uRes*.5),0.,1.);
}`;
  const BALL_INK = `in vec2 vC;in float vX;out vec4 o;void main(){o=vec4(0.,0.,0.,vC.x*exp(-3.*vX*vX));}`;
  // The light inside: a soft body without a single grain, so that the thread around it stays clean.
  const CORE = `uniform mat4 uView1;uniform vec4 uLens,uBall1;uniform vec2 uRes;out vec2 vP;flat out float vS;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec4 v=uView1*vec4(uBall1.xyz,1.);float far=-v.z;vS=uLens.w*abs(far-uLens.z)/(uLens.y*uBall1.w);float R=uBall1.w*(1.1+vS*1.2);vP=c*R/uBall1.w;gl_Position=far<.08?vec4(2.,2.,2.,1.):vec4((v.xy+c*R)*uLens.xy/far,0.,1.);}`;
  const CORE_INK = `uniform vec3 uKeyV;in vec2 vP;flat in float vS;out vec4 o;void main(){float r=length(vP),e=.018+vS,in_=smoothstep(1.+e,1.-e,r),z=sqrt(max(1.-r*r,0.));float lamp=.55+.45*dot(vec3(vP,z),uKeyV);o=vec4(0.,0.,0.,in_*(.10+.30*lamp*lamp*z+.55*exp(-r*r*3.4)));}`;
  const SPARK = `flat in vec3 vC;flat in float vS;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;o=vec4(0.,0.,0.,vC.x*exp(-3.*dot(p,p)));}`;
  const ROUND = `flat in vec3 vC;flat in float vS;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=max(0.,1.-dot(p,p));o=vec4(vC*r*r*r*2.,0.);}`;
  const DOT = `flat in vec3 vC;flat in float vS;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;o=vec4(vC*exp(-3.*dot(p,p)),0.);}`;
  const DEEP = `flat in vec3 vC;flat in float vS;layout(location=0)out vec4 o;layout(location=1)out vec4 o2;void main(){float a=6.2831853*vC.x,w=vC.y;o=w*vec4(1.,cos(a),sin(a),cos(2.*a));o2=w*vec4(sin(2.*a),cos(3.*a),sin(3.*a),0.);}`;
  const SOFT = `uniform sampler2D uA,uB;uniform vec2 uRes,uDir;layout(location=0)out vec4 o;layout(location=1)out vec4 o2;void main(){vec2 u=gl_FragCoord.xy/uRes;o=vec4(0.);o2=vec4(0.);float s=0.;for(int i=-4;i<5;i++){float w=exp(-float(i*i)*.11);vec2 q=u+uDir*float(i)/uRes;o+=texture(uA,q)*w;o2+=texture(uB,q)*w;s+=w;}o/=s;o2/=s;}`;

  // Fog that is made of grains alone looks like sand. Where the light around a pixel varies no more than thrown grains must vary, it is taken as
  // even and smoothed. Where it varies more there is a shape, and that stays as it is.
  const CALM = `uniform sampler2D uTex;uniform vec2 uRes;uniform float uNoise,uStep;out vec4 o;void main(){ivec2 at=ivec2(gl_FragCoord.xy),top=ivec2(uRes)-1;vec3 x=texelFetch(uTex,at,0).rgb,m=vec3(0.);float s=0.,l1=0.,l2=0.;
for(int j=-2;j<3;j++)for(int i=-2;i<3;i++){vec3 c=texelFetch(uTex,clamp(at+ivec2(float(i)*uStep,float(j)*uStep),ivec2(0),top),0).rgb;float w=exp(-float(i*i+j*j)*.22),l=c.r+c.g+c.b;m+=c*w;l1+=l*w;l2+=l*l*w;s+=w;}
m/=s;l1/=s;l2/=s;float v=max(l2-l1*l1,0.),k=clamp((v-l1*uNoise)/(v+1e-7),0.,1.);o=vec4(mix(m,x,k*k),0.);}`;

  // ---- The 340 electrons that were really found, each at its own second. Red in the instant it is found, then ivory.
  const FOUND = `uniform sampler2D uPlaces;uniform float uT,uPx,uGain,uKeep;uniform vec2 uRes;uniform mat4 uView1;uniform vec4 uLens;flat out vec3 vC;flat out float vS;
void main(){vec4 a=texelFetch(uPlaces,ivec2(gl_VertexID,0),0);float age=uT-a.w;gl_Position=vec4(2.);gl_PointSize=1.;vC=vec3(0.);vS=1.;if(age<0.)return;vec4 v=uView1*vec4(a.xyz,1.);float far=-v.z;if(far<.1)return;
float coc=uLens.w*abs(far-uLens.z)/far*uRes.y,hot=exp(-age*9.),size=uPx*(5.+15.*hot)+coc;gl_Position=vec4(v.xy*uLens.xy/far,0.,1.);gl_PointSize=size;vS=size;float e=uGain*uPx*uPx/(size*size)*900.;vC=vec3(e*(.05+.10*hot)*uKeep,0.,e*1.5*hot);}`;

  // ---- The print. The film holds four layers: plain light, cool light, what the red ball lit, and the ball.
  const PRINT = `uniform sampler2D uFilm;uniform vec2 uRes;uniform float uInvert,uExpose,uDim,uHeat;uniform vec3 uInk;out vec4 o;
void main(){vec4 film=texture(uFilm,gl_FragCoord.xy/uRes);vec3 f=film.rgb*uExpose;float D=f.x+f.y,c=f.y/(D+1e-5),B=film.a;
  float a=1.-exp(-D*1.1),b=1.-exp(-D*.34);b=pow(b,1.7);
  vec3 deep=mix(vec3(.026,.115,.130),vec3(.012,.120,.158),c),high=mix(vec3(1.,.945,.82),vec3(.60,.93,.92),c*c);
  vec3 night=vec3(.0006,.0014,.0034)+deep*a*(1.-b)*1.15+high*b*1.12;
  // Red light on ivory threads takes their blue away first. Without this it only adds, and turns pink.
  night=night*exp(-f.z*vec3(.32,2.4,2.7))+vec3(1.,.085,.018)*f.z*.80/(1.+f.z*.40);
  vec3 day=vec3(.885,.868,.815)*exp(-D*uInk);day*=exp(-f.z*vec3(.02,1.5,1.9));
  // The ball glows on black, from deep red at its edge to the hot point, and is red ink on paper.
  float body=1.-exp(-B*1.05),hot=1.-exp(-B*.20),lit=1.-exp(-B*.34);
  night=night*(1.-.72*(1.-exp(-B*1.6)))+(vec3(.40,.006,.003)*(1.-exp(-B*.9))+vec3(1.10,.115,.018)*pow(lit,1.6)+vec3(.62,.42,.16)*pow(lit,5.))*uHeat;
  day=mix(day*exp(-B*vec3(.12,2.1,2.6)),mix(vec3(.76,.034,.014),vec3(.56,.012,.006),hot*hot),(1.-exp(-B*B*.35))*.92);
  o=vec4(mix(night,day,uInvert)*uDim,1.);}`;
  const DOWN = `uniform sampler2D uTex;uniform vec2 uRes;uniform float uFirst;out vec4 o;void main(){vec2 p=1./uRes,u=gl_FragCoord.xy*p;vec4 s=texture(uTex,u)*4.;for(int i=0;i<4;i++){vec2 d=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.);s+=texture(uTex,u+d*p*.5)*2.;}s/=12.;if(uFirst>.5){float l=max(s.r,max(s.g,s.b));s*=smoothstep(.35,1.2,l);s=min(s,vec4(10.));}o=s;}`;
  const UP = `uniform sampler2D uTex,uAdd;uniform vec2 uRes;out vec4 o;void main(){vec2 p=1./uRes,u=gl_FragCoord.xy*p;vec4 s=vec4(0.);for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)s+=texture(uTex,u+vec2(x,y)*p)*float((2-abs(x))*(2-abs(y)));o=s/16.*.9+texture(uAdd,u);}`;
  const FINAL = `uniform sampler2D uTex,uBloom;uniform vec2 uRes;uniform float uT,uBloomK,uGrain,uInvert;out vec4 o;
uint h(uint x){x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;return x^(x>>16u);}
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 c=texture(uTex,u).rgb+texture(uBloom,u).rgb*uBloomK;
  float top=max(c.r,max(c.g,c.b)),s=.78;if(top>s){float n=1.-(1.-s)*(1.-s)/(top+1.-2.*s);c*=n/top;c=mix(c,vec3(n),(1.-1./(.10*(top-n)+1.)));}
  c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
  uint n=h(uint(gl_FragCoord.x)+h(uint(gl_FragCoord.y)+h(uint(uT*24.))));float g=float(n&65535u)/65535.+float(n>>16u)/65535.-1.;float l=dot(c,vec3(.3,.6,.1));o=vec4(c+g*uGrain*(.35+1.3*l*(1.-l)*2.),1.);}`;

  function make(E) {
    const {gl} = E, {clamp} = Core, grain = E.program(DOT, GRAIN + SHADE + MAIN), deep = E.program(DEEP, GRAIN.replace('uniform sampler2D uDeep0,uDeep1;', '') + '#define LAMP\n' + MAIN), soft = E.program(SOFT), found = E.program(ROUND, FOUND), orb = E.program(BALL_INK, GRAIN + SHADE + BALL), core = E.program(CORE_INK, CORE), thread = E.program(THREAD_INK, GRAIN + SHADE + THREAD), calmed = E.program(CALM), print = E.program(PRINT), down = E.program(DOWN), up = E.program(UP), final = E.program(FINAL);
    const LAMP = 256, d0 = E.target(LAMP, LAMP, 2), d1 = E.target(LAMP, LAMP, 2);
    const F = Core.B.found, seat = new Float32Array(F.length * 4); F.forEach(([t, x, r], i) => { const a = i * 2.399963; const lat = Math.sqrt(Math.max(0, r * r - x * x)) || r * .5; seat.set([x - .585, lat * Math.cos(a), lat * Math.sin(a), t], i * 4); });
    const places = E.texture(F.length, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, seat, gl.NEAREST);
    let L = null;
    const fit = (w, h) => { if (L?.w === w && L.h === h) return; L?.all.forEach(x => x.free()); const film = E.target(w, h), calm = E.target(w, h), dev = E.target(w, h), pyr = Array.from({length: 7}, (_, i) => [E.target(w >> i + 1, h >> i + 1), E.target(w >> i + 1, h >> i + 1)]); L = {w, h, film, calm, dev, pyr, all: [film, calm, dev, ...pyr.flat()]}; };
    // `s` is one moment of the direction: which forms, which lens, which lamp, which print.
    return {fit, FORM, draw(s, w, h, count) {
      // Fewer grains on the same picture are each a little larger, so the light covers it as evenly.
      fit(w, h); const fy = 1 / Math.tan(s.fov * Math.PI / 360), fx = fy * h / w, dense = count / (w * h), px = Math.max(1.5, h / 1080 * 1.55) * clamp((.92 / dense) ** .28, 1, 1.5);
      const grains = {uQ: s.q, uForm: s.form, uMix: s.mix, uT: s.t, uShutter: s.shutter, uN: count, uGain: s.gain, uPx: px, uDust: s.dust, uView0: s.view0, uView1: s.view1, uLamp: s.lamp, uLens: [fx, fy, s.focus, s.aperture], uBall0: s.ball0, uBall1: s.ball1, uGlow: s.glow, uWave: s.wave, uKick: s.kick, uLit: s.lit, uCue: s.cue, uIdle: s.idle ?? 0, uKey: s.key, uFaders: s.faders, uHits: s.hits, uStir: s.stir, uThread: [0, 0]};
      // The shadow is soft, so a few grains are enough for it. It used to take a seventh of them, and half of the time.
      if (s.lit[2] > 0) { const n = Math.round(clamp(count / 30, 2e4, 6e4)); E.points(deep, {...grains, uGain: LAMP * LAMP / n / 4 * .02}, d0, n); E.pass(soft, {uA: d0.all[0], uB: d0.all[1], uDir: [1, 0]}, d1); E.pass(soft, {uA: d1.all[0], uB: d1.all[1], uDir: [0, 1]}, d0); }
      // While one form turns into another the grains carry the change, and the lines are drawn as far as their form is there.
      const lines = s.form.map((f, slot) => { const q = s.q.subarray(slot * 32, slot * 32 + 32), there = s.mix > 0 ? clamp(slot ? s.mix * 3 - 2 : 1 - s.mix * 3) : 1 - slot, how = LINES[f]?.(q); return how && there > 0 ? {f, slot, q, there, how} : null; });
      const alone = s.mix > 0 ? 0 : lines[0] ? 1 : 0, dust = {...grains, uThread: [lines[0]?.there ?? 0, lines[1]?.there ?? 0], uDeep0: d0.all[0], uDeep1: d0.all[1]};
      E.points(grain, dust, L.film, alone ? Math.round(count * .45) : count);
      if (!lines[0] && !lines[1]) { const one = s.gain * w * h / count / (px * px * .2487); E.pass(calmed, {uTex: L.film, uNoise: one, uStep: 1}, L.calm); E.pass(calmed, {uTex: L.calm, uNoise: one * .3, uStep: 3}, L.film); }
      lines.forEach(l => { if (!l) return; const [steps, many, parts] = l.how; E.ribbons(thread, {...dust, uSlot: l.slot, uKind: l.f, uGain: s.gain * l.there, uSteps: steps, uLines: many, uCount: parts ?? [0, 0, 0, 0], uSaddle: l.f === FORM.cloud ? saddle(l.q) : [0, 0]}, L.film, steps * 2, many); });
      if (s.ball1[3] > 0) { const v = s.view1, k = s.key; E.ribbons(core, {...grains, uKeyV: [0, 1, 2].map(i => v[i] * k[0] + v[i + 4] * k[1] + v[i + 8] * k[2])}, L.film, 4, 1); E.ribbons(orb, {...grains, uRoll: s.roll, uDeep0: d0.all[0], uDeep1: d0.all[1]}, L.film, (ROUND_ + 1) * 2, TURNS); }
      if (s.found > 0) E.points(found, {uPlaces: places, uT: s.t, uPx: px, uGain: s.found, uKeep: s.keep, uView1: s.view1, uLens: [fx, fy, s.focus, s.aperture]}, L.film, F.length, false);
      E.pass(print, {uFilm: L.film, uInvert: s.invert, uExpose: s.expose, uHeat: s.heat, uInk: s.ink, uDim: s.dim}, L.dev);
      let src = L.dev; L.pyr.forEach(([a], i) => { E.pass(down, {uTex: src, uFirst: i ? 0 : 1 - s.invert}, a); src = a; }); for (let i = L.pyr.length - 2; i >= 0; i--) { E.pass(up, {uTex: src, uAdd: L.pyr[i][0]}, L.pyr[i][1]); src = L.pyr[i][1]; }
      E.pass(final, {uTex: L.dev, uBloom: src, uT: s.t, uBloomK: s.bloom * (1 - s.invert), uGrain: s.grain, uInvert: s.invert}, null);
    }};
  }
  return {FORM, make};
})();
