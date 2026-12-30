/* SPDX-License-Identifier: AGPL-3.0-only */
// The camera, the light and the drawing of the piano. It grew out of ../wall/light.js and keeps its idea: what never moves is lit once, by many small lights
// that make one large soft one, and is kept. New here: a camera that may look from any side, iron, lacquer, spruce and felt, and strings that are drawn as strings.
globalThis.Light = canvas => {
  const gl = canvas.getContext('webgl2', {antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power'});
  if (!gl) throw new Error('This browser has no WebGL2.');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This device can not draw into float textures.');
  const fine = gl.getExtension('EXT_float_blend') && gl.getExtension('OES_texture_float_linear'), {hypot, max, min} = Math;

  // LOW and TALL: the lowest and the highest place of the piano, for the maps that hold a height.
  const HALF = 3.6, MAP = 2048, SKY = 1536, PASSES = 144, LOW = -2, TALL = 3.2;
  const COMMON = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;
const float PI=3.14159265,HALF=${HALF},LOW=${LOW}.,TALL=${TALL};
uniform vec2 uRes;uniform mat4 uCam,uInv;uniform vec3 uEye,uLamp;uniform vec4 uWindow;uniform vec2 uCell;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
vec3 unproject(mat4 inv,vec2 u,float d){vec4 q=inv*vec4(vec3(u,d)*2.-1.,1.);return q.xyz/q.w;}
`;
  const VERTEX = `in vec3 aP,aN;in vec2 aU;in vec2 aK;uniform sampler2D uObjects;centroid out vec3 vP,vN,vL;centroid out vec2 vU;flat out int vM;invariant gl_Position;
void main(){int o=int(aK.y);vec4 a=texelFetch(uObjects,ivec2(0,o),0),b=texelFetch(uObjects,ivec2(1,o),0);
vec3 c=cos(b.xyz),d=sin(b.xyz),p=aP,n=aN;
p=vec3(p.x*c.y+p.z*d.y,p.y,p.z*c.y-p.x*d.y);n=vec3(n.x*c.y+n.z*d.y,n.y,n.z*c.y-n.x*d.y);
p=vec3(p.x*c.z-p.y*d.z,p.x*d.z+p.y*c.z,p.z);n=vec3(n.x*c.z-n.y*d.z,n.x*d.z+n.y*c.z,n.z);
vP=p+a.xyz;vN=normalize(n);vL=aP;vU=aU;vM=int(aK.x);gl_Position=uCam*vec4(vP,1.);}`;

  // ---- What a surface is made of, and how it answers light.
  const SKIN = `centroid in vec3 vP,vN,vL;centroid in vec2 vU;flat in int vM;uniform vec4 uLook[${2 * Look.names.length}];
struct Skin{vec3 colour,n;float rough,metal,coat,wood;};
// Spruce for a soundboard: straight fine years that run along the long bridge, boards of a hand's width, and pale flecks across them.
vec3 spruce(vec3 c,vec2 p,out float rough){vec2 q=vec2(p.x*.766+p.y*.643,p.y*.766-p.x*.643);float board=q.y/1.13,id=floor(board),e=fract(board);q.y+=.16*noise(vec2(q.x*.13,id*7.3))+id*3.1;
float px=length(vec2(length(dFdx(q)),length(dFdy(q))))*.7,years=noise(vec2(q.x*.10,q.y*31.))*smoothstep(.055,.016,px)+.5*(1.-smoothstep(.055,.016,px)),broad=noise(vec2(q.x*.06+id,q.y*6.5)),fleck=noise(vec2(q.x*7.,q.y*1.7+id*5.))*noise(vec2(q.x*19.,q.y*9.));
years=smoothstep(.18,.95,years);c*=mix(vec3(1.10,1.09,1.05),vec3(.76,.65,.52),years*.60);c*=.93+.13*broad;c*=.965+.07*hash(vec2(id,4.));c*=1.+.20*(fleck-.25);c*=1.-.22*smoothstep(.010+px,.0,min(e,1.-e)*1.13);rough=.34+.12*years;return c;}
Skin skin(){vec4 a=uLook[vM*2],b=uLook[vM*2+1];Skin s;s.colour=a.rgb;s.rough=a.a;s.metal=b.x;s.coat=0.;s.wood=0.;s.n=normalize(vN);int kind=int(b.y+.5);vec3 w=abs(s.n);
// Cast iron under bronze powder and varnish: it is never quite flat, and the powder lies in clouds.
if(kind==1){vec2 q=w.z>.6?vP.xy:w.x>w.y?vP.yz:vP.xz;float e=.05,h=noise(q*1.7)+.5*noise(q*4.3);vec2 d=vec2(noise(q*1.7+vec2(e,0.))+.5*noise(q*4.3+vec2(e,0.))-h,noise(q*1.7+vec2(0.,e))+.5*noise(q*4.3+vec2(0.,e))-h);
 float fade=smoothstep(.05,.012,length(fwidth(q)));float g=noise(q*46.)+.6*noise(q*97.);vec2 k=vec2(noise(q*46.+vec2(.4,0.))+.6*noise(q*97.+vec2(.4,0.))-g,noise(q*46.+vec2(0.,.4))+.6*noise(q*97.+vec2(0.,.4))-g);
 vec3 t=vec3(d*.26+k*.026*fade,0.)*b.z;s.n=normalize(s.n+(w.z>.6?t:w.x>w.y?vec3(0.,t.xy):vec3(t.x,0.,t.y)));s.colour*=.93+.09*noise(q*.9)+.05*(g-.8)*fade;s.coat=.30;}
if(kind==3){s.colour=spruce(s.colour,vP.xy,s.rough);s.wood=smoothstep(.8,.99,s.n.z);s.coat=.45;}
if(kind==4){vec2 q=w.z>.6?vL.xy:w.x>w.y?vL.yz:vL.xz;s.colour*=.80+.24*noise(vec2(q.x*2.,q.y*38.))+.16*noise(vec2(q.x*9.,q.y*90.));s.coat=.3;}
if(kind==5){s.colour*=.72+.56*noise(vP.xy*38.)*noise(vP.xy*81.+3.)+.2*noise(vP.xy*9.);}
if(kind==6){if(s.n.z>.5)s.n=normalize(s.n+vec3(0.,vL.y*.35,0.));s.coat=.8;}      // Keys are very slightly round.
vec3 ex=dFdx(s.n),ey=dFdy(s.n);s.rough=sqrt(sqrt(pow(s.rough,4.)+min(.30*(dot(ex,ex)+dot(ey,ey)),.35)));return s;}
`;
  const ANSWER = `
// The studio in a mirror: one very large soft light above the player's left, a long dim strip low on the other side for the edges, and the dark.
vec3 room(vec3 r,float rough){float k=.10+rough*1.0;vec3 c=vec3(.012)+vec3(.022)*smoothstep(-.4,1.,r.z),l=normalize(uLamp);
c+=vec3(.225,.216,.205)*smoothstep(.62,.05,abs(r.z-.10));c+=vec3(1.04,1.,.93)*mix(.55,1.,smoothstep(.1,.4,rough))*smoothstep(1.-k*.98,1.03,dot(r,l));c+=vec3(.92,.96,1.04)*mix(2.2,.35,smoothstep(.05,.35,rough))*smoothstep(.90-k*.6,.99,dot(r,normalize(vec3(-l.xy*1.9,.42))));return c;}
// A second soft light beside the camera. Only metal is polished enough to answer it, and gets its sheen from there.
vec3 dish(vec3 r,float rough){vec2 q=r.xy-normalize(uLamp).xy*.22;return vec3(1.06,1.,.90)*exp(-dot(q,q)/(.024+rough*rough*.16))*smoothstep(0.,.3,r.z);}
// The lamp stands near, so its light thins out towards the tail.
float fallOff(vec3 p){vec3 a=uLamp*.46,d=a-p;return 1.12*dot(a,a)/dot(d,d);}
float ggx(float nh,float a){float d=nh*nh*(a*a-1.)+1.;return a*a/(PI*d*d);}
vec3 edge(vec3 f0,float rough,float x){return f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-x,5.);}
// Light from one place of the lamp. wide: how much of the lamp that place stands for, in the shine.
vec3 keyLight(Skin s,vec3 p,vec3 v,vec3 from,float wide){vec3 to=from-p,l=normalize(to),h=normalize(l+v);float nl=max(dot(s.n,l),0.),nv=max(dot(s.n,v),.05),nh=max(dot(s.n,h),0.),vh=max(dot(v,h),0.),fall=fallOff(p);if(nl<=0.)return vec3(0.);
float a=sqrt(s.rough*s.rough*s.rough*s.rough+wide*wide),k=(s.rough+1.)*(s.rough+1.)*.125,vis=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k));vec3 f0=mix(vec3(.04),s.colour,s.metal);
vec3 c=s.colour*(1.-s.metal)*nl*.86+edge(f0,s.rough,vh)*min(ggx(nh,a)*vis*nl*PI*.86,30.);
if(s.coat>0.){float b=sqrt(.0004+wide*wide);c+=s.coat*(.04+.96*pow(1.-vh,5.))*min(ggx(nh,b)*nl*.25*PI*.86,40.);}return c*fall*vec3(1.03,1.,.95);}
vec3 roomShine(Skin s,vec3 v){float x=max(dot(s.n,v),0.);vec3 r=reflect(-v,s.n);vec3 c=edge(mix(vec3(.04),s.colour,s.metal),s.rough,x)*(room(r,s.rough)+s.metal*(.95*dish(r,s.rough)+vec3(.20,.195,.19)*smoothstep(.8,.1,abs(r.z))));if(s.coat>0.)c+=s.coat*(.04+.96*pow(1.-x,5.))*room(r,.06);return c;}
vec3 skyFrom(vec3 w){return vec3(.98,.99,1.02)*(.05+.26*max(dot(w,normalize(uLamp)),0.)+.06*w.z);}
`;

  // ---- The kept light: one of many passes. Each has one place on the lamp and one direction of the room, and moves the camera by less than a pixel.
  const BAKE = `uniform mat4 uLampCam,uSkyCam;uniform sampler2DShadow uLampMap,uSkyMap;uniform sampler2D uSkyColour;uniform vec3 uFrom,uSky;uniform float uPart;layout(location=0)out vec4 oKey;layout(location=1)out vec4 oRoom;
