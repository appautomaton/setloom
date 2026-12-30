/* SPDX-License-Identifier: AGPL-3.0-only */
// The light that signs, shops and street lamps throw on everything around them. Lamps stand still, so how much of each reaches a place is worked out once; what changes with the music is only
// how far each of them is on. For every cubic metre of the near city the eight strongest lamps are kept, and a small pass mixes them whenever one of them changes.
// At night nothing else is there to hide where a lamp stops. So then light reaches farther and fades out, and what falls on the ground comes back from it.
// The grid is the one that kit.js reads in `gather`: 96 by 40 cells of a metre, and 101 slices that grow wider with the distance.
Tokyo.glow = (() => {
  const NX = 96, NY = 40, NZ = 101, X0 = -44, Y0 = -1.5, W = 980, H = 462, KEEP = 8, FAR = 24, PI = Math.PI, STEP = 1 / Math.log(1.075);
  const depth = k => k <= 19 ? 48 - 2 * k : k <= 61 ? 29 - k : -32 - (1.075 ** (k - 61) - 1) / .075, soft = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  // What stands in the way of light: blocks of one metre that lie inside a house.
  const SX = 100, SY = 48, SZ = 300, OX = -46, OY = -2, OZ = 50, stone = blocks => { const g = new Uint8Array(SX * SY * SZ); for (const [x0, y0, z0, x1, y1, z1] of blocks) { const a = [Math.ceil(x0 - OX - .3), Math.ceil(y0 - OY - .5), Math.ceil(OZ - z1 - .3)], b = [Math.floor(x1 - OX - .7), Math.floor(y1 - OY - .5), Math.floor(OZ - z0 - .7)]; for (let z = Math.max(0, a[2]); z <= Math.min(SZ - 1, b[2]); z++) for (let y = Math.max(0, a[1]); y <= Math.min(SY - 1, b[1]); y++) for (let x = Math.max(0, a[0]); x <= Math.min(SX - 1, b[0]); x++) g[(z * SY + y) * SX + x] = 1; } return g; };

  // ---- What only the night knows.
  // NEXT: how many near lamps every cell knows. The rest is how many lanterns and tubes the shaders have room for: uKey, uAir and uTubeA in city.js.
  const NEXT = 8, KEYS = 3, AIR = 20, TUBES = 32, up = s => s.way[1] < -.9 && s.area === 1, ground = z => Tokyo.scene?.hill(z) ?? 0;
  // The three lanterns nearest to the camera. kit.js works out their light itself, with shadows, so the grid only gets what comes back from the ground under them.
  const keys = spots => spots.filter(up).sort((a, b) => b.at[2] - a.at[2]).slice(0, KEYS);
  // The lit ground under a lantern or before a shop is a faint lamp of its own that shines upwards. This is what still gives a wall its form above the lamps.
  const bounce = s => {
    const [x, y, z] = s.at, h = y - ground(z), own = {turn: 0, way: [0, 1, 0], both: false};
    if (up(s)) return [{...own, at: [x, ground(z), z], half: [2.6, .1, 2.6], area: 60, gain: .11 / (1 + PI * h * h)}];
    if (s.tube) return s.way[1] > -.5 || h > 8 ? [] : [{...own, at: [x, ground(z), z], half: [Math.max(1.2, s.half[0]), .1, 1.2], area: 24, gain: .10 * s.area / (s.area + PI * h * h)}];
    if (s.way[1] < .1 && s.half[0] * s.half[1] > 2 && h < 3) return [{...own, at: [x + s.way[0] * 2, ground(z), z + s.way[2] * 2], half: [s.half[0] * .7, .1, 1.2], area: s.half[0] * 5, gain: .05}];
    return [];
  };

  // spots: {at: the middle, turn, half: [w, h, d] / 2, way: where it shines, both: to both sides, rgb, lamp, power}
  function make(city, pass, spots, blocks, night = false) {
    if (spots.length > 255) throw new Error(`${spots.length} lamps, and there are numbers for 255`);
    const {U, keep, renderer} = city, wall = stone(blocks), n = NX * NY * NZ, who = new Uint8Array(n * KEEP), much = new Float32Array(n * KEEP), way = new Float32Array(n * KEEP * 3), near = new Uint8Array(n * NEXT), close = new Float32Array(n * NEXT).fill(1e9), felt = new Uint8Array(n * NEXT);
    const table = new Float32Array(256 * 4 * 4), key = night ? keys(spots) : [], air = night ? spots.filter(up).slice(0, AIR) : [], tubes = night ? spots.filter(s => s.tube) : [];
    const FAINT = night ? .0035 : .010, NOTHING = night ? .0008 : .004, LONG = night ? 34 : FAR;
    const inside = (v, half) => Math.min(half, Math.max(-half, v));

    spots.forEach((s, q) => {
      const id = q + 1, [hx, hy, hz] = s.half;
      table.set([...s.at, s.turn], id * 4); table.set([hx, hy, hz, s.round ? 2 : s.both ? 1 : night && s.tube ? -1 : 0], (256 + id) * 4); table.set([...s.way, s.area ?? 4 * hx * hy], (512 + id) * 4);
      if (!key.includes(s)) spread(s, id, s, 1);
      if (night) for (const b of bounce(s)) spread(b, id, s, b.gain);
    });

    // Goes through all cells that a lamp can reach. `gain` is how bright it is beside the lamp it belongs to: 1 for the lamp itself, little for the ground it lights.
    function spread(s, id, lamp, gain) {
      const [cx, cy, cz] = s.at, c = Math.cos(s.turn), v = Math.sin(s.turn), [hx, hy, hz] = s.half, A = s.area ?? 4 * hx * hy, L = Math.max(...lamp.rgb) * (lamp.power ?? 1), itself = s === lamp;
      const reach = Math.min(LONG, Math.max(3.6, Math.sqrt(A * L * gain / (PI * FAINT)))), R = reach + Math.max(hx, hz);
      const k0 = Math.max(0, Math.floor(at(cz + R))), k1 = Math.min(NZ - 1, Math.ceil(at(cz - R)));
      const x0 = Math.max(0, Math.floor(cx - R - X0)), x1 = Math.min(NX - 1, Math.ceil(cx + R - X0));
      const y0 = Math.max(0, Math.floor(cy - reach - hy - Y0)), y1 = Math.min(NY - 1, Math.ceil(cy + reach + hy - Y0));
      for (let k = k0; k <= k1; k++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = X0 + x + .5, py = Y0 + y + .5, pz = depth(k), dx = px - cx, dy = py - cy, dz = pz - cz, i = (k * NY + y) * NX + x;
        const lx = dx * c - dz * v, lz = dx * v + dz * c, bx = inside(lx, hx), by = inside(dy, hy), bz = inside(lz, hz), r = Math.hypot(lx - bx, dy - by, lz - bz);
        if (r > reach) continue;
        if (r < 4.1 && itself) beside(i, id, r, Math.sqrt((1 - soft(1.2, 3, r - .8)) * A / (A + PI * r * r)) * 255);
        // What is near is worked out by kit.js from the true shape of the lamp.
        const far = itself ? soft(1.2, 3, r) : 1; if (far <= 0) continue;
        const ux = bx * .72 - lx, uy = by * .72 - dy, uz = bz * .72 - lz, m = Math.max(.05, Math.hypot(ux, uy, uz)), to = [(ux * c + uz * v) / m, uy / m, (-ux * v + uz * c) / m];
        let e = -(to[0] * s.way[0] + to[1] * s.way[1] + to[2] * s.way[2]); e = s.round ? 1 : s.both ? Math.abs(e) : Math.max(0, e);
        let f = e * A / (A + PI * m * m) * far; if (night) f *= gain * (1 - soft(reach * .55, reach, r));
        if (f * L < NOTHING) continue;
        const shut = between(px, py, pz, to, m); if (shut > 1) continue;
        keepStrongest(i, id, shut ? f * .35 : f, L, to);
      }
    }
    // The lamps nearest to a cell, and how much of each it feels.
    function beside(i, id, r, share) {
      const o = i * NEXT;
      for (let j = 0; j < NEXT; j++) if (r < close[o + j]) {
        for (let m = NEXT - 1; m > j; m--) { close[o + m] = close[o + m - 1]; near[o + m] = near[o + m - 1]; felt[o + m] = felt[o + m - 1]; }
        close[o + j] = r; near[o + j] = id; felt[o + j] = share; return;
      }
    }
    // How many blocks of stone stand between a cell and a lamp, up to two. The first and the last metre do not count, because signs hang on walls.
    function between(px, py, pz, to, m) {
      const steps = Math.ceil(m / .8); let shut = 0;
      for (let g = 1; g < steps && shut < 2; g++) {
        const d = m * g / steps; if (d < .9 || m - d < .9) continue;
        const a = Math.floor(px + to[0] * d - OX), b = Math.floor(py + to[1] * d - OY), z = Math.floor(OZ - (pz + to[2] * d));
        if (a >= 0 && a < SX && b >= 0 && b < SY && z >= 0 && z < SZ && wall[(z * SY + b) * SX + a]) shut++;
      }
      return shut;
    }
    // Eight places in every cell, the strongest lamp first.
    function keepStrongest(i, id, f, L, to) {
      const w = f * L, o = i * KEEP;
      for (let j = 0; j < KEEP; j++) if (w > much[o + j] * power(who[o + j])) {
        for (let q = KEEP - 1; q > j; q--) { much[o + q] = much[o + q - 1]; who[o + q] = who[o + q - 1]; for (let g = 0; g < 3; g++) way[(o + q) * 3 + g] = way[(o + q - 1) * 3 + g]; }
        much[o + j] = f; who[o + j] = id; for (let g = 0; g < 3; g++) way[(o + j) * 3 + g] = to[g];
        return;
      }
    }
    function power(id) { return id ? Math.max(...spots[id - 1].rgb) * (spots[id - 1].power ?? 1) : 0; }
    // From lists to pictures. Slices lie side by side, ten to a row, each with a border of one cell so that it can be read smoothly.
    const pick = new Uint8Array(W * H * KEEP * 4), dirs = new Uint8Array(W * H * KEEP * 4), first = new Uint8Array(W * H * NEXT * 2);
    for (let k = 0; k < NZ; k++) for (let y = -1; y <= NY; y++) for (let x = -1; x <= NX; x++) { const i = (k * NY + Math.min(NY - 1, Math.max(0, y))) * NX + Math.min(NX - 1, Math.max(0, x)), p = (Math.floor(k / 10) * 42 + 1 + y) * W + k % 10 * 98 + 1 + x; for (let j = 0; j < NEXT; j++) { const q = ((j >> 2) * W * H + p) * 4 + j % 4; first[q] = near[i * NEXT + j]; first[q + W * H * NEXT] = felt[i * NEXT + j]; }
      for (let j = 0; j < KEEP; j++) { const o = i * KEEP + j, t = (j * W * H + p) * 4; if (!who[o]) continue; const f = Math.min(65535, Math.round(Math.sqrt(Math.min(1, much[o])) * 65535)); pick[t] = who[o]; pick[t + 1] = f >> 8; pick[t + 2] = f & 255; for (let g = 0; g < 3; g++) dirs[t + g] = Math.round((way[o * 3 + g] * .5 + .5) * 255); dirs[t + 3] = 255; } }
    const layers = (data, deep = KEEP) => { const t = keep(new THREE.DataArrayTexture(data, W, H, deep)); t.format = THREE.RGBAFormat; t.needsUpdate = true; return t; }, one = keep(new THREE.DataTexture(first.subarray(0, W * H * 4), W, H, THREE.RGBAFormat)); one.needsUpdate = true; const spotMap = keep(new THREE.DataTexture(table, 256, 4, THREE.RGBAFormat, THREE.FloatType)); spotMap.needsUpdate = true;
    const out = keep(new THREE.WebGLRenderTarget(W, H, {count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}));
    const mix = keep(pass.material(`precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;layout(location=0) out vec4 a;layout(location=1) out vec4 b;uniform sampler2DArray uPick,uDirs;uniform sampler2D uSpots;void main(){vec3 c=vec3(0.),d=vec3(0.);ivec2 p=ivec2(gl_FragCoord.xy);for(int i=0;i<${KEEP};i++){vec4 k=texelFetch(uPick,ivec3(p,i),0)*255.+.5;int id=int(k.x);if(id<1)break;float w=(floor(k.y)*256.+floor(k.z))/65535.;w*=w;vec3 L=texelFetch(uSpots,ivec2(id,3),0).rgb*w;c+=L;d+=(texelFetch(uDirs,ivec3(p,i),0).xyz*2.-1.)*dot(L,vec3(.2126,.7152,.0722));}a=vec4(c,1.);b=vec4(d,1.);}`, {uPick: {value: layers(pick)}, uDirs: {value: layers(dirs)}, uSpots: {value: spotMap}}));
    // A place is lit from near by four lamps at most. By itself those are the four nearest. Where a style leaves most lamps dark, or hangs many close together, they are the four it feels most
    // of those that are on. One lantern among dark ones would lose its light half a metre away otherwise, and a row of tubes would leave squares on the wall.
    const lit = night && keep(new THREE.WebGLRenderTarget(W, H, {depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter}));
    const sift = night && keep(pass.material(`precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;out vec4 o;uniform sampler2DArray uNext;uniform sampler2D uSpots;
      void main(){
        vec4 four=vec4(0.),most=vec4(0.);
        for(int i=0;i<${NEXT};i++){
          float id=texelFetch(uNext,ivec3(gl_FragCoord.xy,i/4),0)[i%4],w=texelFetch(uNext,ivec3(gl_FragCoord.xy,i/4+${NEXT / 4}),0)[i%4];if(id<=0.)break;
          vec3 L=texelFetch(uSpots,ivec2(int(id*255.+.5),3),0).rgb;w*=w*max(L.r,max(L.g,L.b));
          for(int j=0;j<4;j++)if(w>most[j]){float a=most[j],b=four[j];most[j]=w;four[j]=id;w=a;id=b;}}
        o=four;}`, {uNext: {value: layers(first, NEXT / 2)}, uSpots: {value: spotMap}}));
    city.memory.glow = (city.memory.glow ?? 0) + W * H * (KEEP * 8 + 4 + 16 + (night ? NEXT * 2 + 4 : 0));
    // Tells the shaders where all of it is. The day and the night have a grid each, and only the one that is needed is ever worked out.
    const use = () => { U.uSpots.value = spotMap; U.uFieldN.value = one; U.uFieldC.value = out.textures[0]; U.uFieldD.value = out.textures[1]; };
    // How bright a lamp is now. Paper with a tube behind it tires every colour, and so does what it throws.
    const PAPER = [1, .90, .76], faded = ([r, g, b]) => { const l = .2126 * r + .7152 * g + .0722 * b; return [r, g, b].map(v => l + (v - l) * .66); };
    const sodium = ([r, g, b]) => [r, g * .81, b * .64];
    const base = spots.map(s => night && s.paper ? faded(s.rgb) : s.rgb), own = spots.map((s, i) => !night ? s.rgb : s.paper ? base[i].map((v, k) => v * PAPER[k]) : up(s) ? sodium(s.rgb) : s.rgb);
    // A colour that somebody gave a lamp shines through the picture of a sign, and takes the place of the colour of any other lamp.
    const {lamps, tone} = city, colour = i => {
      const s = spots[i], c = s.lamp ? tone(s.lamp) : null; if (!c) return own[i];
      const most = Math.max(...s.rgb); return c.map((v, k) => v * (s.paper ? base[i][k] : most));
    };
    const level = s => (s.lamp ? lamps[s.lamp] / 255 : 1) * (s.power ?? 1), place = new Map(spots.map((s, i) => [s, i]));
    const lanterns = gain => {
      key.forEach((s, i) => { const v = level(s) * gain; U.uKey.value[i].set(...s.at, v); U.uKeyC.value[i].set(...colour(place.get(s))).multiplyScalar(v); });
      air.forEach((s, i) => { U.uAir.value[i].set(...s.at, level(s) * gain); U.uAirC.value[i].set(...colour(place.get(s)).map(v => v ** .7)); });
      // The air has room for so many tubes in one picture. If more are on, those get it that are brightest from where the camera stands, and one that is about to lose its place fades out first.
      const {x, y, z} = city.camera.position, lit = tubes.map(s => { const l = level(s) * gain; return {s, l, seen: l / (9 + (s.at[0] - x) ** 2 + (s.at[1] - y) ** 2 + (s.at[2] - z) ** 2)}; }).filter(q => q.l > 0);
      if (lit.length > TUBES) lit.sort((a, b) => b.seen - a.seen);
      const last = lit[TUBES]?.seen ?? 0; lit.length = U.uTubes.value = Math.min(lit.length, TUBES);
      lit.forEach(({s, l, seen}, i) => {
        U.uTubeA.value[i].set(...s.tube[0], 1); U.uTubeB.value[i].set(...s.tube[1]);
        U.uTubeC.value[i].set(...colour(place.get(s)).map(v => v ** .7)).multiplyScalar(l * (last ? Math.min(1, (seen / last - 1) * 4) : 1));
      });
    };
    // Mixes them anew. Returns whether anything had changed.
    return {use, keys: key, update(gain) {
      let dirty = false; if (night) lanterns(gain);
      spots.forEach((s, q) => { const o = (768 + q + 1) * 4, l = level(s) * gain, c = colour(q); for (let g = 0; g < 3; g++) { const v = Math.fround(c[g] * l); if (table[o + g] !== v) { table[o + g] = v; dirty = true; } } });
      if (dirty) { spotMap.needsUpdate = true; pass.draw(mix, out); }
      if (night) { const styled = spots.some(s => s.lamp && (s.tube ? lamps[s.lamp] : tone(s.lamp))); if (styled && (dirty || U.uFieldN.value === one)) pass.draw(sift, lit); U.uFieldN.value = styled ? lit.texture : one; }
      return dirty;
    }};
  }
  // The slice in which something at that depth lies.
  const at = z => z > 10 ? (48 - z) * .5 : z > -32 ? 29 - z : 61 + Math.log(1 + (-32 - z) * .075) * STEP;
  return {make};
})();
