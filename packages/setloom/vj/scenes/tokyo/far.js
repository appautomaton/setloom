/* SPDX-License-Identifier: AGPL-3.0-only */
// The city behind the city: thousands of roofs, clusters of towers and two roads, from the last houses of the street to the horizon. layout.js says where the towers and the roads are, one seed does the
// rest. Only a night has it. A house here is a box with five faces and one program that is much cheaper than facade.js, because nobody ever comes close.
// Everything small is measured against a pixel before it is drawn: windows become lit floors and then an even glow, and a point of light is never finer than a pixel and a half. So nothing shimmers.
Tokyo.far = (() => {
  const {HEAD, SHADE, dice, rgb, EVER} = Tokyo, soft = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  // The land: the hill of the street, a flat top, and behind it a slope down into the plain, or the houses on the hill would hide the city from every camera.
  const lie = z => z > -236 ? Math.max(0, -25 - z) * .08 : 16.9 - 12 * soft((-540 - z) / 320);

  const MIXED = 'uniform vec4 uPower;uniform float uBright;uniform vec3 uRoad[6];';
  const HOUSE_V = `${HEAD}${MIXED}in vec3 position,normal;in vec4 aAt,aSize,aTint,aTime;out vec3 vW;out vec2 vUv;flat out vec3 vN,vTint;flat out vec4 vHow,vWhen;flat out vec2 vFace;
void main(){
  // aAt: left front corner, width. aSize: height, depth, seed, the ground it stands on. aTint: colour, what kind of house. aTime: born, how long it grows, when its lamps go on, how many of them.
  float g=ease(uT-aTime.x,aTime.y);vec3 size=vec3(aAt.w,aSize.x*g,aSize.y);vW=aAt.xyz+vec3(position.x,position.y,-position.z)*size;
  vUv=normal.y>.5?vec2(position.x*size.x,position.z*size.z):vec2(abs(normal.x)>.5?position.z*size.z:position.x*size.x,position.y*size.y);vFace=normal.y>.5?size.xz:vec2(abs(normal.x)>.5?size.z:size.x,size.y);
  vN=normal;vTint=aTint.rgb;vHow=vec4(aSize.z,aSize.w,aTint.w,aTime.w);vWhen=vec4(aTime.z,g,0.,0.);gl_Position=g<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const HOUSE = `${HEAD}${SHADE}${MIXED}in vec3 vW;in vec2 vUv;flat in vec3 vN,vTint;flat in vec4 vHow,vWhen;flat in vec2 vFace;out vec4 o;
// How much of a pixel w wide lies on the stripes that begin at every whole number and are k wide.
// Haze takes less from a lamp than from a wall, because what it scatters still comes from there.
float pierce(float d){return exp(max(d-130.,0.)*uHaze.w*.72);}
float stripes(float x,float k,float w){float a=x-w*.5,b=x+w*.5;return clamp((k*floor(b)+min(fract(b),k)-k*floor(a)-min(fract(a),k))/w,0.,1.);}
void main(){
  float seed=vHow.x,kind=vHow.z,share=vHow.w,d=distance(vW,cameraPosition),open=1.+1.7*smoothstep(180.,620.,d);vec3 c;// far away more of the light of the city lies on every wall
  if(kind>2.5){// A road in the light of its lamps, which stand near both edges. Beyond them the pavement and the trees take the light away.
    float e=abs(vUv.x/vFace.x-.5)*2.,far=smoothstep(.10,.03,fwidth(vW.z)/31.),pool=.5+.5*cos(vW.z*.20268);c=vTint*uBright*uPower.x*pierce(d);
    if(abs(vW.x)<260.&&vFace.x>30.)c*=(.45+1.25*exp(-pow((e-.60)/.20,2.))*mix(.5,pool,far)+.25*noise(vW.xz*vec2(.31,.045)))*smoothstep(1.,.66,e)*(1.-.45*smoothstep(.06,.02,e));else if(vN.y<.5)c*=.3;}
  else if(vN.y>.5){// A roof: what the sky gives, darker where water stands, and the rim that catches it first.
    vec2 e=min(vUv,vFace-vUv);float edge=min(e.x,e.y),px=max(fwidth(vUv.x),fwidth(vUv.y));
    c=vTint*uFill*open*(.80+.5*noise(vUv*.23+seed*9.))*mix(1.,1.7,smoothstep(.35+px,.35-px,edge)*min(1.,.35/px));}
  else{
    // The streets lie in light, and the walls rise out of it. Every quarter has a colour of its own, amber or cold.
    float up=vW.y-vHow.y,town=noise(vW.xz*.011+7.),bright=noise(vW.xz*.021+31.);
    vec3 street=mix(vec3(1.,.50,.20),vec3(.30,.72,1.),smoothstep(.42,.62,town))*(.03+.42*bright*bright)*exp(-max(up,0.)*.085)*mix(.3,1.,smoothstep(230.,480.,d));
    // The avenue is a gorge of light, and the houses along it stand in it up to their roofs.
    float from=abs(vW.x-mix(uRoad[3].x,uRoad[5].x,(vW.z-uRoad[3].z)/(uRoad[5].z-uRoad[3].z)))-9.;
    if(vW.z<-250.&&from<70.)street+=vec3(1.,.47,.16)*(abs(vN.x)>.5?.60:.34)*exp(-max(from,0.)*.055)*exp(-max(up,0.)*.034)*pierce(d);
    c=vTint*((uFill*.62+uBounce*.7)*(vN.z>.5?1.:.62)*open*(.85+.3*noise(vUv*vec2(.9,.12)+seed*5.))+street*uBright*uPower.x);
    if(share>0.){
      vec2 step_=kind>1.5?vec2(1.7+seed*.9,3.9):vec2(2.5+fract(seed*7.)*1.5,3.05+fract(seed*3.)*.4),q=(vUv-vec2(.35,.5))/step_,w=max(fwidth(q),vec2(1e-3)),id=floor(q);
      // Offices are lit floor by floor, homes room by room. What gets finer than a pixel gives way to its own mean, first the rooms of a floor and then the floors.
      vec2 fine=smoothstep(vec2(.85),vec2(.35),w);float a=hash(vec2(id.y,seed*91.+vN.x*3.)),b=hash(id+seed*vec2(57.,83.)+vN.x*17.),e=hash(id.yx*1.7+seed*37.);
      float whole=step(a,share),room=kind>1.5?whole*step(b,.86):step(b,share),line_=kind>1.5?whole*.86:share,mean_=kind>1.5?share*.86:share;
      float on=mix(mean_,mix(line_,room,fine.x),fine.y),glass=stripes(q.x-.16,.68,w.x)*stripes(q.y-.28,.46,w.y);
      // Close by, a window has two wings and a curtain that is drawn before some of it, and its lamp hangs under the ceiling.
      vec2 in_=(fract(q)-vec2(.16,.28))/vec2(.68,.46);float near=smoothstep(.22,.08,w.x)*step(kind,1.5),wing=smoothstep(.02,.045,abs(in_.x-.5)),drawn=mix(.40,1.,smoothstep(-.02,.02,(a>.5?in_.x:1.-in_.x)-b*1.3+.35));
      glass*=mix(1.,wing*drawn*(.62+.5*in_.y),near);
      float when=vWhen.x+mix(3.,e*7.,fine.x*fine.y),late=smoothstep(when,when+mix(3.,.12,fine.x*fine.y),uT);
      float white=kind>1.5?smoothstep(.25,.75,fract(seed*13.)+.25*(a-.5)):step(.78,fract(b*31.+seed));
      vec3 lamp=mix(vec3(1.,.55,.23),vec3(.62,.86,1.),mix(.28,white,mix(.5,1.,fine.x)));
      float much=mix(.36,.10+.80*e*e,fine.x*fine.y)*(kind>1.5?.7:1.);
      c=mix(c,uFill*.35,glass*.5*(1.-on))+lamp*on*glass*much*late*uBright*uPower[int(seed*3.99)]*mix(.40,.62,smoothstep(300.,1000.,d))*pierce(d);
      // Many blocks of flats have their doors on open galleries, with a small white lamp at every door that burns all night.
      if(kind<1.5&&fract(seed*17.)>.74)c+=vec3(.66,.90,1.)*stripes(q.x-.46,.08,w.x*2.)*stripes(q.y-.80,.07,w.y*2.)*step(.12,b)*smoothstep(vWhen.x,vWhen.x+.4,uT)*uBright*uPower[int(seed*3.99)]*4.*pierce(d);}// spread over two pixels, or its light would tremble
    // Under the edge of the roof the wall is dark.
    c*=1.-.35*smoothstep(1.4,.2,vFace.y-vUv.y)*step(fwidth(vUv.y),1.);}
  o=vec4(film(air(c,vW)),over(vW));}`;
  // Points: street lamps, signs, the red lamps on the towers and the lamps of cars. A car goes along a road, which is a curve through three points, and where it is depends on nothing but the second.
  const POINT_V = `${HEAD}${MIXED}uniform vec2 uView;uniform float uTraffic;in vec2 position;in vec4 aPlace,aColour,aMove;out vec2 vP;out vec3 vW;flat out vec3 vC;flat out float vRound;
void main(){
  // aPlace: where, how large. aColour, and in w: 0 a lamp, 1 and more the period of one that blinks, -1 a flat sign. aMove: when it goes on, its road or -1, how fast, where on the road it began.
  vec3 at=aPlace.xyz;float on=smoothstep(aMove.x,aMove.x+.6,uT),big=aPlace.w;vRound=aColour.w<0.?0.:1.;
  if(aMove.y>=0.){
    int r=int(aMove.y+.5)*3;vec3 a=uRoad[r],b=uRoad[r+1],e=uRoad[r+2];float long_=distance(a,b)+distance(b,e),k=fract(aMove.w+aMove.z*uT/long_);
    vec3 way=mix(b-a,e-b,k);at=mix(mix(a,b,k),mix(b,e,k),k)+normalize(vec3(-way.z,0.,way.x))*aPlace.x+vec3(0.,aPlace.y,0.);on*=smoothstep(0.,.02,k)*smoothstep(1.,.98,k)*step(aPlace.z,uTraffic);}
  if(aColour.w>.5)on*=.12+.88*smoothstep(-.25,.35,sin(6.2832*(uT/aColour.w+aMove.w)));
  vec4 v=viewMatrix*vec4(at,1.);float pixel=2.*max(-v.z,.1)/(projectionMatrix[1][1]*uView.y),wide=max(big,pixel*(vRound>.5?2.1:.9)),thin=big/wide;vP=position;
  v.xy+=position*wide*(vRound>.5?vec2(1.):vec2(1.,aMove.z));vW=at;vC=aColour.rgb*on*uBright*uPower[int(fract(aMove.w)*3.99)]*pow(thin,1.1);
  gl_Position=on<=0.?vec4(2.,2.,2.,1.):projectionMatrix*v;}`;
  const POINT = `${HEAD}${SHADE}in vec2 vP;in vec3 vW;flat in vec3 vC;flat in float vRound;out vec4 o;
void main(){float r=dot(vP,vP),k=vRound>.5?exp(-r*4.6)*smoothstep(1.,.7,r):1.;o=vec4(film(max(air(vC*k*exp(max(distance(vW,cameraPosition)-130.,0.)*uHaze.w*.72),vW)-air(vec3(0.),vW),0.)),1.);}`;

  // Builds it into a city. `cues` are those of the plan. Gives what play.js asks for in every picture.
  function build(city, {far, towers: near, viaduct}, cues) {
    const {bend, AXIS} = Tokyo.scene, R = dice(far.seed), Z = far.deep, houses = [], points = [], took = performance.now();
    // It grows from near to far while the towers do, or in the seconds of `born.far`. Without either it has always stood there.
    const tall = cues.find('born.towers'), span = cues.find('born.far') ?? (tall ? [Math.min(...tall), Math.max(...tall) + cues.time('born.towerTake', 0), 3] : null), lit = cues.find('lit.far');
    const born = z => span ? span[0] + (span[1] - span[0]) * Math.min(1, Math.sqrt(-z / Z) * .85 + R() * .15) : EVER, take = span?.[2] ?? 1;
    const glow = (z, b) => Math.max(b + take, lit ? lit[0] + (lit[1] - lit[0]) * Math.min(1, -z / Z * .9 + R() * .1) : Math.max(cues.time('lit.rest'), b + take + R() * 4));

    // ---- The two roads, each a curve through three points.
    const roads = far.roads.map(({points: [a, b, e], up, wide, ...more}) => {
      const P = [a, b, e].map(([x, z]) => [x, lie(z) + up, z]), at = k => [0, 1, 2].map(i => (P[0][i] * (1 - k) + P[1][i] * k) * (1 - k) + (P[1][i] * (1 - k) + P[2][i] * k) * k);
      const long = Math.hypot(P[1][0] - P[0][0], P[1][2] - P[0][2]) + Math.hypot(P[2][0] - P[1][0], P[2][2] - P[1][2]), line = Array.from({length: 121}, (_, i) => at(i / 120));
      const side = k => { const [x0, , z0] = at(Math.max(0, k - .004)), [x1, , z1] = at(Math.min(1, k + .004)), l = Math.hypot(x1 - x0, z1 - z0); return [-(z1 - z0) / l, (x1 - x0) / l]; };
      return {P, at, long, line, side, up, wide, ...more};
    });
    // How high a house may be there: nothing stands on a road, and what stands before the raised one stays under it, so that one sees it from the street side.
    const limit = (x0, x1, z0, z1) => {
      let most = 1e3; for (const {line, wide, up} of roads) for (const [x, y, z] of line) {
        const half = wide / 2 + 3 + Math.abs(z) * .004, by = x > x0 - half - 8 && x < x1 + half + 8;
        if (by && z < z0 + half + 5 && z > z1 - half - 5 && x > x0 - half && x < x1 + half) return 0;
        if (up > 5 && by && z < z1 && z > z1 - 480) most = Math.min(most, y - 3 + (z1 - z) * .026 - lie(z1));
      }
      return most;
    };

    // ---- Houses, row after row. The farther away, the larger the blocks that stand for many.
    const taken = city.houses.map(h => [h.x - 1, h.x + h.w + 1, h.z + 1, h.z - h.d - 1]), TINTS = far.tints.map(rgb);
    const free = (x0, x1, z0, z1) => !(z1 > -262 && x1 > AXIS - 21 + bend(z0) && x0 < AXIS + 21 + bend(z1)) && !taken.some(([a, b, c, e]) => x1 > a && x0 < b && z0 > e && z1 < c);
    const box = (x, y, z, w, h, d, tint, kind, b, on, share, ground = y) => houses.push([x, y, z, w, h, d, R(), ground, ...tint, kind, b, take, on, share]);
    function crown(x, y, z, w, d, tint, b, on, close, base) {// What stands on a roof: the stair, a tank on its legs, machines, a mast.
      const dark = tint.map(v => v * .8); if (w < 5) return;
      box(x + R.in(.08, .5) * w, y, z - d * R.in(.4, .6), Math.min(5, w * .32), R.in(2.4, 3.6), Math.min(5, d * .3), tint, 0, b, on, 0, base);
      if (!close) return;
      if (R.yes(.55)) box(x + R.in(.1, .75) * w, y + .9, z - d * R.in(.15, .35), R.in(1.6, 2.6), R.in(1.5, 2.1), 1.8, dark, 0, b, on, 0, base);
      for (let i = 0, n = Math.floor(R.in(0, 3.6)), u = R.in(.08, .5); i < n; i++) box(x + u * w + i * 1.5, y, z - .9, 1.1, 1.1, .8, dark, 0, b, on, 0, base);
      if (R.yes(.22)) { const at = [x + R.in(.2, .8) * w, y, z - d * .5]; city.wire(at, [at[0], y + R.in(5, 10), at[2]], {sag: 0, thick: .07, born: b + take}); }
    }
    for (let z = -17; z > -Z;) {
      const size = 1 + Math.min(2.4, Math.max(0, -z - 620) / 800), deep = R.in(10, 15) * size, reach = far.wide + far.spread * -z, close = z > -900;
      for (let x = -reach + R.in(0, 9); x < reach;) {
        const w = R.in(8, 19) * size, front = z - R.in(0, 2.5) * size, most = limit(x, x + w, front, front - deep);
        if (most > 7 && free(x, x + w, front, front - deep)) {
          const quarter = Math.sin(x * .011 + 2.1) * Math.sin(z * .009 + .7), high = R.yes(.055 + .05 * quarter), y = lie(front) - .3, b = born(front), on = glow(front, b);
          const h = Math.min(most, high ? R.in(32, 52) : (8 + 21 * R() ** 1.5) * (1 + .22 * quarter)), tint = R.of(TINTS), office = R.yes(.3);
          box(x, y, front, w, h, deep, tint, office ? 2 : 1, b, on, office ? R.in(.04, .34) : R.in(.10, .34)); crown(x, y + h, front, w, deep, tint, b, on, close, y);
          // Down in the street a lamp or the sign of a shop, and here and there a sign on a roof.
          if (R.yes(.62) && z < -80) points.push([x - R.in(.5, 2), y + R.in(4, 6.5), front + 1.2, .5, ...R.yes(.55) ? far.lamps[0] : far.lamps[1], 0, on, -1, 0, R()]);
          if (R.yes(.15) && z < -300) { const s = R.in(.35, .9); points.push([x + R.in(.2, .8) * w, y + (R.yes(.3) ? h + s + .5 : R.in(.25, .8) * h), front + .3, s, ...R.of(far.signs), -1, on, -1, R.in(.35, 2.1), R()]); }
        }
        x += w + R.in(.4, R.yes(.14) ? 9 : 2.6) * size;
      }
      z -= deep + R.in(2, R.yes(.3) ? 11 : 5) * size;
    }

    // ---- Towers in clusters, as they stand round the large stations. Each has red lamps on its corners, which blink together and slowly.
    const red = (x, y, z, d, b, own, period) => points.push([x, y, z, d, 1, .035, .02, period, b, -1, 0, own]);
    for (const [cx, cz, around, count, low, high] of far.clusters) for (let i = 0; i < count; i++) {
      const w = R.in(24, 46), d = R.in(24, 40), a = R() * 6.283, r = around * Math.sqrt(R()), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * .7, h = low + (high - low) * R() ** 1.3;
      if (!limit(x, x + w, z, z - d) || near.some(([nx, nz, nw]) => Math.abs(nx - x - w / 2) < (nw + w) / 2 && Math.abs(nz - z) < 60)) continue;
      const y = lie(z) - 1, b = born(z), on = glow(z, b), tint = R.of(TINTS).map(v => v * .8), own = R(), period = R.in(2.6, 3.8), homes = R.yes(.3);
      box(x, y, z, w, h, d, tint, homes ? 1 : 2, b, on, homes ? R.in(.16, .34) : R.in(.10, .5));
      if (R.yes(.6)) box(x + w * .14, y + h, z - d * .2, w * .72, R.in(5, 11), d * .6, tint, 0, b, on, 0, y);
      for (const u of [.03, .97]) red(x + u * w, y + h + 1.2, z + .3, 1.1, on, own, period);
      if (h > 120) for (const u of [.0, 1]) red(x + u * w, y + h * .55, z + .4, .8, on, own, period);
    }

    // ---- What goes along the roads: lamps on both sides, and cars that keep to the left. Those that come show white lamps, those that go away red ones.
    for (const [i, road] of roads.entries()) {
      for (let s = 20, k = 1; s < road.long; s += road.every, k = -k) for (const side of road.both ? [-1, 1] : [k]) {
        const [x, y, z] = road.at(s / road.long), [nx, nz] = road.side(s / road.long), out = side * road.wide / 2, b = glow(z, born(z)); if (-z > Z) continue;
        points.push([x + nx * out, y + 7.5, z + nz * out, .62, ...road.lamp, 0, b, -1, 0, R()]);
      }
      const start = glow(road.P[0][2], born(road.P[0][2]));
      for (let c = 0; c < road.cars; c++) for (const away of [1, -1]) {
        const lane = -away * road.wide * R.of([.14, .32]); points.push([lane, 1.5, (c + .5) / road.cars, away > 0 ? .55 : .7, ...away > 0 ? [.75, .035, .02] : [.95, .84, .66], 0, start, i, away * R.in(13, 19), R()]);
      }
      // The road itself: short slabs that lie in the light of its lamps. The raised one has walls on both sides and stands on columns, but none of them in the avenue.
      const n = Math.ceil(road.long / 11), slab = (x, y, z, w, h, d, b, on, tint, kind) => houses.push([x, y, z, w, h, d, 0, y - 1, ...tint, kind, b, 1, on, 0]);
      for (let k = 0; k < n; k++) {
        const [x0, y, z0] = road.at(k / n), [x1, , z1] = road.at((k + 1) / n), [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2], on = glow(z, born(z)); if (-z > Z) continue;
        if (road.up < 5) { slab(x - road.wide * .85, y - .6, Math.max(z0, z1) + 1, road.wide * 1.7, .6, Math.abs(z1 - z0) + 2, on, on, road.floor, 3); continue; }
        slab(Math.min(x0, x1) - .5, y - 1.8, z + road.wide / 2, Math.abs(x1 - x0) + 1, 2.7, road.wide, on - 2, on, road.floor, 3);
        if (k % 4 === 0 && Math.abs(x - roads[1].at((z - roads[1].P[0][2]) / (roads[1].P[2][2] - roads[1].P[0][2]))[0]) > 20) slab(x - 1.3, y - road.up, z + 1.3, 2.6, road.up - 1.8, 2.6, on - 3, on, TINTS[0], 0);
      }
    }
    ground(city, span ? span[0] : EVER, far, viaduct);

    // ---- Buffers, from near to far, so that what is hidden costs nothing.
    houses.sort((a, b) => b[2] - a[2]);
    const {U, keep} = city, own = {uPower: {value: new THREE.Vector4(1, 1, 1, 1)}, uBright: {value: 1}, uTraffic: {value: 1}, uRoad: {value: roads.flatMap(r => r.P.map(p => new THREE.Vector3(...p)))}};
    const material = (vertexShader, fragmentShader, more) => keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: {...U, ...own}, ...more}));
    const instances = (base, list, names) => {
      const g = keep(new THREE.InstancedBufferGeometry()), n = names.length; for (const [name, [data, size]] of Object.entries(base)) if (name !== 'index') g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), size));
      g.setIndex(base.index); names.forEach((name, k) => { const a = new Float32Array(list.length * 4); list.forEach((q, i) => { for (let j = 0; j < 4; j++) a[i * 4 + j] = q[k * 4 + j]; }); g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 4)); }); g.instanceCount = list.length; g.boundingSphere = new THREE.Sphere(); return g;
    };
    const cube = {position: [[0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1], 3],
      normal: [[[0, 0, 1], [-1, 0, 0], [1, 0, 0], [0, 1, 0]].flatMap(n => [n, n, n, n].flat()), 3], index: [0, 4, 8, 12].flatMap(k => [k, k + 1, k + 2, k, k + 2, k + 3])};
    city.mover({name: 'far', meshes: [
      {geometry: instances(cube, houses.map(([x, y, z, w, h, d, seed, g, r1, g1, b1, kind, ...time]) => [x, y, z, w, h, d, seed, g, r1, g1, b1, kind, ...time]), ['aAt', 'aSize', 'aTint', 'aTime']), material: material(HOUSE_V, HOUSE, {side: THREE.DoubleSide}), order: 10},
      {geometry: instances({position: [[-1, -1, 1, -1, 1, 1, -1, 1], 2], index: [0, 1, 2, 0, 2, 3]}, points, ['aPlace', 'aColour', 'aMove']), material: material(POINT_V, POINT, {
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      }), order: 57},
    ]});
    return {
      houses: houses.length, points: points.length, took: performance.now() - took,
      // The power fails here as it does everywhere, a little sooner, and not in all houses at once.
      state(t, story) { own.uPower.value.set(...[.1, .4, .7, .95].map(q => story.power(t, 1, q))); own.uBright.value = story.far.lamps(t); own.uTraffic.value = story.far.traffic(t); },
      // The two lamps on one of the near towers blink together too.
      blink: (t, x) => .12 + .88 * soft((Math.sin(6.2832 * (t / (2.9 + x % 1) + x * .37)) + .25) / .6),
    };
  }

  // The land under it, dark and seen only where no house stands, and the viaduct of the near railway, which a wide picture must not see ending.
  function ground(city, born, {wide, spread, deep}, viaduct) {
    city.build({at: [0, 0, 0], tint: '#55585a', born}, m => {
      m.of('cast'); const zs = [-16, -120, -236, -400, -540, -620, -700, -780, -860, -1400, -2400, -deep - 300];
      for (let i = 1; i < zs.length; i++) { const [a, b] = [zs[i - 1], zs[i]], [p, q] = [wide - spread * a + 60, wide - spread * b + 60]; m.quad([-p, lie(a) - 4, a], [p, lie(a) - 4, a], [q, lie(b) - 4, b], [-q, lie(b) - 4, b]); }
    });
    const {bay, left, right} = viaduct, w = bay - .84, deck = {y: 6.4, z0: 0, deep: 8.8, bay, when: () => born}, [first, last] = viaduct.rails;
    for (const x of [left.from - 4 * bay, right.from + right.bays * bay]) {
      Tokyo.rail.frames(city, {...deck, x0: x, x1: x + 4 * bay});
      for (let i = 0; i < 4; i++) city.wall({at: [x + i * bay + .42, 0, -1.25], w, h: 5.42, floor: 5.42, style: 'under', tint: '#8b877e', tint2: '#6d7a72', bays: 1, seed: i * .37, born});
    }
    for (let k = 1; k <= 5; k++) for (const x of [first - k * 5, last + k * 5]) for (const z of [-2.5, -6.3]) city.put('track', {at: [x, 6.9, z], born});
  }
  return {build, lie};
})();