float seen(sampler2DShadow m,mat4 cam,vec3 p){vec4 q=cam*vec4(p,1.);vec3 u=q.xyz/q.w*.5+.5;return any(greaterThan(abs(u.xy-.5),vec2(.5)))?1.:texture(m,u);}
void main(){Skin s=skin();vec3 v=normalize(uEye-vP),g=normalize(vN);
float a=seen(uLampMap,uLampCam,vP+g*.012+normalize(uFrom-vP)*.010),b=seen(uSkyMap,uSkyCam,vP+g*.02+uSky*.015),c=max(dot(s.n,uSky),0.)*2.;
vec4 q=uSkyCam*vec4(vP,1.);vec3 bounce=texture(uSkyColour,q.xy*.5+.5).rgb*.16;
oKey=vec4(keyLight(s,vP,v,uFrom,.02)*a,s.wood)*uPart;
oRoom=vec4(s.colour*(1.-s.metal*.8)*c*mix(bounce,skyFrom(uSky),b)+roomShine(s,v)*mix(.10,1.,b),1.)*uPart;}`;
  const FLAT = `centroid in vec3 vP,vN,vL;centroid in vec2 vU;flat in int vM;uniform vec4 uLook[${2 * Look.names.length}];out vec4 o;void main(){o=vec4(uLook[vM*2].rgb,1.);}`, NONE = `void main(){}`;

  // ---- Every picture. The cover is what moves as the lamp sees it (x how much of a spot is covered, y how far away the cover is, times x), the relief is what moves as the
  // camera sees it (x height, y how much is covered), the halo is the light of the sounding strings on their surroundings. All have ever smaller copies.
  const LIVE = `uniform mat4 uLampCam;uniform sampler2D uCover,uHalo;uniform vec2 uSpan;uniform vec3 uGlow;uniform vec2 uNear;uniform float uDim,uFade;
