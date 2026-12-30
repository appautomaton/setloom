/* SPDX-License-Identifier: AGPL-3.0-only */
// One light: the low sun of a winter afternoon, warm, from the left and before the wall, and the cool sky that fills its shadows. The sun wanders during the
// song, from one shot to the next, so the shadow of the tree does too. Within a shot sun and wood stand still, so what the wood throws is worked out once for each shot, over all that
// the camera will see in it. That way no edge of a shadow can swim. Only the blossoms and the petals are new in every picture.
// Two maps are drawn of what stands in the light: one of depths, for the shadow of the tree on itself, and one of the wall as the sun sees it, for the shadow on the plaster. The farther
// a twig is from the wall, the softer its shadow, so the second map has a channel for each of four distances and each is blurred by its own amount. It gets thinner on the way too, so
// that the shadow has the tones of ink with more and more water in it.
globalThis.PlumLight = (() => {
  const toSun = u => Tree.V.norm([-.64 + .17 * u, .50 - .09 * u, .60]), FAR = [.42, .60, .78, .98];
  const HEAD = `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;
uniform mat4 projectionMatrix,viewMatrix;uniform vec3 cameraPosition;
`;
  const GLSL = `
uniform vec3 uSun,uFocus,uGlow,uSky;uniform float uT;
float hash(float n){return fract(sin(n*127.1+11.7)*43758.5453);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float noise(vec3 p){float z=floor(p.z);vec2 a=p.xy+z*vec2(37.2,17.9);return mix(noise(a),noise(a+vec2(37.2,17.9)),smoothstep(0.,1.,p.z-z));}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p.yzx*2.03+3.1;a*=.5;}return s;}
// The sky, and what the bright wall behind gives back.
vec3 dome(vec3 n){return uSky*(.72+.28*n.y)+uGlow*(.085*max(-n.z,0.)+.030*max(n.z,0.));}
float sharp(float d){float c=uFocus.y*(1.-uFocus.x/max(d,.05))/.0014,s=1./(1.+c*c);return c<0.?2.-s:s;}
`;
  // For whatever can stand in the shadow of the tree.
  const SHADOW = `uniform sampler2DShadow uDepth,uLive;uniform mat4 uLit;uniform vec2 uGrain;
const vec2 AROUND[8]=vec2[8](${Array.from({length: 8}, (_, i) => { const r = Math.sqrt((i + .5) / 8), a = i * 2.39996; return `vec2(${(Math.cos(a) * r).toFixed(4)},${(Math.sin(a) * r).toFixed(4)})`; }).join()});
float lit(vec3 p,vec3 n){vec3 q=(uLit*vec4(p+n*uGrain.y,1.)).xyz*.5+.5;if(any(greaterThan(abs(q.xy-.5),vec2(.499))))return 1.;float s=0.,t=0.;q.z-=.0006;for(int i=0;i<8;i++)s+=texture(uDepth,vec3(q.xy+AROUND[i]*uGrain.x,q.z));for(int i=0;i<4;i++)t+=texture(uLive,vec3(q.xy+AROUND[i*2]*uGrain.x*1.6,q.z));return s*t/32.;}
`;
  // Where a point falls on the wall along the light, and into which of the four channels. `strong` is how much light it takes away.
  const CAST = `uniform vec3 uSun;uniform vec4 uWall;out vec4 vFar;
vec4 onWall(vec3 p){vec3 q=p-uSun*(p.z/uSun.z);float z=p.z;const vec4 F=vec4(${FAR.map(v => v.toFixed(2)).join()});
  vFar=vec4(1.-smoothstep(F.x,F.y,z),smoothstep(F.x,F.y,z)*(1.-smoothstep(F.y,F.z,z)),smoothstep(F.y,F.z,z)*(1.-smoothstep(F.z,F.w,z)),smoothstep(F.z,F.w,z));return vec4((q.xy-uWall.xy)/uWall.zw,0.,1.);}
`;
  const INK = `precision highp float;in vec4 vFar;uniform float uStrong;out vec4 o;void main(){o=vFar*uStrong;}`, NONE = `precision highp float;out vec4 o;void main(){o=vec4(1.);}`;
  const SPREAD = `precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uWay;uniform vec4 uWide;
void main(){vec4 s=vec4(0.),w=vec4(0.);for(int i=-8;i<=8;i++){float x=float(i)*.36;float k=exp(-x*x*.5);for(int c=0;c<4;c++){s[c]+=textureLod(uTex,vUv+uWay*uWide[c]*x,0.)[c]*k;}w+=k;}o=s/w;}`;
  const COPY = `precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uTex;void main(){o=textureLod(uTex,vUv,0.);}`;
  function make(renderer, pass) {
    const map = size => { const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(size, size, {type: THREE.UnsignedByteType, format: THREE.RedFormat, depthTexture: depth}); };
    const SIZE = 2048, still = map(SIZE), live = map(1024), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 8), scene = new THREE.Scene(), v3 = () => ({value: new THREE.Vector3()}); scene.matrixWorldAutoUpdate = false;
    const shared = {uSun: v3(), uGlow: v3(), uSky: v3(), uDepth: {value: still.depthTexture}, uLive: {value: live.depthTexture}, uLit: {value: new THREE.Matrix4()}, uGrain: {value: new THREE.Vector2()}, uWall: {value: new THREE.Vector4()}, uInk: {value: null}};
    const spread = pass.material(SPREAD, {uTex: {value: null}, uWay: {value: new THREE.Vector2()}, uWide: {value: new THREE.Vector4()}}), copy = pass.material(COPY, {uTex: {value: null}}, {blending: THREE.NoBlending}); let T = null, slant = .6, warm = 0;
    const shoot = (list, target, camera = eye) => { scene.children.length = 0; scene.children.push(...list); renderer.setRenderTarget(target); renderer.render(scene, camera); };
    return {shared,
      size(w, h) { this.free(true); const o = {type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}, target = more => new THREE.WebGLRenderTarget(Math.round(w * .62), Math.round(h * .62), {...o, ...more}); T = {wood: target({samples: 4}), ink: target({samples: 4}), half: target(), soft: target()}; shared.uInk.value = T.soft.texture; },
      // For a shot. `u` is how far the song is, from 0 to 1. `box` is what the camera will see of the tree, [middle, half size], and `wall` what it will see of the wall, [x, y, half width, half height].
      shot(u, [at, r], wall, {solid, flat}) {
        const s = toSun(u); slant = s[2]; warm = u; shared.uSun.value.set(...s); eye.left = eye.bottom = -r; eye.right = eye.top = r; eye.position.set(at[0] + s[0] * 4, at[1] + s[1] * 4, at[2] + s[2] * 4); eye.lookAt(...at); eye.updateProjectionMatrix(); eye.updateMatrixWorld(true); shared.uLit.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse); shared.uGrain.value.set(Math.max(.0011 / r, 1.3 / SIZE), r * 2.2 / SIZE + .0006); shared.uWall.value.set(...wall);
        renderer.setRenderTarget(still); renderer.clear(true, true, false); shoot(solid, still); renderer.setRenderTarget(T.wood); renderer.clear(true, false, false); shoot(flat, T.wood);
      },
      // For a picture. `strong` is how much of the sun comes through the clouds.
      draw(strong, {solid, flat}) {
        shared.uGlow.value.set(1.98 - .02 * warm, 1.71 - .10 * warm, 1.33 - .16 * warm).multiplyScalar(strong); shared.uSky.value.set(.215, .258, .325).multiplyScalar(1.18 - .18 * strong); renderer.setRenderTarget(live); renderer.clear(true, true, false); shoot(solid, live);
        copy.uniforms.uTex.value = T.wood.texture; pass.draw(copy, T.ink); shoot(flat, T.ink); const haze = 1.25 + 4 * (1 - strong) ** 1.5, wall = shared.uWall.value;
        spread.uniforms.uWide.value.set(...FAR.map(z => z / slant * .0047 * haze * .62 * (z / .60) ** .6)); spread.uniforms.uTex.value = T.ink.texture; spread.uniforms.uWay.value.set(.5 / wall.z, 0); pass.draw(spread, T.half); spread.uniforms.uTex.value = T.half.texture; spread.uniforms.uWay.value.set(0, .5 / wall.w); pass.draw(spread, T.soft);
      },
      free(only) { if (T) Object.values(T).forEach(x => x.dispose()); T = null; if (only) return; for (const m of [still, live]) { m.depthTexture.dispose(); m.dispose(); } spread.dispose(); copy.dispose(); }};
  }
  return {make, HEAD, GLSL, SHADOW, CAST, INK, NONE, toSun};
})();
