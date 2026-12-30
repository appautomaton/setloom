/* SPDX-License-Identifier: AGPL-3.0-only */
// SNOW. A snow crystal grows on dark wool, seen through a macro lens. It begins as a small plate with six corners, and an arm grows from each of them.
// Whatever the air does, it does to all six at once, and here the tune is the air: every note starts a pair of side branches at the six tips. A high note
// makes a long and thin one, a low note a short and broad one, a loud note a wide one. A chord closes a plate over the arm, every bar and every note leave a rib in
// the ice, and in a rest the arms run on alone. One phrase is one crystal, and the last ones lie around it, out of focus.
//
// Every form is made of facets that stand 60 degrees apart, and its height and slope are known exactly at every point and in every size. The light comes
// through the slopes, as in real ice: clear where it is flat, bright where it leans towards the lamp, dark where it leans away.
//
// `light` is the name of a light below, or a table of your own with any of its entries. `from` says where it stands: degrees round the crystal, 0 to the
// right and 90 above. `walk` lets it go round, in degrees a second.
Kit.worlds.snow = {title: 'Snow', light: 'north', from: 123, walk: 0, make(E, K) {
  const {gl} = E, {BAR, clamp, mix} = Core, {hash, ease} = Kit, TWIGS = 16, PLATES = 6, ROW = 512, PHRASE = BAR * 4, SHUTTER = 1 / 60;
  // key: the lamp. fill: the weak light across from it. warm: the glint in the surface. wool: the ground. soft: the crystals out of focus. air: the fibres.
  // clear: how much of a pale ground shows through the crystals out of focus, which would be dark on it otherwise.
  const LIGHTS = {
    north: {key: [.60, .78, 1.0], fill: [.16, .30, .60], warm: [1.0, .97, .93], wool: [.016, .027, .046], soft: [.62, .80, 1.05], air: [.60, .78, 1.0]},
    lamp: {key: [1.0, .70, .40], fill: [.14, .28, .62], warm: [1.0, .84, .62], wool: [.014, .022, .040], soft: [.62, .72, .90], air: [.60, .76, 1.0]},
    pastel: {key: [1.0, .78, .55], fill: [.35, .95, 1.1], warm: [1.0, .95, .82], wool: [.31, .19, .25], soft: [1.35, 1.30, 1.34], air: [1.0, .86, .92], clear: .95},
    dawn: {key: [1.0, .50, .36], fill: [.18, .34, .95], warm: [1.0, .82, .62], wool: [.013, .025, .062], soft: [.80, .70, .95], air: [.62, .66, .98]},
    neon: {key: [.16, .42, 1.9], fill: [4.2, .45, .30], warm: [.80, .88, 1.0], wool: [.003, .005, .017], soft: [.50, .55, 1.0], air: [.35, .45, 1.2]},
    silver: {key: [.92, .94, .96], fill: [.20, .21, .23], warm: [1.0, 1.0, 1.0], wool: [.005, .0055, .006], soft: [.72, .74, .76], air: [.62, .64, .66]},
  }, own = Kit.worlds.snow, chosen = () => typeof own.light === 'string' ? LIGHTS[own.light] ?? LIGHTS.north : {...LIGHTS.north, ...own.light}, place = () => JSON.stringify([own.light, own.from]);

  // ---- The ice. All lengths are measured in the radius of a grown crystal.
  const ICE = `
uniform vec4 uTwig[${TWIGS}],uMore[${TWIGS}],uPlate[${PLATES}];uniform int uTwigs,uPlates;uniform float uX,uRow,uRound,uOwn;uniform sampler2D uRows;
const float C=.8660254,T3=.5773503;
float h1(float n){return fract(sin(n*91.3458+3.7)*47453.5453);}
struct Ice{float e;vec2 g;float h;vec2 s;float top;vec2 t;float rib;vec2 r;float best,thin;};   // The outline of all of it, with its direction. Ridges. The outline of what lies on the plates. Ribs.
float bl;                                                                                     // How much is blurred here.
// Two forms grow together, and the notch between them fills with ice.
void join(inout float e,inout vec2 g,float f,vec2 n,float k){float m=clamp(.5+.5*(f-e)/k,0.,1.);e=mix(e,f,m)+k*m*(1.-m);g=mix(g,n,m);}
void ridge(inout Ice I,float y,vec2 n,float w,float h,float in_){w=max(w,bl*2.6);float u=abs(y)/w;if(u>=1.||in_<=0.)return;h*=in_*min(1.,.012/w*1.2);float v=h*(1.-u)*(1.-u*.35);if(v>I.h){I.h=v;I.s=-h/w*(1.35-.7*u)*sign(y)*smoothstep(0.,clamp(bl*3./w,.18,.95),u)*n;}}
// How far from the middle, measured to flat sides, with corners at 0, 60 and 120 degrees. Melting makes the corners round.
vec3 hexa(vec2 p){float k=uRound+bl*.3;vec2 a=sqrt(p*p+k*k),s=p/a;float u=a.x*C+a.y*.5,m=clamp(.5+.5*(u-a.y)/(k*2.+1e-5),0.,1.);return vec3(mix(a.y,u,m)+k*m*(1.-m),s*mix(vec2(0.,1.),vec2(C,.5),m));}
// The profile from an edge inwards: a round shoulder, a lip, and a step down behind it.
vec2 shoulder(float e,float b,float T){float q=clamp(e/b,0.,1.),r=clamp((e-b*1.25)/(b*.9),0.,1.);return vec2(T*(1.-(1.-q)*(1.-q))-T*.32*r*r*(3.-2.*r),(q<1.&&e>0.?2.*T*(1.-q)/b:0.)-T*.32*6.*r*(1.-r)/(b*.9));}
// What the notes have left in the ice, by how far the arms had come.
vec2 rib(float x){return texture(uRows,vec2(clamp(x/1.25,0.,1.),uRow)).xy;}
// A bar with six-sided ends, along x from 0 to L. w is half its width, and root how much of that it has where it begins.
void bar_(inout Ice I,vec2 p,float L,float w,float high,float wide,vec2 ax,vec2 ay,float x0,float k,float root,float ribs,float fill){
  if(L<=0.||abs(p.y)>w+bl*2.+.03||p.x>L+w*1.2+bl*2.+.02)return;float full=w,lean=0.;if(root<1.){float len=L*.7+.02,u=clamp(p.x/len,0.,1.);w*=root+(1.-root)*u*u*(3.-2.*u);lean=full*(1.-root)*6.*u*(1.-u)/len;}
  vec3 d=hexa(vec2(p.x-clamp(p.x,0.,L),p.y));float e=w-d.x;if(e<-.03-bl*2.)return;vec2 n=vec2(lean,0.)-d.yz,m=n.x*ax+n.y*ay;join(I.top,I.t,e,m,fill);
  ridge(I,p.y,ay,wide,high,smoothstep(0.,w*.7,e+w*.15)*smoothstep(-.01,.01,p.x));
  if(e>I.best){I.best=e;vec2 r=rib(x0+(p.x+T3*abs(p.y))/k)*ribs;float in_=smoothstep(w*.12,w*.55,e);I.rib=r.x*in_;I.r=r.y/k*in_*(ax+T3*sign(p.y)*ay);}}
Ice ice(vec2 p){
  Ice I=Ice(-1.,vec2(0.),0.,vec2(0.),-1.,vec2(0.),0.,vec2(0.),-1.,0.);float th=atan(p.y,p.x),n=floor(th/1.0471976+.5),a=n*1.0471976;vec2 ax=vec2(cos(a),sin(a)),ay=vec2(-ax.y,ax.x);p=vec2(dot(p,ax),dot(p,ay));
  float arm=mod(n+6.,6.)+uOwn*7.,side=p.y<0.?-1.:1.,late=1.-.035*h1(arm+.3),X=uX*late;vec2 q=vec2(p.x,abs(p.y));
  // Plates: the one in the middle first, and then those that a chord has closed over the arm.
  for(int i=0;i<${PLATES};i++){if(i>=uPlates)break;vec4 P=uPlate[i];float R=min(P.z,P.y*(X-P.x)+(i==0?.05:0.));if(R<=0.)continue;vec2 v=p-vec2(P.x,0.);vec3 d=hexa(v);float e=R-d.x;if(e<-bl*2.-.03)continue;join(I.e,I.g,e,-(d.y*ax+d.z*ay),.014);
    vec2 k=rib(P.x+d.x/P.y);float in_=smoothstep(.02,.05,e);k*=i>0?.28:.50;I.rib=k.x*in_;I.r=k.y/P.y*in_*(d.y*ax+d.z*ay);
    vec2 sg=vec2(v.x<0.?-1.:1.,v.y<0.?-1.:1.),a_=abs(v),m=vec2(-C,.5)*sg;if(i>0)ridge(I,a_.y*.5-a_.x*C,m.x*ax+m.y*ay,.011,.007,smoothstep(0.,.03,e));}
  I.thin=min(I.e,(.5*q.x-C*q.y-.02)*.35);           // Where two arms meet, neither of them lies on top.
  // The arm. It is thinnest at its tip, and widens long after the tip has passed.
  float W=texture(uRows,vec2(clamp(q.x/1.25,0.,1.),uRow)).z,w=W*clamp((X-q.x)/.30+.28,.28,1.);bar_(I,p,X-w*1.1547,w,.013,.010,ax,ay,0.,1.,1.,.32,.012);
  // The side branches, each of them alike on both sides of all six arms, or nearly.
  for(int i=0;i<${TWIGS};i++){if(i>=uTwigs)break;vec4 t=uTwig[i],m=uMore[i];float up=X-t.x;if(up<=0.)break;vec2 d=vec2(q.x-t.x,q.y);float s=.5*d.x+C*d.y,c=-C*d.x+.5*d.y;if(abs(c)>max(m.x,m.w)+.03+bl*2.||s<-.03)continue;
    float own=h1(arm*3.1+side*1.7+float(i)*5.3),L=min(t.z,t.y*up+.045*(1.-exp(-up/.012)))*(1.-.10*own)*(own>.95?.66:1.),w2=t.w*min(1.,sqrt(L/.15));vec2 bx=.5*ax+C*side*ay,by=-C*ax+.5*side*ay;
    bar_(I,vec2(s,c),L-w2*1.1547,w2,.011,.009,bx,by,t.x,t.y,.78,.20,.016);
    // Small twigs on a branch, all of them parallel to the arms.
    if(m.y>0.){float f=s-abs(c)*T3,j=floor(f/m.y+.5),sj=j*m.y,S=c<0.?1.:-1.,cap=c<0.?m.z:min(m.z,.5*(t.x-sj)-.012),l=min(cap,(L-sj-.03)*.75)*(1.-.3*h1(own*17.+j*3.3+S));if(j>0.&&l>.001){vec2 u=vec2(abs(c)/C,(f-sj)*C);
      vec2 tx=.5*bx-S*C*by,ty=C*bx+S*.5*by;bar_(I,u,l,min(.0115,m.y*.32)*smoothstep(0.,.016,l),.004,.006,tx,ty,t.x+sj/t.y,t.y*.62,.85,0.,.016);}}
  }
  join(I.e,I.g,I.top,I.t,.012);
  // Air that was shut in: small bubbles in the middle of the arms.
  {float cell=.052,j=floor(p.x/cell);vec2 o=vec2((j+.5+.5*(h1(j*3.7+uOwn)-.5))*cell,(h1(j*7.1+arm)-.5)*.018);float R=.0025+.0045*h1(j*5.9+uOwn*3.),l=length(p-o)/R;if(l<1.&&j>1.&&h1(j*2.3+uOwn*1.7+floor(arm)*.13)>.45&&I.e>.012&&bl<R)I.r+=((p-o).x*ax+(p-o).y*ay)/R*l*1.6;}
  return I;}
// All of it together, as one slope: the rim of the whole, the step up from the plates to what lies on them, the ridges and the ribs.
vec2 relief(Ice I){float b=max(.0095,bl*1.5);vec2 a=shoulder(I.e,b,.0105);float t=clamp(I.top/b,0.,1.),on=smoothstep(b,b*2.5,I.thin);return I.g*(a.y+.060*smoothstep(0.,b,I.e))+I.t*on*(t>0.&&t<1.?.0055*6.*t*(1.-t)/b:0.)+I.s+I.r;}
`;
  const SHOW = E.program(Kit.GLSL + ICE + `
uniform sampler2D uTex;uniform vec2 uRes,uTilt,uKey;uniform vec3 uLamp,uFill,uWarm;uniform int uLooks;uniform float uPx,uTurn,uGap,uFlat;uniform vec3 uWool;in vec2 vP;out vec4 o;
// The light that a slope sends into the lens. s is the slope as the picture sees it, at how far from the middle of the picture it lies.
vec3 lens(vec2 s,vec2 at,vec2 uv,float deep,vec2 scale,float in_){
  vec2 bend=s*.31,across=vec2(-uKey.y,uKey.x);float steep=dot(s,s),lean=dot(bend,uKey),off=dot(bend,across);
  vec3 under=uFlat>.5?uWool:texture(uTex,uv+clamp(bend,-.4,.4)*uGap*scale).rgb;
  // From below, past the wool: a wide window on the side of the lamp, and a weak warm one across from it.
  float win=smoothstep(.035,.15,lean)*(1.-.75*smoothstep(.26,.52,lean))*exp(-off*off/.020),low=smoothstep(.10,.22,-lean)*(1.-smoothstep(.30,.5,-lean))*exp(-off*off/.010),edge=smoothstep(.25,2.6,steep);
  vec3 c=under*vec3(1.0,1.13,1.24)*(1.-.50*edge)*(1.-.45*smoothstep(.02,.14,-lean))+uLamp*win*(.62+1.9*exp(-off*off/.003))+uFill*low*.55+uLamp*edge*.05;
  // From above: the lamp in the surface itself, seen in one direction only. The lens is near, so that direction changes over the crystal.
  vec3 n=normalize(vec3(-(s+uTilt-at*.085),1.)),R=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);float F=.02+.98*pow(1.-n.z,5.);vec2 q=R.xy-uKey*.16;float box=smoothstep(.25,.05,length(vec2(dot(q,uKey),dot(q,across)*.60)));
  vec3 film=1.+.10*(1.-deep)*cos(6.2832*(vec3(1.,1.21,1.48)*(1.05+2.2*min(in_,.25))+at.x*.08));c+=film*F*(uLamp*vec3(.75,.92,1.1)*(box*5.5+.8*smoothstep(-.4,.9,dot(R.xy,uKey)))+uWarm*box*box*box*9.)+uFill*F*1.2*smoothstep(.2,.9,-dot(R.xy,uKey));
  return c+uLamp*(.006+.012*deep);}
void main(){
  float cs=cos(uTurn),sn=sin(uTurn);vec2 dx=dFdx(vP),dy=dFdy(vP);vec3 sum=vec3(0.);float all=0.,w_=0.;vec2 scale=1./vec2(length(dx)*uRes.x,length(dy)*uRes.y);
  bl=uPx*.8;vec2 uv=gl_FragCoord.xy/uRes;float wide=uPx*.6;
  if(ice(vP).e<-uPx*2.5){o=vec4(0.);return;}
  for(int j=0;j<uLooks;j++){float jr=sqrt((float(j)+.5)/float(uLooks))*.80,ja=float(j)*2.39996323+.4;vec2 sub=jr*vec2(cos(ja),sin(ja));vec2 p=vP+(dx*sub.x+dy*sub.y);Ice I=ice(p);
    float in_=smoothstep(-wide,wide,I.e);if(in_<=0.)continue;
    // No face of real ice is quite even.
    vec2 w=p*9.+uOwn;vec2 g=relief(I)+.016*vec2(cos(w.x*1.3+2.*sin(w.y*.7)),cos(w.y*1.7+2.*sin(w.x*.9)))+.010*vec2(sin(w.y*4.1+w.x*2.3),sin(w.x*3.7-w.y*2.9));
    vec2 s=vec2(cs*g.x-sn*g.y,sn*g.x+cs*g.y);vec3 c=lens(s,(uv*2.-1.)*vec2(uRes.x/uRes.y,1.),uv,smoothstep(-.01,.02,I.top),scale,I.e);
    // A very bright look counts for less, or thin ridges would break into dots.
    float k=in_/(1.+max(c.r,max(c.g,c.b)));sum+=c*k;w_+=k;all+=in_;}
  all/=float(uLooks);o=vec4(sum/max(w_,1e-4)*all*1.25,all);}`, `
uniform vec2 uMid,uCam,uView;uniform float uRoll,uTurn,uEdge;out vec2 vP;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vP=c*uEdge;float a=uTurn;vec2 w=uMid+vec2(cos(a)*vP.x-sin(a)*vP.y,sin(a)*vP.x+cos(a)*vP.y)-uCam;w=vec2(cos(uRoll)*w.x-sin(uRoll)*w.y,sin(uRoll)*w.x+cos(uRoll)*w.y);gl_Position=vec4(w*uView,0.,1.);}`);

  // ---- The wool: loose fibres, each of them a bent hair that is lit from one side. What lies deep is drawn once, as a piece that repeats.
  const HAIRS = E.program(`in vec4 vS;in vec3 vC;in float vA;uniform vec3 uLamp;out vec4 o;
float box(float x){x=clamp(x,-1.,1.);return .5+x*(.75-.25*x*x);}
void main(){float x=vS.x,w=vS.y,b=vS.z,a=box((x+w)/b)-box((x-w)/b),n=clamp(x/(w+b*.6),-1.,1.);float side=n*vS.w,lit=.22+.60*smoothstep(-1.,1.,side)+.5*pow(max(side,0.),4.);o=vec4(vC*(.35+lit*uLamp),1.)*a*vA;}`, `
uniform vec4 uField;uniform vec2 uCam,uView,uSpan;uniform float uRoll,uWide,uLens,uSeed,uTile;uniform vec3 uWool;out vec4 vS;out vec3 vC;out float vA;
float h(float n){return fract(sin(n*91.3458+uSeed)*47453.5453);}
vec2 at(float i,float s){float a=h(i)*6.2831853,k=h(i+.31)*6.28,L=uSpan.x*(.6+.8*h(i+.17));vec2 d=vec2(cos(a),sin(a)),n=vec2(-d.y,d.x);float x=(s-.5)*L,bow=(h(i+.71)-.5)*2.4;
  return vec2(h(i+.41),h(i+.53))*uField.zw+uField.xy+d*x+n*(bow*x*x/uSpan.x+.045*uSpan.x*sin(x/uSpan.x*7.+k)+.012*uSpan.x*sin(x/uSpan.x*19.+k*3.));}
void main(){float i=float(uTile>.5?gl_InstanceID/9:gl_InstanceID)+1.,s=float(gl_VertexID>>1)/56.,sg=float(gl_VertexID&1)*2.-1.;vec2 p=at(i,s),q=at(i,s+.01),d=normalize(q-p),n=vec2(-d.y,d.x);
  float z=uSpan.y*(i<7.?.10*h(i+.93):sqrt(h(i+.93)))+.10*(s-.5)*(h(i+.87)-.5),w=uWide*(.7+.6*h(i+.61)),b=max(abs(z)*uLens,uTile>.5?.002:1.5/uView.y/540.),far=1.+z*.35;
  if(uTile>.5)p+=vec2(gl_InstanceID%3-1,(gl_InstanceID/3)%3-1);
  float e=w+b*1.05;p+=n*sg*e;vec2 c=(p-uCam)*far;c=vec2(cos(uRoll)*c.x-sin(uRoll)*c.y,sin(uRoll)*c.x+cos(uRoll)*c.y);gl_Position=uTile>.5?vec4(p*2.-1.,0.,1.):vec4(c*uView,0.,1.);
  vec2 nn=vec2(cos(uRoll)*n.x-sin(uRoll)*n.y,sin(uRoll)*n.x+cos(uRoll)*n.y);float up=nn.x*-.55+nn.y*.83;
  vS=vec4(sg*e,w,b,clamp(up*1.6,-1.,1.));vA=uTile>.5?.9:smoothstep(0.,.10,s)*smoothstep(1.,.90,s)*.95;vC=uWool*(.45+.9*h(i+.77))*(uTile>.5?.25+.9*i/float(${900}):1.15);}`);
  const strands = (out, values, n, clear) => { gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo); gl.viewport(0, 0, out.w, out.h); if (clear) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); HAIRS.set(values); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 114, n); gl.disable(gl.BLEND); };
  const mipped = t => { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t; };
  const wool = E.target(1024, 1024);
  const GROUND = E.program(Kit.GLSL + `uniform sampler2D uTex;uniform vec2 uRes,uCam,uView,uKey;uniform float uRoll,uFar,uLod;uniform vec4 uShade[8];uniform vec3 uTone;uniform vec4 uPool;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes*2.-1.,w=u/uView;w=vec2(cos(uRoll)*w.x+sin(uRoll)*w.y,-sin(uRoll)*w.x+cos(uRoll)*w.y);vec2 p=(uCam*uFar+w)*.42;vec3 c=vec3(0.);float R=exp2(uLod)/1024.*1.1;
  for(int i=0;i<12;i++){float r=sqrt((float(i)+.5)/12.)*R,a=float(i)*2.39996;c+=textureLod(uTex,p+r*vec2(cos(a),sin(a)),uLod).rgb;}c/=12.;
  // The stitches of a mitten: two legs side by side in every column, row over row.
  vec2 k=mat2(.94,.34,-.34,.94)*(uCam*uFar+w)/vec2(.92,.60)+.12*vec2(fbm(p*1.3),fbm(p*1.3+9.));float f=fract(k.x)-.5,leg=abs(f),yarn=(.5+.5*cos(6.2832*(k.y+leg*1.15)))*smoothstep(-.10,.24,leg)*smoothstep(.62,.30,leg),side_=.5+.5*sin(6.2832*(k.y+leg*1.15)+.9);
  c*=(.56+.92*yarn*(.55+.75*side_))*(1.+.33*dot(u,uKey));
  w+=uCam;for(int i=0;i<8;i++){vec4 s=uShade[i];if(s.z<=0.)continue;vec2 d=(w-s.xy)/s.z;c*=1.-s.w*exp(-dot(d,d)*1.6);}
  vec2 l=(w-uPool.xy)/uPool.z;float pool=exp(-dot(l,l));o=vec4(c*(1.+pool*uPool.w)*.88+uTone*pool*uPool.w*.050,0.);}`);
  const COPY = E.program(`uniform sampler2D uTex;uniform vec2 uRes;out vec4 o;void main(){o=texture(uTex,gl_FragCoord.xy/uRes);}`);
  // The depth of field. Every crystal lies at a height of its own and may be tilted, and each point is spread as far as its place is out of focus.
  const FOCUS = E.program(`uniform sampler2D uTex;uniform vec2 uRes,uCam,uView,uWay;uniform float uRoll,uMost,uZoom;uniform vec4 uAt[8],uTip[8];out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/uRes,w=(u*2.-1.)/uView;w=vec2(cos(uRoll)*w.x+sin(uRoll)*w.y,-sin(uRoll)*w.x+cos(uRoll)*w.y)+uCam;float all=1e-5,c=0.;
  for(int i=0;i<8;i++){vec4 a=uAt[i],t=uTip[i];if(a.z<=0.)continue;vec2 d=w-a.xy;float k=1./(pow(dot(d,d)/(a.z*a.z),3.)+.02);all+=k;c+=k*(a.w+t.w*max(0.,abs(dot(d,t.xy)-t.z)-.13*a.z));}
  float R=min(c/all,uMost)*uView.y*.5*uRes.y;vec2 way=(uWay+(u-.5)*uZoom)*uRes;float far=length(way)*.5;if(max(R,far)<.6){o=texelFetch(uTex,ivec2(gl_FragCoord.xy),0);return;}
  vec3 s=vec3(0.);float n=0.,lod=max(0.,log2(max(R*.22,far*.09)));for(int i=0;i<48;i++){float r=sqrt((float(i)+.5)/48.),a=float(i)*2.39996323;vec3 q=textureLod(uTex,u+(R*r*vec2(cos(a),sin(a))+way*(fract(float(i)*.61803399+.5)-.5))/uRes,lod).rgb;float k=1.+.35*r;s+=q*k;n+=k;}
  o=vec4(mix(texelFetch(uTex,ivec2(gl_FragCoord.xy),0).rgb,s/n,smoothstep(.6,1.6,max(R,far))),0.);}`);
  // A crystal of an earlier phrase, out of focus.
  const SOFT = E.program(`uniform sampler2D uTex;uniform float uLod,uR,uDim;uniform vec3 uTone;in vec2 vU;out vec4 o;void main(){vec4 s=vec4(0.);for(int i=0;i<20;i++){float r=sqrt((float(i)+.5)/20.)*uR,a=float(i)*2.39996;s+=textureLod(uTex,vU+r*vec2(cos(a),sin(a)),uLod);}s/=20.;o=vec4(s.rgb*uTone,s.a*.30)*uDim;}`, `
uniform vec2 uMid,uCam,uView;uniform float uRoll,uTurn,uEdge;out vec2 vU;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vU=c*.62+.5;c*=uEdge*1.24;float a=uTurn;vec2 w=uMid+vec2(cos(a)*c.x-sin(a)*c.y,sin(a)*c.x+cos(a)*c.y)-uCam;w=vec2(cos(uRoll)*w.x-sin(uRoll)*w.y,sin(uRoll)*w.x+cos(uRoll)*w.y);gl_Position=vec4(w*uView,0.,1.);}`);

  // ---- What the tune builds. The one clock of a crystal is how far its arms have come: X runs from 0 to 1, and everything else follows from it.
  const phrases = []; for (let s = 0; s < K.cuts.length; s++) { const a = K.cuts[s] * BAR, z = (K.cuts[s + 1] ?? Math.ceil(Core.S.duration / BAR)) * BAR; for (let t = a; t < z - .1; t += PHRASE) phrases.push([t, Math.min(z, t + PHRASE)]); }
  const heard = (roles, a, z) => roles.filter(r => K.by[r]).flatMap((r, i) => K.by[r].notes.filter(n => n[0] >= a - .03 && n[0] < z - .25).map(n => ({t: n[0], d: n[1], p: n[2], v: n[3] / 127, i})));
  const rowsOf = [], build = (roles, [a, z], own) => {
    let l = heard(roles, a, z); if (l.length < 4) l = l.concat(heard(['hold', 'run', 'low'], a, z).map(n => ({...n, i: 9}))); l.sort((x, y) => x.t - y.t || x.i - y.i || y.v - x.v);
    // The clock. The first beat makes the plate shoot out, and then every beat pushes a little, and a rest pushes more.
    const n = Math.ceil((z - a) * 60) + 1, dt = (z - a) / (n - 1), pace = Array.from({length: n}, (_, i) => { const t = a + i * dt, rest = l.reduce((m, e) => Math.min(m, t >= e.t ? t - e.t : 9), 9); return .55 + .9 * K.hit('beat', t, 7) + .5 * ease((rest - .5) / 1); }), sum = pace.reduce((s, v) => s + v, 0);
    const way = [0]; for (let i = 1; i < n; i++) way.push(way[i - 1] + pace[i] / sum); const X = t => { const u = (t - a) / (z - a); if (u <= 0) return .085 + .02 * clamp((t - a) / 2 + 1); if (u >= 1) return 1 + .012 * (1 - Math.exp(-(t - z) * .5)); const x = u * (n - 1), i = Math.min(n - 2, Math.floor(x)); return .105 + .17 * (1 - Math.exp(-(t - a) * 3.2)) + .725 * mix(way[i], way[i + 1], x - i); };
    const pitches = l.map(e => e.p), lo = Math.min(...pitches), hi = Math.max(...pitches), high = p => hi > lo ? (p - lo) / (hi - lo) : .5;
    const core = mix(.12, .235, hash(own * 3.3)) * (l.length > 14 ? .75 : 1), twigs = [], plates = [[0, 1, core, .017]], gap = .052;
    let next = core * 1.1547 + .03; for (const e of l) { if (twigs.length === TWIGS) break; const at = X(e.t) + .006; if (at < next - .022) continue; const x = Math.max(at, next); if (x > .93) break; twigs.push({x, h: high(e.p), v: e.v, d: e.d}); next = x + gap; }
    const late = twigs.map((e, i) => { const before = e.x - (twigs[i - 1]?.x ?? core), after = (twigs[i + 1]?.x ?? 1.08) - e.x, room = Math.min(before, after, .16) * .866; const thin = e.h > .62, k = mix(.62, .96, e.h), w = Math.min(.046, room * mix(.45, .30, e.h) * (.80 + .22 * e.v)), most = Math.min(e.x * mix(.62, .95, e.h) - w, k * (1.02 - e.x) + .05);
      const end = !thin && most > .10 ? Math.min(room * .56, most * .42, .07) : 0, fine = thin && most > .13; return {a: [e.x, k, most, w], b: [Math.max(end, 0) * 1.16, fine ? Math.max(.040, Math.min(.058, most * .19)) : 0, after * .31, end]}; });
    // A chord closes a plate over the arm.
    for (const c of K.chords.filter(c => c.t > a + 1 && c.t < z - .8)) if (plates.length < PLATES) plates.push([X(c.t), .62, mix(.11, .22, hash(own + plates.length * 2.1)), .012]); if (hash(own * 7.7) > .35 && plates.length < PLATES) plates.push([.875, .80, .095 + .05 * hash(own * 1.3), .015]);
    // What the beats leave: a small step at each of them, higher where the music is loud. And how wide the arm is at each place.
    const height = new Float32Array(ROW), slope = new Float32Array(ROW), wide = new Float32Array(ROW), T = Array.from({length: ROW}, (_, i) => { const x = i / (ROW - 1) * 1.25; let lo_ = a, hi_ = z; for (let k = 0; k < 18; k++) { const m = (lo_ + hi_) / 2; X(m) < x ? lo_ = m : hi_ = m; } return lo_; });
    const marks = [...l.map(e => [X(e.t), .4 + .6 * e.v]), ...[0, 1, 2, 3].map(b => [X(a + b * BAR), .8])].sort((x, y) => x[0] - y[0]).filter((m, i, all) => !i || m[0] - all[i - 1][0] > .016);
    for (let i = 0; i < ROW; i++) { const x = i / (ROW - 1) * 1.25, t = T[i]; let h = 0; for (const [at, k] of marks) { const u = (x - at) / .0075; if (u > -3) h += .0019 * k * (u < 0 ? Math.exp(-u * u) : Math.exp(-u * .55)); } h += .0011 * Math.sin(x * 61 + own * 5) + .0008 * Math.sin(x * 143 + own * 3); height[i] = h; let s = 0; for (const r of ['line', 'answer', 'hold', 'low']) s += K.slow(r, t, .7); wide[i] = mix(.022, .046, clamp(s / 1.5)) * (1 + .12 * Math.sin(x * 23 + own * 9)); }
    for (let i = 0; i < ROW; i++) slope[i] = (height[Math.min(ROW - 1, i + 1)] - height[Math.max(0, i - 1)]) / (2 * 1.25 / (ROW - 1));
    const row = rowsOf.push(Float32Array.from({length: ROW * 4}, (_, i) => [height, slope, wide, wide][i & 3][i >> 2])) - 1, pad = (list, n) => new Float32Array(Array.from({length: n}, (_, i) => list[i] ?? [9, 1, 0, 0]).flat());
    return {X, a, z, own, row, n: late.length, m: plates.length, twig: pad(late.map(e => e.a), TWIGS), more: pad(late.map(e => e.b), TWIGS), plate: pad(plates, PLATES)};
  };
  // Where the crystals lie. In the fullest passages every voice grows one of its own.
  const TUNE = ['line', 'answer', 'chord'], full = phrases.map(([a, z]) => K.full((a + z) / 2)), top = Math.max(...full), sites = []; let at = [0, 0], head = .35, turnOf = 0;
  phrases.forEach((p, q) => { const own = hash(q * 1.37 + 2) * 9, kind = full[q] > Math.max(.75, top - .02) ? 'many' : (turnOf++ % 2 ? 'arm' : 'whole'), one = {...build(TUNE, p, own), at, size: 1, turn: hash(q * 4.1) * 1.05, q}, all = [one];
    if (kind === 'many') [['answer'], ['chord', 'run'], ['low', 'hold']].forEach((r, i) => { const g = head + 1.15 + i * 2.05 + .3 * hash(q + i * 3), size = [.70, .52, .62][i], far = .98 + size * .86; all.push({...build(r, p, own + 1.7 * (i + 1)), at: [at[0] + far * Math.cos(g), at[1] + far * .92 * Math.sin(g)], size, turn: hash(q * 2.3 + i) * 1.05, q}); });
    sites.push({kind, one, all, p}); head += (hash(q * 5.3) - .5) * 1.5; const step = 2.9; at = [at[0] + step * Math.cos(head), at[1] + step * Math.sin(head)]; });
  // Those of earlier phrases lie behind it. Before there are any, the last ones of the song take their place.
  sites.forEach((s, i) => { s.behind = [0, 1, 2, 3].map(k => { const g = hash(i * 2.9 + 1) * 6.28 + k * 1.75 + .5 * hash(i + k * 7.1), size = .42 + .42 * hash(i * 1.7 + k * 3.3), far = (s.kind === 'many' ? 1.55 : 1.18) + size * .75; return {at: [s.one.at[0] + far * Math.cos(g) * 1.25, s.one.at[1] + far * Math.sin(g)], size, turn: hash(i * 5.1 + k) * 1.05, deep: .10 + .35 * hash(i * 3.1 + k * 1.9), of: (i - 1 - k + sites.length * 4) % sites.length}; }); });
  const rows = E.texture(ROW, rowsOf.length, gl.RGBA32F, gl.RGBA, gl.FLOAT, new Float32Array(rowsOf.flatMap(r => [...r])));
  const T = Kit.sized((w, h) => ({deep: E.target(w / 2, h / 2), ground: E.target(w, h), out: mipped(E.target(w, h)), seen: E.target(w, h)})), quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  let key = [-.55, .835]; const values = c => ({uTwig: c.twig, uMore: c.more, uPlate: c.plate, uTwigs: c.n, uPlates: c.m, uRow: (c.row + .5) / rowsOf.length, uOwn: c.own, uRows: rows});
  // The finished crystals once, small, for everything that is out of focus.
  let made = ''; const SPRITE = 384, sprites = sites.map(() => E.target(SPRITE, SPRITE));
  const prepare = light => { made = place(); key = [Math.cos(own.from * Math.PI / 180), Math.sin(own.from * Math.PI / 180)]; strands(wool, {uTile: 1, uField: [0, 0, 1, 1], uCam: [0, 0], uView: [1, 1], uSpan: [.5, .2], uRoll: 0, uWide: .0032, uLens: 0, uSeed: 3.7, uWool: light.wool, uLamp: light.air.map(v => v * 1.6)}, 900 * 9, true); mipped(wool);
    sprites.forEach((s, i) => { const c = sites[i].one; gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo); gl.viewport(0, 0, SPRITE, SPRITE); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); SHOW.set({...values(c), uRes: [SPRITE, SPRITE], uX: 1, uLooks: 9, uRound: .010, uTilt: [.03, .02], uKey: key, uLamp: light.key, uFill: light.fill, uWarm: light.warm, uPx: 2.48 / SPRITE, uTurn: 0, uGap: 0, uFlat: 1, uWool: light.wool.map(v => v * (light.clear ?? 0)), uMid: [0, 0], uCam: [0, 0], uView: [1 / 1.24, 1 / 1.24], uRoll: 0, uEdge: 1.24}); quad(); mipped(s); }); };

  // ---- The lens. It frames a whole crystal, follows the tip of one arm, or takes in several at once, and moves on with the phrase.
  const frame = (i, t, wide) => { const s = sites[i], c = s.one, [a, z] = s.p, u = clamp((t - a) / (z - a), -.08, 1.08), v = ease(u), fit = 1 / Math.min(1, wide * .92), soft = [-.6, -.3, 0, .3, .6].reduce((m, d) => m + c.X(t + d), 0) / 5, g = hash(i * 3.9) * 6.28;
    if (s.kind === 'arm') { const n = [0, 1, 2, 3, 4, 5].map(k => c.turn + k * Math.PI / 3).sort((x, y) => Math.cos(y - .5) - Math.cos(x - .5))[0], half = (.44 - .15 * ease(u / .4) + .12 * ease((u - .45) / .55)) * fit, far = Math.max(.02, soft - .02 - .36 * half * Math.min(wide, 1.8)); return {x: c.at[0] + far * Math.cos(n), y: c.at[1] + far * Math.sin(n), half, roll: .10 * (v - .5), focus: [Math.cos(n - c.turn), Math.sin(n - c.turn), soft - .06, .055 * ease(u / .35)]}; }
    const many = s.kind === 'many', half = many ? mix(.62, 1.40, v) : mix(.34, 1.0, ease(u * .92 + .04)); return {x: c.at[0] + .16 * half * Math.cos(g) * Math.min(1, wide), y: c.at[1] + .05 * half * Math.sin(g), half: half * fit, roll: (i % 2 ? 1 : -1) * .09 * (u - .5)}; };
  // The move to the next crystal begins a little before its phrase does.
  const now = t => { let q = 0; while (q + 1 < sites.length && sites[q + 1].p[0] <= t + 1e-3) q++; return q; };
  const camera = (t, wide) => { const q = now(t), go = q + 1 < sites.length && t > sites[q].p[1] - 1.1 ? q : t < sites[q].p[0] + .9 && q > 0 ? q - 1 : -1, e = go < 0 ? 0 : ease((t - (sites[go].p[1] - 1.1)) / 2), A = frame(go < 0 ? q : go, t, wide), Z = go < 0 ? A : frame(go + 1, t, wide);
    return {go, e, A, Z, cam: [mix(A.x, Z.x, e), mix(A.y, Z.y, e)], half: Math.exp(mix(Math.log(A.half), Math.log(Z.half), e)) * (1 + .95 * Math.sin(Math.PI * e) ** 2), roll: mix(A.roll, Z.roll, e)}; };
  return {fps: 60, draw(t, w, h) {
    const light = chosen(); if (made !== place()) prepare(light);
    const B = T(w, h), wide = w / h, q = now(t);
    const {go, e, A, Z, cam, half, roll} = camera(t, wide), was = camera(t - .01, wide), last = sites.length - 1, view = [1 / (half * wide), 1 / half], px = 2 * half / h;
    const kick = K.hit('beat', t, 6), {i: ci, age} = K.chord(t), lean = k => .5 * (hash(K.chords[k].set.reduce((s, x) => s + x.pc * 3.1, 0)) - .5), swing = mix(lean(Math.max(0, ci - 1)), lean(ci), ease(age / 1.6)), round = swing + own.walk * t * Math.PI / 180, turnKey = [key[0] * Math.cos(round) - key[1] * Math.sin(round), key[0] * Math.sin(round) + key[1] * Math.cos(round)], lamp = light.key.map(v => v * (1 + .10 * kick));
    const away = c => Math.hypot(c.at[0] - cam[0], c.at[1] - cam[1]), about = sites.slice(Math.max(0, q - 1), q + 2).flatMap(s => s.all).sort((x, y) => away(x) - away(y)), shown = about.filter(c => away(c) < Math.hypot(half * wide, half) + c.size * 1.25).slice(0, 8);
    const shade = shown.flatMap(c => [c.at[0] - turnKey[0] * .10, c.at[1] - turnKey[1] * .10, c.size * c.X(t) * .85, .55]); while (shade.length < 32) shade.push(0);
    E.pass(GROUND, {uTex: wool, uCam: cam, uView: view, uKey: turnKey, uRoll: roll, uFar: .80, uLod: clamp(Math.log2(.030 / Math.max(px, .0004)) * .3 + 3.1, 1, 5), uShade: shade, uTone: light.wool, uPool: [cam[0] - turnKey[0] * half * .55 + half * .25, cam[1] - turnKey[1] * half * .45, half * 1.05, 5.0]}, B.deep);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindFramebuffer(gl.FRAMEBUFFER, B.deep.fbo); gl.viewport(0, 0, B.deep.w, B.deep.h);
    for (let i = Math.max(0, q - 1); i <= Math.min(last, q + 1); i++) for (const b of sites[i].behind) { const near_ = b.at.map((v, k) => cam[k] + (v - cam[k]) * (1 - b.deep)); if (Math.hypot(near_[0] - cam[0], near_[1] - cam[1]) > Math.hypot(half * wide, half) + b.size * 1.9) continue; SOFT.set({uTex: sprites[b.of], uLod: 2.4, uR: .020 + .05 * b.deep, uDim: .62, uTone: light.soft, uMid: near_, uCam: cam, uView: view, uRoll: roll, uTurn: b.turn, uEdge: b.size}); quad(); }
    gl.disable(gl.BLEND); E.pass(COPY, {uTex: B.deep}, B.ground);
    const hair = {uTile: 0, uCam: cam, uView: view, uRoll: roll, uWool: light.wool.map(v => v * 1.5), uLamp: light.air.map(v => v * 1.9)};
    for (const c of about) { const o = c.size * 1.25; if (away(c) < Math.hypot(half * wide, half) * 1.4 + o * 1.5 + 1.3) strands(B.ground, {...hair, uField: [c.at[0] - o, c.at[1] - o, 2 * o, 2 * o], uSpan: [1.5, -.75], uWide: .0062, uLens: .20, uSeed: c.own + 1.1}, c.size === 1 ? 34 : 10, false); }
    E.pass(COPY, {uTex: B.ground}, B.out);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.viewport(0, 0, w, h);
    for (const c of shown) { const x = c.X(t), old = clamp((t - c.z + .6) / 2.2);
      SHOW.set({...values(c), uTex: B.ground, uRes: [w, h], uLooks: w * h > 1.2e6 ? 6 : 9, uX: x, uRound: .0012 + .009 * ease(old), uTilt: [.10 * (hash(c.own) - .5) + .05 * swing, .10 * (hash(c.own + 2) - .5)], uKey: turnKey, uLamp: lamp, uFill: light.fill, uWarm: light.warm, uPx: px / c.size, uTurn: c.turn + roll, uGap: .16, uFlat: 0, uWool: light.wool, uMid: c.at.map((v, k) => (v - cam[k]) / c.size), uCam: [0, 0], uView: view.map(v => v * c.size), uRoll: roll, uEdge: x * 1.06 + .05}); quad(); }
    gl.disable(gl.BLEND);
    const main = i => sites[i]?.one, aim = [[main(go < 0 ? q : go), A, 1 - e], [go < 0 ? null : main(go + 1), Z, e]], places = [], tips = [];
    for (const c of shown) { const [, f, k] = aim.find(([m]) => m && (m === c || m.q === c.q)) ?? [null, null, 0], tip = f && c === main(c.q) ? f.focus : null, a = c.turn; places.push(...c.at, c.size, .030 * (1 - ease(k)) + (c.size < 1 ? .006 : 0)); tips.push(...(tip ? [Math.cos(a) * tip[0] - Math.sin(a) * tip[1], Math.sin(a) * tip[0] + Math.cos(a) * tip[1], tip[2], tip[3]] : [1, 0, 0, .006])); }
    while (places.length < 32) { places.push(0); tips.push(0); }
    // What moves fast is drawn out along its way, for as long as a shutter would be open.
    const step = [cam[0] - was.cam[0], cam[1] - was.cam[1]].map(v => v * SHUTTER / .01), way = [(Math.cos(roll) * step[0] - Math.sin(roll) * step[1]) * view[0] / 2, (Math.sin(roll) * step[0] + Math.cos(roll) * step[1]) * view[1] / 2];
    gl.bindTexture(gl.TEXTURE_2D, B.out.tex); gl.generateMipmap(gl.TEXTURE_2D);
    E.pass(FOCUS, {uTex: B.out, uCam: cam, uView: view, uRoll: roll, uMost: .028, uWay: way, uZoom: (1 - was.half / half) * SHUTTER / .01, uAt: places, uTip: tips}, B.seen);
    return {tex: B.seen, bloom: .06, gain: 1.7, vig: .30, pale: 0, grain: .016, sharp: 0};
  }};
}};