vec3 print(vec3 c){c=max(c,0.)*uFade*.74;float l=dot(c,vec3(.3,.5,.2));c*=(l+.004)/(l+.012);float m=max(max(c.r,c.g),max(c.b,1e-5)),k=m<.52?m:.52+.48*(1.-exp((.52-m)/.48));
c*=k/m;c=mix(c,k*vec3(1.,.93,.80),.60*smoothstep(.9,5.,m));return pow(c,vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.;}
float pastMoving(vec3 p,float near){vec4 q=uLampCam*vec4(p,1.);vec2 at=q.xy/q.w*.5+.5,size=vec2(textureSize(uCover,0)),wide=uSpan*1.5/(q.w*q.w),k;float mine=q.w-length(uLamp)-near,a=0.,b=0.,s=0.,g,l=log2(max(wide.x*size.x*.8,1.));
for(int i=0;i<9;i++){k=textureLod(uCover,at+wide*(vec2(i%3,i/3)-1.),l).xy;g=max(mine-k.y/max(k.x,1e-4),0.)*k.x;a+=g*k.x;b+=g*g;}if(a<1e-4)return 1.;
g=max(b/a,.01);wide=max(uSpan*g/(q.w*q.w),.9/size);l=log2(max(wide.x*size.x*.5,1.));for(int i=0;i<16;i++){k=textureLod(uCover,at+wide*(vec2(i%4,i/4)-1.5)*.5,l).xy;s+=k.x*clamp((mine-k.y/max(k.x,1e-4))/g*1.15,0.,1.);}return 1.-s/16.;}
// How much of the room is hidden by what stands around a point, from the mean height of its surroundings at three distances.
float around(sampler2D map,vec2 u,vec2 cell,float z,vec3 n){float px=cell.y*float(textureSize(map,0).y),s=0.;for(int i=0;i<6;i++){float t=float(i)*1.0472+.3,o=0.;vec2 way=vec2(cos(t),sin(t));
for(int j=0;j<3;j++){float far=j==0?.45:j==1?.2:.085;vec2 k=textureLod(map,u+way*far*cell,max(log2(far*px*.9),0.)).xy;if(j==0&&k.y<.002)break;float h=max(k.x*TALL/max(k.y,.004)+LOW-z-.01,0.);o=max(o,k.y*h*h/(h*h+far*far));}s+=o*(1.+dot(way,n.xy));}return s/6.;}
`;
  const COVER = `out vec4 o;void main(){o=vec4(1.,1./gl_FragCoord.w-length(uLamp),0.,1.);}`;
  const RELIEF = `centroid in vec3 vP,vN;out vec4 o;void main(){o=vec4(clamp((vP.z-LOW)/TALL,0.,1.),1.,normalize(vN).xy*.5+.5);}`;
  const HEIGHT = `uniform sampler2D uFront;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes;float d=texture(uFront,u).r;o=vec4(d>=1.?0.:clamp((unproject(uInv,u,d).z-LOW)/TALL,0.,1.),d>=1.?0.:1.,0.,1.);}`;
  const COPY = `uniform sampler2D uKey,uRoom;layout(location=0)out vec4 oKey;layout(location=1)out vec4 oRoom;void main(){ivec2 p=ivec2(gl_FragCoord.xy);oKey=texelFetch(uKey,p,0);oRoom=texelFetch(uRoom,p,0);}`;
  // The light of the strings, blurred over and over: narrow at the string and wide around it.
  const HALO = `uniform sampler2D uShine;uniform float uSoft;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/vec2(textureSize(uShine,0));vec3 s=vec3(0.);for(int i=0;i<6;i++){float l=float(i);vec2 e=exp2(l)*.75/vec2(textureSize(uShine,0));s+=(textureLod(uShine,u+vec2(e.x,e.y*.4),l).rgb+textureLod(uShine,u+vec2(-e.y*.4,e.y),l).rgb+textureLod(uShine,u-vec2(e.x,e.y*.4),l).rgb+textureLod(uShine,u+vec2(e.y*.4,-e.y),l).rgb)*.25*(l<1.?.35:1.);}o=vec4(s/(1.+uSoft*max(s.r,max(s.g,s.b))),1.);}`;
  // What stands still: its kept light, less what the moving parts take from it, and warmed where a string sounds. uBoard: how strongly the soundboard answers, and when.
  const KEPT = LIVE + `uniform sampler2D uKey,uRoom,uFront;uniform sampler2D uRelief;uniform mat4 uInvFull;uniform vec2 uBoard;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes,k=uWindow.xy+u*uWindow.zw;float d=texture(uFront,k).r;vec4 key=texture(uKey,k);vec3 rest=texture(uRoom,k).rgb,near=texture(uHalo,u).rgb;
