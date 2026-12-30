/* SPDX-License-Identifier: AGPL-3.0-only */
// The place, the shots and the picture: an old willow on a spit of land in a lake, early on a still morning, with a low sun behind thin mist.
globalThis.Willow = (() => {
  const {V, clamp, mix, ease, random} = Tree, {NODES} = Salix, D = Math.PI / 180;

  // ---- The land: a tongue that comes from the right and ends under the tree. `inland` is how far a point is from the water, in metres.
  const soft = Tree.lattice(40), inland = (x, z) => { const zc = -1.1 - .05 * Math.max(0, x), w = 4.3 + .1 * Math.max(0, x), end = Math.max(0, -1.6 - x); return w - Math.hypot(end * .92, z - zc) + (soft(x * .32 + 50, z * .32 + 50) - .5) * 1.7 + (soft(x * 1.3 + 20, z * 1.3 + 20) - .5) * .4; };
  const ground = (x, z) => { const d = inland(x, z); return d < 0 ? Math.max(-1, d * .5) : .13 * ease(d / .3) + .50 * ease(d / 3.6) + .30 * (soft(x * .37 + 9, z * .37 + 9) - .4) * ease(d / 1.8) + .05 * soft(x * 2 + 5, z * 2 + 5) * ease(d); };
  const ROOT = [0, ground(0, -.6), -.6];

  // ---- The shots, in bars. `eye` and `to` go from the first place to the second. `focus` is [metres, strength, largest circle], and the angle is the height of the picture.
  const SHOTS = [
    {id: 'whole', bars: 4, eye: [[-9.3, 1.6, 30], [-8.8, 1.6, 29.3]], to: [[-1.2, 2.3, 0], [-1.1, 2.3, 0]], angle: 36, mirror: true},
    {id: 'tips', bars: 3, eye: [[-9.6, .40, 8.2], [-9.1, .38, 7.9]], to: [[-8.0, .74, 2], [-7.8, .76, 2]], angle: 20, focus: [4.6, .022, .017], mirror: true},
    {id: 'under', bars: 3, eye: [[2.6, 1.9, 2.4], [2.2, 1.95, 1.7]], to: [[-1.2, 7.4, -1.6], [-1.5, 7.4, -1.9]], angle: 52, focus: [6.5, .0026, .006], mirror: true},
    {id: 'inside', bars: 6, eye: [[4.3, 1.75, 2.5], [3.6, 1.75, 2.8]], to: [[-5.5, 2.75, -2.0], [-5.6, 2.75, -1.7]], angle: 38, focus: [5.6, .0050, .010], mirror: true},
    {id: 'near', bars: 4, eye: [[-4.6, 1.15, 16.5], [-4.0, 1.15, 16.2]], to: [[-3.4, 3.2, 0], [-3.1, 3.2, 0]], angle: 23, mirror: true},
    {id: 'ground', bars: 4, eye: [[9.6, 1.75, 6.2], [9.0, 1.7, 5.7]], to: [[-.4, 1.75, -1.6], [-.4, 1.75, -1.6]], angle: 34, focus: [8.6, .008, .010], mirror: true},
    {id: 'last', bars: 4, eye: [[5.3, 1.75, 35.2], [4.8, 1.72, 34.6]], to: [[1.4, 4.55, 0], [1.25, 4.58, 0]], angle: 25.5, mirror: true}];

  const FINE = 1.25;              // More pixels than are shown, for leaves that are thinner than one.
  // The light in the air, from the depth of the finished picture: twenty steps along the look, only where the crown is. Where the sun comes through the leaves the mist shines, and where it does not the
  // mist is dark. The steps are shifted in a pattern of four by four, which the second pass takes away again.
  const BEAM = `precision highp float;precision highp sampler2D;precision highp sampler3D;uniform vec3 cameraPosition;uniform sampler2D uDeep;uniform mat4 uInto;in vec2 vUv;out vec4 o;${Air.GLSL}
void main(){vec4 h=uInto*vec4(vec3(vUv,texture(uDeep,vUv).r)*2.-1.,1.);vec3 e=cameraPosition,w=h.xyz/h.w-e;float far=length(w);w/=far;const vec3 LO=vec3(-13.,0.,-13.),HI=vec3(15.,12.,13.);vec3 a=(LO-e)/w,b=(HI-e)/w,c=min(a,b),d=max(a,b);float from=max(max(c.x,max(c.y,c.z)),.6),to=min(min(d.x,min(d.y,d.z)),far),s=0.,dark=0.;
  if(to>from){ivec2 k=ivec2(gl_FragCoord.xy)%4;float shift=(float((k.x*5+k.y*7+(k.x^k.y)*3)%16)+.5)/16.,by=(to-from)/20.;for(int i=0;i<20;i++){vec3 p=e+w*(from+(float(i)+shift)*by);float t=reach(p).x,air=.35+.65*exp(-p.y*.28);s+=(1.-t)*sunny(t,p)*air;dark+=(1.-t)*air;}s*=by;dark*=by;}
  float into=clamp(dot(w,SUN),0.,1.);o=vec4(vec3(1.,.88,.66)*s*(.044+.080*into*into*into)-vec3(.0046)*dark,1.);}`;
  const SMOOTH = `precision highp float;precision highp sampler2D;in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;void main(){vec3 s=vec3(0.);for(int y=0;y<4;y++)for(int x=0;x<4;x++)s+=textureLod(uTex,vUv+(vec2(x,y)-1.5)*uPx,0.).rgb;o=vec4(s/16.,1.);}`;

  // What a camera of a shot sees: the smallest distance to a ball during the shot, or Infinity.
  const seen = (shot, aspect, under) => {
    const tall = Math.tan(shot.angle * D / 2) * Math.max(1, 1.6 / aspect), wide = tall * aspect, at = [0, .5, 1].map(u => { const eye = shot.eye[0].map((v, i) => mix(v, shot.eye[1][i], u)), to = shot.to[0].map((v, i) => mix(v, shot.to[1][i], u)); if (under) { eye[1] *= -1; to[1] *= -1; } const f = V.norm(V.sub(to, eye)), r = V.norm(V.cross(f, [0, 1, 0])); return {eye, f, r, u: V.cross(r, f)}; });
    return (p, R) => { let best = Infinity; for (const c of at) { const v = V.sub(p, c.eye), z = V.dot(v, c.f); if (z < -R || Math.abs(V.dot(v, c.r)) > Math.max(z, 0) * wide * 1.03 + R * 1.15 || Math.abs(V.dot(v, c.u)) > Math.max(z, 0) * tall * 1.03 + R * 1.15) continue; best = Math.min(best, Math.max(.2, Math.hypot(...v) - R)); } return best; };
  };

  // Whether any water is to be seen in a shot. If not, nothing has to be mirrored.
  const wet = (shot, aspect) => { const tall = Math.tan(shot.angle * D / 2) * Math.max(1, 1.6 / aspect); for (const u of [0, .5, 1]) { const eye = shot.eye[0].map((v, i) => mix(v, shot.eye[1][i], u)), to = shot.to[0].map((v, i) => mix(v, shot.to[1][i], u)), f = V.norm(V.sub(to, eye)), r = V.norm(V.cross(f, [0, 1, 0])), up = V.cross(r, f); for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const d = V.add(V.add(f, r, (i / 4 - 1) * tall * aspect), up, (j / 4 - 1) * tall); if (d[1] < -1e-3) { const k = -eye[1] / d[1]; if (inland(eye[0] + d[0] * k, eye[2] + d[2] * k) < 0) return true; } } } return false; };

  async function make(host, {size, pause = () => {}}) {
    const canvas = host.appendChild(document.createElement('canvas')), renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance'});
    renderer.autoClear = renderer.sortObjects = false; renderer.info.autoReset = false; renderer.setClearColor(0, 1); renderer.debug.checkShaderErrors = true;
    const pass = Lens.passes(renderer), lens = Lens.make(renderer, pass), score = WillowSong.read(), trash = [], keep = x => (trash.push(x), x);

    // ---- What is made once: the tree, its light, its bark, the far shore, the grass.
    const water = (x, z) => inland(x, z) < -.1, tree = Salix.grow({base: ROOT, ground: (x, z) => Math.max(0, ground(x, z)), water}), many = tree.shoots.length; await pause(); const wood = Salix.mesh(tree, ground), cells = Salix.cells(tree); await pause();
    const light = keep(Air.light(renderer, pass, cells.data)); light.dispose = light.free; const bark = keep(await Crown.dress(renderer, wood, pause)); bark.dispose = bark.free;
    // Where a shoot is at rest.
    const nodes = new Float32Array(NODES * many * 4); tree.shoots.forEach((s, id) => { const extra = [s.len, s.bend, s.hue, s.az]; s.nodes.forEach((p, i) => nodes.set([...p, extra[i] ?? 0], (id * NODES + i) * 4)); });
    const nodeMap = keep(new THREE.DataTexture(nodes, NODES, many, THREE.RGBAFormat, THREE.FloatType)); nodeMap.minFilter = nodeMap.magFilter = THREE.NearestFilter; nodeMap.needsUpdate = true;
    const root = new THREE.Vector3(...ROOT), wind = Wind.make(pass, nodeMap, root), pixel = {value: .001}, shared = {uT: {value: 0}, uFocus: {value: new THREE.Vector3(1, 0, 0)}, uPixel: pixel, uField: {value: wind.field}, uShade: {value: light.shade}, uLeak: {value: light.leak}, uBow: {value: wind.bow}, uRoot: {value: root}};

    const R = random(77), tufts = []; for (let x = -8; x < 34; x += .15) for (let z = -13; z < 6; z += .15) { const px = x + (R() - .5) * .19, pz = z + (R() - .5) * .19, d = inland(px, pz); if (d < .03) continue; const near = Math.hypot(px - ROOT[0], pz - ROOT[2]), y = ground(px, pz), patch = soft(px * .55 + 70, pz * .55 + 70), rim = Math.exp(-d * d * 3), sedge = soft(px * .9 + 130, pz * .9 + 130) > .74 + .16 * ease((d - .5) / 1.5) && near > 2.6; if (near < .7 || R() > (near < 3 ? .5 + .4 * patch : .92)) continue;
      tufts.push({p: [px, y, pz], tall: (.09 + .20 * patch * patch + .16 * rim * R() + (sedge ? .22 + .30 * R() : 0)) * (R() < .05 ? 1.9 : 1) * clamp(.45 + near / 7, .5, 1), seed: R()}); } await pause();
    const land = keep(new THREE.BufferGeometry()); { const p = [], f = [], x0 = -9, z0 = -15, s = .25, nx = 180, nz = 90; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * s, z = z0 + j * s; p.push(x, ground(x, z), z); if (i < nx && j < nz) { const k = j * (nx + 1) + i; f.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); } } land.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); land.setIndex(f); land.computeVertexNormals(); }
    const plain = {glslVersion: THREE.GLSL3, side: THREE.DoubleSide}, solid = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; return o; };
    const earth = solid(land, keep(new THREE.RawShaderMaterial({...plain, uniforms: shared, vertexShader: `${Air.HEAD}in vec3 position,normal;out vec3 vP,vN;void main(){vP=position;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader: `${Air.HEAD}${Air.GLSL}uniform vec3 uRoot;in vec3 vP,vN;out vec4 o;void main(){if(vP.y<-.004)discard;vec3 n=normalize(vN);float g=fbm(vP.xz*9.);vec3 c=mix(vec3(.030,.027,.018),vec3(.026,.036,.013),smoothstep(.35,.6,fbm(vP.xz*1.3)+.1))*(.5+g);c*=mix(.35,1.,smoothstep(-.1,.25,vP.y));vec4 through=reach(vP+vec3(0.,.3,0.));float contact=mix(.12,1.,smoothstep(.5,2.2,length(vP.xz-uRoot.xz)));c=c*(dome(n)*through.y*contact+SUNLIGHT*sunny(through.x,vP)*max(dot(n,SUN),0.));o=vec4(mist(c,cameraPosition,vP),sharp(distance(vP,cameraPosition)));}`})));
    const back = solid(pass.triangle, keep(new THREE.RawShaderMaterial({...plain, depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: {uFocus: shared.uFocus, uShore: {value: light.shore}, uSoft: {value: 0}, uBack: {value: new THREE.Matrix4()}, uView: {value: new THREE.Matrix4()}}, vertexShader: `in vec3 position;uniform mat4 uBack;out vec3 vRay;void main(){vec4 p=uBack*vec4(position.xy,1.,1.);vRay=p.xyz/p.w;gl_Position=vec4(position.xy,1.,1.);}`, fragmentShader: Air.BACK})));

    // ---- Everything that depends on the shape of the picture: what each shot sees, and with how many leaves.
    const real = new THREE.Scene(), glass = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1.6, .08, 900), twin = new THREE.PerspectiveCamera(); real.matrixWorldAutoUpdate = glass.matrixWorldAutoUpdate = false;
    let start = 0; const shots = SHOTS.map(s => { const o = {...s, from: start * score.BAR, long: s.bars * score.BAR, zoom: Math.tan(s.angle * D / 2) / Math.tan(13 * D)}; start += s.bars; return o; }); let crown, grass, lake, screen, mirror, beams, shown, shape = 0;
    const beam = pass.material(BEAM, {...shared, uDeep: {value: null}, uInto: {value: new THREE.Matrix4()}, cameraPosition: {value: camera.position}}), smooth = pass.material(SMOOTH, {uTex: {value: null}, uPx: {value: new THREE.Vector2()}});
    const plant = aspect => {
      crown?.free(); grass?.free(); shape = aspect; for (const s of shots) s.wet = wet(s, aspect); const list = shots.map(s => ({...s, near: seen(s, aspect), mirror: s.wet && seen(s, aspect, true)}));
      crown = Crown.make({tree, bark, thin: wood.thin, wind, shots: list, shared, seen: cells.seen}); grass = Grass.make({tufts, shots: list, shared});
      // Which shoot a note touches: one that the shot shows well. High notes are near the top of the crown, low ones where the shoots are longest.
      for (const s of shots) { const see = seen(s, aspect * .86), mid = s.id === 'under' ? 3 : 11; s.open = tree.shoots.map((x, id) => ({id, d: see(x.nodes[mid], -.1), y: x.nodes[0][1] + .35 * x.nodes[mid][1], wet: x.wet, x})).filter(x => x.d < Infinity); const near = s.open.map(x => x.d).sort((a, b) => a - b)[Math.floor(s.open.length * (s.focus ? .5 : .3))] ?? 0; s.open = s.open.filter(x => x.d <= near).sort((a, b) => a.y - b.y); }
      const taken = new Map(); score.touches.forEach((n, i) => { const s = shots.find(s => n.t >= s.from && n.t < s.from + s.long) ?? shots[0], l = s.open; if (!l.length) { n.shoot = -1; return; } const r = Tree.random(i * 97 + 5), at = clamp((n.pitch - 48) / 34) * .9 + r() * .1; let k = Math.floor(at * (l.length - 1)); for (let j = 0; j < 40 && n.t - (taken.get(l[k].id) ?? -99) < 5; j++) k = (k + 7) % l.length; taken.set(l[k].id, n.t); n.shoot = l[k].id; n.angle = r() < .5 ? r() * .7 - .35 : Math.PI + r() * .7 - .35; n.seed = r(); });
      fall = falls();
    };
    // ---- What comes loose. A leaf rocks as it sinks and slides to the side it leans to, and a drop just falls. Both leave a ring where they meet water.
    let fall = {leaves: [], drops: [], rings: []};
    const falls = () => {
      const leaves = [], drops = [], rings = []; score.touches.forEach((n, i) => { if (n.shoot < 0) return; const s = tree.shoots[n.shoot], r = random(i * 31 + 9), number = n.role === 'bell' ? 2 : 5;
        for (let k = 0; k < number; k++) { const node = Math.floor(4 + r() * 10), p = s.nodes[node], v = .75 + r() * .4, t = n.t + .15 + r() * .5, wet = water(p[0], p[2]), floor = wet ? .012 : Math.max(0, ground(p[0], p[2])) + .06, down = (p[1] - floor) / v; const leaf = {p, t, v, floor, down, wet, w: 3.2 + r() * 2, wide: .10 + r() * .14, a: r() * 6.28, spin: (r() - .5) * 2.4, phase: r() * 6.28, size: .8 + r() * .5}; leaves.push(leaf); if (wet) { const q = place(leaf, down); rings.push({t: t + down, x: q[0], z: q[2], force: .12}); } }
        if (s.wet && n.role !== 'bell') { const p = s.nodes[NODES - 1], t = n.t + .10, down = Math.sqrt(Math.max(p[1], .01) / 4.905); drops.push({p, t, down}); rings.push({t: t + down, x: p[0], z: p[2], force: .75}); } });
      return {leaves, drops, rings: rings.sort((a, b) => a.t - b.t)};
    };
    const place = (l, age) => { const u = Math.min(age, l.down), swing = Math.sin(l.w * u + l.phase) - Math.sin(l.phase), grow = Math.min(1, u * 1.5), late = Math.max(0, age - l.down); return [l.p[0] + (swing * l.wide * grow + u * .05) * Math.cos(l.a) + late * .008, l.p[1] - l.v * u + .05 * (Math.cos(2 * (l.w * u + l.phase)) - Math.cos(2 * l.phase)) * grow, l.p[2] + (swing * l.wide * grow) * Math.sin(l.a)]; };
    const lie = (l, age) => { const down = age >= l.down, u = Math.min(age, l.down), k = down ? Math.exp(-(age - l.down) * 6) : 1; return [l.a + l.spin * u, Math.cos(l.w * u + l.phase) * .75 * k, Math.sin(l.w * u * .5 + l.phase) * .8 * k, 0]; };

    const build = () => {
      const seenAs = size(), [w, h] = seenAs.map(v => Math.round(v * FINE)); renderer.setSize(...seenAs, false); shown = seenAs; clean(); lake?.free(); lens.size(w, h); const soft = {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}, depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      screen = new THREE.WebGLRenderTarget(w, h, {...soft, samples: 4, stencilBuffer: false, depthTexture: depth}); mirror = new THREE.WebGLRenderTarget(Math.round(w * .5), Math.round(h * .5), {...soft, samples: 4, stencilBuffer: false}); beams = [0, 1].map(() => new THREE.WebGLRenderTarget(Math.round(w / 3), Math.round(h / 3), {...soft, depthBuffer: false}));
      lake = Lake.make({shared: {...shared, uRes: {value: new THREE.Vector2(w, h)}}, mirror: mirror.texture}); if (Math.abs(w / h / shape - 1) > .004) plant(w / h);
    };
    const clean = () => { screen?.depthTexture.dispose(); for (const t of [screen, mirror, ...(beams ?? [])]) t?.dispose(); };
    build();

    const pastFirst = (list, t, n, old) => { let i = list.findIndex(e => e.t > t); if (i < 0) i = list.length; const out = []; for (let k = i - 1; k >= 0 && out.length < n; k--) if (t - list[k].t < old) out.push(list[k]); return out; };
    const draw = t => {
      const shot = shots.findLast(s => t >= s.from - 1e-6) ?? shots[0], n = shots.indexOf(shot), u = ease(clamp((t - shot.from) / shot.long)) * .35 + clamp((t - shot.from) / shot.long) * .65, [w, h] = [screen.width, screen.height];
      // Whatever leaves the list has faded before, or the crown would twitch.
      const fading = (list, key, n, old) => pastFirst(list, t, n, old).map(e => ({...e, [key]: e[key] * (1 - ease((t - e.t) / old * 3 - 2))}));
      wind.set(t, {gusts: fading(score.gusts, 'power', Wind.GUSTS, 14), touches: fading(score.touches, 'force', Wind.TOUCHES, 13), beats: fading(score.beats, 'force', Wind.BEATS, 3.6), tick: pastFirst(score.ticks, t, 1, 1)[0]});
      shared.uT.value = t; shared.uFocus.value.set(...(shot.focus ?? [1, 0, 0])); const tall = Math.tan(shot.angle * D / 2) * Math.max(1, 1.6 / (w / h)); pixel.value = 2 * tall / h;
      camera.fov = 2 * Math.atan(tall) / D; camera.aspect = w / h; camera.updateProjectionMatrix(); camera.position.set(...shot.eye[0].map((v, i) => mix(v, shot.eye[1][i], u))); camera.lookAt(...shot.to[0].map((v, i) => mix(v, shot.to[1][i], u))); camera.updateMatrixWorld(true);
      crown.loose(fall.leaves.filter(l => t > l.t && t < l.t + l.down + 14).map(l => ({at: [...place(l, t - l.t), l.size], lie: lie(l, t - l.t)}))); crown.drip(fall.drops.filter(d => t > d.t && t < d.t + d.down).map(d => { const a = t - d.t; return {at: [d.p[0], d.p[1] - 4.905 * a * a, d.p[2], .0045], lie: [1 + a * 14, 0]}; })); lake.rings(pastFirst(fall.rings, t, 60, 7).map(r => ({...r, left: r.force * Math.exp((r.t - t) * .62)})).sort((a, b) => b.left - a.left));
      const see = (scene, camera, target, parts, soft) => { back.material.uniforms.uSoft.value = Math.max(0, Math.log2(22.75 * 2 * Math.atan(tall) / D / target.height)) + soft; back.material.uniforms.uBack.value.multiplyMatrices(camera.matrixWorld.clone().setPosition(0, 0, 0), camera.projectionMatrixInverse); scene.children.length = 0; scene.children.push(...parts); renderer.setRenderTarget(target); renderer.clear(true, true, false); renderer.render(scene, camera); };
      if (shot.wet) { Lake.below(camera, twin); see(glass, twin, mirror, [crown.groups[n].mirror, ...crown.wood, crown.falling, crown.drops, earth, grass.groups[n].mirror, back], 2.2); }
      see(real, camera, screen, [...crown.wood, crown.groups[n].real, crown.falling, crown.drops, grass.groups[n].real, earth, ...(shot.wet ? [lake.mesh] : []), back], shot.soft ?? .6);
      beam.uniforms.uDeep.value = screen.depthTexture; beam.uniforms.uInto.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); pass.draw(beam, beams[0]); smooth.uniforms.uTex.value = beams[0].texture; smooth.uniforms.uPx.value.set(1 / beams[0].width, 1 / beams[0].height); pass.draw(smooth, beams[1]);
      lens.draw(screen, {to: shown, focus: shot.focus, gain: shot.gain ?? 1, bloom: shot.bloom ?? .07, sharp: .25, beam: beams[1].texture});
    };
    // The first shot needs no focus. The passes for it are made ready now, so that the first cut has not to wait for them.
    await pause(); draw(shots.find(s => s.focus).from);
    return {draw, resize: build, shots, tree, score, renderer, free() { crown?.free(); grass?.free(); lake?.free(); wind.free(); lens.free(); pass.free(); clean(); beam.dispose(); smooth.dispose(); trash.forEach(x => x.dispose()); renderer.dispose(); }};
  }
  return {make, SHOTS, seen};
})();
