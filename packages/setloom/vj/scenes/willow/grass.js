/* SPDX-License-Identifier: AGPL-3.0-only */
// Meadow grass of single blades that bows in the wind field of `wind.js`. One instance is a tuft. A tuft is {p: [x, y, z], tall, seed}, and its light comes
// from the volume of `air.js`, so the shadow of the crown lies on it with the flecks of sun in it, and
// each shot gets its own lists, with finer blades where the camera comes near.
globalThis.Grass = (() => {
  const {HEAD, GLSL} = Air, LEVELS = [{near: 5, blades: 16, steps: 4, wide: 1}, {near: 14, blades: 12, steps: 3, wide: 1.25}, {near: 30, blades: 8, steps: 2, wide: 1.7}, {near: 1e9, blades: 5, steps: 1, wide: 2.6}];
  const BLADE = `${HEAD}
in vec3 position;in vec4 aAt;in float aTall;uniform sampler2D uField;uniform vec3 uRoot;uniform float uT,uPixel,uWide;out vec3 vColour,vP;${GLSL}
void main(){float seed=aAt.w*613.+position.z*7.31,r1=hash(seed),r2=hash(seed+2.3),r3=hash(seed+5.9),a=r1*6.2832,u=position.x,tall=aTall*(.45+.75*r2);vec2 way=vec2(cos(a),sin(a));vec3 root=aAt.xyz+vec3(way.x,0.,way.y)*.13*sqrt(r3);root.y-=.02;
  vec4 w=texture(uField,root.xz/${Wind.WIDE}.+.5);vec2 lean=vec2(cos(a+r2*2.),sin(a+r2*2.))*(.12+.62*r3*r3)+w.xy*(1.1-.35*r1)*min(1.,.4+aTall)+w.z*.085*vec2(sin(uT*(2.6+1.4*r1)+r2*40.),cos(uT*(2.3+1.3*r2)+r1*40.));
  float m=length(lean);lean*=1./(1.+.35*m);m=length(lean);vec3 p=root+vec3(lean.x,0.,lean.y)*tall*u*u+vec3(0.,1.,0.)*tall*u*(1.-.38*min(m*m,1.4)*u),T=normalize(vec3(lean.x*2.*u,1.-.76*min(m*m,1.4)*u,lean.y*2.*u));
  vec2 turn=vec2(-sin(a+r3),cos(a+r3));vec3 S=normalize(vec3(turn.x,0.,turn.y)-T*dot(vec3(turn.x,0.,turn.y),T)),N=cross(S,T);float dist=distance(root,cameraPosition),wide=max(mix(.0016,.0034,r2)*uWide,uPixel*dist*.36)*(1.-u*u*.96)*(.75+.5*min(u*4.,1.));p+=S*position.y*wide;
  vec3 v=normalize(cameraPosition-p);float up=sign(dot(N,v));vec3 f=N*up;float dry=step(.93,r3)*(.4+.6*r1);vec3 body=mix(vec3(.034,.050,.022),vec3(.066,.080,.034),r1*.7+.3*u),glow=mix(vec3(.080,.125,.028),vec3(.165,.185,.050),r1);body=mix(body,vec3(.20,.17,.085),dry);glow=mix(glow,vec3(.30,.24,.10),dry);
  // Close to the trunk the ground is dark, because wood stands over it.
  vec4 through=reach(root+vec3(0.,.25,0.));float contact=mix(.16,1.,smoothstep(.55,2.3,length(root.xz-uRoot.xz))),sun=sunny(through.x,root+vec3(0.,.1,0.)),open=through.y*contact,deep=mix(.10,1.,smoothstep(.0,.75,u));vec3 c=SUNLIGHT*sun*deep*(body*max(dot(f,SUN),0.)+glow*(max(-dot(f,SUN),0.)*.85+.12)*(.8+1.1*pow(clamp(dot(-v,SUN),0.,1.),3.)))+open*deep*(dome(normalize(f+vec3(0.,.6,0.)))*body*1.3+dome(-f)*glow*.38);
  vec3 r=reflect(-v,f);c+=open*deep*sky(r)*(.018+.20*pow(clamp(1.-dot(f,v),0.,1.),4.));
  vColour=mist(c,cameraPosition,p);vP=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  const PLAIN = `${HEAD}${GLSL}in vec3 vColour,vP;out vec4 o;void main(){o=vec4(vColour,sharp(distance(vP,cameraPosition)));}`;
  function make({tufts, shots, shared}) {
    const trash = [], keep = x => (trash.push(x), x);
    const levels = LEVELS.map(l => { const p = [], f = []; for (let b = 0; b < l.blades; b++) { const at = p.length / 3; for (let i = 0; i < l.steps; i++) p.push(i / l.steps, -1, b, i / l.steps, 1, b); p.push(1, 0, b); for (let i = 0; i < l.steps - 1; i++) { const a = at + i * 2; f.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const a = at + (l.steps - 1) * 2; f.push(a, a + 1, a + 2); }
      return {...l, position: new THREE.BufferAttribute(new Float32Array(p), 3), index: new THREE.BufferAttribute(new Uint16Array(f), 1), look: keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: BLADE, fragmentShader: PLAIN, uniforms: {...shared, uWide: {value: l.wide}}}))}; });
    const lay = (near, zoom, coarse) => { const group = new THREE.Group(), lists = LEVELS.map(() => []); for (const t of tufts) { const d = near(t.p, .3 + t.tall); if (d === Infinity) continue; lists[Math.min(3, LEVELS.findIndex(l => d * zoom < l.near) + coarse)].push({...t, d}); }
      lists.forEach((list, i) => { if (!list.length) return; list.sort((a, b) => a.d - b.d); const at = new Float32Array(list.length * 4), how = new Float32Array(list.length); list.forEach((t, k) => { at.set([...t.p, t.seed], k * 4); how[k] = t.tall; });
        const g = keep(new THREE.InstancedBufferGeometry()); g.setAttribute('position', levels[i].position); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aTall', new THREE.InstancedBufferAttribute(how, 1)); g.setIndex(levels[i].index); g.instanceCount = list.length; const m = new THREE.Mesh(g, levels[i].look); m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); }); return group; };
    return {groups: shots.map(s => ({real: lay(s.near, s.zoom, 0), mirror: s.mirror ? lay(s.mirror, s.zoom, 1) : new THREE.Group()})), free: () => trash.forEach(x => x.dispose())};
  }
  return {make};
})();