if(d<1.){vec3 p=unproject(uInvFull,k,d);key.rgb*=pastMoving(p,0.);rest*=1.-.8*around(uRelief,u,uCell/uWindow.zw,p.z,vec3(0.));
if(key.a>.01&&uBoard.x>.001){vec2 q=vec2(p.x*.766+p.y*.643,p.y*.766-p.x*.643);float a=noise(vec2(q.x*1.1,q.y*13.))*6.2832,b=noise(vec2(q.x*.35+9.,q.y*4.))*6.2832;float s=sin(a+uBoard.y)*.6+sin(b-uBoard.y*.61)*.4;key.rgb*=1.+key.a*uBoard.x*s*.085;rest*=1.+key.a*uBoard.x*(s*.12+.10);}}
o=vec4(print((key.rgb+rest)*uDim+rest*near*uNear.x+(d<1.?near*uNear.y:vec3(0.))),1.);}`;
  // The shadows on the moving parts, once for every pixel of theirs: x the lamp, y the room, z the height they are meant for.
  const VEIL = LIVE + `uniform sampler2DShadow uStillMap;uniform sampler2D uStillDepth,uStill,uRelief,uFront;out vec4 o;
float pastStill(vec3 p){vec4 q=uLampCam*vec4(p,1.);vec3 u=q.xyz/q.w*.5+.5;vec2 wide=uSpan*1.6/(q.w*q.w),size=vec2(textureSize(uStillDepth,0));float a=0.,b=0.,s=0.;const float F=80.,N=20.;
for(int i=0;i<16;i++){float d=textureLod(uStillDepth,u.xy+wide*(vec2(i%4,i/4)-1.5)*.66,0.).r,g=max(q.w-2.*F*N/(F+N-(d*2.-1.)*(F-N))-.012,0.);a+=g;b+=g*g;}if(a<1e-4)return 1.;
wide=max(uSpan*b/a/(q.w*q.w),1.6/size);for(int i=0;i<36;i++)s+=textureLod(uStillMap,vec3(u.xy+wide*(vec2(i%6,i/6)-2.5)*.36,u.z-.00012),0.);return s/36.;}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 r=texelFetch(uRelief,c,0);if(r.y<.5)discard;vec2 u=gl_FragCoord.xy/uRes,m=r.zw*2.-1.;vec3 n=vec3(m,sqrt(max(1.-dot(m,m),0.))),p=unproject(uInv,u,texelFetch(uFront,c,0).r)+n*.02;
o=vec4(min(pastMoving(p,.02),pastStill(p)),1.-min(max(around(uRelief,u,uCell/uWindow.zw,p.z,n),around(uStill,uWindow.xy+u*uWindow.zw,uCell,p.z,n)),1.),(p.z-LOW)/TALL,1.);}`;
  const MOVING = LIVE + SKIN + ANSWER + `uniform sampler2D uVeil;out vec4 o;
