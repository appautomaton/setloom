/* SPDX-License-Identifier: AGPL-3.0-only */
// The piano lit by its own strings, in a style of styles.js. Every sounding string is a line of light, and each pixel adds up what all of them do to it: the light on its colour, their
// mirror image in gold and lacquer, and the light that hangs in the haze between it and the camera. Everything is added as light in a picture without an upper end, and becomes colours at the end.
globalThis.Glow = L => {
  const {gl, program, source} = L, {SKIN, ANSWER, STUDIO, BAKE, LIVE, SHARE, WIRE, FULL} = source;
  // The kept light needs two more pictures for this: what colour a place has and how much of the sky it sees, and which way it faces with its roughness and its metal.
  const GATHER = SKIN + ANSWER + BAKE.replace('void main(){', 'layout(location=2)out vec4 oSkin;layout(location=3)out vec4 oFace;\nvoid main(){').replace(/\}$/, '\noSkin=vec4(s.colour,b*c)*uPart;oFace=vec4(s.n.xy,s.rough,s.metal)*uPart;}');
  const KEEP = `uniform sampler2D uSkin,uFace;layout(location=0)out vec4 oSkin;layout(location=1)out vec4 oFace;void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uSkin,p,0),b=texelFetch(uFace,p,0);float z=sqrt(max(1.-dot(b.xy,b.xy),0.));oSkin=vec4(sqrt(a.rgb),clamp(a.a/(.5+.5*z),0.,1.));oFace=b;}`;

  // The ground the piano stands on, with nothing on it but light and shadow: x how much of the lamp a place sees, y how much of the sky. It is kept like the rest.
  const FLOOR = `uniform mat4 uLampCam,uSkyCam,uInvFull;uniform sampler2DShadow uLampMap,uSkyMap;uniform vec3 uFrom,uSky;uniform float uPart,uFloorZ;out vec4 o;
float seen(sampler2DShadow m,mat4 cam,vec3 p){vec4 q=cam*vec4(p,1.);vec3 u=q.xyz/q.w*.5+.5;return any(greaterThan(abs(u.xy-.5),vec2(.5)))?1.:texture(m,u);}
void main(){vec3 a=unproject(uInvFull,gl_FragCoord.xy/uRes,.5)-uEye,p=uEye+a*(uFloorZ-uEye.z)/min(a.z,-1e-3);o=vec4(seen(uLampMap,uLampCam,p),seen(uSkyMap,uSkyCam,p)*uSky.z*2.,0.,1.)*uPart;}`;

  // uLines has three texels for a line: [one end, its note], [the other end, where the hammer struck, from the first end], [its light, 1 for a string and 0 for the shine on a key, which only the keyboard sees].
  const LINES = `uniform sampler2D uLines;uniform float uCount,uWash,uTime;uniform vec4 uGive,uHaze;uniform vec3 uAbove;uniform float uCloud;
vec3 air;
float reach(float a,float b,float d2){return b/sqrt(b*b+d2)-a/sqrt(a*a+d2);}
// What all lines give to a place p that faces n, and through air, what they put between it and the eye. far: how far away the place is.
vec3 lines(vec3 p,vec3 n,vec3 v,vec3 colour,float rough,float metal,float open,float far){
vec3 sum=vec3(0.),f0=mix(vec3(.04),colour,metal),matte=colour*(1.-metal*.52)*.318,r=reflect(-v,n),ray=-v;air=vec3(0.);float nv=max(dot(n,v),0.);vec3 F=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
float shut=sqrt(max(1.-open,0.)),mirror=rough*rough*1.5+uGive.w,top=(uHaze.y-uEye.z)/min(ray.z,-.02),spread=mirror+.35;
vec3 run=uWash<=0.?vec3(0.):uWash*vec3((noise(p.xy*.42+3.)+.5*noise(p.xy*1.1)-.75)*1.6,(noise(p.xy*.42+31.)+.5*noise(p.xy*1.1+17.)-.75)*1.6,0.);
int N=int(uCount);float keys=smoothstep(-9.,-11.,p.x);for(int i=0;i<N;i++){vec4 C=texelFetch(uLines,ivec2(2,i),0);if(C.w<.5){if(keys<=0.)continue;C.rgb*=keys;}vec4 A=texelFetch(uLines,ivec2(0,i),0),B=texelFetch(uLines,ivec2(1,i),0);vec3 u=B.xyz-A.xyz;float len=length(u);u/=len;
vec3 q=A.xyz-p+run;float s=-dot(q,u);vec3 w=q+u*s;float w2=dot(w,w),d2=w2+uGive.z*uGive.z;vec3 E=w/d2*reach(-s,len-s,d2);
float hot=.72+.62*exp(-abs(clamp(s,0.,len)-B.w)*1.1/(1.+uGive.z));
float e=dot(n,E)+dot(n,u)*(1./sqrt(s*s+d2)-1./sqrt((len-s)*(len-s)+d2)),high=dot(n,w)*inversesqrt(w2+1e-4);
vec3 light=C.rgb*hot;sum+=light*matte*max(e,0.)*smoothstep(shut-.25,shut+.25,high)*uGive.x*3.1416;
// Its mirror image: the nearest the mirrored ray comes to the line.
{float b=dot(r,u),D=dot(q,r),U=dot(q,u),t=clamp((b*D-U)/max(1.-b*b,1e-3),0.,len);vec3 m=q+u*t;float along=dot(m,r),m2=dot(m,m)+1e-4,x=max(1.-along*along/m2,0.)/(mirror*mirror);sum+=light*F*uGive.y*step(0.,along)*open/(2.*mirror*sqrt(m2+uGive.z*uGive.z)*(1.+x)*sqrt(1.+x));}
if(C.w>.5){
// The haze above the string sends some of it back down, also onto what stands higher than the strings.
if(uAbove.x>0.){vec3 h=w+vec3(0.,0.,uAbove.y);float h2=dot(h,h)+uAbove.z*uAbove.z;sum+=light*uAbove.x*(matte*3.1416*max(dot(n,h),0.)/h2+F*.5/(spread*sqrt(h2))*smoothstep(1.,0.,(1.-max(dot(normalize(h),r),0.))*2.))*reach(-s,len-s,h2);}
// The haze itself: the closest the line of sight comes to the string, and how long it stays near it below the top of the haze.
{vec3 o=A.xyz-uEye+run;float b=dot(ray,u),D=dot(o,ray),U=dot(o,u),k=max(1.-b*b,.02),t=clamp((b*D-U)/k,0.,len);vec3 m=o+u*t;float at=dot(m,ray);vec3 g=m-ray*at;float a2=dot(g,g),a=sqrt(a2+uHaze.z*uHaze.z),c=sqrt(k),seg=.5*reach(-(b*D-U)/k,len-(b*D-U)/k,a2+.02+uHaze.z*uHaze.z);
float z0=c*(max(top,0.)-at)/a,z1=c*(far-at)/a,way=log((z1+sqrt(z1*z1+1.))/(z0+sqrt(z0*z0+1.)));air+=light*max(way,0.)*seg/(1.+a2/(uHaze.w*uHaze.w))/(1.+a2*a2/(uHaze.w*uHaze.w*uHaze.w*uHaze.w));}}}
if(uCount>0.&&uCloud>0.){vec2 c=p.xy*.55+vec2(uTime*.05,-uTime*.03);float f=noise(c)+.5*noise(c*2.3+5.)+.25*noise(c*5.1+9.);air*=1.+uCloud*(f-.875)*1.5;}air*=uHaze.x;return sum;}
`;
  const TINT = `uniform vec3 uKeyTint,uRestTint;`;
  const KEPT = LIVE + LINES + TINT + `uniform sampler2D uKey,uRoom,uFront,uRelief,uSkin,uFace,uMoved,uFloor,uStill;uniform float uFloorZ;uniform vec3 uGround[3];uniform vec2 uGroundLight;uniform mat4 uInvFull;uniform vec2 uBoard;out vec4 o;
// The ground drifts from its first colour over its second to its third, across the piano from the keys to the tail.
vec3 ground(vec2 k){vec3 a=unproject(uInvFull,k,.5)-uEye,p=uEye+a*(uFloorZ-uEye.z)/min(a.z,-1e-3);float s=clamp(.5+(p.x*.80-p.y*.60)/38.,0.,1.);vec2 g=texture(uFloor,k).xy;return mix(mix(uGround[0],uGround[1],s),mix(uGround[1],uGround[2],s),s)*(uKeyTint*g.x*uGroundLight.x+uRestTint*g.y*uGroundLight.y);}
// It lights the outer walls from below and stands in their varnish, so that the case ends in a shade and not in a dark line.
vec3 wall(vec2 k,vec4 skin,vec4 face,float part){vec2 m=face.xy/max(part,.25);float side=1.-sqrt(max(1.-dot(m,m),0.));return ground(k)*side*(skin.rgb*skin.rgb*.5+.32*part*side);}
void main(){vec2 u=gl_FragCoord.xy/uRes,k=uWindow.xy+u*uWindow.zw;float d=texture(uFront,k).r;
// Where something that moves stands in front, also on all sides, nobody sees this.
ivec2 c0=ivec2(gl_FragCoord.xy);if(all(greaterThan(c0,ivec2(0)))&&all(lessThan(c0,ivec2(uRes)-1))){float a=texelFetch(uMoved,c0,0).r,b=d;for(int i=0;i<4;i++){ivec2 e=ivec2(i%2,i/2)*2-1;a=max(a,texelFetch(uMoved,c0+e,0).r);b=min(b,texture(uFront,k+vec2(e)*1.5/uRes*uWindow.zw).r);}if(a<b-2e-5)discard;}
vec4 key=texture(uKey,k);vec4 room=texture(uRoom,k);vec3 rest=room.rgb,floor_=vec3(0.);bool pale=uGroundLight.x>0.;vec4 skin=texture(uSkin,k),face=texture(uFace,k);if(pale&&room.a<.999)floor_=ground(k)*(1.-room.a);if(pale&&d>=1.&&room.a>.001)floor_+=wall(k,skin,face,room.a);if(d>=1.){o=vec4(key.rgb*uKeyTint+rest*uRestTint+floor_,1.);return;}
vec3 p=unproject(uInvFull,k,d),eye=uEye-p;float far=length(eye);key.rgb*=pastMoving(p,0.);float past=1.-.8*around(uRelief,u,uCell/uWindow.zw,p.z,vec3(0.));rest*=past;
if(key.a>.01&&uBoard.x>.001){vec2 q=vec2(p.x*.766+p.y*.643,p.y*.766-p.x*.643);float a=noise(vec2(q.x*1.1,q.y*13.))*6.2832,b=noise(vec2(q.x*.35+9.,q.y*4.))*6.2832;float s=sin(a+uBoard.y)*.6+sin(b-uBoard.y*.61)*.4;skin.rgb*=1.+key.a*uBoard.x*s*.05;}
vec3 n=vec3(face.xy,sqrt(max(1.-dot(face.xy,face.xy),0.))),c=key.rgb*uKeyTint+rest*uRestTint;
if(pale){vec4 q=uCam*vec4(p+vec3(normalize(face.xy+1e-4)*1.1,0.),1.);vec2 e=uWindow.xy+(q.xy/q.w*.5+.5)*uWindow.zw;c+=wall(k,skin,face,room.a)*(1.-textureLod(uStill,e,log2(max(uCell.y*float(textureSize(uStill,0).y)*1.1,1.))).y);}
if(uCount>0.)c+=lines(p,normalize(n),eye/far,skin.rgb*skin.rgb,face.z,face.w,skin.a*past,far)+air;o=vec4(c+floor_,1.);}`;
  const MOVING = LIVE + SKIN + ANSWER + LINES + TINT + `uniform sampler2D uVeil;out vec4 o;
void main(){Skin s=skin();vec3 eye=uEye-vP,v=normalize(eye);vec2 veil=vec2(0.);float w=1e-5;
for(int i=0;i<5;i++){vec4 k=texelFetch(uVeil,ivec2(gl_FragCoord.xy)+ivec2(i==1?1:i==2?-1:0,i==3?1:i==4?-1:0),0);float e=k.a*(i==0?1.:.06)/(.012+abs(k.z*TALL+LOW-vP.z));veil+=k.xy*e;w+=e;}veil=w<1e-3?vec2(1.):veil/w;
vec3 rest=s.colour*(1.-s.metal)*skyFrom(s.n)*mix(.12,1.,veil.y)+roomShine(s,v)*mix(.10,1.,veil.y),c=keyLight(s,vP,v,uLamp,.045)*veil.x*uKeyTint+rest*uRestTint;if(uCount>0.)c+=lines(vP,s.n,v,s.colour,s.rough,s.metal,veil.y,length(eye))+air;o=vec4(c,1.);}`;

  // The strings themselves. uGlows has two texels for a note: [its light, where the hammer struck], [how far the light has run to both sides, how bright, 0]. What the other strings give to a wire is worked out at its corners.
  const LINE = `layout(location=0)in vec4 aA;layout(location=1)in vec4 aB;layout(location=2)in vec4 aC;uniform sampler2D uNotes,uGlows,uLines;uniform sampler2DShadow uStillMap;uniform mat4 uLampCam;uniform vec2 uSpan,uLens;uniform float uCount,uSwing;uniform vec3 uOthers;uniform vec4 uGive,uTube;
out vec4 vW,vE;out float vC;out vec3 vP,vD,vLit,vGlow;flat out vec2 vK;
void main(){vec3 p=aA.xyz,d=aB.xyz;float s=aA.w,side=aB.w;int n=int(aC.x);vec4 a=texelFetch(uNotes,ivec2(0,n),0),m=texelFetch(uNotes,ivec2(1,n),0),g=texelFetch(uGlows,ivec2(0,n),0),h=texelFetch(uGlows,ivec2(1,n),0);
float in_=step(0.,s),x=clamp(s,0.,1.),one=sin(PI*x),more=sin(PI*x*m.z),amp=a.x*uSwing*sqrt(m.x*one*one+m.y*more*more)*in_;
vec4 q=uCam*vec4(p,1.),r=uCam*vec4(p+d*.05,1.);vec2 way=normalize((r.xy/r.w-q.xy/q.w)*uRes),across=vec2(-way.y,way.x);
vec3 sd=normalize(cross(normalize(uEye-p),d));vec4 t=uCam*vec4(p+sd*.05,1.);float px=length((t.xy/t.w-q.xy/q.w)*uRes)*10.;
// The light has a soft end while it runs, and dies towards the bridge.
float edge=.05,lit=in_*smoothstep(h.x-edge,h.x+edge*.5,x+step(h.x,.001))*smoothstep(h.y+edge,h.y-edge*.5,x-step(.999,h.y));if(uOthers.z>0.)lit*=smoothstep(0.,uOthers.z,x)*smoothstep(1.,1.-uOthers.z,x);vGlow=g.rgb*lit*(.62+.72*exp(-abs(x-g.w)*2.6))*mix(uOthers.x,1.,step(.3,aC.z-step(.5,aC.z)));vE=vec4(lit*min(h.z*6.,1.),0.,0.,0.);
float R=aC.y*px,A=amp*px;vC=uLens.x*abs(1./q.w-uLens.y)*uRes.y;float w=max(max(R,uTube.x*px*step(.01,vE.x)),.62)+A+vC+1.+uTube.z*px*2.6*step(.01,vE.x);q.xy+=across*side*w/uRes*2.*q.w;q.z-=.00002*q.w;gl_Position=q;
vec4 l=uLampCam*vec4(p+vec3(0.,0.,.03),1.);vec3 u=l.xyz/l.w*.5+.5;vec2 wide=uSpan*.30/(l.w*l.w);float seen=0.;for(int i=0;i<16;i++)seen+=textureLod(uStillMap,vec3(u.xy+wide*(vec2(i%4,i/4)-1.5)*.5,u.z-.0001),0.);vE.z=seen/16.;
vec3 sum=vec3(0.);for(int i=0;i<int(uCount);i++){vec4 P=texelFetch(uLines,ivec2(0,i),0),Q=texelFetch(uLines,ivec2(1,i),0),C=texelFetch(uLines,ivec2(2,i),0);if(C.w<.5||int(P.w)==n)continue;vec3 k=Q.xyz-P.xyz,o=P.xyz-p;float len=length(k);k/=len;float f=-dot(o,k);vec3 y=o+k*f;float d2=dot(y,y)+uGive.z*uGive.z+.004;sum+=C.rgb*(.72+.62*exp(-abs(clamp(f,0.,len)-Q.w)*1.1))*((len-f)/sqrt((len-f)*(len-f)+d2)+f/sqrt(f*f+d2))/sqrt(d2);}vLit=sum*uOthers.y;
// A wide glow in perspective: divided by vE.y again, the distance from the middle is even on the screen, or the wire would bend.
vW=vec4(side*w*q.w,R,A,px);vE.y=q.w;vP=p;vD=d;vK=vec2(aC.z>.5?1.:0.,aC.x);vE.w=aC.w;}`;
  const STRING = LIVE + STUDIO + TINT + `in vec4 vW,vE;in vec3 vP,vD,vLit,vGlow;in float vC;flat in vec2 vK;uniform vec3 uSteel,uCopper,uOthers;uniform vec4 uTube;uniform float uCore;out vec4 o;
` + SHARE + `void main(){float y=vW.x/vE.y,on=vE.x,r=max(vW.y,max(uTube.x*vW.w,.62*min(uTube.w*.3,1.))*smoothstep(.02,.4,on)*step(uOthers.z,0.)),a=vW.z,cover=clamp(.62*share(y,r,a)+.38*share(y,r,a*.60),0.,1.);
if(vC>.6){float R=r+a*.75,c=vC,soft=(clamp(y+R,-c,c)-clamp(y-R,-c,c))/(2.*c);soft*=soft*(1.5-.5*soft)*min(1.,.62+R/c)+(1.-soft)*.62;cover=mix(cover,clamp(soft*r/R,0.,1.),smoothstep(.6,1.6,c));}
` + WIRE + `c=c*(uKeyTint*.6+uRestTint*.4)+base*vLit;
// The core is hotter than its colour. The glass around it keeps the colour.
float q=clamp(abs(y)/(r+a*.7+vC),0.,1.),white=uCore*(1.-q*q);vec3 glow=vGlow*uTube.w;float top=max(glow.r,max(glow.g,glow.b));vec3 core=mix(glow,top*vec3(1.,.90,.76),white)*(1.+white*1.6);
float thick=sqrt(uTube.z*vW.w*uTube.z*vW.w+a*a*.3+vC*vC)+.35;vec3 sheath=glow*uTube.y*(uTube.z*vW.w+.35)/thick*exp(-y*y/(thick*thick));if(cover<.002&&top<1e-4)discard;o=vec4((c+core)*cover+sheath,cover);}`;

  // From light to colours: what spreads in the lens is added, then everything is made to fit by its brightness alone, so that a colour stays the colour it is, however strong it gets.
  const POST = `uniform sampler2D uScene;uniform vec2 uBloom;uniform float uFade,uOpen;out vec4 o;
vec3 wide(vec2 u,float l){vec2 e=exp2(l)*.75/vec2(textureSize(uScene,0));return (textureLod(uScene,u+vec2(e.x,e.y*.4),l).rgb+textureLod(uScene,u+vec2(-e.y*.4,e.y),l).rgb+textureLod(uScene,u-vec2(e.x,e.y*.4),l).rgb+textureLod(uScene,u+vec2(e.y*.4,-e.y),l).rgb)*.25;}
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 c=texelFetch(uScene,ivec2(gl_FragCoord.xy),0).rgb;if(uBloom.x>0.)c+=uBloom.x*(wide(u,1.)*.40+wide(u,2.)*.35+wide(u,3.)*.25);if(uBloom.y>0.)c+=uBloom.y*(wide(u,4.)*.4+wide(u,5.)*.35+wide(u,6.)*.25);
c*=uFade*uOpen*.74;float l=dot(c,vec3(.3,.5,.2));c*=(l+.004)/(l+.012);float m=max(max(c.r,c.g),max(c.b,1e-5)),k=m<.5?m:.5+.5*(1.-exp((.5-m)/.5));c*=k/m;c=mix(c,vec3(k)*vec3(1.,.95,.87),.72*smoothstep(1.2,9.,m));o=vec4(pow(c,vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.,1.);}`;

  const lazy = f => { let p; return v => (p ??= f())(v); };                                                    // Nobody who stays with the lamp has to wait for these.
  const lines = L.texture(3, 64, gl.RGBA32F, gl.RGBA, gl.FLOAT), glows = L.texture(2, 89, gl.RGBA32F, gl.RGBA, gl.FLOAT);
  return {
    gather: lazy(() => program(GATHER)), floor: lazy(() => program(FLOOR, FULL)), keep: lazy(() => program(KEEP, FULL)), kept: lazy(() => program(KEPT, FULL)), moving: lazy(() => program(MOVING)), string: lazy(() => program(STRING, LINE)), post: lazy(() => program(POST, FULL)),
    // What a style says, at a second, in the words of the shaders.
    values(style, t, state) {
      const now = Play.lights(t, style, state.keys), {room: r, string: s, light: g, above: a, haze: h, lens: b, ground: e} = style, dim = r.quiet + (r.loud - r.quiet) * state.lamp;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lines); if (now.count) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, now.count, gl.RGBA, gl.FLOAT, now.lines); gl.bindTexture(gl.TEXTURE_2D, glows); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2, 89, gl.RGBA, gl.FLOAT, now.glows);
      return {uGround: e?.colours.flatMap(Look.linear) ?? [0, 0, 0, 0, 0, 0, 0, 0, 0], uGroundLight: e ? [e.lamp, e.sky] : [0, 0], uLines: lines, uGlows: glows, uCount: now.count, uTime: t, uWash: h.wash, uGive: [g.surfaces, g.mirrors, g.soft, g.blur], uAbove: [a.bright, a.height, a.soft], uHaze: [h.bright, h.height, h.soft, h.reach], uCloud: h.cloud, uKeyTint: r.lamp.map(x => x * dim), uRestTint: r.rest.map(x => x * dim), uTube: [s.width / 200, s.glass, s.glow, s.bright], uCore: s.white, uOthers: [s.others, s.wires, s.fade], uSwing: s.swing, uBloom: [b.close, b.wide], uOpen: now.open};
    },
    free() { gl.deleteTexture(lines); gl.deleteTexture(glows); },
  };
};
