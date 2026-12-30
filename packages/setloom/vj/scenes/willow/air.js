/* SPDX-License-Identifier: AGPL-3.0-only */
// The weather and the light: one early morning. A low sun behind thin mist, a pale sky, and a far shore of trees that the mist has nearly taken. Everything that is drawn asks the same
// few functions for its light, so that near and far belong to one picture.
// How much sun and sky come through the crown is worked out once, on the GPU, in a small volume around the tree. Leaves, bark, grass, ground, mist and the shafts in it all read that
// volume, so a dark place in the crown is dark for everything behind it. The holes between the leaves are one pattern that runs along the rays of the sun: where it lets a fleck fall on the
// grass, a shaft hangs in the air above, and a gust that moves the crown moves both.
// The idea of light by mass and of holes that line up with the sun was learned from anime-meadow by Andrew DiZenzo (MIT). No code of it is used.
globalThis.Air = (() => {
  const SUN = (() => { const az = -101 * Math.PI / 180, el = 17 * Math.PI / 180; return [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)]; })();
  const {V} = Tree, vec = v => `vec3(${v.map(x => x.toFixed(6)).join()})`, ACROSS = V.norm(V.cross(SUN, [0, 1, 0])), UPWARDS = V.cross(ACROSS, SUN), GRID = {lo: [-13, -.5, -13], n: [52, 34, 52], cell: .5};
  const HEAD = `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
uniform mat4 projectionMatrix,viewMatrix;uniform vec3 cameraPosition;`;
  const BASE = `
const vec3 SUN=${vec(SUN)},SUNLIGHT=vec3(3.6,3.08,2.12);
float hash(float n){return fract(sin(n*127.1+11.7)*43758.5453);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
// The sky without the shore. The sun itself is never seen, only the bright place in the mist where it stands.
vec3 sky(vec3 d){float h=max(d.y,0.),m=clamp(dot(d,SUN),0.,1.);vec3 c=mix(vec3(.655,.700,.692),vec3(.375,.470,.520),1.-exp(-h*1.7));return c+vec3(1.,.87,.60)*(.20*pow(m,3.)+.34*pow(m,16.)+.42*pow(m,90.));}
`;
  const GLSL = `${BASE}
uniform sampler3D uShade;uniform sampler2D uLeak;uniform vec4 uBow;
// Light from all of the sky on a surface that faces n, with what the ground gives back.
vec3 dome(vec3 n){return mix(vec3(.12,.135,.075),vec3(.47,.535,.535),n.y*.5+.5)+vec3(.27,.225,.145)*max(dot(n,SUN)*.5+.5,0.)*.6;}
// What comes through the crown to this place: the sun and the sky past leaves and wood, and then both past the leaves alone, for the wood itself.
vec4 reach(vec3 p){return texture(uShade,(p-${vec(GRID.lo)})/${vec(GRID.n.map(v => v * GRID.cell))});}
// The holes between the leaves, the same for all places on one ray of the sun. In the open there is nothing for them to do.
float leak(vec3 p){vec2 q=vec2(dot(p,${vec(ACROSS)}),dot(p,${vec(UPWARDS)}))+uBow.xy*.55;return texture(uLeak,q/9.).r;}
float sunny(float through,vec3 p){return mix(through*mix(.22,2.1,leak(p)),through,through*through);}
// What is left of a thing seen through the air between e and p. The mist lies low over the water.
float clear(vec3 e,vec3 p){float a=abs(e.y),b=abs(p.y),L=distance(e,p),y=b-a,k=abs(y)<.02?exp(-a/1.7):(exp(-a/1.7)-exp(-b/1.7))*1.7/y;return exp(-L*(.0010+.0044*k));}
// How sharp a thing at this distance is: 1 in the focus, 0 far behind it, 2 far before it. Kept in alpha, where the average of a thin twig and the sky behind it is still a sharp twig.
uniform vec3 uFocus;
float sharp(float d){float c=uFocus.y*(1.-uFocus.x/max(d,.05))/.0014,s=1./(1.+c*c);return c<0.?2.-s:s;}
vec3 mist(vec3 c,vec3 e,vec3 p){vec3 d=normalize(p-e);d.y=max(d.y,.015);return mix(sky(normalize(d))*vec3(.97,.985,1.),c,clear(e,p));}
`;
  // One slice of the volume. The leaves are counted in cells of half a metre, and light goes through the cells.
  const VOLUME = `precision highp float;precision highp sampler3D;uniform sampler3D uLeaves;uniform float uSlice;out vec4 o;const vec3 LO=${vec(GRID.lo)},SIZE=${vec(GRID.n.map(v => v * GRID.cell))};
vec2 through(vec3 p,vec3 d,float from){vec2 s=vec2(0.);for(int i=0;i<36;i++){vec3 q=(p+d*(from+float(i)*.42)-LO)/SIZE;if(any(greaterThan(abs(q-.5),vec3(.5))))continue;s+=textureLod(uLeaves,q,0.).rg*.42;}return s;}
void main(){vec3 p=LO+vec3(gl_FragCoord.xy,uSlice+.5)*${GRID.cell.toFixed(2)};vec2 s=through(p,${vec(SUN)},.25);vec2 open=vec2(0.);for(int i=0;i<18;i++){float y=.08+.9*(float(i)+.5)/18.,a=float(i)*2.39996,r=sqrt(1.-y*y);vec2 t=through(p,vec3(r*cos(a),y,r*sin(a)),.25);open+=vec2(exp(-t.x*.34-t.y*1.4),exp(-t.x*.34));}
  open/=18.;o=vec4(exp(-s.x*.55-s.y*3.),open.x,exp(-s.x*.55),open.y);}`;
  // The pattern of the holes, a tile of nine metres.
  const LEAK = `precision highp float;in vec2 vUv;out vec4 o;${BASE}
float tile(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define AT(x,y) hash(mod(i+vec2(x,y),n)+n*3.7)
  return mix(mix(AT(0.,0.),AT(1.,0.),f.x),mix(AT(0.,1.),AT(1.,1.),f.x),f.y);}
void main(){vec2 p=vUv+.03*(vec2(tile(vUv*7.,7.),tile(vUv*7.+3.,7.))-.5);o=vec4(vec3(smoothstep(.43,.74,.50*tile(p*vec2(11.,8.),11.*8.)+.32*tile(p*27.,27.)+.18*tile(p*61.,61.))),1.);}`;
  // The far shore, once around the horizon: four rows of trees, from the farthest in red to the nearest in alpha. What grows round a lake: slim poplars, pointed alders, round elms, bushes between
  // them, and reeds at the water. A tree is an outline filled with clumps of leaves, with some sky near its edge. Baked, since it never moves. One unit across and up is a degree.
  const SHORE = `precision highp float;${BASE}
in vec2 vUv;out vec4 o;
float clump(vec2 v,float grain,float seed){float d=length(v);if(d>1.6)return 0.;d+=(fbm(v*2.4*grain+seed)-.5)*.70+(noise(v*9.*grain+seed*3.)-.5)*.40;return smoothstep(.98,.80,d);}
float stem(vec2 p,vec2 a,vec2 b,float ra,float rb){vec2 d=b-a;float f=clamp(dot(p-a,d)/dot(d,d),0.,1.);return smoothstep(1.25,.75,distance(p,a+d*f)/mix(ra,rb,f));}
// How far a crown reaches to the side at f, from 0 at its lowest leaves to 1 at its tip. k.x rounds the foot and k.y the head: .5 is round, 1 is a point.
float girth(float f,vec2 k){f=clamp(f,0.,1.);float m=k.x/(k.x+k.y);return pow(f,k.x)*pow(1.-f,k.y)/(pow(m,k.x)*pow(1.-m,k.y));}
float row(vec2 p,float seed,float size,float low,float gaps){float c=0.;p.x=mod(p.x,360.);float count=floor(360./(size*.15)),step_=360./count,i0=floor(p.x/step_);
  for(float j=-5.;j<=5.;j++){float n=mod(i0+j,count),r=hash(n+seed*37.),q=hash(n*1.7+seed*11.),k=hash(n*2.9+seed*5.);float x=(i0+j+.1+.8*r)*step_,stand=noise(vec2(x*.05,seed*9.));if(stand<gaps)continue;
    float tall=size*(.62+.38*q)*(.45+.55*smoothstep(gaps,gaps+.14,stand)),wide,bare;vec2 form,leaf;
    if(k<.18){wide=tall*(.095+.035*r);bare=.05;form=vec2(.34,.52);leaf=vec2(.85,1.5);}
    else if(k<.38){tall*=.80;wide=tall*(.21+.06*r);bare=.10;form=vec2(.42,.64);leaf=vec2(.95,1.1);}
    else if(k<.66){tall*=.88;wide=tall*(.27+.08*r);bare=.16;form=vec2(.60,.56);leaf=vec2(1.);}
    else{tall*=.24+.16*q;wide=tall*(.62+.3*r);bare=-.1;form=vec2(.16,.52);leaf=vec2(1.);}
    if(abs(p.x-x)>wide*1.5+.1)continue;vec2 foot=vec2(x,low),v=p-foot;v.x-=(q-.5)*.05*v.y;float f=(v.y/tall-bare)/(1.-bare),rough=fbm(p*7./size+n)-.5,crown=0.,side=abs(v.x)/(wide*girth(f,form)+.001);
    c=max(c,stem(v,vec2(0.),vec2(0.,tall*.7),tall*.014,tall*.005));
    // The heart of the crown is closed. Its edge is made of the clumps, and sky comes through between them.
    if(f>0.&&f<.92)crown=smoothstep(.84,.66,side+rough*.8)*smoothstep(.0,.10,f+rough*.12);
    for(int m=0;m<24;m++){float a=hash(n*7.1+float(m)*3.3+seed),b=hash(n*3.7+float(m)*5.9+seed),h=(float(m)+a)/24.,s=wide*(k<.18?.56:.24+.20*b)*(1.-.30*h);float g=wide*girth(h,form);
      vec2 at=vec2((b<.5?-1.:1.)*max(g-s*.60,0.)*sqrt(fract(b*2.)),tall*(bare+(1.-bare)*h));at.y=min(at.y,tall-s*leaf.y*.8);crown=max(crown,clump((v-at)/(s*leaf),clamp(s*6.,.7,1.4),n+float(m)*7.));}
    c=max(c,crown*(1.-(k<.18?.0:.62)*smoothstep(.60,.76,noise(p*24./size+n))*smoothstep(.20,.60,side)*smoothstep(.90,.70,f)));}
  // Undergrowth in humps along the bank.
  return max(c,smoothstep(gaps-.10,gaps+.03,noise(vec2(p.x*.05,seed*9.)))*smoothstep(.03,-.03,(p.y-low-size*(.05+.13*noise(vec2(p.x*2.6/size,seed))+.05*fbm(p*8./size)))/size));}
// Beds of reeds in the shallows, nearer than any tree: upright strokes, close at the foot and single at the top. Row 89 of the noise puts a bed on the open water beside the willow.
float reeds(vec2 p){float bed=smoothstep(.44,.66,noise(vec2(p.x*.21,89.))),tall=bed*(.95+.85*noise(vec2(p.x*.9,7.))),x=p.x+.12*p.y*(noise(vec2(p.x*.7,3.))-.3),blade=smoothstep(.15,.85,.6*noise(vec2(x*8.5,17.))+.4*noise(vec2(x*14.,23.)));return (.55+.30*blade)*smoothstep(.0,.2,bed)*smoothstep(.10,-.12,p.y-tall*(.66+.40*blade));}
void main(){vec2 p=vec2(vUv.x*360.,vUv.y*9.-1.);float swell=noise(vec2(p.x*.035,3.));o=vec4(row(p,1.,1.5,.10+swell*.8,-1.),row(p,2.,2.3,.02+.35*noise(vec2(p.x*.05,9.)),.16),row(p,5.,3.3,-.06,.40),max(row(p,9.,4.6,-.14,.58),reeds(p)));}`;
  // The sky behind everything, with the shore in it. Each row of trees stands deeper in the mist than the one before it, and the mist lies thickest at their feet.
  const BACK = `precision highp float;precision highp sampler2D;precision highp sampler3D;${GLSL}
uniform sampler2D uShore;uniform float uSoft;in vec3 vRay;out vec4 o;
void main(){vec3 d=normalize(vRay);float up=asin(clamp(d.y,-1.,1.))*57.29578;vec3 c=sky(d);if(up<7.9){vec2 u=vec2(atan(d.z,d.x)/6.2831853,(up+1.)/9.);vec4 s=.5*textureLod(uShore,u,uSoft)+.25*(textureLod(uShore,u+vec2(.00012,.002),uSoft+.6)+textureLod(uShore,u-vec2(.00012,.002),uSoft+.6));float bank=.55+.9*noise(vec2(u.x*70.,up*.9)),low=exp(-max(up,0.)*1.35*bank);
  vec3 far=mix(c,vec3(.335,.385,.375),.55),dark=vec3(.150,.172,.146);c=mix(c,far,s.r*.26*(1.-low));c=mix(c,mix(c,dark,.21),s.g*(1.-low*.95));c=mix(c,mix(c,dark,.34),s.b*(1.-low*.88));c=mix(c,mix(c,dark,.54),s.a*(1.-low*.78));}
  o=vec4(c,sharp(400.));}`;
  // Three textures of light: {shade, leak, shore}. \`leaves(x, y, z)\` gives how much leaf, and how much wood, is in a cell.
  function light(renderer, pass, cells) {
    const {n} = GRID, data = new THREE.Data3DTexture(cells, ...n); data.format = THREE.RGFormat; data.type = THREE.HalfFloatType; data.minFilter = data.magFilter = THREE.LinearFilter; data.needsUpdate = true;
    const volume = new THREE.WebGL3DRenderTarget(...n, {type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false}), slice = pass.material(VOLUME, {uLeaves: {value: data}, uSlice: {value: 0}}); for (let k = 0; k < n[2]; k++) { slice.uniforms.uSlice.value = k; pass.draw(slice, volume, k); }
    const target = (w, h, more) => new THREE.WebGLRenderTarget(w, h, {type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, wrapS: THREE.RepeatWrapping, ...more}), leak = target(512, 512, {wrapT: THREE.RepeatWrapping}), shore = target(8192, 320), a = pass.material(LEAK, {}), b = pass.material(SHORE, {}); pass.draw(a, leak); pass.draw(b, shore);
    slice.dispose(); a.dispose(); b.dispose(); data.dispose(); return {shade: volume.texture, leak: leak.texture, shore: shore.texture, free() { volume.dispose(); leak.dispose(); shore.dispose(); }};
  }
  return {SUN, HEAD, GLSL, BACK, GRID, light};
})();
