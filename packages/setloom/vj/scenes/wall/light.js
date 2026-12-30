/* SPDX-License-Identifier: AGPL-3.0-only */
// The camera, the light and the drawing. Whatever never moves is lit once, by many small lights that together make one large soft one, and kept.
// A picture then costs three things: the shadows of the moving parts on the kept wall, the moving parts themselves, and what shines.
globalThis.Light = canvas => {
  const gl = canvas.getContext('webgl2', {antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power'});
  if (!gl) throw new Error('This browser has no WebGL2.');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This device can not draw into float textures.');
  const fine = gl.getExtension('EXT_float_blend') && gl.getExtension('OES_texture_float_linear'), sharp = gl.getExtension('EXT_texture_filter_anisotropic'), {hypot, max, min, tan, PI} = Math;

  // ---- What every shader knows.
  const DISTANCE = 46, FRONT = 1, NEAR = DISTANCE - 5, FAR = DISTANCE + FRONT + 1, LAMP = [-20, 23, 32], HALF = 7, MAP = 2048, SKY = 1536, PASSES = 144, TALL = 3;
  const COMMON = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;
const float PI=3.14159265;const vec3 LAMP=vec3(${LAMP});const float HALF=${HALF}.,NEAR=${NEAR}.,FAR=${FAR}.,EYE=${DISTANCE + FRONT}.,DIST=${DISTANCE}.,FROM=${hypot(...LAMP).toFixed(5)},TALL=${TALL}.;
uniform vec4 uView;uniform vec2 uRes;uniform mat4 uCam;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float heightOf(float d){return EYE-2.*FAR*NEAR/(FAR+NEAR-(d*2.-1.)*(FAR-NEAR));}                 // From the depth of a pixel to how far it stands out of the wall.
vec3 inSpace(vec2 u,float z){return vec3(((u*2.-1.)*uView.zw+uView.xy)*(EYE-z)/DIST,z);}                       // Where on the wall a place of the picture lies.
`;
  const VERTEX = `in vec3 aP,aN;in vec2 aU;in vec2 aK;uniform sampler2D uObjects;centroid out vec3 vP,vN,vL;centroid out vec2 vU;flat out int vM;flat out vec4 vG,vD;invariant gl_Position;
void main(){int o=int(aK.y);vec4 a=texelFetch(uObjects,ivec2(0,o),0),b=texelFetch(uObjects,ivec2(1,o),0),s=texelFetch(uObjects,ivec2(2,o),0);
vec3 c=cos(b.xyz),d=sin(b.xyz),p=aP,n=aN;p.xy*=s.xy;n.xy/=s.xy;
p=vec3(p.x,p.y*c.x-p.z*d.x,p.y*d.x+p.z*c.x);n=vec3(n.x,n.y*c.x-n.z*d.x,n.y*d.x+n.z*c.x);p=vec3(p.x*c.y+p.z*d.y,p.y,p.z*c.y-p.x*d.y);n=vec3(n.x*c.y+n.z*d.y,n.y,n.z*c.y-n.x*d.y);
p=vec3(p.x*c.z-p.y*d.z,p.x*d.z+p.y*c.z,p.z);n=vec3(n.x*c.z-n.y*d.z,n.x*d.z+n.y*c.z,n.z);
vP=p+a.xyz;vN=normalize(n);vL=aP;vU=aU;vM=int(aK.x);vG=vec4(a.w);vD=texelFetch(uObjects,ivec2(3,o),0);gl_Position=uCam*vec4(vP,1.);}`;

  // ---- What a surface is made of, and how it answers light.
  const SURFACE = `centroid in vec3 vP,vN,vL;centroid in vec2 vU;flat in int vM;flat in vec4 vG,vD;
uniform vec4 uLook[${2 * Look.names.length}];uniform sampler2D uInk,uGroove;uniform vec3 uAxisA,uAxisB;
struct Skin{vec3 colour,n;float rough,metal,glow,shine,curved;vec3 along;};
Skin skin(){vec4 a=uLook[vM*2],b=uLook[vM*2+1];Skin s;s.colour=a.rgb;s.rough=a.a;s.metal=b.x;s.shine=b.w;s.glow=0.;s.along=vec3(0.);s.n=normalize(vN);s.curved=max(smoothstep(.02,.10,length(fwidth(s.n))/max(length(fwidth(vP)),1e-6)),smoothstep(.99,.97,s.n.z));int kind=int(b.y+.5);
vec3 w=abs(s.n);vec2 g=w.z>.7?vL.xy:w.x>w.y?vL.yz:vL.xz;
if(kind==1||kind==8){vec4 ink=texture(uInk,vU);if(s.n.z>.6)s.colour=s.colour*(1.-ink.a)+pow(ink.rgb/max(ink.a,.004),vec3(2.2))*ink.a;s.glow=kind==8?1.:0.;s.rough=mix(s.rough,s.rough*.8,ink.a);}
if(kind==2||kind==3){vec2 q=normalize(vU+1e-5);s.along=vec3(-q.y,q.x,0.);float r=length(vU);
 float px=length(vec2(dFdx(r),dFdy(r)));
 if(kind==2){float f=(noise(vec2(r*110.,1.))-.5)*smoothstep(1.1,.3,px*110.);s.colour*=1.+.12*f;s.rough*=1.+.4*f;}
 else{float at=(2.02-r)/1.16,loud=texture(uGroove,vec2(clamp(at,0.,1.),.5)).r,cut=smoothstep(-.02,0.,at)*smoothstep(1.02,1.,at);float line=mix(.5,noise(vec2(r*150.,3.)),smoothstep(1.1,.3,px*150.));s.colour=mix(s.colour,mix(vec3(.007),vec3(.03),loud*loud),cut)*(1.-.35*cut*line);s.rough=mix(.12,mix(.17,.36,loud),cut);s.along*=cut;}}
if(kind==4){float r=length(vU);s.colour*=.7+.6*noise(vU*34.)*noise(vU*71.+5.)+.3*noise(vec2(atan(vU.y,vU.x)*40.,r*7.));s.n=normalize(s.n+vec3(normalize(vU),0.)*sin(r*46.)*.09);}
if(kind==5){s.colour*=.985+.03*noise(vP.xy*2.3);float e=.06;vec2 q=vP.xy*9.;float h=noise(q)+.5*noise(q*2.7);s.n=normalize(s.n+vec3(h-noise(q+vec2(e,0.))-.5*noise(q*2.7+vec2(e*2.7,0.)),h-noise(q+vec2(0.,e))-.5*noise(q*2.7+vec2(0.,e*2.7)),0.)*.12);}
if(kind==11)s.colour=mix(s.colour,dot(s.colour,vec3(.33))>.6?vec3(.80,.07,.015):vec3(.86,.85,.82),smoothstep(.006,-.006,abs(vL.y)-.105));
if(kind==12){vec2 q=vP.xy;float g=noise(vec2(q.x*.55+3.*noise(q*.12),q.y*9.))*.6+noise(vec2(q.x*2.1,q.y*46.))*.4,ring=.5+.5*sin((q.y+1.4*noise(q*vec2(.10,.42)))*5.2);s.colour*=.74+.34*g+.16*ring;s.rough=clamp(s.rough+.16*(g-.5),.2,1.);float plank=abs(fract(q.y/6.4+.18)-.5)*6.4;s.colour*=1.-.75*smoothstep(.035,.012,plank);}
if(kind==6){s.along=vec3(1.,0.,0.);s.colour*=.96+.08*noise(vec2(vL.x*.4,vL.y*170.));}
if(kind==7){s.colour*=.7+.6*noise(vL.xy*60.);}
if(kind==9){float r=length(vL.xy);s.colour*=.8+.4*noise(vec2(r*90.,2.));}
if(kind==10&&s.n.z>.5)s.n=normalize(s.n+vec3(vL.x*.42,0.,0.));      // Keys are very slightly round.
// The grain of moulded plastic. It is as fine as sand and is gone before it is smaller than a pixel.
if(b.z>0.){vec2 q=g*104.;float fade=b.z*smoothstep(.95,.3,length(vec2(length(dFdx(q)),length(dFdy(q))))*.7);if(fade>0.){float h=noise(q)+noise(q*2.1);vec2 d=vec2(noise(q+vec2(.5,0.))+noise(q*2.1+vec2(.5,0.))-h,noise(q+vec2(0.,.5))+noise(q*2.1+vec2(0.,.5))-h)*fade*.05;s.n=normalize(s.n+(w.z>.7?vec3(d,0.):w.x>w.y?vec3(0.,d):vec3(d.x,0.,d.y)));s.colour*=1.+(h-1.)*.03*fade;}}
vec3 ex=dFdx(s.n),ey=dFdy(s.n);s.rough=sqrt(sqrt(pow(s.rough,4.)+min(.35*(dot(ex,ex)+dot(ey,ey)),.5)));
return s;}
// The studio as a polished surface sees it: a lit ceiling with an edge, a pale card on the right, a dim floor, and the dark between them and behind the camera.
// A rough surface sees all of it at once.
vec3 room(vec3 r,float rough){float k=.05+rough*.9;vec3 c=vec3(.030,.032,.037)+vec3(.05)*smoothstep(-1.,1.,r.y);
c+=vec3(1.18,1.21,1.27)*smoothstep(-k,k,r.y-.30)*(1.-.45*smoothstep(.5,1.,r.y))+vec3(.44,.42,.395)*smoothstep(k,-k,r.y+.34)*(1.-.6*smoothstep(-.35,-1.,r.y));
c+=vec3(.95,.93,.89)*smoothstep(.30-k,.95,r.x)*smoothstep(.42+k,.05,abs(r.y+.02));c=mix(c,vec3(1.,1.01,1.04)*mix(.09,.40,smoothstep(.06,.30,rough)),smoothstep(.80-k*.4,.98,r.z)*.9);
return mix(c,vec3(.40,.405,.415),smoothstep(.22,.75,rough))*mix(.55,1.,smoothstep(-.85,.1,r.z));}
// The lamp seen in a surface. Roughness widens it and thins it out, and so does a bend smaller than a pixel, which would sparkle otherwise.
// A flag keeps it off everything flat that faces the camera, as in a real studio.
float lamp(vec3 p,vec3 r,float rough,float flag){vec3 d=normalize(-LAMP);float q=min(dot(r,d),-.02),t=dot(LAMP-p,d)/q;vec3 h=p+r*t-LAMP;vec2 u=vec2(dot(h,uAxisA),dot(h,uAxisB))/HALF,e=rough*rough*min(t,60.)*.34/HALF+.04+min(fwidth(u)*.7,6.);
vec2 f=smoothstep(1.+e,1.-min(e,.98),abs(u)),w=1.+e*.8;return dot(r,d)>-.02||r.z<0.?0.:24.*f.x*f.y/(w.x*w.y)*flag;}
// Light from the lamp (x: on the skin, y: in the shine) without shadow.
vec3 keyLight(Skin s,vec3 p,vec3 v,vec3 from){vec3 to=from-p;float d2=dot(to,to);vec3 l=to*inversesqrt(d2);float nl=max(dot(s.n,l),0.),fall=pow(dot(LAMP,LAMP)/d2*max(dot(l,normalize(LAMP)),0.),.3);     // The lamp hangs further away than its shadows say, so that a wide wall is lit evenly.
vec3 f0=mix(vec3(.04),s.colour,s.metal),c=s.colour*(1.-s.metal)*nl*fall*.98*vec3(1.02,1.,.965);vec3 r=reflect(-v,s.n);float fr=pow(1.-max(dot(s.n,v),0.),5.);vec3 F=f0+(max(vec3(1.-s.rough),f0)-f0)*fr;
if(dot(s.along,s.along)>.5){vec3 h=normalize(l+v);float th=dot(s.along,h),w=s.rough*s.rough*.42+.003;c+=F*s.shine*exp(-th*th/w)*(.16/sqrt(w))*step(0.,dot(s.n,l))*fall;}
else c+=F*s.shine*lamp(p,r,s.rough,s.curved)*step(0.,dot(s.n,l));return c;}
vec3 roomShine(Skin s,vec3 v){vec3 f0=mix(vec3(.04),s.colour,s.metal),r=reflect(-v,s.n);float fr=pow(1.-max(dot(s.n,v),0.),5.);vec3 F=f0+(max(vec3(1.-s.rough),f0)-f0)*fr;float k=s.rough*s.rough;
// Fine scratches spread what they mirror across themselves. This is what makes turned metal show bright and dark sectors.
if(dot(s.along,s.along)>.5){vec3 across=normalize(cross(s.along,s.n)),c=vec3(0.);for(int i=0;i<7;i++){float q=(float(i)-3.)/3.;c+=room(reflect(-v,normalize(s.n+across*q*(.30+s.rough*.6))),.12)*(1.-.45*q*q);}return F*c*s.shine*.223;}
// A tall strip of light on the left, which draws a clean line along everything that is lacquered.
float strip=smoothstep(.10+k*1.6,.05,abs(r.x+.60))*smoothstep(1.,.55,abs(r.y+.05))*step(0.,r.z)*17./(1.+k*60.);return F*(room(r,s.rough)*(1.+.35*s.metal)*mix(mix(.62,.26,smoothstep(.12,.32,s.rough)),1.,max(s.metal,fr))+strip*mix(1.,.14,s.metal)*s.shine);}
vec3 skyFrom(vec3 w){return mix(vec3(.66,.65,.64),vec3(1.12,1.15,1.2),w.y*.5+.5)*.47;}
vec3 ownLight(Skin s){return s.glow>0.?s.colour*vec3(1.,.86,.6)*(.34+.5*exp(-dot(vL.xy-vec2(0.,-.3),vL.xy-vec2(0.,-.3))*.34)):vec3(0.);}
`;

  // ---- The kept light: one of many passes. Each pass has one point on the lamp and one direction of the room, and moves the camera by less than a pixel.
  const BAKE = `uniform mat4 uLampCam,uSkyCam;uniform sampler2DShadow uLampMap,uSkyMap;uniform sampler2D uSkyColour;uniform vec3 uFrom,uSky;uniform float uPart;layout(location=0)out vec4 oKey;layout(location=1)out vec4 oRoom;
float seen(sampler2DShadow m,mat4 cam,vec3 p,float bias){vec4 q=cam*vec4(p,1.);vec3 u=q.xyz/q.w*.5+.5;return any(greaterThan(abs(u.xy-.5),vec2(.5)))?1.:texture(m,vec3(u.xy,u.z-bias));}
void main(){Skin s=skin();vec3 v=normalize(vec3(0.,0.,EYE)-vP),g=normalize(vN);
float a=seen(uLampMap,uLampCam,vP+g*.018+normalize(uFrom-vP)*.012,0.),b=seen(uSkyMap,uSkyCam,vP+g*.025+uSky*.02,0.),c=max(dot(s.n,uSky),0.)*2.;
vec4 q=uSkyCam*vec4(vP,1.);vec3 bounce=texture(uSkyColour,q.xy*.5+.5).rgb*.3;
oKey=vec4(keyLight(s,vP,v,uFrom)*a,1.)*uPart;
oRoom=vec4(s.colour*(1.-s.metal)*c*mix(bounce,skyFrom(uSky),b)+roomShine(s,v)*mix(.18,1.,b)+ownLight(s),1.)*uPart;}`;
  const FLAT = `centroid in vec3 vP,vN,vL;centroid in vec2 vU;flat in int vM;flat in vec4 vG,vD;uniform vec4 uLook[${2 * Look.names.length}];out vec4 o;void main(){o=vec4(uLook[vM*2].rgb,1.);}`, NONE = `void main(){}`;

  // ---- Every picture. Three small maps say what moves, and all of them have ever smaller copies, so that a soft shadow needs few looks and has no noise:
  // the cover (what the lamp sees: x how much of a spot is covered, y how far away the cover is, times x), the relief (what the camera sees: x height, y how much is covered)
  // and the halo (what the lamps and screens throw on their surroundings).
  const LIVE = `uniform mat4 uLampCam;uniform sampler2D uCover,uHalo;uniform vec2 uSpan;uniform vec3 uKeyTint,uRoomTint;uniform vec2 uNearLight;
// Light becomes a picture: a toe that keeps black black, a shoulder that keeps the hue, a grain of one level against banding.
vec3 print(vec3 c){c=max(c,0.);float l=dot(c,vec3(.3,.5,.2));c*=(l+.007)/(l+.028);float m=max(max(c.r,c.g),max(c.b,1e-5)),k=m<.58?m:.58+.42*(1.-exp((.58-m)/.42));c*=k/m;c=mix(c,vec3(k),.85*smoothstep(1.,5.,m));
return pow(c,vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.;}
// How much of the lamp a point sees past everything that moves. The lamp is a square, so its shadows are blurred by a square: as wide as the gap to what covers it.
float pastMoving(vec3 p,float near){vec4 q=uLampCam*vec4(p,1.);vec2 at=q.xy/q.w*.5+.5,size=vec2(textureSize(uCover,0)),wide=uSpan*1.5/(q.w*q.w),k;float mine=q.w-FROM-near,a=0.,b=0.,s=0.,g,l=log2(max(wide.x*size.x*.8,1.));
for(int i=0;i<9;i++){k=textureLod(uCover,at+wide*(vec2(i%3,i/3)-1.),l).xy;g=max(mine-k.y/max(k.x,1e-4),0.)*k.x;a+=g*k.x;b+=g*g;}if(a<1e-4)return 1.;
g=max(b/a,.01);wide=max(uSpan*g/(q.w*q.w),.9/size);l=log2(max(wide.x*size.x*.5,1.));for(int i=0;i<16;i++){k=textureLod(uCover,at+wide*(vec2(i%4,i/4)-1.5)*.5,l).xy;s+=k.x*clamp((mine-k.y/max(k.x,1e-4))/g*1.15,0.,1.);}return 1.-s/16.;}
// How much of the room is hidden by what stands around a point, from the mean height of its surroundings at three distances.
float around(sampler2D map,vec2 u,float z,vec3 n){vec2 cell=DIST/(EYE-z)/uView.zw*.5;float px=cell.y*uRes.y,s=0.;for(int i=0;i<6;i++){float t=float(i)*1.0472+.3,o=0.;vec2 way=vec2(cos(t),sin(t));
for(int j=0;j<3;j++){float far=j==0?.45:j==1?.2:.085;vec2 k=textureLod(map,u+way*far*cell,max(log2(far*px*.9),0.)).xy;if(j==0&&k.y<.002)break;float h=max(k.x*TALL/max(k.y,.004)-z-.01,0.);o=max(o,k.y*h*h/(h*h+far*far));}s+=o*(1.+dot(way,n.xy));}return s/6.;}
`;
  const COVER = `flat in vec4 vG;out vec4 o;void main(){o=vec4(1.,1./gl_FragCoord.w-FROM,0.,1.);}`;
  const RELIEF = `centroid in vec3 vP,vN;out vec4 o;void main(){o=vec4(clamp(vP.z/TALL,0.,1.),1.,normalize(vN).xy*.5+.5);}`;
  const HEIGHT = `uniform sampler2D uStillFront;out vec4 o;void main(){o=vec4(heightOf(texelFetch(uStillFront,ivec2(gl_FragCoord.xy),0).r)/TALL,1.,0.,1.);}`, COPY = `uniform sampler2D uKey,uRoom;layout(location=0)out vec4 oKey;layout(location=1)out vec4 oRoom;void main(){ivec2 p=ivec2(gl_FragCoord.xy);oKey=texelFetch(uKey,p,0);oRoom=texelFetch(uRoom,p,0);}`;
  // The picture of the lamps, blurred over and over.
  const HALO = `uniform sampler2D uShine;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/vec2(textureSize(uShine,0));vec3 s=vec3(0.);for(int i=1;i<7;i++){float l=float(i);vec2 e=exp2(l)*.75/vec2(textureSize(uShine,0));s+=(textureLod(uShine,u+vec2(e.x,e.y*.4),l).rgb+textureLod(uShine,u+vec2(-e.y*.4,e.y),l).rgb+textureLod(uShine,u-vec2(e.x,e.y*.4),l).rgb+textureLod(uShine,u+vec2(e.y*.4,-e.y),l).rgb)*.25*(l<2.?.5:1.);}o=vec4(s,1.);}`;
  // What stands still: its kept light, less what the moving parts take from it. Most of the wall has nothing moving near it and is only copied.
  const KEPT = LIVE + `uniform sampler2D uKey,uRoom,uStillFront,uRelief;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 key=texture(uKey,u).rgb,rest=texture(uRoom,u).rgb,p=inSpace(u,heightOf(texture(uStillFront,u).r)),near=texture(uHalo,u).rgb;
key*=pastMoving(p,0.);rest*=1.-.8*around(uRelief,u,p.z,vec3(0.));o=vec4(print(key*uKeyTint+rest*(uRoomTint+near*uNearLight.x)+near*uNearLight.y),1.);}`;
  // The shadows on the moving parts, once for every pixel of theirs: x the lamp, y the room, z the height they are meant for. uFall is the longest way a shadow falls.
  const VEIL = LIVE + `uniform sampler2DShadow uStillMap;uniform sampler2D uStillDepth,uStill,uRelief,uFront;uniform float uFall;out vec4 o;
float pastStill(vec3 p){vec4 q=uLampCam*vec4(p,1.);vec3 u=q.xyz/q.w*.5+.5;vec2 wide=uSpan*uFall/(q.w*q.w),size=vec2(textureSize(uStillDepth,0));float a=0.,b=0.,s=0.;const float F=80.,N=20.;
for(int i=0;i<16;i++){float d=textureLod(uStillDepth,u.xy+wide*(vec2(i%4,i/4)-1.5)*.66,0.).r,g=max(q.w-2.*F*N/(F+N-(d*2.-1.)*(F-N))-.012,0.);a+=g;b+=g*g;}if(a<1e-4)return 1.;
wide=max(uSpan*b/a/(q.w*q.w),1.6/size);for(int i=0;i<36;i++)s+=textureLod(uStillMap,vec3(u.xy+wide*(vec2(i%6,i/6)-2.5)*.36,u.z-.00012),0.);return s/36.;}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 r=texelFetch(uRelief,c,0);if(r.y<.5)discard;vec2 u=gl_FragCoord.xy/uRes,m=r.zw*2.-1.;float z=heightOf(texelFetch(uFront,c,0).r);vec3 n=vec3(m,sqrt(max(1.-dot(m,m),0.))),p=inSpace(u,z)+n*.03;
o=vec4(min(pastMoving(p,.02),pastStill(p)),1.-min(max(around(uRelief,u,z,n),around(uStill,u,z,n)),1.),z/TALL,1.);}`;
  const MOVING = LIVE + SURFACE + `uniform sampler2D uVeil;out vec4 o;
void main(){Skin s=skin();vec3 v=normalize(vec3(0.,0.,EYE)-vP);vec2 veil=vec2(0.);float w=1e-5;
// At an edge the pixel may belong to something else, so the neighbour of the same height is believed most.
for(int i=0;i<5;i++){vec4 k=texelFetch(uVeil,ivec2(gl_FragCoord.xy)+ivec2(i==1?1:i==2?-1:0,i==3?1:i==4?-1:0),0);float e=k.a*(i==0?1.:.06)/(.012+abs(k.z*TALL-vP.z));veil+=k.xy*e;w+=e;}veil=w<1e-3?vec2(1.):veil/w;
vec3 near=texture(uHalo,gl_FragCoord.xy/uRes).rgb,sky=skyFrom(vec3(0.,s.n.y*.66,0.))*(.5+.5*s.n.z);
vec3 c=keyLight(s,vP,v,LAMP)*veil.x*uKeyTint+(s.colour*(1.-s.metal)*mix(vec3(.12),sky,veil.y)+roomShine(s,v)*mix(.18,1.,veil.y))*(uRoomTint+near*uNearLight.x)+near*uNearLight.y;o=vec4(print(c),1.);}`;

  // ---- What shines, laid over the finished picture. The colour is what the eye sees; alpha is how much of the surface below it covers.
  const SHINE = SURFACE + `uniform sampler2D uRoll,uGlyph,uScore;uniform float uPlain;out vec4 o;
vec3 seen(vec3 c){return pow(max(c,0.),vec3(1./2.2));}float disc(float d,float r){float e=max(fwidth(d),1e-4);return smoothstep(r+e*.7,r-e*.7,d);}
float bar(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
// Something hot: nearly white inside, its own colour towards the edge. q is 0 in the middle and 1 at the edge.
vec3 hot(vec3 c,float q){return mix(c,vec3(1.,.96,.84)*max(max(c.r,c.g),c.b),.74*(1.-q*q));}
// One figure in seven bars with pointed ends. Returns the distance to the nearest lit bar, and to the nearest bar of all.
vec2 figure(vec2 p,int n){const int S[10]=int[10](119,36,93,109,46,107,123,37,127,111);const vec2 e=vec2(.17,.35);const float T=.040,G=.013;vec2 d=vec2(9.);for(int i=0;i<7;i++){bool flat_=i==0||i==3||i==6;vec2 q=abs(p-(flat_?vec2(0.,i==0?e.y:i==3?0.:-e.y):vec2(i==1||i==4?-e.x:e.x,i<3?e.y*.5:-e.y*.5)));if(!flat_)q=q.yx;
 float a=max(q.y-T,(q.x+q.y-(flat_?e.x:e.y*.5)+G)*.7071);d.y=min(d.y,a);if((S[n]>>i&1)==1)d.x=min(d.x,a);}return d;}
// Lit figures: a crisp core, a thin glow, and the unlit bars just visible.
vec4 digits(vec3 c,vec2 d,float w){float k=smoothstep(w*.5,-w*.5,d.x),off=smoothstep(w*.5,-w*.5,d.y),q=max(d.x,0.);return vec4(seen(hot(c,clamp(1.+d.x/.04,0.,1.))*k+c*(1.-k)*(.20*exp(-q*34.)+.012*exp(-q*7.))+mix(vec3(.5),c,.5)*.022*off*(1.-k)),k);}
float wave(float x,float n){float a=x*n*2.*PI;return .82*(sin(a)+.42*sin(2.*a)+.2*sin(3.*a));}
bool dot28(vec2 i){float r=length(i);vec2 q=abs(i);q=vec2(max(q.x,q.y),min(q.x,q.y));return r<vD.y*12.&&(hash(q*vec2(1.7,3.1)+vD.x*7.31)<.40||q.y<.5&&q.x<vD.z*12.);}
void shine(){vec4 look=uLook[vM*2];int kind=int(uLook[vM*2+1].y+.5);vec3 c=look.rgb,n=normalize(vN);float g=vG.x,w=uView.z*4./uRes.x;o=vec4(0.);
// A small lamp: x is the radius of its lens, y how closely its glow keeps to it. Outside of the lens the same mesh carries that glow on the panel.
if(kind==20){float q=length(vU)/vD.x;if(q>1.01){q=1.+(q-1.)*max(vD.y,1.);float a=g*smoothstep(4.6,2.,q)*(.60*exp(-(q-1.)*2.2)+.10);o=uPlain>.5?vec4(0.):vec4(seen(c)*a*.55,a*.38);}
 else{c=pow(c,vec3(mix(1.,.42,smoothstep(.1,.8,g)*(1.-.55*q*q))));float f=.55+.45*n.z,up=pow(max(dot(n,normalize(vec3(-.45,.52,.73))),0.),60.);o=vec4(seen(c)*g*f+up*.35*g,g*(.86+.14*f));}}
if(kind==21){float in_=exp(-dot(vU,vU)*9.),edge=1.-n.z;vec3 k=mix(c*vec3(.86,.9,.9),pow(c,vec3(.44)),in_*(.25+g*.75))*(mix(.68,1.02,dot(c,vec3(.2,.6,.2)))+.50*g)*(1.-.38*edge+.22*n.y+.05);float up=pow(max(dot(n,normalize(vec3(-.42,.50,.76))),0.),36.);o=vec4(seen(k)+up*.10,1.)*clamp(g*2.2,0.,1.);}
if(kind==22){vec2 p=vL.xy-vec2(0.,.14);int b=int(vD.x+.5);vec2 d=vec2(9.);int N[5]=int[5](b/100%10,b/10%10,b%10,int(vD.y+.5),int(vD.z+.5));float X[5]=float[5](-1.38,-.86,-.34,.52,1.3);for(int i=0;i<5;i++)d=min(d,figure(p-vec2(X[i],0.),N[i]));o=digits(c,d,w);}
// A wave is measured against short straight pieces of itself: close together near the pixel, further apart for the glow.
if(kind==23){vec2 p=vU,a,b;float x=p.x/2.9+.5,amp=vD.y*.95,in_=smoothstep(0.,.03,x)*smoothstep(1.,.97,x),d=9.;for(int i=-9;i<10;i++){float s=float(i);b.x=p.x+s*.009+s*abs(s)*.0042;b.y=amp*wave(b.x/2.9+.5,vD.x);if(i>-9)d=min(d,bar(p,a,b));a=b;}
 float k=smoothstep(.019+w*.6,.019-w*.4,d);o=vec4(seen((hot(c,clamp(d/.022,0.,1.))*k+c*(1.-k)*(.24*exp(-d*30.)+.030*exp(-d*6.)))*in_),k*in_*.9);}
if(kind==24){float r=length(vU),a=abs(atan(vU.x,-vU.y)),open=mix(1.15,.03,vD.x),in_=smoothstep(.6,.6-w*1.4,r)*smoothstep(.2,.2+w,r);float lit=smoothstep(open-.05,open+.05,a),fine=.94+.06*sin(r*190.)*smoothstep(.02,.005,w);vec3 e=mix(c,vec3(.9,1.,.92),.35*smoothstep(.30,.5,r)*smoothstep(.62,.5,r))*mix(.045,mix(.16,.80,smoothstep(.16,.5,r))*(1.-.35*smoothstep(.5,.6,r)),lit)*fine;o=vec4(seen(e),lit*.75)*in_;}
if(kind==25){float t=vD.x,x=vU.x/9.4+.5;float y=t+(vD.y-vU.y)/1.25;vec2 uv=vec2(x,y/32.);vec4 q=texture(uRoll,uv);float shade=texture(uRoll,uv+vec2(-.0030,.0011)).r,lip=texture(uRoll,uv+vec2(.0012,-.0005)).r;float k=q.r;
 o=vec4(mix(vec3(.03,.026,.022),vec3(.30,.27,.23),k*(1.-shade))*k,k);float rim=clamp(lip-k,0.,1.)*.35;o=o*(1.-0.)+vec4(vec3(1.,.98,.92)*rim,rim)*(1.-k);float ink=q.g*(1.-k)*.55;o=vec4(o.rgb*(1.-ink)+vec3(.35,.27,.22)*ink,o.a+(1.-o.a)*ink);}
if(kind==27){vec2 d=vec2(9.);float n=vD.y;int v=int(vD.x+.5);for(int i=0;i<4;i++){if(float(i)>=n)break;d=min(d,figure(vL.xy-vec2(((n-1.)*.5-float(i))*.54,0.),v%10));v/=10;}o=digits(c,d,w);}
// A round field of lamps. What is lit is the same in all eight directions, and grows from the middle.
if(kind==28){vec2 p=vL.xy/.098,m=floor(p+.5);if(length(m)<13.){float in_=length(m)<11.6?disc(length(p-m),.40):0.,glow=0.;for(int j=0;j<9;j++){vec2 i=m+vec2(j%3-1,j/3-1);if(length(i)<11.6&&dot28(i)){float d=length(p-i);glow+=exp(-d*d*2.6)*(1.-smoothstep(1.,1.5,d));}}
 bool lit=length(m)<11.6&&dot28(m);float d=length(p-m);o=vec4(seen(mix(c*glow*.075,lit?hot(c,clamp(d*2.,0.,1.))*(.62+.45*g):vec3(.012)+vec3(.016)*smoothstep(.1,.4,p.x-m.x-p.y+m.y),in_)),in_);}}
if(kind==29){vec2 q=vU*.5+.5;float n=vD.z,col=min(floor(q.x*n),n-1.),row=min(floor(q.y*12.),11.),v=col<.5?vD.x:col<1.5?vD.y:vD.w;vec2 a=abs(vec2(fract(q.x*n),fract(q.y*12.))-.5);float in_=smoothstep(.42,.40,a.x)*smoothstep(.31,.27,a.y);bool lit=(row+.5)/12.<v;vec3 e=row>9.5?vec3(1.,.13,.02):c,s=vec3(0.);
 for(int j=-1;j<2;j++){float r=row+float(j);if((r+.5)/12.<v&&r>=0.&&r<12.){vec2 f=vec2(max(a.x-.41,0.)*1.0,max(abs(q.y*12.-r-.5)-.29,0.)*.49);s+=(r>9.5?vec3(1.,.13,.02):c)*.11*exp(-length(f)*15.);}}
 o=vec4(seen(mix(s,lit?mix(e,hot(e,0.),.75*(1.-smoothstep(0.,.42,a.x))*(1.-smoothstep(.05,.34,a.y)))*1.04:e*.018,in_)),in_);}
if(kind==30){float r=length(vU),a=fract(atan(vU.x,vU.y)/6.2832-vD.x),l=vD.y-.03,e=fwidth(r)*.8,t=a<l?0.:min(a-l,1.-a);float d=(t>0.?length(vec2(r*cos(t*6.2832)-.78,r*sin(t*6.2832))):abs(r-.78))-.078;d=min(d,vD.z>.5?r-.14:9.);float k=smoothstep(e,-e,d),q=max(d,0.);o=vec4(seen(hot(c,clamp(1.+d/.09,0.,1.))*k+c*(1.-k)*(.13*exp(-q*22.)+.010*exp(-q*4.))+vec3(.012)*smoothstep(e,-e,abs(r-.78)-.078)*(1.-k)),k);}
if(kind==31){vec2 a,b;float d=9.;for(int i=-8;i<9;i++){float s=float(i);b.x=vU.x+s*.012+s*abs(s)*.0042;b.y=vD.y*smoothstep(1.,.72,abs(b.x))*sin((b.x*vD.z*.5+vD.x)*6.2832);if(i>-8)d=min(d,bar(vU,a,b));a=b;}
 float t=vD.w,e=fwidth(vU.y);float k=smoothstep(t+e,t-e*.6,d)*smoothstep(1.,1.-e*2.,abs(vU.x));o=vec4(seen(hot(c,clamp(d/t,0.,1.))*k+c*(1.-k)*(.15*exp(-max(d-t,0.)*24.)+.010*exp(-d*6.))*smoothstep(1.,.6,length(vU))),k);}
if(kind==32){vec4 q=texture(uGlyph,vec2((vD.x+clamp(vU.x/vD.y+.5,0.,1.))/10.,clamp(vU.y/vD.z+.5,0.,1.)));o=vec4(seen(c*(.35+.62*n.z))*q.a,q.a)*step(0.,n.z);}
if(kind==33){vec2 p=vU;float x=p.x/3.5+.5,in_=smoothstep(0.,.01,x)*smoothstep(1.,.99,x),d=9.;const float N=7.*6.2832;for(int i=-4;i<4;i++){float u=x+float(i)*.006,u2=u+.006;d=min(d,bar(p,vec2((u-.5)*3.5,.27*sin(u*N)),vec2((u2-.5)*3.5,.27*sin(u2*N))));}
 float h=vD.x,k=smoothstep(.052+w*.6,.052-w*.4,d)*in_,q=clamp(d/.052,0.,1.);vec3 body=mix(vec3(.34,.045,.004)*(1.-.5*q),mix(c,vec3(1.,.96,.74),.80*(1.-q*q)),smoothstep(.1,.62,h));o=vec4(seen(body*k+vec3(1.,.50,.10)*(1.-k)*(.30*exp(-d*15.)+.05*exp(-d*3.6))*h*in_),k);
 // The glass tube around it: two long reflections and a dark edge.
 float edge=smoothstep(.40,.49,abs(p.y));o.a+=(1.-o.a)*.55*edge;o.rgb+=vec3(.16*smoothstep(.022,.0,abs(p.y-.375))+.05*smoothstep(.09,.0,abs(p.y-.30))+.06*smoothstep(.05,.0,abs(p.y+.39)));}
if(kind==34){vec2 q=(vU*.5+.5)*vec2(20.,7.),m=floor(q);float glow=0.,in_=disc(length(q-m-.5),.37);bool on=false;for(int j=0;j<9;j++){vec2 i=m+vec2(j%3-1,j/3-1);if(i.x<0.||i.x>19.||i.y<0.||i.y>6.)continue;int k=int(i.x);int v=(int(vD[k/5]+.5)>>((k%5)*3))&7;bool lit=i.y<float(v)+.5&&v>0||i.y<.5;if(j==4)on=lit;if(lit){float d=length(q-i-.5);glow+=exp(-d*d*2.8)*(1.-smoothstep(1.,1.5,d))*(.35+.65*i.x/19.);}}
 float d=length(q-m-.5);o=vec4(seen(mix(c*glow*.085,on?hot(c,clamp(d*2.1,0.,1.))*(.38+.62*m.x/19.):vec3(.014),in_)),in_);}
if(kind==35){vec2 q=vU*.5+.5;float u=fract(vD.x)*4.,page=floor(u);u-=page;vec3 e=texture(uScore,vec2((page+q.x)/4.,q.y)).rgb;float past=step(q.x,u),now=exp(-pow((q.x-u)*650.,2.)),tail=exp(-max(u-q.x,0.)*24.)*past;e=e*e*(mix(.10,.55,past)+1.5*tail)+vec3(1.,.92,.8)*now*.9;for(int i=1;i<4;i++)e+=vec3(.03)*smoothstep(.0012,.0004,abs(q.x-float(i)*.25));o=vec4(seen(e),clamp(max(e.r,max(e.g,e.b))*1.6,0.,1.));}
if(kind==26){float a=dot(vL.xy-vec2(.55,.3),normalize(vec2(1.,-.55))),k=.050*smoothstep(.02,-.02,a)+.026*smoothstep(-.02,.02,a-.20)*smoothstep(.02,-.02,a-.42);o=vec4(vec3(k),k*.5);}
}
// For the light it throws, the picture is wanted as light and not as colour, without the printed and the reflected parts.
void main(){shine();if(uPlain>.5){int kind=int(uLook[vM*2+1].y+.5);o=kind==25||kind==26||kind==32?vec4(0.):vec4(pow(max(o.rgb,0.),vec3(2.2))*(kind==21?1.5:1.),o.a);}}`;

  const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, COMMON + text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const FULL = `void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`;
  function program(fragment, vertex = VERTEX) {
    const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment)); ['aP', 'aN', 'aU', 'aK'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = Array.from({length: gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)}, (_, i) => { const u = gl.getActiveUniform(p, i); return {name: u.name.replace('[0]', ''), type: u.type, where: gl.getUniformLocation(p, u.name)}; });
    const put = {[gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv'};
    return values => { gl.useProgram(p); let unit = 0; for (const u of at) { const v = values[u.name] ?? shared[u.name]; if (v === undefined) throw new Error(`Nothing set for ${u.name}.`);
      if (u.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.where, false, v); else if (put[u.type]) gl[put[u.type]](u.where, typeof v === 'number' ? [v] : v); else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex ?? v); gl.bindSampler(unit, u.type === gl.SAMPLER_2D_SHADOW ? compare : null); gl.uniform1i(u.where, unit++); } } };
  }
  const compare = gl.createSampler(); for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(compare, k, v);
  const texture = (w, h, inside, format, type, data = null, {filter = gl.NEAREST, wrap = gl.CLAMP_TO_EDGE} = {}) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap); return t; };
  const drawn = (source, inside, format, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, inside, format, gl.UNSIGNED_BYTE, source); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t; };
  // A target with any number of colours and a depth that can be read. mips: its first colour has ever smaller copies. smooth: four samples to a pixel, of which `done` makes one.
  function target(w, h, colours = [], {mips = false, smooth = false} = {}) {
    const f = gl.createFramebuffer(), all = colours.map(([inside, type, format = gl.RGBA]) => texture(w, h, inside, format, type, null, mips ? {filter: gl.LINEAR} : {})), samples = smooth ? Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, colours[0][0], gl.SAMPLES)?.[0] ?? 0) : 0, buffers = [], check = () => { if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A target is incomplete.'); };
    let depth = null, many = null; const attach = () => { depth = texture(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); };
    if (mips) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, all[0]); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); all.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(all.length ? all.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); if (!samples) attach(); check();
    if (samples) { many = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, many); for (const [inside, at] of [[colours[0][0], gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const b = gl.createRenderbuffer(); buffers.push(b); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, inside, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); } check(); }
    return {f: many ?? f, w, h, all, depth,
      done() { if (many) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); } if (mips) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, all[0]); gl.generateMipmap(gl.TEXTURE_2D); } },
      free() { [...all, depth].forEach(t => gl.deleteTexture(t)); buffers.forEach(b => gl.deleteRenderbuffer(b)); [f, many].forEach(x => gl.deleteFramebuffer(x)); }};
  }
  const onto = (t, {clear = true, colour = true} = {}) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t?.f ?? null); gl.viewport(0, 0, t?.w ?? canvas.width, t?.h ?? canvas.height); gl.colorMask(colour, colour, colour, colour); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.DEPTH_BUFFER_BIT | (colour ? gl.COLOR_BUFFER_BIT : 0)); } };
  const mesh = list => { const a = gl.createVertexArray(), B = [gl.createBuffer(), gl.createBuffer()]; gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, B[0]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(list.i), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24], [2, 32]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, at); }); gl.bindVertexArray(null); const n = list.i.length; return Object.assign(() => { gl.bindVertexArray(a); if (n) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0); }, {free() { gl.deleteVertexArray(a); B.forEach(b => gl.deleteBuffer(b)); }}); };
  const bare = gl.createVertexArray(), sheet = () => { gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // ---- Cameras, as matrices in columns.
  const camera = ([x, y, w, h], dx = 0, dy = 0) => { x += dx; y += dy; const E = DISTANCE + FRONT; return [DISTANCE / w, 0, 0, 0, 0, DISTANCE / h, 0, 0, x / w, y / h, -(FAR + NEAR) / (FAR - NEAR), -1, -x * E / w, -y * E / h, (E * (FAR + NEAR) - 2 * FAR * NEAR) / (FAR - NEAR), E]; };
  const unit = v => { const l = hypot(...v); return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const frame = d => { const f = unit(d), r = unit(cross([0, 1, 0], f)); return [r, cross(f, r), f]; };                // Right, up and towards the light.
  const lampCamera = (from, reach) => { const [r, u, f] = frame(from), k = hypot(...from) / reach, N = 20, F = 80, a = (F + N) / (F - N), b = 2 * F * N / (F - N), z = dot(f, from); return [0, 1, 2].flatMap(i => [r[i] * k, u[i] * k, -f[i] * a, -f[i]]).concat([-dot(r, from) * k, -dot(u, from) * k, z * a - b, z]); };
  const skyCamera = (d, reach) => { const [r, u, f] = frame(d), k = 1 / reach; return [0, 1, 2].flatMap(i => [r[i] * k, u[i] * k, -f[i] / 40, 0]).concat([0, 0, 0, 1]); };
  // Turns a camera's window so that it holds the box [x0, y0, x1, y1, top] and nothing more. Returns the matrix and half the width and height of the window it had before.
  const fit = (m, [x0, y0, x1, y1, top]) => {
    let a = [9, 9], b = [-9, -9]; for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [-.2, top]) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; [0, 1].forEach(r => { const v = (m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]) / w; a[r] = min(a[r], v); b[r] = max(b[r], v); }); }
    const c = a.map((v, i) => (v + b[i]) / 2), h = a.map((v, i) => (b[i] - v) / 2); return {matrix: m.map((v, i) => i % 4 < 2 ? (v - c[i % 4] * m[i - i % 4 + 3]) / h[i % 4] : v), half: h};
  };
  const [axisA, axisB] = frame(LAMP), shared = {uLook: Look.rows, uAxisA: axisA, uAxisB: axisB};

  const free = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  return {gl, canvas, shared, free, program, texture, drawn, target, onto, mesh, sheet, camera, lampCamera, skyCamera, fit, axisA, axisB, fine, LAMP, HALF, MAP, SKY, PASSES,
    shaders: {bake: () => program(SURFACE + BAKE), flat: () => program(FLAT), none: () => program(NONE), cover: () => program(COVER), relief: () => program(RELIEF), height: () => program(HEIGHT, FULL), copy: () => program(COPY, FULL), halo: () => program(HALO, FULL), kept: () => program(KEPT, FULL), veil: () => program(VEIL, FULL), moving: () => program(MOVING), shine: () => program(SHINE)}};
};