void main(){Skin s=skin();vec3 v=normalize(uEye-vP);vec2 veil=vec2(0.);float w=1e-5;
// At an edge the pixel may belong to something else, so the neighbour of the same height is believed most.
for(int i=0;i<5;i++){vec4 k=texelFetch(uVeil,ivec2(gl_FragCoord.xy)+ivec2(i==1?1:i==2?-1:0,i==3?1:i==4?-1:0),0);float e=k.a*(i==0?1.:.06)/(.012+abs(k.z*TALL+LOW-vP.z));veil+=k.xy*e;w+=e;}veil=w<1e-3?vec2(1.):veil/w;
vec3 near=texture(uHalo,gl_FragCoord.xy/uRes).rgb;
vec3 rest=s.colour*(1.-s.metal)*skyFrom(s.n)*mix(.12,1.,veil.y)+roomShine(s,v)*mix(.10,1.,veil.y),c=(keyLight(s,vP,v,uLamp,.045)*veil.x+rest)*uDim+rest*near*uNear.x+near*uNear.y;o=vec4(print(c),1.);}`;

  // ---- The strings. A string is a line as wide as it is, and wider while it sounds: what a camera sees of it is the share of time it spends in each place, which is
  // most at the two turning points. uNotes has three texels for a note: [amplitude, energy, flash], [the weight of one, of k bellies, k, 0], [two crests of light, their width, their strength].
  const LINE = `layout(location=0)in vec4 aA;layout(location=1)in vec4 aB;layout(location=2)in vec4 aC;uniform sampler2D uNotes;uniform sampler2DShadow uStillMap;uniform mat4 uLampCam;uniform vec2 uSpan,uLens;
