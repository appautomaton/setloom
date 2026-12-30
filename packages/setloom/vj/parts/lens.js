/* SPDX-License-Identifier: AGPL-3.0-only */
// Passes over the whole picture, and the lens and the print at the end: depth of field from the distance in alpha, the soft veil that a bright sky lays over
// what stands before it, and the curve of a negative film.
globalThis.Lens = (() => {
  const FULL = 'in vec3 position;out vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
  function passes(renderer) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const mesh = new THREE.Mesh(g), scene = new THREE.Scene(), camera = new THREE.Camera(); mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;
    return {triangle: g,
      material: (fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more}),
      draw(material, target, layer = 0) { mesh.material = material; renderer.setRenderTarget(target ?? null, layer); renderer.render(scene, camera); }, free: () => g.dispose()};
  }
  const P = 'precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;\n// One broken pixel would grow into a black block in the blur, so what is no number is taken as nothing.\nvec4 whole(vec4 c){return c.r>=0.&&c.g>=0.&&c.b>=0.&&c.r<6e4&&c.g<6e4&&c.b<6e4&&c.a>=0.?c:vec4(0.,0.,0.,1.);}vec4 tap(vec2 u){return whole(texture(uTex,u));}';
  // Half size: colour, and how large a point would be on the film, as a part of the height of the picture. Behind the focus it is positive.
  const COC = `uniform vec3 uFocus;float coc2(float a){return a;}float coc(float a){float s=a>1.?2.-a:a,c=.0014*sqrt(max(1./max(s,1e-4)-1.,0.));return (a>1.?-1.:1.)*min(c,uFocus.z);}`;
  const NEARFAR = `${P}${COC}void main(){vec4 s=vec4(0.);float w=0.;for(int i=0;i<4;i++){vec4 q=tap(vUv+(vec2(i&1,i>>1)-.5)*uPx);q.a=coc(q.a);float k=1./(1.+max(q.r,max(q.g,q.b))*.5);s+=q*k;w+=k;}o=s/w;}`;
  const BLUR = `${P}uniform float uMost;float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec4 c=texture(uTex,vUv);vec3 s=vec3(0.);float w=0.,near=0.,most=0.;float turn=hash(gl_FragCoord.xy)*6.2832,R=uMost;const int N=44;
  for(int i=0;i<N;i++){float d=sqrt((float(i)+.5)/float(N))*R,a=float(i)*2.39996+turn;vec4 q=texture(uTex,vUv+vec2(cos(a)*uPx.x/uPx.y,sin(a))*d);float r=abs(q.a);if(q.a>c.a)r=min(r,abs(c.a)*1.4+.0012);float reach=smoothstep(d-.0016,d+.0010,r),k=reach/(r*r*9e4+1.);s+=q.rgb*k;w+=k;near+=q.a<-.0008?reach:0.;}
  float own=1./(c.a*c.a*9e4+1.);o=vec4((s+c.rgb*own)/(w+own),clamp(near/float(N)*2.4,0.,1.));}`;
  // The scattered samples leave grain. A second look around each point, as wide as its own blur asks for, takes it away.
  const CALM = `${P}uniform float uMost;${COC}uniform sampler2D uHow;void main(){vec4 s=texture(uTex,vUv);float r=min(max(abs(coc2(texture(uHow,vUv).a)),s.a*uMost)*.34,uMost*.34),w=1.;for(int i=0;i<12;i++){float a=float(i)*2.39996,d=sqrt((float(i)+.5)/12.)*r;vec4 q=texture(uTex,vUv+vec2(cos(a)*uPx.x/uPx.y,sin(a))*d);s+=q;w+=1.;}o=s/w;}`;
  const JOIN = `${P}${COC}uniform sampler2D uSoft;void main(){vec4 a=tap(vUv),b=texture(uSoft,vUv);float c=abs(coc(a.a)),lo=2.,hi=0.;
  // Between something near and something far the mean looks as if it were in focus.
  for(int i=0;i<4;i++){float n=texture(uTex,vUv+vec2(i<2?float(i)*3.-1.5:0.,i>1?float(i)*3.-7.5:0.)*uPx).a;lo=min(lo,n);hi=max(hi,n);}if(lo<.8&&hi>1.2)c=max(c,min(coc(lo),-coc(hi)));o=vec4(mix(a.rgb,b.rgb,max(smoothstep(.0014,.0042,c),b.a)),1.);}`;
  const DOWN = `${P}void main(){vec3 s=vec3(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)s+=tap(vUv+vec2(x,y)*uPx*1.2).rgb*float((2-abs(x))*(2-abs(y)));o=vec4(s/16.,1.);}`;
  const UP = `${P}uniform sampler2D uBase;uniform float uKeep;void main(){vec3 s=vec3(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)s+=texture(uTex,vUv+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y)));o=vec4(mix(texture(uBase,vUv).rgb,s/16.,uKeep),1.);}`;
  const PRINT = `${P}uniform sampler2D uVeil,uBeam;uniform float uGain,uBloom,uSharp;uniform vec2 uRes;uniform vec4 uGrade;uniform vec3 uLow,uHigh;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 film(vec3 x){return (x*(2.35*x+.055))/(x*(2.15*x+.62)+.115);}
void main(){vec2 q=(vUv*2.-1.)*vec2(uRes.x/uRes.y,1.);// The picture may have more pixels than the canvas, so each one is a mean of four.
  vec2 e=1./uRes;vec3 c=(tap(vUv+e*vec2(.26,.09)).rgb+tap(vUv+e*vec2(-.09,.26)).rgb+tap(vUv+e*vec2(-.26,-.09)).rgb+tap(vUv+e*vec2(.09,-.26)).rgb)*.25;if(uSharp>0.){vec3 b=(tap(vUv+vec2(e.x,0.)).rgb+tap(vUv-vec2(e.x,0.)).rgb+tap(vUv+vec2(0.,e.y)).rgb+tap(vUv-vec2(0.,e.y)).rgb)*.25;c=max(c+clamp((c-b)*uSharp,-.12,.12),0.);}
  c=max(c+texture(uBeam,vUv).rgb,0.);c=mix(c,texture(uVeil,vUv).rgb,uBloom);c*=uGain*(1.-uGrade.w*smoothstep(.5,4.2,dot(q,q)));c=film(c);c=pow(c,vec3(uGrade.x))*uGrade.y;float L=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(L),c,uGrade.z);c+=(1.-L)*(1.-L)*uLow;c=mix(c,c*uHigh,L);c=pow(clamp(c,0.,1.),vec3(1./2.2));
  // The grain stands still, because silence has to be complete rest.
  float g=hash(gl_FragCoord.xy)+hash(gl_FragCoord.xy*1.7+311.)-1.;c+=g*.015*(1.-.5*L);o=vec4(c,1.);}`;
  // The print has a contrast, a gain, a strength of colour and dark corners, what is added to the shadows, and what the highlights are multiplied with.
  function make(renderer, pass, {contrast = 1.30, gain: bright = 1.075, colour = .90, corners = .16, low = [.0045, .0065, .0060], high = [1.012, 1, .972]} = {}) {
    const target = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false}), v2 = () => ({value: new THREE.Vector2()}), tex = () => ({value: null});
    const focus = {value: new THREE.Vector3()}, m = {
      split: pass.material(NEARFAR, {uTex: tex(), uPx: v2(), uFocus: focus}), blur: pass.material(BLUR, {uTex: tex(), uPx: v2(), uMost: {value: 0}}), calm: pass.material(CALM, {uTex: tex(), uHow: tex(), uPx: v2(), uFocus: focus, uMost: {value: 0}}), join: pass.material(JOIN, {uTex: tex(), uSoft: tex(), uPx: v2(), uFocus: focus}),
      down: pass.material(DOWN, {uTex: tex(), uPx: v2()}), up: pass.material(UP, {uTex: tex(), uBase: tex(), uPx: v2(), uKeep: {value: .55}}), print: pass.material(PRINT, {uTex: tex(), uVeil: tex(), uBeam: tex(), uPx: v2(), uRes: v2(), uGain: {value: 1}, uBloom: {value: .1}, uSharp: {value: 0}, uGrade: {value: new THREE.Vector4(contrast, bright, colour, corners)}, uLow: {value: new THREE.Vector3(...low)}, uHigh: {value: new THREE.Vector3(...high)}})};
    const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true; let T = null; const run = (material, values, from, to) => { for (const k in values) material.uniforms[k].value = values[k]; material.uniforms.uTex.value = from.texture; material.uniforms.uPx.value.set(1 / from.width, 1 / from.height); pass.draw(material, to); return to; };
    return {
      size(w, h) { this.free(true); const mips = []; for (let i = 0, a = w / 4, b = h / 4; i < 5; i++, a /= 2, b /= 2) mips.push(target(a, b)); T = {half: target(w / 2, h / 2), soft: target(w / 2, h / 2), calm: target(w / 2, h / 2), join: target(w, h), mips, ups: mips.slice(0, 4).map(x => target(x.width, x.height))}; },
      // focus: the distance in metres, the strength and the largest circle, as parts of the height. `beam` is light in the air that is added to the picture, or taken from it.
      draw(from, {to: [cw, ch], focus: f, gain = 1, bloom = .1, sharp = 0, beam = none}) {
        let on = from; if (f) { focus.value.set(...f); run(m.split, {}, from, T.half); run(m.blur, {uMost: f[2]}, T.half, T.soft); run(m.calm, {uHow: T.half.texture, uMost: f[2]}, T.soft, T.calm); on = run(m.join, {uSoft: T.calm.texture}, from, T.join); }
        T.mips.forEach((x, i) => run(m.down, {}, i ? T.mips[i - 1] : on, x)); let up = T.mips[4]; for (let i = 3; i >= 0; i--) up = run(m.up, {uBase: T.mips[i].texture}, up, T.ups[i]);
        m.print.uniforms.uRes.value.set(cw, ch); run(m.print, {uVeil: up.texture, uBeam: beam, uGain: gain, uBloom: bloom, uSharp: sharp}, on, null);
      },
      free(only) { if (T) [T.half, T.soft, T.calm, T.join, ...T.mips, ...T.ups].forEach(x => x.dispose()); T = null; if (!only) none.dispose(); if (!only) Object.values(m).forEach(x => x.dispose()); }};
  }
  return {passes, make};
})();
