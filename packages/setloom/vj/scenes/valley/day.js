/* SPDX-License-Identifier: AGPL-3.0-only */
// The weather and the light: early morning, the rain has just passed. The sun stands low on the left and shines in under the edge of the clouds, so that a band of light lies across the valley
// and the rest is in cool shade. Four things are worked out here and read by everything that is drawn, so that all of it belongs to one picture:
//   uSky     the clouds, marched once through a solid of noise and kept as a panorama
//   uCloud   where the sun reaches the ground between the clouds
//   uLight   for every place on the ground how much sun gets past trees and slopes, and how much sky it sees
//   uAir     the mist between the eye and every place in view, new in every picture. It is asked at the distance of the thing itself, so no edge has a halo.
globalThis.Day = (() => {
  const {V} = Tree, D = Math.PI / 180, SUN = (() => { const az = -72 * D, el = 11.5 * D; return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]; })(), vec = v => `vec3(${v.map(x => x.toFixed(6)).join()})`, B = Land.BOX, AIR = {n: [128, 72, 40], across: 8, near: .6, far: 1500}, SKY = {wide: 150, low: -1, high: 50}, CLOUD = {x: -700, z: -1500, w: 1400, d: 1600};
  const HEAD = 'precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;precision highp sampler2DShadow;\nuniform mat4 projectionMatrix,viewMatrix;uniform vec3 cameraPosition;\n';
  const BASE = `
const vec3 SUN=${vec(SUN)},SUNLIGHT=vec3(5.3,3.95,2.35);
float hash(float n){return fract(sin(n*127.1+11.7)*43758.5453);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
`;
  // One clock for everything: `uT` is the second of the song, and everything that grows knows the second in which it was born. uBorn says for the ground when its turf came, how much of its
  // height is a slope that rises, when that happened, and when the water arrived.
  const GLSL = `${BASE}
uniform sampler2D uBorn,uSkyGrey,uSkyClear;uniform vec4 uDay,uPage,uKick[3];uniform vec2 uFrom,uMood;uniform float uWet,uWind,uT;
const vec3 PAGE=vec3(1.17,1.16,1.12);
// Quick at first, then slower and slower.
float grown(float age,float span){return age<=0.?0.:1.-exp(-3.6*age/span);}
vec4 born(vec2 p){return textureLod(uBorn,(p-vec2(${B.x}.,${B.z}.))/vec2(${B.w}.,${B.d}.),0.);}
float sunk(vec4 b){return b.g*(1.-grown(uT-b.b,9.));}
// What is new is still as pale as the page, and its colour comes with time.
vec3 fresh(vec3 c,float age,float span){return mix(PAGE*mix(.13*uDay.w,.80,uPage.y),c,mix(1.,smoothstep(-.12,1.,age/span),.92));}
// A young plant is pale green.
vec3 young(vec3 c,float age,float span){return mix(PAGE*vec3(.70,.82,.50)*mix(.22*uDay.w,1.,uPage.y),c,mix(1.,smoothstep(-.25,1.,age/span),.92));}
uniform sampler2D uLand,uLight,uCloud,uSky,uAir;uniform mat4 uInto;uniform vec4 uEye,uBloom;
// The ground under a place: how high, how far from the edge of the water, how much gravel, and which way the brook runs.
vec4 land(vec2 p){return textureLod(uLand,(p-vec2(${B.x}.,${B.z}.))/vec2(${B.w}.,${B.d}.),0.);}
// Mist that lies in the bed until the water comes, and along the edge of what has grown so far, so that ground never ends but goes over into white.
float lying(vec2 p){if(uPage.w>.5||uT<8.)return 0.;vec4 b=born(p);float n=noise(p*.8)-.5,dry=1.-smoothstep(-1.,5.,uT-b.a);return smoothstep(8.,17.,uT)*max(dry*.96*smoothstep(mix(3.3,8.5,smoothstep(9.,20.,distance(p,uEye.xz))),.3,land(p).g+n*1.6),(1.-smoothstep(.0,5.,uT-b.r+n*2.))*.9*smoothstep(4.,14.,distance(p,uEye.xz)));}
vec3 white(){return PAGE*mix(.62*uDay.w,.94,uPage.y);}
// Where the flowers of the great wave stand: white ones and yellow ones in drifts of their own.
vec2 drifts(vec2 p){return vec2(smoothstep(.47,.64,noise(p*.15+3.)*.62+noise(p*.46+9.)*.38),smoothstep(.45,.64,noise(p*.12+41.)*.62+noise(p*.40+23.)*.38));}
vec2 lit(vec2 p){vec2 u=(p-vec2(${B.x}.,${B.z}.))/vec2(${B.w}.,${B.d}.);return any(greaterThan(abs(u-.5),vec2(.499)))?vec2(1.):mix(vec2(1.),textureLod(uLight,u,0.).rg,vec2(uDay.z,1.));}
// Whether the sun comes through the clouds here. What stands higher is on the ray that ends farther on.
float cloud(vec3 p){vec2 q=p.xz-SUN.xz*(p.y-1.)/SUN.y;return textureLod(uCloud,(q-vec2(${CLOUD.x}.,${CLOUD.z}.))/vec2(${CLOUD.w}.,${CLOUD.d}.),0.).r*uDay.y*uDay.x+(1.-uDay.y)*uDay.x;}
uniform sampler2D uWild;
// What grows at a place: how tall, how many seed heads, how red they are, and how far the rain has pressed it down.
vec4 wild(vec2 p){return textureLod(uWild,(p-vec2(${B.x}.,${B.z}.))/vec2(${B.w}.,${B.d}.),0.);}
vec3 sky(vec3 d,float soft){vec2 u=vec2(atan(d.x,-d.z)*57.29578/${SKY.wide}.+.5,(asin(clamp(abs(d.y),0.,1.))*57.29578-(${SKY.low}.))/${(SKY.high - SKY.low).toFixed(1)});vec3 c=vec3(0.);if(uMood.y>0.)c+=uMood.y*textureLod(uSky,u,soft).rgb;if(uMood.x>0.)c+=uMood.x*textureLod(uSkyGrey,u,soft).rgb;float k=1.-uMood.x-uMood.y;if(k>.001)c+=k*textureLod(uSkyClear,u,soft).rgb;return c;}
// The light of all of the sky on a surface that faces n: grey and cool from above, warm from where the clouds end, and a little green from the meadow.
vec3 dome(vec3 n){return mix(uDay.w*(mix(vec3(.105,.125,.075),vec3(.40,.475,.555),smoothstep(-1.,1.,n.y))+vec3(.27,.215,.150)*max(dot(n,normalize(vec3(SUN.x,.12,SUN.z)))*.6+.4,0.)*mix(1.,.25,uMood.x)),PAGE*(.52+.16*n.y),uPage.y*.8);}
// What is left of a colour seen through the air between the eye and p. uEye.w is -1 for the picture in the water, which is seen from the same place through the surface.
vec3 air(vec3 c,vec3 p){p.y*=uEye.w;vec4 q=uInto*vec4(p,1.);float d=distance(p,uEye.xyz);vec2 u=clamp(q.xy/max(q.w,.01)*.5+.5,vec2(${(.5 / AIR.n[0]).toFixed(6)},${(.5 / AIR.n[1]).toFixed(6)}),vec2(${(1 - .5 / AIR.n[0]).toFixed(6)},${(1 - .5 / AIR.n[1]).toFixed(6)}));float z=clamp(log(max(d,${AIR.near})/${AIR.near})*${(AIR.n[2] / Math.log(AIR.far / AIR.near)).toFixed(5)}-.5,0.,${AIR.n[2] - 1}.),k=floor(z);const vec2 N=vec2(${AIR.across}.,${AIR.n[2] / AIR.across}.);float m=min(k+1.,${AIR.n[2] - 1}.);
  vec4 a=mix(textureLod(uAir,(vec2(mod(k,N.x),floor(k/N.x))+u)/N,0.),textureLod(uAir,(vec2(mod(m,N.x),floor(m/N.x))+u)/N,0.),z-k);return c*a.a+a.rgb;}
// The page where nothing grows yet: white ground, with just enough shape to stand on.
vec3 paper(vec3 n,vec3 p){vec3 lit_=vec3(.80)*(dome(n)*1.15+SUNLIGHT*cloud(p)*max(dot(n,SUN),0.)*.55);return mix(min(lit_,PAGE),PAGE*(.79+.16*n.y+.05*dot(n,SUN)),min(1.,uPage.y*1.3));}
// How sharp a thing at this distance is, as in \`willow/air.js\`: kept in alpha for the lens.
uniform vec3 uFocus;
float sharp(float d){float c=uFocus.y*(1.-uFocus.x/max(d,.05))/.0014,s=1./(1.+c*c);return c<0.?2.-s:s;}
`;
  // A solid of noise that repeats: soft billows in red, small ones in green, wisps in blue.
  const SOLID = `precision highp float;precision highp int;uniform float uSlice;in vec2 vUv;out vec4 o;
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 rnd(ivec3 i,int n,int s){i=((i%n)+n)%n;return vec3(pcg(uvec3(i+s*77)))/4294967295.;}
float value(vec3 p,int n,int s){vec3 f=floor(p);ivec3 i=ivec3(f);f=p-f;f=f*f*f*(f*(f*6.-15.)+10.);float r=0.;for(int k=0;k<8;k++){ivec3 o=ivec3(k&1,k>>1&1,k>>2);vec3 w=mix(1.-f,f,vec3(o));r+=w.x*w.y*w.z*rnd(i+o,n,s).x;}return r;}
float cells(vec3 p,int n,int s){vec3 f=floor(p);ivec3 i=ivec3(f);f=p-f;float d=9.;for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec3 o=ivec3(x,y,z);vec3 v=vec3(o)+rnd(i+o,n,s)-f;d=min(d,dot(v,v));}return 1.-min(sqrt(d),1.);}
void main(){vec3 p=vec3(vUv,uSlice);float v=0.,a=.5;int n=4;for(int i=0;i<4;i++){v+=a*value(p*float(n),n,i);n*=2;a*=.5;}v/=.9375;float w=.6*cells(p*4.,4,9)+.28*cells(p*8.,8,10)+.12*cells(p*16.,16,11),x=.55*cells(p*8.,8,12)+.30*cells(p*16.,16,13)+.15*cells(p*28.,28,14),y=.5*value(p*8.,8,15)+.3*value(p*16.,16,16)+.2*value(p*32.,32,17);o=vec4(clamp(v*.62+w*.50-.06,0.,1.),x,y,w);}`;
  // The clouds. A deck with a ragged lower side lies over the valley and ends some kilometres away on the left, where the bright morning stands behind it. Kilometres here.
  const CLOUDS = `precision highp float;precision highp sampler3D;uniform sampler3D uSolid;uniform float uShift;in vec2 vUv;out vec4 o;${BASE}
const float LOW=.78,HIGH=2.3;
vec4 at(vec3 p,float l){return textureLod(uSolid,p,l);}
float deck(vec2 p){if(uShift>5.)return .55+.45*smoothstep(-.2,.2,fbm(p*.62+4.)-.47);if(uShift<-5.)return 0.;float n=fbm(p*.62+4.+uShift)-.47,m=fbm(p*1.9+1.+uShift)-.47,edge=mix(7.0,13.0,smoothstep(-3.4,4.6,p.x));return smoothstep(edge+.9,edge-1.1,length(p)+n*4.6+m*1.6);}
float rolls(vec2 p){vec2 q=vec2(p.x*.85+p.y*.52,p.y*.85-p.x*.52);float a=fbm(q*vec2(1.5,.62)+3.+uShift),b=1.-abs(2.*fbm(q*vec2(2.6,1.2)+a*1.4+8.)-.94);return .62*a+.38*b;}
float dens(vec3 p,bool fine){float cover=deck(p.xz),thin=uShift>5.?0.:1.-smoothstep(.25,.95,cover),h=(p.y-LOW-.62*(rolls(p.xz)-.30)*(1.-.75*thin)-.34*thin)/(HIGH-LOW);if(h<0.||p.y>mix(HIGH,LOW+.55,thin))return 0.;vec3 q=vec3(p.x*.15+p.z*.05,p.y*.26,p.z*.19-p.x*.04);vec4 n=at(q,0.);float big=at(vec3(p.x*.047+.3,.37,p.z*.047+.1),0.).r;
  float base=n.r*.62+big*.50,need=mix(.90,.30,cover)+.20*h,d=clamp((base-need)/.24,0.,1.)*smoothstep(0.,.10+.12*n.a,h)*smoothstep(1.,.55,h);if(fine&&d>0.){vec4 m=at(q*4.3+.2,0.);d=clamp(d-(1.-d*(1.-.6*thin))*(.42+.55*thin)*((1.-m.g)+1.05*(m.b-.35)),0.,1.);if(thin>.05&&d>0.){vec4 f=at(q*11.+.7,0.);d=clamp(d-thin*.55*(1.-f.g),0.,1.);}d*=1.-.45*thin;}return d;}
void main(){float az=(vUv.x-.5)*${SKY.wide}./57.29578,el=(${SKY.low}.+vUv.y*${(SKY.high - SKY.low).toFixed(1)})/57.29578;vec3 d=vec3(sin(az)*cos(el),sin(max(el,.004)),-cos(az)*cos(el));float into=clamp(dot(d,SUN),0.,1.),up=max(d.y,0.),side=clamp(dot(normalize(d.xz),normalize(SUN.xz)),-1.,1.)*.5+.5;
  // Behind the clouds the sky is already clear, pale and warm where it is low.
  vec3 c=mix(mix(vec3(.60,.62,.60),vec3(1.12,.88,.60),pow(side,2.2)),vec3(.235,.355,.49),1.-exp(-up*4.6));c+=vec3(1.,.70,.40)*(.30*pow(into,5.)+.7*pow(into,40.));
  // Thin high cloud there, drawn out by the wind.
  {vec2 p=d.xz/max(up+.05,.05);float s=fbm(p*vec2(.50,1.7)+fbm(p*.8)*1.2+7.),v=smoothstep(.46,.86,s)*smoothstep(.02,.10,up);c=mix(c,mix(vec3(.62,.62,.64),vec3(1.30,1.05,.80),.35+.65*side),v*.60);}
  float t0=LOW/max(d.y,.02),t1=min(HIGH/max(d.y,.02),t0+9.),T=1.;vec3 L=vec3(0.);if(t0<34.){const int N=72;float by=(t1-t0)/float(N),shift=hash(gl_FragCoord.xy);for(int i=0;i<N;i++){vec3 p=d*(t0+(float(i)+shift)*by);float m=dens(p,true);if(m<=.004)continue;
      float s=0.;for(int k=0;k<6;k++){float q=.10+.17*float(k*k);s+=dens(p+SUN*q,k<3)*(.17+.34*float(k));}
      float h=(p.y-LOW)/(HIGH-LOW),sun=(exp(-s*6.)*.8+exp(-s*1.5)*.2)*(1.-.6*exp(-m*7.))*1.5;vec3 e=vec3(2.6,1.80,1.10)*sun*(.60+1.5*pow(into,6.))+mix(vec3(.048,.063,.086),vec3(.25,.29,.345),clamp(h*1.5,0.,1.))*(.42+.95*(1.-m))*(.62+.9*rolls(p.xz*1.7+2.))+vec3(.115,.078,.046)*exp(-h*9.)*pow(side,1.5);
      float a=1.-exp(-m*by*7.5);L+=T*a*e;T*=1.-a;if(T<.01)break;}
    // The farther away a cloud is, the more air stands before it.
    float haze=1.-exp(-max(t0-3.,0.)*.030);vec3 veil=mix(vec3(.34,.40,.46),vec3(.98,.78,.56),pow(side,2.4));L=mix(L,veil*(1.-T),haze);}
  c=c*T+L;
  // Rain still falls from the clouds on the right.
  {float a=az*57.29578,f=max(smoothstep(3.,16.,a)*smoothstep(52.,30.,a),.75*smoothstep(-11.,-4.,a)*smoothstep(9.,1.,a)*smoothstep(.02,.12,up)),s=.70+.35*noise(vec2(a*.42-up*9.,up*2.))+.10*(noise(vec2(a*2.1-up*40.,up*3.))-.5);c=mix(c,vec3(.170,.205,.245),f*s*smoothstep(.30,.05,up)*.60);}
  o=vec4(c,1.);}`;
  // Where the sun reaches the ground. The band across the middle is composed. What lies behind it is chance.
  const PATCHES = `precision highp float;in vec2 vUv;out vec4 o;${BASE}void main(){vec2 p=vec2(${CLOUD.x}.,${CLOUD.z}.)+vUv*vec2(${CLOUD.w}.,${CLOUD.d}.);float d=-p.y,n=fbm(p*.013+2.)-.47,m=fbm(p*.045+9.)-.47;
  float band=smoothstep(27.,40.,d+n*34.+m*12.-.10*p.x)*smoothstep(128.,98.,d+n*70.+m*20.+.25*p.x),far=smoothstep(.47,.60,fbm(vec2(p.x*.0062,p.y*.0036)+1.7)+.04*smoothstep(0.,-300.,p.x))*smoothstep(170.,260.,d);
  o=vec4(clamp(max(band*(1.-.45*smoothstep(.02,.16,m)),far),0.,1.));}`;
  // The mist. Each slice of the volume is the way from the eye to one distance, with eighteen steps that are shorter near the eye. The slices lie side by side in one picture, because the GPU
  // needs longer to change from one target to the next than to fill them all.
  const AIR_ = `${HEAD}${GLSL}uniform sampler3D uSolid;uniform mat4 uRay;uniform float uMist;out vec4 o;
void main(){vec2 at=floor(gl_FragCoord.xy/vec2(${AIR.n[0]}.,${AIR.n[1]}.)),uv=fract(gl_FragCoord.xy/vec2(${AIR.n[0]}.,${AIR.n[1]}.));float slice=(at.y*${AIR.across}.+at.x+.5)/${AIR.n[2]}.;vec4 h=uRay*vec4(uv*2.-1.,1.,1.);vec3 w=normalize(h.xyz/h.w),e=uEye.xyz;float D=${AIR.near}*pow(${(AIR.far / AIR.near).toFixed(1)},slice),T=1.,was=0.,into=clamp(dot(w,SUN),0.,1.);vec3 L=vec3(0.);
  vec3 cool=uDay.w*mix(vec3(.330,.405,.480),mix(vec3(.62,.56,.47),vec3(.35,.42,.48),uMood.x),pow(clamp(dot(normalize(w.xz),normalize(SUN.xz))*.5+.5,0.,1.),4.5)),warm=vec3(1.62,1.18,.74)*(.42+1.7*into*into*into);
  for(int i=0;i<18;i++){float far=D*pow((float(i)+1.)/18.,1.7),by=far-was,t=was+by*.5;was=far;vec3 p=e+w*t;float y=abs(p.y);bool here=all(lessThan(abs((p.xz-vec2(${B.x + B.w / 2}.,${B.z + B.d / 2}.))/vec2(${B.w / 2}.,${B.d / 2}.)),vec2(.98)));float g=here?max(land(p.xz).r,0.):4.,a=max(y-g,0.),from=length(p.xz);
    vec3 q=vec3(p.x+uT*.35,y*2.2,p.z+uT*.12);float bank=textureLod(uSolid,q/vec3(150.,90.,110.),0.).r*.65+textureLod(uSolid,q/vec3(47.,40.,38.),0.).b*.35,wisp=smoothstep(.40,.66,bank),deep=smoothstep(58.,150.,from);
    float low=max(g-1.,0.),m=.00026*exp(-y/75.)+uMist*(deep*(.021*wisp*exp(-a/3.4)*exp(-low*.16)+.0042*exp(-y/20.))+.0012*exp(-a/2.));// The page is mist too, only so thick that nothing is behind it.
    float k=smoothstep(.10,.75,t/uPage.x)/uPage.x,s=exp(-(m+k)*by);L+=T*(1.-s)*(m*(cool+warm*cloud(vec3(p.x,y,p.z))*(here?mix(.45,1.,lit(p.xz).r):1.))+k*PAGE*uPage.z)/max(m+k,1e-7);T*=s;}
  o=vec4(L,T);}`;

  // The clouds take the longest, so they are drawn in strips with a pause after each.
  async function make(renderer, pass, {land, born, from, pause = () => {}, sky = [3072, 1024]}) {
    const flat = (w, h, more) => new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...more}), solid = new THREE.WebGL3DRenderTarget(64, 64, 64, {type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false}); solid.texture.wrapR = solid.texture.wrapS = solid.texture.wrapT = THREE.RepeatWrapping;
    const a = pass.material(SOLID, {uSlice: {value: 0}}); for (let k = 0; k < 64; k++) { a.uniforms.uSlice.value = (k + .5) / 64; pass.draw(a, solid, k); } await pause();
    const b = pass.material(CLOUDS, {uSolid: {value: solid.texture}, uShift: {value: 0}}), domes = []; for (const [shift, [w, h], strips] of [[1.9, sky, 8], [9, [1536, 512], 3], [-9, [1536, 512], 1]]) { const dome = flat(w, h, {generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter}); domes.push(dome); b.uniforms.uShift.value = shift; dome.scissorTest = true; for (let k = 0; k < strips; k++) { dome.scissor.set(0, Math.floor(k * h / strips), w, Math.ceil(h / strips)); dome.texture.generateMipmaps = k === strips - 1; pass.draw(b, dome); renderer.getContext().flush(); await pause(); } }
    const patches = flat(512, 512), c = pass.material(PATCHES, {}); pass.draw(c, patches); const volume = flat(AIR.n[0] * AIR.across, AIR.n[1] * AIR.n[2] / AIR.across); a.dispose(); b.dispose(); c.dispose();
    const shared = {uLand: {value: land.map}, uWild: {value: land.growth}, uLight: {value: null}, uCloud: {value: patches.texture}, uSky: {value: domes[0].texture}, uSkyGrey: {value: domes[1].texture}, uSkyClear: {value: domes[2].texture}, uBorn: {value: born}, uFrom: {value: new THREE.Vector2(...from)}, uDay: {value: new THREE.Vector4(1, 1, 1, 1)}, uPage: {value: new THREE.Vector4(1e6, 0, 1, 0)}, uBloom: {value: new THREE.Vector4(0, 0, 0, 0)}, uMood: {value: new THREE.Vector2(0, 1)}, uWet: {value: 1}, uWind: {value: 1}, uKick: {value: [0, 1, 2].map(() => new THREE.Vector4())}, uAir: {value: volume.texture}, uInto: {value: new THREE.Matrix4()}, uEye: {value: new THREE.Vector4()}, uT: {value: 0}, uFocus: {value: new THREE.Vector3(1, 0, 0)}};
    const mist = pass.material(AIR_, {...shared, uAir: {value: null}, uSolid: {value: solid.texture}, uRay: {value: new THREE.Matrix4()}, uMist: {value: 1}});
    return {shared, solid: solid.texture, fill(camera, thick = 1) { const u = mist.uniforms; u.uMist.value = thick; u.uRay.value.multiplyMatrices(camera.matrixWorld.clone().setPosition(0, 0, 0), camera.projectionMatrixInverse); pass.draw(mist, volume); },
      free() { for (const x of [solid, ...domes, patches, volume, mist]) x.dispose(); }};
  }
  return {SUN, HEAD, BASE, GLSL, make, vec, D};
})();