out vec4 vW,vE;out float vC;out vec3 vP,vD;flat out vec2 vK;
void main(){vec3 p=aA.xyz,d=vec3(aB.xy,aB.z);float s=aA.w,side=aB.w;int n=int(aC.x);vec4 a=texelFetch(uNotes,ivec2(0,n),0),m=texelFetch(uNotes,ivec2(1,n),0),c=texelFetch(uNotes,ivec2(2,n),0);
float in_=step(0.,s),x=clamp(s,0.,1.),one=sin(PI*x),more=sin(PI*x*m.z),shape=sqrt(m.x*one*one+m.y*more*more)*in_,amp=a.x*shape;
vec4 q=uCam*vec4(p,1.),r=uCam*vec4(p+d*.05,1.);vec2 way=normalize((r.xy/r.w-q.xy/q.w)*uRes),across=vec2(-way.y,way.x);
vec3 up=normalize(uEye-p),sd=normalize(cross(up,d));vec4 t=uCam*vec4(p+sd*.05,1.);float px=length((t.xy/t.w-q.xy/q.w)*uRes)*.5/.05;     // Pixels for one unit across the string.
float R=aC.y*px,A=amp*px;vC=uLens.x*abs(1./q.w-uLens.y)*uRes.y;float w=max(R,.62)+A+vC+1.;q.xy+=across*side*w/uRes*2.*q.w;q.z-=.00002*q.w;gl_Position=q;
vec2 g=(vec2(x)-c.xy)/max(c.z,1e-3);float crest=(exp(-g.x*g.x)+exp(-g.y*g.y))*c.w;
// Beyond the bridge and in front of the agraffe a string hardly moves, and takes only a little of the light.
vE=vec4(a.y*mix(.10,.42+.58*sqrt(max(shape,0.)),in_),crest*in_,0.,aC.w);
vec4 h=uLampCam*vec4(p+vec3(0.,0.,.03),1.);vec3 u=h.xyz/h.w*.5+.5;vec2 wide=uSpan*.30/(h.w*h.w);float lit=0.;for(int i=0;i<16;i++)lit+=textureLod(uStillMap,vec3(u.xy+wide*(vec2(i%4,i/4)-1.5)*.5,u.z-.0001),0.);vE.z=lit/16.;
vW=vec4(side*w,R,A,px);vP=p;vD=d;vK=vec2(aC.z,aC.x);}`;
  const SHARE = `float I(float x){if(x<=-1.)return 0.;if(x>=1.)return x;return x*.5+(x*asin(x)+sqrt(1.-x*x))/PI;}
float share(float y,float r,float a){a=max(a,.03);return a*(I((y+.5+r)/a)-I((y-.5+r)/a)-I((y+.5-r)/a)+I((y-.5-r)/a));}
`;
  // The wire itself in the light of the studio, as c.
  const WIRE = `bool wound=vK.x>.5;vec3 base=wound?uCopper:uSteel,d=normalize(vD),v=normalize(uEye-vP),to=normalize(uLamp-vP),h=normalize(to+v),up=normalize(v-d*dot(v,d)),sd=cross(up,d);
// Across a wire that is wider than a pixel its roundness shows. A finer or a moving one shows the mean of it.
float whole=smoothstep(.9,2.2,r)*smoothstep(1.2,.2,a)*smoothstep(4.5,.5,vC),k=clamp(y/max(r,.5),-.98,.98);vec3 n=normalize(sd*k+up*sqrt(1.-k*k));float turn=1.;
if(wound){float at=fract(vE.w/.020)-.5,see=smoothstep(2.5,6.,vW.w*.020)*(1.-smoothstep(0.,.5,a))*smoothstep(3.2,.2,vC);n=normalize(n+d*at*.9*see);turn=1.+see*(.12-1.30*at*at);}
float rough=wound?.34:.22,th=dot(d,h),w=rough*rough*.5+.010,glint=exp(-th*th/w)*.30/sqrt(w);
vec3 l2=normalize(h-d*th);float at=dot(n,l2),spot=mix(1.,3.1*exp(-(1.-at*at)*(wound?6.:9.))*step(0.,at),whole);
float nl=max(dot(n,to),0.);vec3 r2=reflect(-v,n),c=base*((room(r2,wound?.5:.35)+dish(r2,.4)*(wound?.5:1.1))*mix(1.,1.25,whole)*mix(.80,1.,whole)+vec3(.05))+base*nl*(wound?.20:.10)*vE.z;c+=base*vec3(1.03,1.,.95)*glint*spot*vE.z*fallOff(vP);c*=turn;c*=mix(1.,.34+.82*sqrt(1.-k*k),whole);
c*=mix(.40,1.,vE.z)*(wound?1.:1.45);
`;
  const STRING = LIVE + ANSWER_STUB() + `in vec4 vW,vE;in vec3 vP,vD;in float vC;flat in vec2 vK;uniform vec3 uSteel,uCopper;uniform float uPlain,uGain;out vec4 o;
