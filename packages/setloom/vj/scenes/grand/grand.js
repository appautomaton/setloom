/* SPDX-License-Identifier: AGPL-3.0-only */
// Sets the piano up, keeps the light of all that stands still for every view of it, and draws one second of the piece.
globalThis.Grand = (() => {
  const {PI, cos, sin, min, max, hypot} = Math, S = Scale, {W, X0, pens} = Build, {notes} = S, unit = v => { const l = hypot(...v); return v.map(x => x / l); };

  const FLOOR = -6.5;                                                    // How far under the strings the ground lies.

  // ---- What the notes move: the keys, the hammers with their shanks, and the dampers.
  function moving(list) {
    const objects = [], add = (at, turn, draw, motion) => { objects.push({at, turn, motion}); draw(pens(list, objects.length)); };   // Object 0 is everything that stands still.
    const PIVOT = 300, KEYTOP = -.93, LONG = 150, SHARP = 95, back = (190 - PIVOT) / 100, u = S.KEY / 100;
    for (let p = 21; p <= 108; p++) {
      const n = p - 20, v = S.keyV(p) / 100, white = S.white(p), at = [(PIVOT - X0) / 100, v, KEYTOP];
      if (white) {
        // A white key is cut out where its black neighbours stand.
        const l = -u / 2 + .006, r = u / 2 - .006, half = .062, side = (q, s) => q >= 21 && q <= 108 && !S.white(q) ? S.keyV(q) / 100 - v + s * half : null, R = side(p - 1, 1) === null ? null : side(p - 1, 1), L = side(p + 1, -1), cut = back - SHARP / 100 - .02, front = back - LONG / 100, end = back + .1;
        // The treble is at minus y, so the lower neighbour stands at plus y.
        const low = side(p - 1, -1), high = side(p + 1, 1), shape = Mesh.round([[front, l, .035], ...(high === null ? [[end, l, .016]] : [[cut, l, .02], [cut, high, .02], [end, high, .016]]), ...(low === null ? [[end, r, .016]] : [[end, low, .016], [cut, low, .02], [cut, r, .02]]), [front, r, .035]], .02, {n: 4});
        add(at, 0, g => g.solid({shape, cut: true, z: [-.32, 0], bevel: .012, n: 3, mat: 'ivory'}), s => ({ry: -.052 * s.keys[n]}));
      } else add(at, 0, g => g.solid({shape: Mesh.rect(SHARP / 100 + .1, .118, .03, back - SHARP / 200 + .05, 0), z: [-.28, .125], draft: .014, bevel: .020, n: 5, crown: [.03, .34], mat: 'ebony', warp: ([a, b, c], n) => a < back - .8 ? [[a + max(0, c) * .55, b, c], n] : [[a, b, c], n]}), s => ({ry: -.050 * s.keys[n]}));
    }
    for (const o of notes.slice(1)) {
      const w = [.095, .105, .112][o.spread.length - 1], pivot = [(S.STRIKE - 130 - X0) / 100, o.v / 100, -.52 + o.zNear * .9], big = 1.12 - o.n * .0036, head = S.range(17, i => { const a = PI * (i / 16), r = [.125 * big, .30 * big]; return [1.3 - r[0] * cos(a) * (1 - .25 * sin(a)), .19 + r[1] * sin(a)]; }).map(([x, z]) => [x, z]);
      add(pivot, 0, g => {
        g.tube({points: [[0, 0, 0], [.65, 0, 0], [1.3, 0, 0]], radius: .031, seg: 8, step: 1, mat: 'shank'}); g.box({at: [1.3, 0, 0], w: .15, h: w * .8, r: .02, z: [-.12, .24], bevel: .01, mat: 'shank'});
        g.skin(S.range(7, k => { const y = (k / 6 - .5) * w, e = k === 0 || k === 6 ? .93 : 1; return head.map(([x, z]) => [1.3 + (x - 1.3) * e, y, .19 + (z - .19) * e]); }), 'wool', {flip: true});
        for (const e of [-1, 1]) g.skin([head.map(([x, z]) => [1.3 + (x - 1.3) * .93, e * w / 2, .19 + (z - .19) * .93]), head.map(([x]) => [1.3 + (x - 1.3) * .5, e * w / 2, .185])], 'wool', {flip: e > 0});
      }, s => ({ry: .30 * (1 - s.hammers[o.n])}));
    }
    for (const o of notes.slice(1, S.DAMPERS + 1)) {
      const long = S.mix(.98, .40, ((o.n - 1) / 69) ** .8), w = [.085, .105, .108][o.spread.length - 1], c = o.at(26 + long * 50), z = o.zNear + (o.bass ? .04 : 0), turn = Math.atan2(o.d[1], o.d[0]);
      add([...W(c), z], turn, g => { g.box({w: long, h: w * .82, r: .012, z: [-.02, .08], bevel: .008, n: 2, mat: 'wool'}); g.box({w: long - .02, h: w, r: .022, z: [.07, .20], bevel: .020, n: 3, crown: [.01, .05], mat: 'damper'}); }, s => ({z: .085 * s.dampers[o.n]}));
    }
    return objects;
  }

  // ---- The strings: straight pieces of four corners each, [x, y, z, place on the sounding length], [direction, side], [note, half width, copper with .4 more for the first string of a note and .2 for the others, way along]. And the ribbons that throw their shadows.
  function wires() {
    const line = {v: [], i: []}, shade = Mesh.list(), pit = Look.index('pit');
    const lay = (s, a, b, r, copper) => { const share = s.j === (notes[s.note].spread.length === 3 ? 1 : 0) ? .4 : .2; const d = unit(b.p.map((x, i) => x - a.p[i])), first = line.v.length / 12; for (const [q, w] of [[a, 1], [b, 1]]) for (const side of [-1, 1]) line.v.push(...q.p, q.s, ...(q.d ?? d), side, s.note, r / 100, copper + share, q.long); line.i.push(first, first + 1, first + 2, first + 1, first + 3, first + 2); };
    const shadow = (a, b, r) => { const d = unit(b.map((x, i) => x - a[i])), n = [-d[1] * r / 100, d[0] * r / 100], k = shade.count; for (const [p, q] of [[a, -1], [a, 1], [b, -1], [b, 1]]) shade.v.push(p[0] + n[0] * q, p[1] + n[1] * q, p[2], 0, 0, 1, 0, 0, pit, 0); shade.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); };
    for (const s of S.strings) {
      const o = notes[s.note], P = (p, z) => [...W(p), z], near = P(s.near, s.zNear), far = P(s.far, s.zFar), N = max(10, Math.ceil(o.L / 26)), core = s.wound ? .55 + .3 * (20 - s.note) / 19 : s.r, long = o.L / 100, D = unit(far.map((x, i) => x - near[i]));
      const ends = [[P(s.touch, s.zNear - .012), P(s.felt, s.zNear - .004)], [P(s.felt, s.zNear - .004), near], [far, P(s.rear, s.zFar)], [P(s.rear, s.zFar), P(s.hitch, s.zHitch)]]; let way = 0;
      for (const [a, b] of ends) { const l = hypot(...a.map((x, i) => x - b[i])); lay(s, {p: a, s: -1, long: way}, {p: b, s: -1, long: way += l}, core, 0); shadow(a, b, core); }
      const at = k => near.map((x, i) => S.mix(x, far[i], k)), cuts = [0, ...(s.wound ? [.011] : []), ...S.range(N - 1, i => (i + 1) / N).filter(k => !s.wound || k > .02 && k < .98), ...(s.wound ? [.989] : []), 1];
      cuts.slice(1).forEach((b, i) => { const a = cuts[i], copper = s.wound && a > .005 && b < .995; lay(s, {p: at(a), s: a, d: D, long: a * long}, {p: at(b), s: b, d: D, long: b * long}, copper ? s.r : core, +copper); });
      shadow(near, far, s.r);
    }
    return {line, shade};
  }

  function make(canvas) {
    const L = Light(canvas), {gl, shared} = L, P = Object.fromEntries(Object.entries(L.shaders).map(([k, f]) => [k, f()]));
    const still = Mesh.list(), live = Mesh.list(); Build.still(still, 0); const objects = moving(live), {line, shade} = wires(), table = new Float32Array((objects.length + 1) * 8);
    const drawStill = L.mesh(still), drawMoving = L.mesh(live), drawShade = L.mesh(shade), drawLines = L.mesh(line, [[4, 0], [4, 16], [4, 32]], 48), counts = {still: still.i.length / 3, moving: live.i.length / 3, line: line.i.length / 3};
    shared.uObjects = L.texture(2, objects.length + 1, gl.RGBA32F, gl.RGBA, gl.FLOAT); shared.uNotes = L.texture(3, 89, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    const G = Glow(L); let fresh = {}, sized = '';
    const drop = set => { for (const k in set) { set[k].free?.(); delete set[k]; } };

    function put(t) {
      const s = Play.at(t); objects.forEach((o, i) => { const m = o.motion(s), k = (i + 1) * 8; table[k] = o.at[0]; table[k + 1] = o.at[1]; table[k + 2] = o.at[2] + (m.z ?? 0); table[k + 5] = m.ry ?? 0; table[k + 6] = o.turn; });
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shared.uObjects); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2, objects.length + 1, gl.RGBA, gl.FLOAT, table); gl.bindTexture(gl.TEXTURE_2D, shared.uNotes); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, 89, gl.RGBA, gl.FLOAT, s.strings); return s;
    }

    // ---- The light that is kept, for one view: {eye, to, up, half, lamp, box, lens}. w and h are its pixels. A generator, so that the page stays alive.
    function* light(view, w, h, passes = L.PASSES, gather = false) {
      const lamp = view.lamp, SUN = L.HALF * (view.sun ?? 1), [axisA, axisB] = L.frame(lamp), cam = L.camera(view), inside = L.fine ? gl.RGBA32F : gl.RGBA16F, type = L.fine ? gl.FLOAT : gl.HALF_FLOAT, sum = L.target(w, h, Array.from({length: gather ? 4 : 2}, () => [inside, type])), part = 1 / passes, frac = x => x - Math.floor(x);
      const [x0, y0, x1, y1] = view.box ?? [-14, -8, 14, 8], around = d => [x0 - d, y0 - d, x1 + d, y1 + d, -2, 1], lampBox = around(.8), skyBox = around(2), lampOf = from => L.fit(L.lampCamera(from, 1), lampBox), shape = (half, long) => { const k = long / max(...half); return half.map(v => Math.ceil(v * k / 64) * 64); };
      const lampWindow = lampOf(lamp), [mw, mh] = shape(lampWindow.half, L.MAP), lampMap = L.target(mw, mh), skyMap = L.target(L.SKY, L.SKY, [[gl.RGBA8, gl.UNSIGNED_BYTE]]);
      const own = {view, w, h, cam, window: lampWindow, shared: {uCam: cam.matrix, uInv: L.inverse(cam.matrix), uInvFull: L.inverse(cam.matrix), uEye: cam.eye, uLamp: lamp, uLampCam: lampWindow.matrix, uSpan: lampWindow.half.map(v => SUN * hypot(...lamp) / 2 / v), uCell: [.5 / view.half[0], .5 / view.half[1]], uWindow: [0, 0, 1, 1], uLens: [(view.lens ?? 0) * hypot(...view.eye.map((v, i) => v - view.to[i])) / view.half[1] / 2, 1 / hypot(...view.eye.map((v, i) => v - view.to[i]))]}};
      Object.assign(shared, own.shared); put(0); own.front = L.target(w, h); own.map = L.target(mw, mh); own.still = L.target(w >> 1, h >> 1, [[gl.RG16F, gl.HALF_FLOAT, gl.RG]], {mips: true}); if (gather) own.floor = L.target(w >> 1, h >> 1, [[inside, type]], {linear: true});
      try {
        const lamps = () => { Object.assign(shared, own.shared); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); };
        lamps(); L.onto(own.front); P.none({}); drawStill(); L.onto(own.map); P.none({uCam: lampWindow.matrix}); drawStill(); drawShade(); L.onto(own.still); gl.disable(gl.DEPTH_TEST); P.height({uFront: own.front.depth, uRes: [w >> 1, h >> 1]}); L.sheet(); own.still.done(); L.onto(sum);
        for (let i = 0; i < passes; i++) {
          lamps(); const a1 = frac(.5 + i * .7548777) * 2 - 1, b1 = frac(.5 + i * .5698403) * 2 - 1, from = lamp.map((x, k) => x + (axisA[k] * a1 + axisB[k] * b1) * SUN), e = max(.03, frac(.25 + i * .8191725)), a = frac(i * .6710436) * 2 * PI, sky = [Math.sqrt(1 - e * e) * cos(a), Math.sqrt(1 - e * e) * sin(a), e], lampCam = lampOf(from).matrix, skyCam = L.fit(L.skyCamera(sky, 1), skyBox).matrix;
          L.onto(lampMap); P.none({uCam: lampCam}); drawStill(); drawShade(); L.onto(skyMap); P.flat({uCam: skyCam}); drawStill();
          // A place on the lens, evenly spread over a disc.
          const q = Math.sqrt((i + .5) / passes) * (view.lens ?? 0), g = i * 2.3999632, eye = L.camera(view, [q * cos(g), q * sin(g)], (frac(.5 + i * .618034) - .5) * 2 / w * 1.1, (frac((i + .5) / passes) - .5) * 2 / h * 1.1);
          L.onto(sum, {clear: false, colour: false}); gl.clear(gl.DEPTH_BUFFER_BIT); P.none({uCam: eye.matrix}); drawStill(); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthFunc(gl.EQUAL);
          (gather ? G.gather : P.bake)({uCam: eye.matrix, uFrom: from, uSky: sky, uPart: part, uLampCam: lampCam, uSkyCam: skyCam, uLampMap: lampMap.depth, uSkyMap: skyMap.depth, uSkyColour: skyMap.all[0]}); drawStill();
          if (gather) { L.onto(own.floor, {clear: !i}); gl.disable(gl.DEPTH_TEST); G.floor({uRes: [w >> 1, h >> 1], uFrom: from, uSky: sky, uPart: part, uFloorZ: FLOOR, uLampCam: lampCam, uSkyCam: skyCam, uLampMap: lampMap.depth, uSkyMap: skyMap.depth}); L.sheet(); }
          yield i;
        }
        lamps(); own.light = L.target(w, h, [[gl.RGBA16F, gl.HALF_FLOAT], [gl.RGBA16F, gl.HALF_FLOAT]], {linear: true}); L.onto(own.light); gl.disable(gl.DEPTH_TEST); P.copy({uKey: sum.all[0], uRoom: sum.all[1]}); L.sheet();
        if (gather) { own.skin = L.target(w, h, [[gl.RGBA8, gl.UNSIGNED_BYTE], [gl.RGBA16F, gl.HALF_FLOAT]], {linear: true}); L.onto(own.skin); G.keep({uSkin: sum.all[2], uFace: sum.all[3]}); L.sheet(); } gl.enable(gl.DEPTH_TEST);
      } finally { gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); [lampMap, skyMap, sum].forEach(t => t.free()); }
      return own;
    }

    // ---- The number of pixels of a picture. The light may have been worked out for more or fewer, so this can change at any moment.
    function size(w, h) {
      if (sized === `${w} ${h}`) return; sized = `${w} ${h}`; drop(fresh); const half = gl.HALF_FLOAT, near = Math.ceil(w / 5), nearH = Math.ceil(h / 5);
      Object.assign(fresh, {relief: L.target(w, h, [[gl.RGBA16F, half]], {mips: true}), veil: L.target(w, h, [[gl.RGBA8, gl.UNSIGNED_BYTE]]), shine: L.target(near, nearH, [[gl.RGBA16F, half]], {mips: true}), halo: L.target(near, nearH, [[gl.RGBA16F, half]], {linear: true})});
      canvas.width = w; canvas.height = h; shared.uRes = [w, h];
    }
    // The map of what moves, as the lamp of a view sees it.
    const cover = L.target(1536, 1024, [[gl.RG16F, gl.HALF_FLOAT, gl.RG]], {mips: true, smooth: true}), dark = L.texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

    // window = [x, y, width, height] shows a part of a view, in parts of it, from the lower left. dim darkens the picture. light: a style of styles.js, for which the view must have been lit with `gather`.
    function draw(own, t, window = [0, 0, 1, 1], dim = 1, light = 'lamp') {
      const state = put(t), cam = L.crop(own.cam.matrix, window), {relief, veil, shine, halo} = fresh; Object.assign(shared, own.shared, {uWindow: window, uLens: [own.shared.uLens[0] / window[3], own.shared.uLens[1]], uCam: cam, uInv: L.inverse(cam)});
      const now = {uCover: cover.all[0], uHalo: halo.all[0], uRelief: relief.all[0], uGlow: Look.colour('glow'), uNear: [26, .14], uFade: dim, uDim: S.mix(.44, 1.18, state.lamp), uSteel: Look.colour('steel'), uCopper: Look.colour('copper'), uStillMap: own.map.depth, uStillDepth: own.map.depth, uStill: own.still.all[0]};
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      L.onto(cover); P.cover({uCam: own.shared.uLampCam}); drawMoving(); cover.done(); L.onto(relief); P.relief({}); drawMoving(); relief.done();
      if (Styles[light]) return shining(own, t, state, Styles[light], now);
      L.onto(shine); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); P.string({...now, uPlain: 1, uGain: 1, uRes: [shine.w, shine.h], uHalo: dark}); drawLines(); gl.disable(gl.BLEND); shine.done(); L.onto(halo); P.halo({uShine: shine.all[0], uSoft: 5}); L.sheet();
      L.onto(veil); P.veil({...now, uFront: relief.depth}); L.sheet();
      gl.enable(gl.DEPTH_TEST); L.onto(null, {colour: false}); P.none({}); drawStill(); gl.colorMask(true, true, true, true);
      gl.disable(gl.DEPTH_TEST); P.kept({...now, uKey: own.light.all[0], uRoom: own.light.all[1], uFront: own.front.depth, uBoard: [state.board, t * 21]}); L.sheet();
      gl.enable(gl.DEPTH_TEST); P.moving({...now, uVeil: veil.all[0]}); drawMoving();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); P.string({...now, uPlain: 0, uGain: S.mix(1, .58, state.board ** 2)}); drawLines(); gl.disable(gl.BLEND); gl.depthMask(true);
    }
    // The same picture in the light of the strings alone. It is put together as light, with four samples to a pixel, and becomes colours at the end.
    function shining(own, t, state, style, now) {
      const {relief, veil} = fresh, scene = fresh.scene ??= L.target(canvas.width, canvas.height, [[gl.RGBA16F, gl.HALF_FLOAT]], {mips: true, smooth: true}); Object.assign(now, G.values(style, t, state));
      L.onto(veil); P.veil({...now, uFront: relief.depth}); L.sheet();
      L.onto(scene, {colour: false}); P.none({}); drawStill(); drawMoving(); gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST);      // All depths first, so that every place is lit only once.
      G.kept({...now, uMoved: relief.depth, uKey: own.light.all[0], uRoom: own.light.all[1], uFront: own.front.depth, uFloor: own.floor.all[0], uFloorZ: FLOOR, uSkin: own.skin.all[0], uFace: own.skin.all[1], uBoard: [state.board, t * 21]}); L.sheet();
      gl.enable(gl.DEPTH_TEST); G.moving({...now, uVeil: veil.all[0]}); drawMoving();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); G.string(now); drawLines(); gl.disable(gl.BLEND); gl.depthMask(true); scene.done();
      L.onto(null); gl.disable(gl.DEPTH_TEST); G.post({...now, uScene: scene.all[0]}); L.sheet(); gl.enable(gl.DEPTH_TEST);
    }
    const forget = own => { for (const k of ['front', 'map', 'still', 'light', 'skin', 'floor']) own[k]?.free(); };
    return {gl, L, counts, light, size, draw, forget, free() { L.free(); }};
  }
  return {make};
})();
