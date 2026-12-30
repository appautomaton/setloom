/* SPDX-License-Identifier: AGPL-3.0-only */
// SPECIMEN, the fine one. Four slides under one microscope, stained in one ink: fibres and a seed head in dark field, dividing cells and a section of
// tissue in bright field. Whatever is thin is a real line in space, and its blur is worked out from its distance to the plane of focus.
Kit.worlds['specimen-fine'] = {title: 'Specimen', make(E, K) {
  const {gl} = E, {BAR, BEAT, clamp, mix, V} = Core, {hash, ease, GLSL} = Kit, TAU = Math.PI * 2;
  const NOISE = GLSL + `
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float pn(vec2 p,float m){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(mod(i,m)),hash(mod(i+vec2(1,0),m)),f.x),mix(hash(mod(i+vec2(0,1),m)),hash(mod(i+vec2(1,1),m)),f.x),f.y);}
float pf(vec2 p,float m){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*pn(p,m);p=p*2.+19.;m*=2.;a*=.5;}return s;}
float line(float d,float w){d/=w;return exp(-d*d);}
// Threads of chromatin in a disc of radius 1, wound up in each other, with a nucleolus and the double skin around it.
vec2 chromatin(vec2 p,float seed){float r=length(p);vec2 q=p*3.1+seed*17.;q+=.55*vec2(fbm(q*1.3),fbm(q*1.3+8.));float a=1.-abs(2.*noise(q*1.9)-1.),b=1.-abs(2.*noise(q*3.7+5.)-1.),lump=smoothstep(.46,.72,fbm(q*1.15+3.));
  float in_=smoothstep(1.,.97,r);vec2 c=vec2(.30,-.18)*turn(seed*9.);float n=length((p-c)*vec2(1.,1.12))-.20-.02*noise(p*9.+seed);float ball=smoothstep(.03,-.03,n);
  float d=.16+.62*pow(a,5.)+.36*pow(b,6.)+.50*lump*(.6+.4*a)+.20*smoothstep(.72,.99,r);d=mix(d,.98-.20*smoothstep(-.05,-.17,n),ball)*(1.-.55*line(n-.035,.022));
  float pores=.90+.10*cos(atan(p.y,p.x)*58.);return vec2(d*in_,line(r-1.,.016)*pores+.75*line(r-.945,.013));}
`;
  // ---- What does not change is drawn once. Cytoplasm, which repeats: grains, and the fine net between them.
  const SOUP = NOISE + `uniform vec2 uRes;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes,w=u+.035*vec2(pf(u*6.,6.),pf(u*6.+3.,6.));
  float net=.45*pow(1.-abs(2.*pn(w*58.,58.)-1.),6.)+.55*pow(1.-abs(2.*pn(w*103.+7.,103.)-1.),5.),rods=0.,bubble=0.;
  for(int k=0;k<3;k++){float G=44.*pow(1.75,float(k));vec2 q=u*floor(G),c=floor(q),f=q-c,h=hash2(c+float(k)*41.);rods=max(rods,step(hash(c*1.3+9.),.42)*smoothstep(.17,.05,length(f-.25-.5*h)*(1.+h.x))*(.45+.55*h.y));}
  o=vec4(pf(w*30.,30.),net,rods,bubble);}`.replaceAll('TAU', '6.28318531');
  const CORE = NOISE + `uniform vec2 uRes;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes*2.,c=floor(u);vec2 d=chromatin((fract(u)*2.-1.)*1.5,.13+c.x*.31+c.y*.17);o=vec4(d.x*.8,d.y,0.,1.);}`;
  // A pavement of cells, seven by seven, which repeats: walls and cytoplasm, nuclei, the way to the wall, and which cell it is.
  const PAVE = NOISE + `uniform vec2 uRes;out vec4 o;const float G=7.;
vec2 site(vec2 c){return .5+.68*(hash2(mod(c,G)+3.)-.5);}
void main(){vec2 u=gl_FragCoord.xy/uRes,p=u*G+.05*vec2(pf(u*14.,14.)-.5,pf(u*14.+5.,14.)-.5),i=floor(p),f=p-i,mg=vec2(0.),mr=vec2(9.);float md=9.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),r=g+site(i+g)-f;if(dot(r,r)<dot(mr,mr)){mr=r;mg=g;}}
  for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 g=mg+vec2(x,y),r=g+site(i+g)-f;if(dot(mr-r,mr-r)>1e-5){float d=dot(.5*(mr+r),normalize(r-mr)),h=max(.16-abs(md-d),0.)/.16;md=min(md,d)-h*h*.04;}}
  vec2 c=mod(i+mg,G),h=hash2(c+13.);float id=(c.x+c.y*G+.5)/(G*G),fine=pf(u*42.,42.),in_=smoothstep(.022,.034,md);
  float wall=line(md-.033,.0075)+.80*line(md-.058,.0065);float net=pow(1.-abs(2.*pn((u+.006*fine)*161.,161.)-1.),4.);
  float cyto=in_*(.13+.16*fine+.13*net+.20*exp(-max(md-.05,0.)/.05)+.10*h.x);
  vec2 q=turn(h.x*6.3)*(-mr-.10*(h-.5));q*=vec2(1.,1.16+.25*h.y)/(.215+.045*h.y);vec2 n=chromatin(q,h.x*3.+h.y);float halo=smoothstep(1.25,1.02,length(q));
  o=vec4((wall*.95+cyto*(1.-.55*halo))*.62,(n.x*.95+n.y*.85)*.62,md,id);}`;

  // ---- Lines in space. A line of light is as bright as before when it is out of focus, only wider, so its blur costs no samples.
  // What is far out of focus goes into a picture of half the size, and in between both take a share.
  const SPACE = GLSL + `
uniform vec2 uRes;uniform vec3 uEye,uRight,uUp,uFwd;uniform float uLens,uOpen,uFocus,uT,uShare;uniform int uSeg;out vec4 vA;out vec3 vB;
`, RIBBON = `
vec3 seen(vec3 p){p-=uEye;return vec3(dot(p,uRight),dot(p,uUp),max(dot(p,uFwd),.02));}
void main(){int j=gl_VertexID/2;float side=float(gl_VertexID&1)*2.-1.,s=float(j)/float(uSeg);begin(gl_InstanceID);vec3 pa=at(s-.006),pb=at(s+.006),pc=at(s),a=seen(pa),b=seen(pb),c=seen(pc);
  vec2 A=a.xy/a.z,B=b.xy/b.z,C=c.xy/c.z*uLens,d=B-A;d=length(d)>1e-7?normalize(d):vec2(1.,0.);float px=uRes.y*.5,w=wide(s)*uLens/c.z*px,away=min(uOpen*abs(c.z-uFocus)/c.z,.12),blur=away*px;
  float core=max(w,.62),r=sqrt(core*core+blur*blur),share=smoothstep(.0055,.0105,away);share=uShare>.5?share:1.-share;float near=clamp(1.-blur/core*1.1,0.,1.);
  vec4 l=light(s,pc,normalize(pb-pa));float show=c.z<.06?0.:share;float step_=l.w*uLens/c.z*px;                       // l: light, stripes, their phase, their length.
  vA=vec4(side*(r+.8)/r,l.x*share*(w/core)*(core/r),l.y*smoothstep(2.2,5.,step_)*clamp(1.-blur/max(step_*.6,.1),0.,1.),l.z);vB=vec3(near*smoothstep(1.3,2.8,core),r,s);
  vec2 P=C+vec2(-d.y,d.x)*side*(show>.002?(r+.8)/px:0.);gl_Position=vec4(P.x*uRes.y/uRes.x,P.y,0.,1.);}`;
  const THREAD = `in vec4 vA;in vec3 vB;uniform float uGlass;out vec4 o;
void main(){float x=min(abs(vA.x),1.),b=sqrt(1.-x*x);b=mix(b,.42*b+1.05*smoothstep(.38,.84,x)*smoothstep(1.,.88,x),vB.x*uGlass);o=vec4(vA.y*b*(1.+vA.z*cos(vA.w)),0.,0.,1.);}`;
  const FIBRES = SPACE + `
uniform sampler2D uPulse;uniform vec4 uBand[7],uShape[7];uniform int uMany;uniform vec3 uSun;uniform float uGleam;
float off,ang,rad,way,sd,push;int bd;vec4 B,S;vec4 pulse;
void begin(int i){bd=i%7;int k=i/7;float n=float(k);B=uBand[bd];S=uShape[bd];sd=hash(vec2(n,float(bd)*7.3));rad=sqrt((n*.61803+sd*.3)-floor(n*.61803+sd*.3));ang=6.2831853*n/float(uMany)*1.;off=hash(vec2(n+3.,float(bd)));pulse=texelFetch(uPulse,ivec2(k,bd),0);}
vec3 heart(float x){return vec3(x,B.x-.40*x+.34*sin(x*.85+B.w+uT*.10)+.13*sin(x*1.9+B.w*2.3-uT*.13),B.y+.30*sin(x*.8+B.w*1.7+uT*.07));}
vec3 around(float x){float a=ang+x*S.x+S.y+uT*.05,w=B.z*(.74+.26*sin(x*1.15+B.w*3.1))*(1.+.10*S.z);float r=w*(rad+.05*sin(x*3.+off*30.));return vec3(.40*cos(a)*r*.93,cos(a)*r*.93,sin(a)*r);}
vec3 at(float s){float x=mix(-3.7,3.5,s);return heart(x)+around(x);}
float wide(float s){return .0036+.0022*off;}
vec4 light(float s,vec3 p,vec3 t){float x=mix(-3.7,3.5,s);vec3 v=normalize(uEye-p),h=normalize(uSun+v),n=normalize(around(x));float th=dot(t,h),tl=dot(t,uSun);
  float silk=pow(max(1.-th*th,0.),70.),dif=sqrt(max(1.-tl*tl,0.)),turn_=.5+.5*dot(n,uSun);turn_*=turn_;float L=(.040+.34*dif*turn_)*(.22+.78*rad*rad)+.52*silk*turn_*rad*uGleam;
  float run=s-pulse.x,go=pulse.y*(exp(-pow(max(run,0.)/.008,2.))*step(0.,run)+exp(run/.085)*step(run,0.));L*=.65+.75*S.w;L+=go*1.25;L*=smoothstep(0.,.10,s)*smoothstep(1.,.86,s);float q=x*(1.-.03*S.z);
  return vec4(L,.44,q*150.+.9*sin(ang*3.+x*2.)+off*.8,6.2831853/150.);}` + RIBBON;
  // The hairs of a closed head bulge and meet again at the tip like those of a wet brush. Straight ones would make a triangle.
  const SEEDS = SPACE + `
uniform sampler2D uSeeds;uniform int uHairs;uniform float uMany;uniform vec3 uSun,uSway;
vec3 n,e1,e2,tip,foot,dir;float el,len,open,flash,sd,hr;int hair;
void begin(int i){int k=i/uHairs;hair=i%uHairs;float f=float(k);vec4 d=texelFetch(uSeeds,ivec2(k,0),0);open=d.x;flash=d.y;sd=hash(vec2(f,3.7));hr=hash(vec2(f*1.7,float(hair)+.5));float y=1.-(f+.5)/uMany*2.,a=f*2.39996323,r=sqrt(1.-y*y);
  n=normalize(vec3(r*cos(a),y,r*sin(a))+.16*(vec3(sd,hash(vec2(f,9.1)),hash(vec2(f,5.3)))-.5));vec3 lean=normalize(n+uSway*(.6+.8*sd)+.030*sin(uT*.7+sd*40.)*vec3(n.z,0.,-n.x)+d.z*vec3(0.,.10,0.));e1=normalize(cross(n,vec3(.31,.17,.93)));e2=cross(n,e1);foot=n*.36;tip=foot+lean*(.60+.09*sd);
  float p=(float(hair)+.55*hr)*6.2831853/float(uHairs-1)+sd*9.;dir=cos(p)*e1+sin(p)*e2;len=.285*(.84+.22*hash(vec2(hr*91.,f)));el=mix(1.44,.30+.20*hr,open);n=lean;}
vec3 at(float s){if(hair==0)return mix(foot,tip,s)+.018*sin(s*3.14)*dir;float shut=1.-min(open,1.),e=el+.42*s*s*open-.10*s+shut*(-.30+.60*s+(.62*fract(hr*7.13)-.31)*s);return tip+len*(1.-.34*shut*fract(hr*3.7))*s*(cos(e)*dir+sin(e)*n);}
float wide(float s){return hair==0?(s<.24?.0035+.0125*sin(min(1.,s/.24)*3.1416):.0030):.00185*(1.-.62*s);}
vec4 light(float s,vec3 p,vec3 t){vec3 v=normalize(uEye-p),h=normalize(uSun+v);float th=dot(t,h),tl=dot(t,uSun),silk=pow(max(1.-th*th,0.),36.),dif=1.-tl*tl,out_=dot(normalize(p),v),front=smoothstep(-.75,.35,out_);
  float L=(.24+.34*dif+.60*silk)*mix(.08,1.,front);if(hair==0)L*=s<.24?.55:.8;else L*=(1.-.30*s)*(.30+.70*smoothstep(0.,.30,s));L*=1.+flash*(2.6+1.5*s);L*=mix(.13,1.,min(open,1.))*mix(.42,1.15,abs(dot(n,v)));return vec4(L,hair==0?(s<.24?.35:0.):.12*step(.02,s),hair==0?s*260.:s*330.+hr*6.,hair==0?.0145:.0055);}` + RIBBON;
  // Chromosomes, the fibres that draw them apart, and the rays around both poles.
  const SPINDLE = SPACE + `
uniform vec4 uCell;uniform vec4 uStage;uniform float uTug[14];float kind,k,way,h1,h2,h3;
void begin(int i){float f=float(i);kind=i<22?0.:i<112?1.:2.;k=kind<.5?floor(f*.5):f;way=mod(f,2.)*2.-1.;h1=hash(vec2(k,1.3));h2=hash(vec2(k,4.9));h3=hash(vec2(k,8.7));}
vec3 body(float s){float gather=uStage.x,apart=uStage.y,pole=.60+.07*apart;
  if(kind<.5){float t=s*2.-1.-.62*(h3-.5)*gather,l=(.100+.085*h1*h1)*(1.+.22*uStage.y*(.4+h2)),m=clamp(apart+uTug[int(k)],0.,1.),b=(h2-.5)*1.5+.5;
    vec3 pro=vec3(.36*(h1-.5),.40*(h2-.5),.2*(h3-.5))+.15*vec3(sin(t*2.3+h1*40.),sin(t*2.7+h2*50.),.7*sin(t*2.3+h3*30.))+way*vec3(.012,.010,0.);
    vec3 kin=vec3(way*(.020+m*(pole-.17+.05*(h3-.5))),(k-5.)/5.*.42*(1.-.42*m)+.055*(h1-.5),.16*(h2-.5));
    vec3 arm=vec3(way*(.55*l*t*t*(1.-m)-1.30*l*m*(sqrt(t*t+.05)-.22))+.5*l*t*sin(b)*(1.-m),t*l*mix(.85*cos(b),(h2>.5?1.:-1.)*(.17+.20*h1),m)+.016*sin(t*3.+h1*9.),.3*t*l);return mix(pro,kin+arm,gather);}
  if(kind<1.5){float a=k*2.39996,b=.42*sqrt(h1)*(1.-.25*apart)*(1.-1.15*uStage.w),v=sin(3.14159*s);return vec3(mix(-pole,pole,s),vec2(cos(a),.8*sin(a))*b*pow(max(v,0.),.85));}
  float a=k*2.39996,z=h1*2.-1.;vec3 d=normalize(vec3(way*(.25+.75*h2),sqrt(1.-z*z)*cos(a),z*.7));return vec3(way*pole,0.,0.)+d*s*(.10+.34*h3*h3);}
vec3 at(float s){vec3 p=body(clamp(s,0.,1.)+(s-clamp(s,0.,1.)));p.xy=mat2(cos(uCell.w),sin(uCell.w),-sin(uCell.w),cos(uCell.w))*p.xy;return vec3(uCell.xy,0.)+p*uCell.z;}
float wide(float s){float t=abs(s*2.-1.);return uCell.z*(kind<.5?.0195*sqrt(max(0.,1.-pow(t,7.)))*(1.-.30*exp(-t*t*160.)*uStage.x):kind<1.5?.0021:.0016);}
vec4 light(float s,vec3 p,vec3 t){float on=uStage.z;return kind<.5?vec4(1.02,.22,s*66.+h1*9.,uCell.z*.022):kind<1.5?vec4(.34*on,0.,0.,1.):vec4(.40*on*(1.-s),0.,0.,1.);}` + RIBBON;

  // ---- One cell, in a square of its own. Ink adds up in depth, so nothing has to be sorted. It returns how much ink the light has to pass.
  const CELLV = `uniform vec4 uAt[9],uForm[9];uniform vec2 uRes,uPan;uniform float uZoom;out vec2 vP;flat out int vI;
void main(){vI=gl_InstanceID;vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec4 c=uAt[vI];vP=q*(c.z*1.42+c.w*1.6+.02);vec2 P=(c.xy+vP-uPan)/uZoom;gl_Position=vec4(P.x*uRes.y/uRes.x,P.y,0.,1.);}`;
  const CELL = GLSL + `uniform vec4 uAt[9],uForm[9],uCore[9];uniform vec2 uRes,uPan;uniform float uZoom,uT;uniform sampler2D uSoup,uNuclei;in vec2 vP;flat in int vI;out vec4 o;
float line(float d,float w){d/=w;return exp(-d*d);}
float rim(float a,float id,vec4 f){return 1.+f.y*cos(a*2.)+f.w*(.6*sin(a*3.+id*2.1+uT*.11)+.32*sin(a*5.+id*3.-uT*.13))-f.z*exp(-pow(cos(a)/.44,2.));}
vec4 soft(sampler2D T,vec2 u,float w,float size){float l=log2(max(w*size,1.));if(l<1.2)return textureLod(T,u,l);vec2 e=vec2(w*.42,w*.17);return .25*(textureLod(T,u+e,l-.6)+textureLod(T,u-e,l-.6)+textureLod(T,u+vec2(-e.y,e.x),l-.6)+textureLod(T,u-vec2(-e.y,e.x),l-.6));}
void main(){vec4 c=uAt[vI],f=uForm[vI],k=uCore[vI];float id=float(vI),blur=c.w,px=2.*uZoom/uRes.y;vec2 d=vP;float ca=cos(f.x),sa=sin(f.x);d=mat2(ca,-sa,sa,ca)*d;float r=length(d)+1e-5,a=atan(d.y,d.x);
  float w1=a*2.,w2=a*3.+id*2.1+uT*.11,w3=a*5.+id*3.-uT*.13,pin=f.z*exp(-pow(cos(a)/.44,2.)),e=1.+f.y*cos(w1)+f.w*(.6*sin(w2)+.32*sin(w3))-pin,de=-2.*f.y*sin(w1)+f.w*(1.8*cos(w2)+1.6*cos(w3))-pin*2.*cos(a)*sin(a)/.1936;
  float edge=c.z*e,s=(r-edge)/sqrt(1.+pow(c.z*de/r,2.)*step(.2,r/c.z));
  if(f.z>.01){float m=9.;vec2 A=vec2(0.);for(int i=0;i<21;i++){float g=a+(float(i)-10.)*.06;vec2 B=c.z*rim(g,id,f)*vec2(cos(g),sin(g));if(i>0){vec2 e_=B-A,h=d-A;m=min(m,length(h-e_*clamp(dot(h,e_)/dot(e_,e_),0.,1.)));}A=B;}s=r<edge?-m:m;}   // In the furrow only the true distance will do.
  float b=sqrt(blur*blur*.30+px*px*.35),t1=sqrt(.0024*.0024+b*b),t2=sqrt(.0085*.0085+b*b);
  float in_=smoothstep(b*1.7+px*.5,-b*1.7-px*.5,s);if(in_<.001&&s>.03+blur*2.){o=vec4(0.);return;}
  float D=.0026*(line(s,t1)*1.25+line(s+.0125,t1)*.95)/t1;                         // The skin is two lines with light between them.
  float lit=dot(d/r*mat2(ca,sa,-sa,ca),vec2(-.62,.78));D-=.0062/t2*lit*(line(s+.022,t2)*.52-line(s-.012,t2)*.40);D-=.0042/t2*line(s-.014-.6*blur,t2)*.55;   // Light bends at the edge.
  float fat=sqrt(clamp(1.-r*r/(edge*edge),0.,1.));D+=in_*(.050+.16*fat);
  float deep=smoothstep(-.020-b,-.075-b*2.,s),swirl=.22*sin(uT*.17+id*2.)*(1.-r/c.z);vec2 q=mat2(cos(swirl),-sin(swirl),sin(swirl),cos(swirl))*d;vec4 m=soft(uSoup,q*.56+id*.37+vec2(uT*.0016,0.),max(px,blur*1.1)*.56,2048.);
  vec2 n=(d-k.xy)/max(k.z,1e-3);float nr=length(n),room=smoothstep(.98,1.12+b/k.z,nr),clear=mix(1.,room,k.w);
  D+=in_*deep*clear*(.62*(m.x-.34)+.19*m.y+.30*m.z);
  if(k.w>.01&&nr<1.5){vec2 u=n/1.5*.5+.5;u=(clamp(u,.004,.996)+vec2(vI&1,(vI>>1)&1))*.5;vec4 z=soft(uNuclei,u,max(px,blur*1.1)/k.z*.167,2048.);D+=k.w*(z.r*1.25+z.g*.85);}
  o=vec4(D,0.,0.,1.);}`;
  const TISSUE = GLSL + `uniform sampler2D uPave;uniform vec2 uRes,uPan,uFire[64];uniform float uZoom,uFocus,uOpen,uRoll,uTip,uT;out vec4 o;const int N=20;
vec2 hitp(vec2 s,float h){vec3 d=vec3(s.x,s.y*cos(uTip)-1.75*sin(uTip),s.y*sin(uTip)+1.75*cos(uTip));float t=h/max(-d.y,.045);return vec2(d.x,d.z)*t;}
void main(){vec2 s=(gl_FragCoord.xy*2.-uRes)/uRes.y;float c=cos(uRoll),z=sin(uRoll);s=mat2(c,-z,z,c)*s;vec2 g=hitp(s,1.),dx=dFdx(g),dy=dFdy(g);float far=length(g),coc=min(uOpen*abs(far-uFocus)/far,.16),R=coc*uRes.y*.5,k=max(1.,R*1.15/sqrt(float(N)))*uZoom;
  float T=0.,spin=6.2831853*hash(gl_FragCoord.xy)*smoothstep(3.,14.,R)*.14;
  for(int i=0;i<N;i++){float r=sqrt((float(i)+.5)/float(N))*coc,a=float(i)*2.39996+spin;vec2 q=s+r*vec2(cos(a),sin(a)),u=hitp(q,1.)*uZoom+uPan,v=hitp(q,1.016)*uZoom+uPan;
    vec4 A=textureGrad(uPave,u,dx*k,dy*k);float n=textureGrad(uPave,v,dx*k,dy*k).g;vec4 I=texelFetch(uPave,ivec2(fract(u)*2048.),0);
    int id=int(I.a*49.);vec2 at=vec2(id%7,id/7),part=fract(u),cell=floor(u)-step(5.5,at)*step(part,vec2(.4))+step(at,vec2(.5))*step(.6,part);int slot=(id*5+int(cell.x)*11+int(cell.y)*23+1600)&63;vec2 fire=uFire[slot];float flood=fire.y*smoothstep(-.02,.10,fire.x-I.b)*smoothstep(.020,.036,A.b);
    float D=A.r*1.62*.88+n*1.62*1.22+flood*(.85+1.5*A.r);T+=exp(-D);}
  T/=float(N);float mist=smoothstep(3.2,11.,far);o=vec4(-log(max(T,1e-3))*(1.-.55*mist)+.10*mist,mist,0.,1.);}`;
  // ---- From light or from ink to the colour of the ink.
  const DEVELOP = GLSL + `uniform sampler2D uSharp,uSoft,uInk;uniform vec2 uRes,uLamp;uniform float uBright,uHaze,uT;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes,q=(gl_FragCoord.xy*2.-uRes)/uRes.y,e=.75/vec2(textureSize(uSoft,0));float D=texture(uSharp,u).r+.25*(texture(uSoft,u+e).r+texture(uSoft,u-e).r+texture(uSoft,u+vec2(e.x,-e.y)).r+texture(uSoft,u+vec2(-e.x,e.y)).r);float d=length((q-uLamp)*vec2(.80,1.));
  float L=uBright>.5?(1.-.30*smoothstep(.35,2.3,d))*exp(-max(D,-.09)):1.-exp(-(D*1.15+uHaze*exp(-d*d*1.1)));o=vec4(texture(uInk,vec2(clamp(L,.002,.998),.5)).rgb,1.);}`;

  // The four tones of the ink, from the dark ground to the light, joined without a corner in a space where equal steps look equal. `ink` of this world
  // may be one of these stains or four colours of its own. Without it the ink comes from the colours of the song.
  const STAINS = {rose: '14060c 7d1c46 e39ab2 fbeef0', blue: '050b18 14417f 86b4dc edf4f8', green: '04110e 125548 7fc4ae ebf6f0', amber: '120904 6b3410 dba65a faf0dc', silver: '07090c 2a333b 9aa3a6 eeeae0'};
  const LMS = [[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]], LAB = [[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660]], times = (m, v) => m.map(r => V.dot(r, v));
  const toLab = c => times(LAB, times(LMS, c).map(Math.cbrt)), fromLab = ([l, a, b]) => { const [x, y, z] = [l + .3963377774 * a + .2158037573 * b, l - .1055613458 * a - .0638541728 * b, l - .0894841775 * a - 1.2914855480 * b].map(v => v ** 3); return [4.0767416621 * x - 3.3077115913 * y + .2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z, -.0041960863 * x - .7034186147 * y + 1.7076147010 * z].map(v => Math.max(0, v)); };
  const inks = new Map(), stain = name => { if (inks.has(name)) return inks.get(name);
    const stops = [0, .34, .74, 1], tones = (name ? Kit.hex(STAINS[name] ?? name) : K.song.look.ink).map(toLab), slope = tones.map((c, i) => c.map((v, k) => { const a = Math.max(0, i - 1), b = Math.min(3, i + 1); return (tones[b][k] - tones[a][k]) / (stops[b] - stops[a]); })), ramp = new Float32Array(1024 * 4);
    for (let n = 0; n < 1024; n++) { const x = n / 1023, i = x < stops[1] ? 0 : x < stops[2] ? 1 : 2, w = stops[i + 1] - stops[i], u = (x - stops[i]) / w, u2 = u * u, u3 = u2 * u; ramp.set([...fromLab(tones[i].map((v, k) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * w * slope[i][k] + (3 * u2 - 2 * u3) * tones[i + 1][k] + (u3 - u2) * w * slope[i + 1][k])), 1], n * 4); }
    inks.set(name, E.texture(1024, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, ramp)); return inks.get(name); };

  const P = {fibres: E.program(THREAD, FIBRES), seeds: E.program(THREAD, SEEDS), spindle: E.program(THREAD, SPINDLE), cell: E.program(CELL, CELLV), tissue: E.program(TISSUE), develop: E.program(DEVELOP)};
  const baked = (fs, size, wrap) => { const tex = gl.createTexture(), fbo = gl.createFramebuffer(), wide = gl.getExtension('EXT_texture_filter_anisotropic'), p = E.program(fs); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(size) + 1, gl.RGBA8, size, size); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (wide) gl.texParameterf(gl.TEXTURE_2D, wide.TEXTURE_MAX_ANISOTROPY_EXT, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); E.pass(p, {}, {w: size, h: size, fbo}); gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); gl.deleteFramebuffer(fbo); return tex; };
  const soup = baked(SOUP, 2048, gl.REPEAT), nuclei = baked(CORE, 2048, gl.CLAMP_TO_EDGE), pave = baked(PAVE, 2048, gl.REPEAT);
  const T = Kit.sized((w, h) => ({sharp: E.target(w, h), soft: E.target(w / 2, h / 2), out: E.target(w, h)}));

  // ---- The notes. `recent` takes the last few of every part, newest first, as [age, seconds since it ended, pitch, strength, when, role].
  const ROLES = Object.keys(K.by), recent = (t, n, long) => ROLES.flatMap(role => K.last(role, t, n).map(x => [t - x[0], Math.max(0, t - x[0] - Math.min(x[1], 3)), x[2], .5 + .5 * x[3] / 127, x[0], role])).filter(x => x[0] < long);
  const WEIGHT = {beat: .55, snap: .8, tick: .35, low: .7, line: 1.15, hold: .9, answer: 1, run: .62, chord: 1.1}, CARRY = {low: 0, hold: 1, line: 2, run: 3, answer: 4, chord: 5, beat: 1, snap: 6, tick: 6};
  const STRANDS = 150, pulse = new Float32Array(STRANDS * 7 * 4), pulseTex = E.texture(STRANDS, 7, gl.RGBA32F, gl.RGBA, gl.FLOAT, pulse, gl.NEAREST);
  const HEADS = 170, HAIRS = 92, heads = new Float32Array(HEADS * 4), headTex = E.texture(HEADS, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, heads, gl.NEAREST);
  const send = (tex, w, h, data) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data); };
  const camera = (eye, to, lens, open, focus, roll = 0) => { const f = V.norm(V.sub(to, eye)); let r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f); const c = Math.cos(roll), s = Math.sin(roll); return {uEye: eye, uFwd: f, uRight: V.add(V.mul(r, c), V.mul(u, s)), uUp: V.sub(V.mul(u, c), V.mul(r, s)), uLens: lens, uOpen: open, uFocus: focus}; };
  const lines = (prog, values, B, seg, many, clear) => { for (const [share, out] of [[0, B.sharp], [1, B.soft]]) Kit.draw(E, prog, {...values, uShare: share, uSeg: seg}, out, gl.TRIANGLE_STRIP, seg * 2 + 2, {many, blend: 1, clear: clear || share === 1}); };
  // The lens finds its focus in the first third of a second of a slide.
  const settle = age => Math.exp(-age * 7) * Math.cos(age * 9);

  const SLIDES = {
    fibres(t, s, v, B, asp) {
      pulse.fill(0); for (const [age, , pitch, force, at, role] of recent(t, 14, 2.6).reverse()) { const band = (CARRY[role] ?? 3) % 7, mid = Math.floor(hash(at * 3.7 + pitch) * STRANDS), wide = role === 'run' || role === 'tick' ? 1 : 3; for (let i = -wide; i <= wide; i++) { const k = ((mid + i + STRANDS) % STRANDS + band * STRANDS) * 4; pulse[k] = age * .52 - .02; pulse[k + 1] = force * (WEIGHT[role] ?? .6) * (1 - Math.abs(i) / (wide + 1)) * Math.exp(-age * .55); } }
      send(pulseTex, STRANDS, 7, pulse);
      const kick = K.hit('beat', t, 5), low = K.slow('low', t, .5), role = ['low', 'hold', 'line', 'run', 'answer', 'chord', 'snap'], y = [-.62, -.16, .20, .52, -1.02, .86, 1.22], z = [.10, -.32, .26, -.75, .30, -.15, -1.3], w = [.25, .20, .115, .17, .22, .12, .16];
      const cam = [camera([-.55 + .22 * s.u, .10, 2.55], [.02 + .12 * s.u, .02, 0], 1.95, .036, 2.42), camera([-1.05 + .25 * s.u, .28, 1.75], [-.10 + .1 * s.u, .06, .1], 1.95, .040, 1.86), camera([.75 - .2 * s.u, -.35, 1.95], [.10, .05, .1], 1.9, .038, 1.95)][v]; cam.uFocus += .5 * settle(s.age) + .10 * Math.sin(s.u * 3.1);
      lines(P.fibres, {...cam, uT: t, uPulse: pulseTex, uMany: STRANDS, uGlass: .55, uGleam: .75 + .5 * kick, uSun: V.norm([-.30 + .3 * Math.sin(t * .09), .80, .52]), uBand: new Float32Array(y.flatMap((b, i) => [b, z[i], w[i], i * 1.9 + v * 2.3])), uShape: new Float32Array(y.flatMap((_, i) => [(i % 2 ? -1 : 1) * (1.1 + .25 * i), i * 1.3, kick * .6 + low * .8, .25 + 1.1 * K.slow(role[i], t, .7)]))}, B, 92, STRANDS * 7, true);
      return {bright: 0, haze: .055, lamp: [.3, .1], bloom: .12};
    },
    seeds(t, s, v, B, asp) {
      // Every note of the phrase opens one of the closed heads, those in front first. The others opened before.
      const cam0 = [[[.34, .92, 1.95], [.10, .50, .10]], [[-.62, 1.22, 1.32], [-.12, .66, .10]], [[.95, .78, 1.38], [.20, .56, .06]]][v], eye = V.add(cam0[0], [.10 * Math.sin(s.u * 2), -.05 * s.u, -.10 * s.u]), look = V.norm(cam0[0]);
      const place = Array.from({length: HEADS}, (_, k) => { const y = 1 - (k + .5) / HEADS * 2, a = k * 2.39996323, r = Math.sqrt(1 - y * y); return [k, V.dot([r * Math.cos(a), y, r * Math.sin(a)], look) + .22 * hash(k * 7.7 + v)]; }).sort((a, b) => b[1] - a[1]), closed = place.slice(0, 96).filter((_, i) => hash(i * 3.3 + v * 7) < .40).map(x => x[0]);
      for (let k = 0; k < HEADS; k++) heads.set([1, 0, 0, 0], k * 4);
      const mine = phrase(s.t0), list = mine.length > closed.length ? mine.filter((_, i) => Math.floor(i * closed.length / mine.length) !== Math.floor((i - 1) * closed.length / mine.length)) : mine;
      closed.forEach((k, i) => { const n = list[i], age = n ? t - n[0] : -1; heads.set(age < 0 ? [.06 + .05 * hash(k), 0, 0, 0] : [Math.min(1.12, 1 - Math.exp(-age * 5.5) * Math.cos(age * 9) * .94), Math.min(1, age * 16) * Math.exp(-age * 2.6) * (.5 + .5 * n[3] / 127), Math.exp(-age * 5) * Math.sin(age * 14), 0], k * 4); });
      // Those that are open already answer the notes as well, so that a full head goes on playing.
      for (const [age, , pitch, force, at, role] of recent(t, 8, 2)) { const k = place[Math.floor(hash(at * 5.1 + pitch) * 60)][0] * 4; if (heads[k] > .8) heads[k + 1] = Math.max(heads[k + 1], .55 * force * (WEIGHT[role] ?? .6) * Math.min(1, age * 16) * Math.exp(-age * 3.5)); }
      send(headTex, HEADS, 1, heads); const kick = K.hit('beat', t, 4), cam = camera(eye, cam0[1], [2.15, 2.05, 2.0][v], [.050, .058, .058][v], V.len(eye) - [1.02, .96, 1.0][v] + .55 * settle(s.age), [.06, -.10, .12][v]);
      lines(P.seeds, {...cam, uT: t, uSeeds: headTex, uHairs: HAIRS, uMany: HEADS, uGlass: .6, uSun: V.norm([-.62, .56, .34 + .15 * Math.sin(t * .11)]), uSway: [.030 * Math.sin(t * .43) + .012 * kick, 0, .025 * Math.cos(t * .37)]}, B, 9, HEADS * HAIRS, true);
      return {bright: 0, haze: .085, lamp: [.05, -.35], bloom: .14};
    },
    cells(t, s, v, B, asp) {
      const act = (v + 2) % 3, mine = K.by.line ? phrase(s.t0, ['line', 'answer', 'chord', 'low']) : phrase(s.t0), gone = mine.filter(n => n[0] <= t), step = mine.length ? (gone.length - 1 + (gone.length ? ease((t - gone.at(-1)[0]) / .35) : 1)) / mine.length : s.u, p = [[0, .46], [.40, .92], [.80, 1.12]][act], q = mix(p[0], p[1], mix(clamp(step), s.u, .4));
      const gather = ease(q / .36), apart = ease((q - .44) / .50), pinch = .50 * ease((q - .84) / .30), hits = Array(14).fill(0); for (const [age, , pitch, force, at] of recent(t, 3, 1.2)) hits[Math.floor(hash(at * 2.3 + pitch) * 14)] += .055 * force * Math.exp(-age * 5) * Math.sin(Math.min(age * 22, 3.1)) * (apart > .02 ? 1 : .4);
      const zoom = Math.max([.98, .80, .92][act], .80 / asp) * (1 - .05 * s.u), pan = [[.10, .02], [.06, -.02], [.0, .0]][act], swell = (r, k = 1) => 1 + k * (.05 * K.slow(r, t, .6) + .05 * K.lv(r, t));
      // [x, y, size, depth, longer than wide, its turn, unevenness, nucleus x, y, size, part]. The first one divides.
      const cast = [[.12, .02, .66, 0, .10, [.35, -.22, .12][act], .012, 0, 0, .3, 'line'], [-1.02, .52, .50, .20, .16, .9, .05, .06, -.05, .19, 'low'], [-1.16, -.52, .43, -.05, .13, 2.2, .05, -.05, .04, .175, 'answer'], [1.30, .62, .46, .10, .18, 2.7, .055, .03, .06, .18, 'chord'], [1.36, -.50, .54, .44, .12, .4, .05, .08, .02, .20, 'hold'], [.42, 1.12, .40, .62, .15, .2, .05, 0, .05, .16, 'run'], [-.38, -1.10, .44, .34, .17, .15, .05, .05, .03, .17, 'run'], [2.2, .12, .5, -.3, .1, 1.2, .05, 0, 0, .2, 'hold'], [-2.1, .05, .52, .5, .1, 1.7, .05, 0, 0, .2, 'low']];
      const flip = [1, -1, 1][act], focus = .22 * settle(s.age) + .012 * Math.sin(t * .5), at = [], form = [], core = []; cast.forEach(([x, y, r, z, long, turn, rough, nx, ny, nr, role], i) => { at.push(x * flip + .02 * Math.sin(t * .23 + i * 2), y + .02 * Math.cos(t * .19 + i), r * swell(role), .105 * Math.abs(z - focus)); form.push(turn * flip, i ? long : long + .13 * apart, i ? 0 : pinch, rough); core.push(nx, ny, nr * swell(role, .6), i ? 1 : 0); });
      const values = {uAt: new Float32Array(at), uForm: new Float32Array(form), uCore: new Float32Array(core), uPan: pan, uZoom: zoom, uT: t, uSoup: soup, uNuclei: nuclei};
      Kit.draw(E, P.cell, values, B.sharp, gl.TRIANGLE_STRIP, 4, {many: 9, blend: 1});
      lines(P.spindle, {...camera([...pan, 3], [...pan, 0], 3 / zoom, .105 * 3, 3 - focus), uT: t, uCell: [at[0], at[1], at[2], -form[0]], uStage: [gather, apart, ease((q - .10) / .2) * (1 - .6 * ease((q - .92) / .16)), pinch], uTug: hits, uGlass: 0}, B, 26, 292, false);
      return {bright: 1, haze: 0, lamp: [.15, .1], bloom: .03};
    },
    tissue(t, s, v, B, asp) {
      const fire = new Float32Array(128); for (const [age, after, pitch, force, at, role] of recent(t, 7, 4).reverse()) { const k = Math.floor(hash(at * 4.3 + pitch * 1.7) * 64) * 2; fire[k] = .62 * (1 - Math.exp(-age * 9)); fire[k + 1] = Math.max(fire[k + 1] * .5, force * (WEIGHT[role] ?? .6) * Math.min(1, age * 14) * Math.exp(-after * 1.5)); }
      const [zoom, tip, roll, near] = [[.275, .64, .20, 1.40], [.21, .56, -.16, 1.52], [.24, .80, .12, 1.24]][v];
      E.pass(P.tissue, {uPave: pave, uFire: fire, uPan: [v * .37 + t * .006, v * .21 + t * .008], uZoom: zoom, uFocus: near + .24 * s.u + .5 * settle(s.age), uOpen: .075, uRoll: roll, uTip: tip, uT: t}, B.sharp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, B.soft.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return {bright: 1, haze: 0, lamp: [.1, .55], bloom: .05};
    },
  };
  // All notes of a phrase in the order they are played.
  const phrases = new Map(), phrase = (t0, roles = ROLES) => { const key = t0.toFixed(2) + roles; if (!phrases.has(key)) phrases.set(key, roles.flatMap(r => K.by[r]?.notes.filter(n => n[0] >= t0 - .02 && n[0] < t0 + BAR * 4 - .02) ?? []).sort((a, b) => a[0] - b[0])); return phrases.get(key); };
  const ORDER = ['seeds', 'tissue', 'fibres', 'cells'];
  return {fps: 60, draw(t, w, h) {
    const B = T(w, h), s = K.shot(t), n = Math.round(s.t0 / (BAR * 4)), r = SLIDES[ORDER[n % 4]](t, {...s, age: t - s.t0}, Math.floor(n / 4) % 3, B, w / h);
    E.pass(P.develop, {uSharp: B.sharp, uSoft: B.soft, uInk: stain(Kit.worlds['specimen-fine'].ink), uBright: r.bright, uHaze: r.haze, uLamp: r.lamp, uT: t}, B.out);
    return {tex: B.out, bloom: r.bloom, gain: 1.05, vig: 0, pale: 1, grain: .010};
  }};
}};