` + SHARE + `void main(){float y=vW.x,bright=vE.x+vE.y,r=max(vW.y,.62*smoothstep(.02,.30,bright)),a=vW.z,cover=clamp(.62*share(y,r,a)+.38*share(y,r,a*.60),0.,1.);
// Out of focus: the line spread over the disc of the lens.
if(vC>.6){float R=r+a*.75,c=vC,soft=(clamp(y+R,-c,c)-clamp(y-R,-c,c))/(2.*c);soft*=soft*(1.5-.5*soft)*min(1.,.62+R/c)+(1.-soft)*.62;cover=mix(cover,clamp(soft*r/R,0.,1.),smoothstep(.6,1.6,c));}if(cover<.002)discard;
float warm=vE.x,crest=vE.y;if(uPlain>.5){o=vec4(uGlow*(warm+crest)*cover,cover);return;}
` + WIRE + `vec3 near=texture(uHalo,gl_FragCoord.xy/uRes).rgb;c=c*uDim+base*near*uNear.x*.14;
// The light in a sounding string is the lamp's, seen in polished metal that never holds still: its own colour first, the colour of the light above it.
float power=(warm*1.9+crest*3.0)*uGain;c+=power*mix(uGlow*mix(base*1.3,vec3(1.),wound?.72:.6),vec3(1.1,.83,.48),clamp(power*.42,0.,.75))*1.5;
float open=clamp(cover*(1.+(warm*.7+crest)*smoothstep(.0,1.5,a)),0.,1.);o=vec4(print(c)*open,open);}`;
  function ANSWER_STUB() { return ANSWER.slice(0, ANSWER.indexOf('float ggx')); }

  const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, COMMON + text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const FULL = `void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`;
  const compare = gl.createSampler(); for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(compare, k, v);
  const shared = {uLook: Look.rows, uWindow: [0, 0, 1, 1]};
  function program(fragment, vertex = VERTEX) {
    const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment)); if (vertex === VERTEX) ['aP', 'aN', 'aU', 'aK'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = Array.from({length: gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)}, (_, i) => { const u = gl.getActiveUniform(p, i); return {name: u.name.replace('[0]', ''), type: u.type, where: gl.getUniformLocation(p, u.name)}; });
    const put = {[gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv'};
    return values => { gl.useProgram(p); let unit = 0; for (const u of at) { const v = values[u.name] ?? shared[u.name]; if (v === undefined) throw new Error(`Nothing set for ${u.name}.`);
      if (u.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.where, false, v); else if (put[u.type]) gl[put[u.type]](u.where, typeof v === 'number' ? [v] : v); else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex ?? v); gl.bindSampler(unit, u.type === gl.SAMPLER_2D_SHADOW ? compare : null); gl.uniform1i(u.where, unit++); } } };
  }
  const texture = (w, h, inside, format, type, data = null, {filter = gl.NEAREST} = {}) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
  // A target with any number of colours and a depth that can be read. mips: its first colour has ever smaller copies. smooth: four samples to a pixel, of which `done` makes one.
  function target(w, h, colours = [], {mips = false, smooth = false, linear = false} = {}) {
    const f = gl.createFramebuffer(), all = colours.map(([inside, type, format = gl.RGBA]) => texture(w, h, inside, format, type, null, mips || linear ? {filter: gl.LINEAR} : {})), samples = smooth ? Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, colours[0][0], gl.SAMPLES)?.[0] ?? 0) : 0, buffers = [], check = () => { if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A target is incomplete.'); };
    let depth = null, many = null; const attach = () => { depth = texture(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); };
    if (mips) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, all[0]); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); all.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(all.length ? all.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); if (!samples) attach(); check();
    if (samples) { many = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, many); for (const [inside, at] of [[colours[0][0], gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const b = gl.createRenderbuffer(); buffers.push(b); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, inside, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); } check(); }
    return {f: many ?? f, w, h, all, depth,
      done() { if (many) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); } if (mips) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, all[0]); gl.generateMipmap(gl.TEXTURE_2D); } },
      free() { [...all, depth].forEach(t => t && gl.deleteTexture(t)); buffers.forEach(b => gl.deleteRenderbuffer(b)); [f, many].forEach(x => x && gl.deleteFramebuffer(x)); }};
  }
  const onto = (t, {clear = true, colour = true} = {}) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t?.f ?? null); gl.viewport(0, 0, t?.w ?? canvas.width, t?.h ?? canvas.height); gl.colorMask(colour, colour, colour, colour); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.DEPTH_BUFFER_BIT | (colour ? gl.COLOR_BUFFER_BIT : 0)); } };
  const mesh = (list, parts = [[3, 0], [3, 12], [2, 24], [2, 32]], stride = 40) => { const a = gl.createVertexArray(), B = [gl.createBuffer(), gl.createBuffer()]; gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, B[0]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(list.i), gl.STATIC_DRAW);
    parts.forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at); }); gl.bindVertexArray(null); const n = list.i.length; return Object.assign(() => { gl.bindVertexArray(a); if (n) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0); }, {free() { gl.deleteVertexArray(a); B.forEach(b => gl.deleteBuffer(b)); }}); };
  const bare = gl.createVertexArray(), sheet = () => { gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // ---- Cameras, as matrices in columns.
  const unit = v => { const l = hypot(...v); return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const times = (a, b) => Array.from({length: 16}, (_, i) => { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + i % 4] * b[(i >> 2) * 4 + k]; return s; });
  const inverse = m => { const a = Array.from({length: 4}, (_, r) => [0, 1, 2, 3].map(c => m[c * 4 + r]).concat([0, 1, 2, 3].map(c => +(c === r)))); for (let c = 0; c < 4; c++) { let p = c; for (let r = c; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c]; a[c] = a[c].map(x => x / d); for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; a[r] = a[r].map((x, i) => x - f * a[c][i]); } } return Array.from({length: 16}, (_, i) => a[i % 4][4 + (i >> 2)]); };
  // eye looks at `to`, `up` is up in the picture, half = half the width and height of what is seen at the distance of `to`. move shifts the eye on its lens, dx and dy shift the picture by parts of itself.
  const camera = ({eye, to, up, half}, [mx, my] = [0, 0], dx = 0, dy = 0) => {
    const f = unit(eye.map((v, i) => v - to[i])), r = unit(cross(up, f)), u = cross(f, r), D = hypot(...eye.map((v, i) => v - to[i])), e = eye.map((v, i) => v + r[i] * mx + u[i] * my), N = max(.5, D - 16), F = D + 30, view = [0, 1, 2].flatMap(i => [r[i], u[i], f[i], 0]).concat([-dot(r, e), -dot(u, e), -dot(f, e), 1]);
    const [w, h] = half, proj = [D / w, 0, 0, 0, 0, D / h, 0, 0, -mx / w - dx, -my / h - dy, -(F + N) / (F - N), -1, 0, 0, -2 * F * N / (F - N), 0]; return {matrix: times(proj, view), eye: e};
  };
  // A piece of a picture, [x, y, width, height] in parts of the whole.
  const crop = (m, [x, y, w, h]) => times([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 1, 0, (1 - 2 * x - w) / w, (1 - 2 * y - h) / h, 0, 1], m);
  const frame = d => { const f = unit(d), r = unit(cross([0, 1, 0], f)); return [r, cross(f, r), f]; };                // Right, up and towards the light.
  const lampCamera = (from, reach) => { const [r, u, f] = frame(from), k = hypot(...from) / reach, N = 20, F = 80, a = (F + N) / (F - N), b = 2 * F * N / (F - N), z = dot(f, from); return [0, 1, 2].flatMap(i => [r[i] * k, u[i] * k, -f[i] * a, -f[i]]).concat([-dot(r, from) * k, -dot(u, from) * k, z * a - b, z]); };
  const skyCamera = (d, reach) => { const [r, u, f] = frame(d), k = 1 / reach; return [0, 1, 2].flatMap(i => [r[i] * k, u[i] * k, -f[i] / 40, 0]).concat([0, 0, 0, 1]); };
  // Turns a camera's window so that it holds the box [x0, y0, x1, y1, low, high] and nothing more. Returns the matrix and half the width and height of the window it had before.
  const fit = (m, [x0, y0, x1, y1, low, high]) => {
    let a = [9e9, 9e9], b = [-9e9, -9e9]; for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [low, high]) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; [0, 1].forEach(r => { const v = (m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]) / w; a[r] = min(a[r], v); b[r] = max(b[r], v); }); }
    const c = a.map((v, i) => (v + b[i]) / 2), h = a.map((v, i) => (b[i] - v) / 2); return {matrix: m.map((v, i) => i % 4 < 2 ? (v - c[i % 4] * m[i - i % 4 + 3]) / h[i % 4] : v), half: h};
  };
  const free = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  return {gl, canvas, shared, free, source: {SKIN, ANSWER, STUDIO: ANSWER_STUB(), BAKE, LIVE, SHARE, WIRE, FULL}, program, texture, target, onto, mesh, sheet, camera, crop, inverse, frame, lampCamera, skyCamera, fit, fine, HALF, MAP, SKY, PASSES,
    shaders: {bake: () => program(SKIN + ANSWER + BAKE), flat: () => program(FLAT), none: () => program(NONE), cover: () => program(COVER), relief: () => program(RELIEF), height: () => program(HEIGHT, FULL), copy: () => program(COPY, FULL), halo: () => program(HALO, FULL), kept: () => program(KEPT, FULL), veil: () => program(VEIL, FULL), moving: () => program(MOVING), string: () => program(STRING, LINE)}};
};
