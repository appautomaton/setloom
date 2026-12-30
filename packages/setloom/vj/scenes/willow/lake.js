/* SPDX-License-Identifier: AGPL-3.0-only */
// Quiet water. What stands above it is drawn a second time from below the surface, so the reflection is the thing itself, and rings, wind and the kick bend it.
globalThis.Lake = (() => {
  const {HEAD, GLSL} = Air, RINGS = 14;
  const TOP = `${HEAD}in vec3 position;out vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
  const WATER = `${HEAD}${GLSL}
uniform sampler2D uMirror,uField;uniform vec2 uRes;uniform float uT,uTint;uniform vec4 uRings[${RINGS}];in vec3 vP;out vec4 o;
void main(){vec3 v=cameraPosition-vP;float dist=length(v);v/=dist;vec2 p=vP.xz,n=vec2(0.);vec4 w=texture(uField,p/${Wind.WIDE}.+.5);
  // Rings: a short train of waves that runs out, grows longer and dies.
  for(int i=0;i<${RINGS};i++){vec4 r=uRings[i];float t=uT-r.z;if(r.w<=0.||t<0.||t>7.)continue;vec2 q=p-r.xy;float d=length(q),front=t*.34,x=(d-front)/(.05+.055*t);if(abs(x)>3.)continue;float k=6.2832/(.055+.022*t);n+=q/max(d,.01)*r.w*sin((d-front)*k)*exp(-x*x)*exp(-t*.62)/(.55+d*1.1);}
  // Wind roughens the water where a gust passes, and the kick makes it tremble for a moment.
  float far=1./(1.+dist*.05);if(w.z>.002){vec2 q=p*vec2(1.7,.9)-uT*vec2(2.6,.5);n+=w.z*.060*(vec2(noise(q),noise(q+37.))-.5+.7*(vec2(noise(q*2.7-uT*1.3),noise(q*2.7+91.))-.5));}
  if(w.w>.002){vec2 q=p*7.;n+=w.w*.05*far*(vec2(noise(q+uT*3.),noise(q+41.-uT*2.6))-.5);}
  n+=.0016*(vec2(noise(p*.8),noise(p*.8+17.))-.5)*2.;
  vec3 N=normalize(vec3(-n.x,1.,-n.y));float c=clamp(dot(N,v),.02,1.),f=.02+.98*pow(1.-c,5.);
  vec3 side=(viewMatrix*vec4(N-vec3(0.,1.,0.),0.)).xyz;vec2 u=gl_FragCoord.xy/uRes+vec2(side.x,side.y*1.0)*vec2(uRes.y/uRes.x,1.)*(1.3/(1.+dist*.02));
  // Water that is not quite still draws a reflection out downwards.
  float drawn=(.0016+.034*w.z+.010*w.w)*min(1.,dist*.06);vec4 mirror=vec4(0.);for(int i=-2;i<=2;i++)mirror+=texture(uMirror,clamp(u+vec2(0.,float(i)*drawn),.001,.999))*(i==0?.32:abs(i)==1?.22:.12);
  // The low sun lays a path on the water. Small waves tilt towards it over a long stretch, and it is broken by whatever is mirrored there.
  vec3 r=reflect(-v,N);vec2 at=normalize(r.xz),sun=normalize(SUN.xz);float side_=atan(at.x*sun.y-at.y*sun.x,dot(at,sun)),high=asin(clamp(r.y,-1.,1.))-.30,glint=.55+.9*noise(vec2(p.x*2.1+p.y*.3,p.y*9.)*min(1.,14./dist))*min(1.,dist*.05);
  float open=smoothstep(.30,.62,dot(mirror.rgb,vec3(.3,.5,.2))),path=exp(-side_*side_*17.)*exp(-high*high*5.)*glint;mirror.rgb+=vec3(1.,.74,.40)*path*open*1.05;
  vec3 body=vec3(.040,.052,.040)*uTint;
  // The eye focuses on what is mirrored and not on the mirror.
  o=vec4(mist(body*(1.-f)+mirror.rgb*f,cameraPosition,vP),mix(sharp(dist),mirror.a,.6));}`;
  function make({shared, mirror, shade = 1}) {
    const rings = Array.from({length: RINGS}, () => new THREE.Vector4()), g = new THREE.BufferGeometry(), far = 420; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-far, 0, -far, far, 0, -far, -far, 0, far, far, 0, far]), 3)); g.setIndex([0, 2, 1, 1, 2, 3]);
    const look = new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: TOP, fragmentShader: WATER, uniforms: {...shared, uMirror: {value: mirror}, uRings: {value: rings}, uTint: {value: shade}}}), mesh = new THREE.Mesh(g, look); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    return {mesh, rings: list => rings.forEach((v, i) => { const r = list[i]; if (r) v.set(r.x, r.z, r.t, r.force); else v.set(0, 0, 0, 0); }), free() { g.dispose(); look.dispose(); }};
  }
  // The camera below the water that sees what the water shows.
  const below = (camera, twin) => { const S = new THREE.Matrix4().makeScale(1, -1, 1); twin.matrixAutoUpdate = twin.matrixWorldAutoUpdate = false; twin.projectionMatrix.copy(camera.projectionMatrix); twin.projectionMatrixInverse.copy(camera.projectionMatrixInverse); twin.matrixWorld.multiplyMatrices(S, camera.matrixWorld); twin.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, S); return twin; };
  return {make, below, RINGS};
})();
