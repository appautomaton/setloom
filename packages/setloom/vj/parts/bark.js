/* SPDX-License-Identifier: AGPL-3.0-only */
// Bark with true relief, worked out once. Every limb gets a chart, turn by length, and the GPU writes into it how high the bark is at every spot, and from that its colour, its slope, how
// much sky it sees and how much of a low sun reaches it past its neighbours. What is drawn later only reads the charts, whose smaller copies keep fine cracks from crawling when the
// camera moves. The points of the skin move out to where the bark is, so that plates show in the outline too.
globalThis.Bark = (() => {
  const NOISE = `
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 rnd(ivec3 i){return vec3(pcg(uvec3(i+32768)))*(1./4294967295.);}
float noise(vec3 p){vec3 f=floor(p);ivec3 i=ivec3(f);f=p-f;f=f*f*f*(f*(f*6.-15.)+10.);vec4 a,b;for(int k=0;k<4;k++){ivec3 o=ivec3(k&1,k>>1,0);a[k]=rnd(i+o).x;b[k]=rnd(i+o+ivec3(0,0,1)).x;}a=mix(a,b,f.z);vec2 c=mix(a.xz,a.yw,f.x);return mix(c.x,c.y,f.y);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p.yzx*2.03+7.1;a*=.5;}return s/.9375;}
// Noise that closes around a limb after \`n\` cells.
float ring(vec2 p,int n,int seed){vec2 f=floor(p);ivec2 i=ivec2(f);f=p-f;f=f*f*(3.-2.*f);int x0=((i.x%n)+n)%n,x1=(x0+1)%n;return mix(mix(rnd(ivec3(x0,i.y,seed)).x,rnd(ivec3(x1,i.y,seed)).x,f.x),mix(rnd(ivec3(x0,i.y+1,seed)).x,rnd(ivec3(x1,i.y+1,seed)).x,f.x),f.y);}
// Plates: how far the nearest border is, which plate this is, and the way to its middle. They close around a limb too.
struct Plate{float edge;vec3 id;vec2 to;};
Plate plate(vec2 p,int n,int seed,float loose){vec2 f=floor(p);ivec2 i=ivec2(f);f=p-f;vec2 best=vec2(9.);ivec2 at=ivec2(0);float d=99.;vec3 who=vec3(0.);
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 o=ivec2(x,y);vec3 r=rnd(ivec3((((i.x+x)%n)+n)%n,i.y+y,seed));vec2 v=vec2(o)+.5+(r.xy-.5)*loose-f;float e=dot(v,v);if(e<d){d=e;best=v;at=o;who=r;}}
  float edge=9.;for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){ivec2 o=at+ivec2(x,y);vec3 r=rnd(ivec3((((i.x+o.x)%n)+n)%n,i.y+o.y,seed));vec2 v=vec2(o)+.5+(r.xy-.5)*loose-f,e=v-best;if(dot(e,e)>1e-5)edge=min(edge,dot(.5*(v+best),normalize(e)));}
  return Plate(edge,rnd(ivec3(who*9999.)),-best);}
`;
  // What the pictures of a tree say about its bark: \`Rough bark(at, cells, long, thick, seed, p)\` is its height in metres at [turn, metres] and how fresh the wood is there, \`Cover cover(p, n, open, thick, h)\`
  // is what grows on it, and \`vec3 paint(p, n, rough, cover, low, thick)\` its colour. \`low\` is how far the place lies below what is around it.
  const STRUCTS = 'struct Rough{float h,fresh;};struct Cover{float moss,lichen,rim,kind,h;};';
  const VERTEX = `precision highp float;in vec3 position,normal,aA,aB,aLook;uniform float uWhich,uFrom,uLong;out vec3 vP,vN,vLook;out vec2 vA,vB;flat out vec2 vWho;
void main(){vec3 at=uWhich<.5?aA:aB;vP=position;vN=normal;vLook=aLook;vA=aA.xy;vB=aB.xy;vWho=vec2(aA.z,aB.z);gl_Position=vec4((at.x+float(gl_InstanceID)-1.)*2.-1.,(at.y-uFrom)/uLong*2.-1.,0.,1.);}`;
  const HEAD = (glsl, limbs) => `precision highp float;precision highp int;precision highp sampler2D;in vec3 vP,vN,vLook;in vec2 vA,vB;flat in vec2 vWho;uniform vec4 uLimb[${limbs}];uniform float uScale;${NOISE}${STRUCTS}${glsl}
Rough rough(){vec4 a=uLimb[int(vWho.x+.5)],b=uLimb[int(vWho.y+.5)];Rough p=bark(vA,int(a.x),a.y,vLook.z,int(vWho.x),vP);if(vLook.x>.995)return p;Rough q=bark(vB,int(b.x),b.y,vLook.z,int(vWho.y),vP);float w=smoothstep(.30,.70,vLook.x+(p.h-q.h)*26./uScale);return Rough(mix(q.h,p.h,w),mix(q.fresh,p.fresh,w));}
`;
  const HEIGHT = (glsl, limbs) => `${HEAD(glsl, limbs)}out vec4 o;void main(){vec3 n=normalize(vN);Rough r=rough();Cover c=cover(vP,n,vLook.y,vLook.z,r.h);o=vec4(r.h+c.h,c.moss,r.h,r.fresh);}`;
  const COLOUR = (glsl, limbs) => `${HEAD(glsl, limbs)}uniform sampler2D uHeight;uniform vec3 uSun;uniform vec2 uSize;layout(location=0) out vec4 oSkin;layout(location=1) out vec4 oSlope;
float up(vec2 e){return textureLod(uHeight,(gl_FragCoord.xy+e)/uSize,0.).r;}
void main(){vec3 n=normalize(vN),T=dFdx(vP),B=dFdy(vP);vec4 here=texelFetch(uHeight,ivec2(gl_FragCoord.xy),0);float h=here.r,lt=max(length(T),2e-5),lb=max(length(B),2e-5);T/=lt;B/=lb;
  // The slope, from the four neighbours. A chart is not everywhere square, so the two ways are set upright on each other first.
  float gt=(up(vec2(1.,0.))-up(vec2(-1.,0.)))/(2.*lt),gb=(up(vec2(0.,1.))-up(vec2(0.,-1.)))/(2.*lb),tb=dot(T,B),det=max(1.-tb*tb,.05);vec3 g=(T*(gt-gb*tb)+B*(gb-gt*tb))/det;g*=min(1.,1.9/max(length(g),1e-4));vec3 m=normalize(n-g);
  // How much sky the place sees: how high its neighbours stand, in ten directions and at three distances.
  float shut=0.;for(int i=0;i<10;i++){float a=float(i)*.6283+.2,most=0.;vec2 way=vec2(cos(a),sin(a));for(int k=0;k<3;k++){float d=(k==0?.0011:k==1?.0034:.0085)*uScale;most=max(most,(up(way*d/vec2(lt,lb))-h)/d);}shut+=most*most/(1.+most*most);}float sky=1.-shut*.1;
  // Whatever stands higher than the ray of the sun throws a true shadow, with a soft edge.
  float climb=dot(uSun,n),sun=1.;if(climb>.02){vec2 way=vec2(dot(uSun,T),dot(uSun,B))/vec2(lt,lb);float far=min(.034,.014/climb)*uScale;for(int i=1;i<=22;i++){float d=far*pow(float(i)/22.,1.6),over=up(way*d)-h-d*climb-.00012*uScale;sun=min(sun,1.-smoothstep(0.,.00030*uScale+d*.035,over));}}
  float low=h-textureLod(uHeight,gl_FragCoord.xy/uSize,4.5).r;Cover c=cover(vP,n,vLook.y,vLook.z,here.b);vec3 skin=paint(vP,n,Rough(here.b,here.a),c,low,vLook.z);
  oSkin=vec4(sqrt(clamp(skin,0.,1.)),sun);oSlope=vec4(m*.5+.5,sky*mix(.35,1.,vLook.y));}`;
  // Where the points of the skin come to lie, and how much moss is there. One pixel for each.
  const MOVE = `precision highp float;precision highp sampler2D;in vec3 position,normal,aSpot;in float aId;uniform sampler2D uHeight;uniform vec2 uSize;out vec4 vMoved;void main(){vec4 h=textureLod(uHeight,aSpot.xy,aSpot.z);vMoved=vec4(position+normal*h.r,h.g);gl_PointSize=1.;gl_Position=vec4((vec2(mod(aId,uSize.x),floor(aId/uSize.x))+.5)/uSize*2.-1.,0.,1.);}`;

  // \`skin\` is what Tree.flesh gives, and \`limbs\` is for each of its limbs {long, thick, cells, plate}: metres, mean radius, plates around it and how long a plate is, and perhaps a `texel` of its own.
  // `scale` is how much larger everything is than on a plum, whose plates are one or two centimetres wide. \`pause\` lets the page breathe between two of them.
  async function bake(renderer, {skin, limbs, glsl, sun, texel = .00045, scale = 1, from = -.015 * scale, pause = () => {}}) {
    const trash = [], keep = x => (trash.push(x), x), attribute = (a, n) => new THREE.BufferAttribute(a, n), many = skin.from.length, shared = {position: attribute(skin.pos, 3), normal: attribute(skin.nor, 3), aA: attribute(skin.a, 3), aB: attribute(skin.b, 3), aLook: attribute(skin.look, 3)};
    // Which limb a triangle mostly belongs to. It is drawn from the chart of that one, and written into the charts of both, so that nothing ends at the border.
    const lists = limbs.map(() => [[], [], [], []]), mine = limbs.map(() => []); for (let i = 0; i < skin.index.length; i += 3) { const [p, q, r] = skin.index.subarray(i, i + 3), A = skin.a[p * 3 + 2], B = skin.b[p * 3 + 2], first = A === B || skin.look[p * 3] + skin.look[q * 3] + skin.look[r * 3] >= 1.5; lists[A][first ? 2 : 0].push(p, q, r); if (A !== B) lists[B][first ? 1 : 3].push(p, q, r); mine[first ? A : B].push([p, q, r, first ? 0 : 1]); }
    const scene = new THREE.Scene(), camera = new THREE.Camera(); scene.matrixWorldAutoUpdate = false; const uLimb = {value: limbs.map(l => new THREE.Vector4(l.cells, l.plate, l.thick, 0))}, uniforms = {uLimb, uWhich: {value: 0}, uFrom: {value: from}, uLong: {value: 1}, uHeight: {value: null}, uSun: {value: new THREE.Vector3(...sun)}, uScale: {value: scale}, uSize: {value: new THREE.Vector2()}}, plain = {glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms};
    const height = keep(new THREE.RawShaderMaterial({...plain, vertexShader: VERTEX, fragmentShader: HEIGHT(glsl, limbs.length)})), colour = keep(new THREE.RawShaderMaterial({...plain, vertexShader: VERTEX, fragmentShader: COLOUR(glsl, limbs.length)})), move = keep(new THREE.RawShaderMaterial({...plain, vertexShader: MOVE, fragmentShader: 'precision highp float;in vec4 vMoved;out vec4 o;void main(){o=vMoved;}'}));
    const wide = 1024, tall = Math.ceil(skin.many / wide), moved = keep(new THREE.WebGLRenderTarget(wide, tall, {type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false})), charts = [], done = new Uint8Array(skin.many), was = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    const shoot = (list, material, target) => { scene.children.length = 0; for (const [g, which] of list) { const o = g.isPoints ? g : new THREE.Mesh(g, material); o.frustumCulled = o.matrixAutoUpdate = false; if (!g.isPoints) o.onBeforeRender = () => { uniforms.uWhich.value = which; material.uniformsNeedUpdate = true; }; scene.children.push(o); } renderer.setRenderTarget(target); renderer.render(scene, camera); };
    renderer.setRenderTarget(moved); renderer.setClearColor(0, 0); renderer.clear();
    for (const [k, l] of limbs.entries()) {
      const fine = l.texel ?? texel, w = Math.max(32, Math.round(6.2832 * l.thick / fine / 8) * 8), h = Math.max(32, Math.round(l.long / fine / 8) * 8), options = {depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping}, high = new THREE.WebGLRenderTarget(w, h, {...options, type: THREE.HalfFloatType}), chart = keep(new THREE.WebGLRenderTarget(w, h, {...options, count: 2, type: THREE.UnsignedByteType, anisotropy: 8}));
      const parts = lists[k].map((list, i) => { if (!list.length) return null; const g = new THREE.InstancedBufferGeometry(); for (const [n, a] of Object.entries(shared)) g.setAttribute(n, a); g.setIndex(attribute(new Uint32Array(list), 1)); g.instanceCount = 4; return [g, i % 2]; }).filter(Boolean);
      uniforms.uLong.value = l.long - 2 * from; renderer.setClearColor(0, 0); renderer.setRenderTarget(high); renderer.clear(); shoot(parts, height, high);
      uniforms.uHeight.value = high.texture; uniforms.uSize.value.set(w, h); renderer.setClearColor(new THREE.Color(.35, .3, .28), 1); renderer.setRenderTarget(chart); renderer.clear(); shoot(parts, colour, chart);
      // The points that belong to this limb.
      const ids = [], spots = [], P = [], N = [], place = i => [skin[i[1] ? 'b' : 'a'][i[0] * 3], (skin[i[1] ? 'b' : 'a'][i[0] * 3 + 1] - from) / (l.long - 2 * from)]; for (const [p, q, r, which] of mine[k]) for (const v of [p, q, r]) { const id = skin.from[v]; if (done[id]) continue; done[id] = 1; ids.push(id); spots.push(...place([v, which]), Math.max(0, Math.log2(.0030 * scale / fine))); P.push(...skin.pos.subarray(v * 3, v * 3 + 3)); N.push(...skin.nor.subarray(v * 3, v * 3 + 3)); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', attribute(new Float32Array(P), 3)); g.setAttribute('normal', attribute(new Float32Array(N), 3)); g.setAttribute('aSpot', attribute(new Float32Array(spots), 3)); g.setAttribute('aId', attribute(new Float32Array(ids), 1)); uniforms.uSize.value.set(wide, tall); if (ids.length) shoot([[new THREE.Points(g, move)]], move, moved);
      g.dispose(); parts.forEach(([g]) => g.dispose()); high.dispose(); charts.push({target: chart, skin: chart.textures[0], slope: chart.textures[1]}); await pause();
    }
    const read = new Float32Array(wide * tall * 4); renderer.readRenderTargetPixels(moved, 0, 0, wide, tall, read); renderer.setClearColor(was, alpha); renderer.setRenderTarget(null);
    const pos = new Float32Array(many * 3), moss = new Float32Array(many); for (let i = 0; i < many; i++) { const id = skin.from[i] * 4; pos.set(read.subarray(id, id + 3), i * 3); moss[i] = read[id + 3]; }
    // The skin as it is drawn: for every chart its own points, each with one place on it.
    const parts = mine.map((list, k) => { const known = new Map(), out = {pos: [], nor: [], uv: [], moss: [], bare: []}, index = []; for (const [p, q, r, which] of list) for (const v of [p, q, r]) { const key = v * 2 + which; let at = known.get(key); if (at === undefined) { known.set(key, at = known.size); const a = which ? skin.b : skin.a; out.pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); out.nor.push(skin.nor[v * 3], skin.nor[v * 3 + 1], skin.nor[v * 3 + 2]); out.uv.push(a[v * 3], (a[v * 3 + 1] - from) / (limbs[k].long - 2 * from)); out.moss.push(moss[v]); out.bare.push(skin.bare?.[v] ?? 0); } index.push(at); } return {...Object.fromEntries(Object.entries(out).map(([n, v]) => [n, new Float32Array(v)])), index: new Uint32Array(index), ...charts[k]}; });
    return {pos, nor: skin.nor, moss, index: skin.index, parts, free: () => trash.forEach(x => x.dispose())};
  }
  return {bake, NOISE};
})();
