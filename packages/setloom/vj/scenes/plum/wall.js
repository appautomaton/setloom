/* SPDX-License-Identifier: AGPL-3.0-only */
// A garden wall, whitewashed many times and long ago. The low sun shows how the trowel went. Fine cracks, stains where rain ran down, a little damp near the ground.
globalThis.PlumWall = (() => {
  const {HEAD, GLSL} = PlumLight, WIDE = 4.4, HIGH = 2.75, LEFT = -2.1, LOW = -.6;
  // Baked once: height in red, how far a crack is in green, stains in blue.
  const PLASTER = `precision highp float;in vec2 vUv;out vec4 o;uniform vec3 uSun,uFocus,uGlow,uSky;uniform float uT;${GLSL.replace(/uniform[^;]*;/g, '')}
float cracks(vec2 p,float s){vec2 q=p*s+.55*vec2(fbm(p*1.7*s),fbm(p*1.7*s+9.))+.10*vec2(fbm(p*14.),fbm(p*14.+5.));vec2 i=floor(q);float a=9.,b=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 c=i+vec2(x,y),r=c+vec2(hash(c),hash(c+7.7))-q;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(b)-sqrt(a);}
void main(){vec2 p=vUv*vec2(${WIDE},${HIGH});float swell=fbm(p*1.6)*.55,trowel=fbm(vec2(p.x*3.+p.y*1.2,p.y*7.-p.x*2.)+fbm(p*2.)*2.)*.30,patchy=smoothstep(.50,.56,fbm(p*1.9+20.)+.10*fbm(p*17.))*.10,grain=fbm(p*60.)*.055+fbm(p*170.)*.03;
  float here=smoothstep(.52,.66,fbm(p*.85+4.)),c=max((1.-smoothstep(.0,.0045,cracks(p,1.15)))*here,(1.-smoothstep(.0,.011,cracks(p+5.,3.7)))*smoothstep(.62,.72,fbm(p*1.3+31.))*.6);
  float run=fbm(vec2(p.x*9.,p.y*.55+3.))*smoothstep(.2,1.,vUv.y+.35*fbm(vec2(p.x*3.,1.))),damp=smoothstep(.34,.05,vUv.y+.12*fbm(p*3.));o=vec4(swell+trowel+patchy+grain-c*.12,c,clamp(run*.55+damp*.5+.35*(fbm(p*2.7+50.)-.4),0.,1.),1.);}`;
  const TOP = `${HEAD}in vec3 position;out vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
  const FACE = `${HEAD}${GLSL}uniform sampler2D uPlaster,uInk;uniform vec4 uWall;in vec3 vP;out vec4 o;
void main(){vec2 u=(vP.xy-vec2(${LEFT},${LOW}))/vec2(${WIDE},${HIGH}),e=vec2(.0022,.0022)/vec2(${WIDE},${HIGH});vec4 m=texture(uPlaster,u);vec2 g=vec2(texture(uPlaster,u+vec2(e.x,0.)).r-texture(uPlaster,u-vec2(e.x,0.)).r,texture(uPlaster,u+vec2(0.,e.y)).r-texture(uPlaster,u-vec2(0.,e.y)).r);
  float close=smoothstep(.0016,.0004,fwidth(vP.x));g+=close*.05*(vec2(noise(vP.xy*900.),noise(vP.xy*900.+9.))-.5);
  vec3 n=normalize(vec3(-g*2.6,1.)),white=mix(vec3(.800,.765,.705),vec3(.640,.605,.545),m.b*.62)*(.955+.09*fbm(vP.xy*7.))*(1.-m.g*.42);
  vec4 s=texture(uInk,(vP.xy-uWall.xy)/uWall.zw*.5+.5);float shade=min(dot(s,vec4(1.,.95,.80,.60)),1.);
  // The eave above, out of the picture, keeps the sun from the top of the wall.
  shade=1.-(1.-shade)*smoothstep(1.92,1.60,vP.y-vP.x*.06+.03*fbm(vP.xy*2.));
  vec3 c=white*(uGlow*max(dot(n,uSun),0.)*(1.-shade)+uSky*(1.+.35*n.y)+uGlow*.045);o=vec4(c,sharp(distance(vP,cameraPosition)));}`;
  function make({pass, light, shared}) {
    const bake = new THREE.WebGLRenderTarget(2816, 1760, {type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 4}), paint = pass.material(PLASTER, {}); pass.draw(paint, bake); paint.dispose();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-9, -6, 0, 9, -6, 0, -9, 6, 0, 9, 6, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); const look = new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: TOP, fragmentShader: FACE, uniforms: {...shared, uPlaster: {value: bake.texture}}}), mesh = new THREE.Mesh(g, look); mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    bake.texture.wrapS = bake.texture.wrapT = THREE.MirroredRepeatWrapping;
    return {mesh, free() { bake.dispose(); g.dispose(); look.dispose(); }};
  }
  return {make};
})();
