/* SPDX-License-Identifier: AGPL-3.0-only */
// Hangs the machines of a plan on the wall, keeps the light of everything that stands still, and draws one second of the piece.
globalThis.Wall = (() => {
  // A plan is {w, h, items: [[spec, column, row]]}, counted in cells from the top left. A spec is 'name/body/part/accent', and only the name is needed.
  const {PI, cos, sin, min, max} = Math, hash = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const read = spec => { const [name, body, part, accent] = spec.split('/'), M = Modules[name]; if (!M) throw new Error(`No machine called ${name}.`); return {spec, name, w: M.w, h: M.h, body: body || M.body, part: part || M.part, accent: accent || M.accent, out: M.out ?? 0, make: M.make}; };

  // Rows with room for every machine, for the sheet of lettering.
  const sheet = list => { let x = 0, y = 0, row = 0; const W = Math.max(14, Math.ceil(Math.sqrt(list.reduce((s, m) => s + m.w * m.h, 0) * 1.3))), at = new Map(); for (const m of [...list].sort((a, b) => b.h - a.h)) { if (x + m.w > W) { x = 0; y += row; row = 0; } at.set(m, [x, y]); x += m.w; row = Math.max(row, m.h); } return {w: W, h: y + row, at}; };

  function make(canvas) {
    const L = Light(canvas), {gl, shared} = L, P = Object.fromEntries(Object.entries(L.shaders).map(([k, f]) => [k, f()]));
    // The loudness of the whole piece from the first groove to the last, and the ten figures of the falling cards.
    shared.uGroove = L.texture(512, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({length: 512}, (_, i) => 255 * Music.all((i + .5) / 512 * Music.duration, Music.duration / 512)), {filter: gl.LINEAR});
    { const s = Object.assign(document.createElement('canvas'), {width: 2560, height: 384}), c = s.getContext('2d'); c.font = '400px "DIN Alternate","Helvetica Neue",Arial,sans-serif'; c.textAlign = 'center'; c.fillStyle = '#fff'; for (let i = 0; i < 10; i++) c.fillText(String(i), i * 256 + 128, 334); shared.uGlyph = L.drawn(s, gl.RGBA8, gl.RGBA); }
    let plan, items = [], objects, changing, table, objectTexture, drawStill, drawMoving, drawShining, drawShade, counts, view, cells, lampWindow, sized, owned = [];
    // What is kept for the size of the light, and what is drawn anew for the size of the picture.
    const kept = {}, fresh = {}, drop = set => { for (const k in set) { set[k].free(); delete set[k]; } };

    // ---- Builds the machines of a plan.
    function hang(next) {
      owned.forEach(f => f()); owned = []; plan = next; const still = Mesh.list(), moving = Mesh.list(), shining = Mesh.list(); objects = [{at: [0, 0, 0], out: 0, home: [0, 0]}];
      // One sheet carries the lettering of all machines, laid out like the wall.
      let roll = null, score = null;
      items = plan.items.map(([spec, x, y, turn = 0], i) => { const m = read(spec); return {...m, x, y, turn, out: plan.free ? 0 : m.out + (hash(i + 3) - .5) * (m.w * m.h < 7 ? .34 : .12), home: [x + m.w / 2 - plan.w / 2, plan.h / 2 - y - m.h / 2]}; });
      const S = plan.free ? sheet(items) : {w: plan.w, h: plan.h, at: new Map(items.map(m => [m, [m.x, m.y]]))}, INK = min(144, Math.floor(5120 / max(S.w, S.h))), ink = Object.assign(document.createElement('canvas'), {width: S.w * INK, height: S.h * INK}), c = ink.getContext('2d');
      for (const it of items) {
        const [sx, sy] = S.at.get(it), hx = sx + it.w / 2, hy = S.h - sy - it.h / 2, own = {item: it, home: it.home, out: it.out, turn: it.turn}, object = objects.push({...own, at: [0, 0, 0]}) - 1, print = (x, y) => [(hx + x) / S.w, (hy + y) / S.h], X = x => (hx + x) * INK, Y = y => (S.h - hy - y) * INK, INKED = Look.ink(it.body);
        // A moving part carries lettering only if it says where on the machine that lettering is drawn.
        const add = (list, at, f, draw, from) => draw(Mesh.pen(list, objects.push({...own, at, f}) - 1, from ? (x, y) => print(x + from[0], y + from[1]) : () => [-1, -1]));
        it.make({...it, s: Mesh.pen(still, object, print), move: (at, f, draw, from) => add(moving, at, f, draw, from), glow: (f, draw, at = [0, 0, 0]) => add(shining, at, f, draw),
          text(text, x, y, {size = .16, align = 'left', color = INKED, space = .06} = {}) { c.font = `${size * INK * 1.32}px "DIN Alternate","Avenir Next Condensed","Helvetica Neue",Arial,sans-serif`; c.letterSpacing = `${space * size * INK * 1.3}px`; c.textAlign = align; c.fillStyle = color; c.fillText(text, X(x), Y(y)); },
          line(x0, y0, x1, y1, {width = .015, color = INKED} = {}) { c.strokeStyle = color; c.lineWidth = width * INK; c.beginPath(); c.moveTo(X(x0), Y(y0)); c.lineTo(X(x1), Y(y1)); c.stroke(); },
          // From one angle to another, measured from straight up, to the left.
          arc(x, y, r, a, b, {width = .015, color = INKED} = {}) { c.strokeStyle = color; c.lineWidth = width * INK; c.beginPath(); c.arc(X(x), Y(y), r * INK, -PI / 2 - a, -PI / 2 - b, a > b ? false : true); c.stroke(); },
          dot(x, y, r, {width = 0, color = INKED} = {}) { c.beginPath(); c.arc(X(x), Y(y), r * INK, 0, 2 * PI); if (width) { c.strokeStyle = color; c.lineWidth = width * INK; c.stroke(); } else { c.fillStyle = color; c.fill(); } },
          box(x, y, w, h, color = INKED) { c.fillStyle = color; c.fillRect(X(x), Y(y + h), w * INK, h * INK); },
          // Small arrows for the tape keys.
          triangles(list, y, way, color, s = .09) { c.fillStyle = color; for (const [x] of list) { c.beginPath(); c.moveTo(X(x - way * s), Y(y + s)); c.lineTo(X(x + way * s), Y(y)); c.lineTo(X(x - way * s), Y(y - s)); c.fill(); } },
          score: parts => paintScore(score = Object.assign(document.createElement('canvas'), {width: 4096, height: 128}), parts), roll: (x, low, high) => paintRoll(roll = Object.assign(document.createElement('canvas'), {width: 2048, height: 4096}), x, low, high)});
      }
      const wall = objects.push({at: [0, 0, 0], home: [0, 0], out: 0}) - 1; const ground = Mesh.pen(still, wall, () => [0, 0]), shade = Mesh.list(); ground.flat({shape: Mesh.rect(110, 90, 1), mat: plan.ground ?? 'wall'});
      // Machines that are packed without gaps hang on one dark plate, which shows as the line between them.
      if (!plan.free && items.reduce((s, m) => s + m.w * m.h, 0) > plan.w * plan.h - .5) ground.box({w: plan.w - .16, h: plan.h - .16, r: .1, z: [0, .42], bevel: .03, mat: 'pit'});
      (plan.cables ?? []).forEach(([mat, ...points], i) => lay(ground, mat, points.map(([x, y]) => [x - plan.w / 2, plan.h / 2 - y]), .1 + i % 3 * .12)); if (plan.leaves) leaves(Mesh.pen(shade, wall, () => [0, 0]), plan, L.LAMP); drawShade = L.mesh(shade);
      table = new Float32Array(objects.length * 16); objects.forEach((o, i) => { o.place = i * 16; set(o, {}); }); changing = objects.filter(o => o.f); objectTexture = L.texture(4, objects.length, gl.RGBA32F, gl.RGBA, gl.FLOAT); [drawStill, drawMoving, drawShining] = [still, moving, shining].map(l => L.mesh(l));
      counts = {still: still.i.length / 3, moving: moving.i.length / 3, shining: shining.i.length / 3, objects: objects.length};
      const letters = L.drawn(ink, gl.RGBA8, gl.RGBA), paper = roll ? L.drawn(roll, gl.RG8, gl.RG, gl.REPEAT) : letters, tune = score ? L.drawn(score, gl.RGBA8, gl.RGBA) : letters; Object.assign(shared, {uObjects: objectTexture, uInk: letters, uRoll: paper, uScore: tune}); owned = [drawStill.free, drawMoving.free, drawShining.free, drawShade.free, ...[...new Set([objectTexture, letters, paper, tune])].map(t => () => gl.deleteTexture(t))];
    }

    // ---- Where every object is at a second of the piece.
    function set(o, s) { const [x, y] = o.home, k = o.place, d = s.data ?? [], r = PI / 180, a = (o.turn ?? 0) * r, dx = o.at[0] + (s.x ?? 0), dy = o.at[1] + (s.y ?? 0), c = cos(a), q = sin(a); table[k] = x + dx * c - dy * q; table[k + 1] = y + dx * q + dy * c; table[k + 2] = o.out + o.at[2] + (s.z ?? 0); table[k + 3] = s.glow ?? 0; table[k + 4] = (s.rx ?? 0) * r; table[k + 5] = (s.ry ?? 0) * r; table[k + 6] = (s.rz ?? 0) * r + a; table[k + 8] = s.sx ?? 1; table[k + 9] = s.sy ?? 1; for (let i = 0; i < 4; i++) table[k + 12 + i] = d[i] ?? 0; }
    function put(t) { for (const o of changing) set(o, o.f(t)); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, objectTexture); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, objects.length, gl.RGBA, gl.FLOAT, table); }

    // ---- The light that is kept. crop = [x, y, width] looks at one place from close by, foot keeps pixels free below the wall.
    function* light(w, h, crop, foot = 0) {
      drop(kept);
      const s = crop ? w / crop[2] : plan.free ? min(w / plan.w, (h - foot) / plan.h) : min(w / (plan.w + 1.5), (h - foot) / (plan.h + 1.6)); view = [crop?.[0] ?? 0, crop?.[1] ?? -foot / s / 2, w / s / 2, h / s / 2]; cells = w / s;
      const inside = L.fine ? gl.RGBA32F : gl.RGBA16F, type = L.fine ? gl.FLOAT : gl.HALF_FLOAT, sum = L.target(w, h, [[inside, type], [inside, type]]), part = 1 / L.PASSES, frac = x => x - Math.floor(x);
      // The lamp and the sky look only at what is in the picture, and at what is near enough to throw a shadow into it.
      const box = d => [max(view[0] - view[2], -plan.w / 2 - 1.5) - d, max(view[1] - view[3], -plan.h / 2 - 1.5) - d, min(view[0] + view[2], plan.w / 2 + 1.5) + d, min(view[1] + view[3], plan.h / 2 + 1.5) + d, 2], lampBox = box(1.2), skyBox = box(3), lampOf = from => L.fit(L.lampCamera(from, 1), lampBox), shape = (half, long) => { const k = long / max(...half); return half.map(v => Math.ceil(v * k / 64) * 64); };
      lampWindow = lampOf(L.LAMP); const [mw, mh] = shape(lampWindow.half, L.MAP), lampMap = L.target(mw, mh), skyMap = L.target(L.SKY, L.SKY, [[gl.RGBA8, gl.UNSIGNED_BYTE]]), SUN = L.HALF * (plan.sun ?? 1);
      Object.assign(shared, {uView: view, uCam: L.camera(view), uLampCam: lampWindow.matrix, uSpan: lampWindow.half.map(v => SUN * Math.hypot(...L.LAMP) / 2 / v)}); put(Music.FROM);
      kept.front = L.target(w, h); kept.lamp = L.target(mw, mh); kept.still = L.target(w >> 1, h >> 1, [[gl.RG16F, gl.HALF_FLOAT, gl.RG]], {mips: true});
      try {
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL);
      L.onto(kept.front); P.none({}); drawStill(); L.onto(kept.lamp); P.none({uCam: shared.uLampCam}); drawStill(); drawShade(); L.onto(kept.still); P.height({uStillFront: kept.front.depth}); L.sheet(); kept.still.done(); L.onto(sum);
      for (let i = 0; i < L.PASSES; i++) {
        const u = frac(.5 + i * .7548777) * 2 - 1, v = frac(.5 + i * .5698403) * 2 - 1, from = L.LAMP.map((x, k) => x + (L.axisA[k] * u + L.axisB[k] * v) * SUN), e = max(.03, frac(.25 + i * .8191725)), a = frac(i * .6710436) * 2 * PI, sky = [Math.sqrt(1 - e * e) * cos(a), Math.sqrt(1 - e * e) * sin(a), e], lampCam = lampOf(from).matrix, skyCam = L.fit(L.skyCamera(sky, 1), skyBox).matrix;
        gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); L.onto(lampMap); P.none({uCam: lampCam}); drawStill(); drawShade(); L.onto(skyMap); P.flat({uCam: skyCam}); drawStill();
        const cam = L.camera(view, (frac(.5 + i * .618034) - .5) * 2 * view[2] / w * 1.1, (frac((i + .5) / L.PASSES) - .5) * 2 * view[3] / h * 1.1);
        L.onto(sum, {clear: false, colour: false}); gl.clear(gl.DEPTH_BUFFER_BIT); P.none({uCam: cam}); drawStill(); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthFunc(gl.EQUAL);
        P.bake({uCam: cam, uFrom: from, uSky: sky, uPart: part, uLampCam: lampCam, uSkyCam: skyCam, uLampMap: lampMap.depth, uSkyMap: skyMap.depth, uSkyColour: skyMap.all[0]}); drawStill();
        yield i;
      }
      gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); kept.light = L.target(w, h, [[gl.RGBA16F, gl.HALF_FLOAT], [gl.RGBA16F, gl.HALF_FLOAT]]); for (const t of kept.light.all) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
      L.onto(kept.light); gl.disable(gl.DEPTH_TEST); P.copy({uKey: sum.all[0], uRoom: sum.all[1]}); L.sheet(); gl.enable(gl.DEPTH_TEST);
      } finally { gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); [lampMap, skyMap, sum].forEach(t => t.free()); }
      size(w, h);                                                               // Only now, so that the old picture stays until the new one is ready.
    }

    // ---- The number of pixels of a picture. The light may have been worked out for more or fewer, so this can change at any moment.
    function size(w, h) {
      if (canvas.width === w && canvas.height === h && sized === lampWindow) return; sized = lampWindow; drop(fresh);
      const long = min(L.MAP, max(1024, 1.3 * w / cells * 2 * max(...lampWindow.half) * 44 / Math.hypot(...L.LAMP))), k = long / max(...lampWindow.half), half = gl.HALF_FLOAT;
      fresh.cover = L.target(...lampWindow.half.map(v => Math.ceil(v * k / 64) * 64), [[gl.RG16F, half, gl.RG]], {mips: true, smooth: true}); fresh.relief = L.target(w, h, [[gl.RGBA16F, half]], {mips: true}); fresh.veil = L.target(w, h, [[gl.RGBA8, gl.UNSIGNED_BYTE]]); fresh.shine = L.target(Math.ceil(w / 6), Math.ceil(h / 6), [[gl.RGBA16F, half]], {mips: true}); fresh.halo = L.target(Math.ceil(w / 6), Math.ceil(h / 6), [[gl.RGBA16F, half]], {mips: true});
      canvas.width = w; canvas.height = h; shared.uRes = [w, h];
    }

    const tints = () => { const l = Look.levelsOf(plan.free && Look.theme !== 'night' ? 'dusk' : Look.theme); return {uKeyTint: l.key, uRoomTint: l.room, uNearLight: [l.near, l.halo]}; };
    function draw(t) {
      if (!kept.light) return; put(t); const {uLampCam} = shared, {cover, relief, veil, shine, halo} = fresh, live = {uCover: cover.all[0], uHalo: halo.all[0], uRelief: relief.all[0], ...tints()};
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      L.onto(cover); P.cover({uCam: uLampCam}); drawMoving(); cover.done(); L.onto(relief); P.relief({}); drawMoving(); relief.done();
      // The lights alone, small and soft, for what they throw on their surroundings.
      L.onto(shine); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); P.shine({uPlain: 1, uRes: [shine.w, shine.h]}); drawShining(); gl.disable(gl.BLEND); shine.done(); L.onto(halo); P.halo({uShine: shine.all[0]}); L.sheet();
      L.onto(veil); P.veil({...live, uStillMap: kept.lamp.depth, uStillDepth: kept.lamp.depth, uStill: kept.still.all[0], uFront: relief.depth, uFall: plan.leaves ? 4.5 : 1.4}); L.sheet();
      gl.enable(gl.DEPTH_TEST); L.onto(null, {colour: false}); P.none({}); drawStill(); gl.colorMask(true, true, true, true);
      gl.disable(gl.DEPTH_TEST); P.kept({...live, uKey: kept.light.all[0], uRoom: kept.light.all[1], uStillFront: kept.front.depth}); L.sheet();
      gl.enable(gl.DEPTH_TEST); P.moving({...live, uVeil: veil.all[0]}); drawMoving();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); P.shine({uPlain: 0}); drawShining();
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); gl.depthMask(true);
    }
    // Gives the memory of the graphics card back. Nothing can be drawn afterwards.
    const free = () => { drop(kept); drop(fresh); owned.forEach(f => f()); owned = []; L.free(); };
    const finish = () => { const p = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    return {hang, light, size, draw, finish, free, get plan() { return plan; }, get items() { return items; }, get counts() { return counts; }};
  }

  // A cable on the table, through points [x, y], at its own height, so that two of them can cross. It leaves the first and enters the last at the height of a socket.
  function lay(pen, name, points, z) { const mat = {black: 'rubber'}[name] ?? name; pen.tube({points: points.map(([x, y], i) => [x, y, i === 0 || i === points.length - 1 ? .42 : z]), radius: .085, seg: 18, step: 22, mat}); }

  // Branches in the window. They are never seen, only their shadow is. Every branch is [column, row, direction, size] of its shadow on the table.
  function leaves(pen, plan, lamp) {
    let n = 0; const rnd = () => hash(++n * 3.7);
    for (const [cx, cy, way, size] of plan.leaves) { const at = [cx - plan.w / 2, plan.h / 2 - cy, 0], T = .07 + .07 * rnd(), O = at.map((v, k) => v + (lamp[k] - v) * T), long = 9 * size, bend = (rnd() - .5) * .8, k = 1 - T;
      const stem = u => { const a = PI / 2 + way + bend * u; return [O[0] + cos(a) * long * u * k, O[1] + sin(a) * long * u * k, O[2]]; }; pen.tube({points: Array.from({length: 7}, (_, i) => stem(i / 6)), radius: .05, seg: 8, step: 4, mat: 'pit'});
      for (let i = 0; i < 19; i++) { const u = .1 + i / 19 * .92, p = stem(u), side = i % 2 ? 1 : -1, a = (PI / 2 + way + bend * u) + side * (.55 + .45 * rnd()), l = (1.9 + 1.2 * rnd()) * size * (1.15 - .55 * u), w = l * (.13 + .04 * rnd());
        const half = Array.from({length: 9}, (_, j) => { const v = j / 8; return [v * l, w * Math.sin(PI * v ** .8)]; }), shape = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y])].reverse(); pen.flat({shape, at: p, turn: [(rnd() - .5) * 60, (rnd() - .5) * 50, a * 180 / PI], mat: 'pit'}); } }
  }

  // Four times four bars from left to right, one line for each part, in the colours of its pads.
  function paintScore(sheet, parts) {
    const c = sheet.getContext('2d'), W = sheet.width, H = sheet.height, R = H / parts.length; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    parts.forEach((part, r) => { c.fillStyle = '#' + Look.hex('glow' + 'ABCDEFGH'[r]); const list = Music.list(part).filter(n => n[0] >= Music.FROM - .01 && n[0] < Music.FROM + Music.LOOP), low = Math.min(...list.map(n => n[2])), high = Math.max(...list.map(n => n[2])); for (const [t, l, p] of list) { const y = H - (r + .5) * R - (high > low ? ((p - low) / (high - low) - .5) * R * .7 : 0); c.beginPath(); c.roundRect((t - Music.FROM) / Music.LOOP * W, y - 2.6, Math.max(7, Math.min(l, .5) / Music.LOOP * W - 3), 5.2, 2.6); c.fill(); } });
  }

  // The paper roll: red carries the holes, green the printed bar lines. One turn of the sheet is the stretch that is played.
  function paintRoll(sheet, x, low, high) {
    const c = sheet.getContext('2d'), W = sheet.width, H = sheet.height, U = W / 9.4, V = H / Music.LOOP / 1.25, X = v => v * U + W / 2, Y = t => H * (1 - (t - Music.FROM) / Music.LOOP), pill = (x, y, w, h) => { c.beginPath(); c.roundRect(X(x - w / 2), y - h, w * U, h, [{x: w * .5 * U, y: Math.min(w * .5 * V, h / 2)}]); c.fill(); };
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'lighter';
    for (let b = 0; b < 16; b++) { const t = Music.FROM + b * Music.BAR; c.fillStyle = '#0f0'; c.fillRect(0, Y(t) - .8, W, 1.6); for (let q = 1; q < 4; q++) for (const s of [-4.5, 4.38]) c.fillRect(X(s), Y(t + q * Music.BEAT) - .8, .12 * U, 1.6); c.save(); c.translate(X(-4.49), Y(t) - 4.5); c.scale(U / 100, V / 100); c.font = '10.5px "DIN Alternate","Helvetica Neue",Arial,sans-serif'; c.fillText(String(Music.bar(t) + 1), 0, 0); c.restore(); }
    c.fillStyle = '#f00'; for (let p = low; p <= high; p++) for (const [a, b] of Music.keys[p] ?? []) { const y0 = Y(a), y1 = Y(Math.max(b, a + .1)); if (y1 > H) continue; pill(x(p), y0, .115, y0 - y1); }
    // The small holes at both edges that the rollers hold the paper by, four to a beat.
    for (let i = 0; i < 16 * 16; i++) for (const s of [-4.615, 4.615]) pill(s, Y(Music.FROM + (i + .5) * Music.BEAT / 4) + .03 * V, .06, .06 * V);
  }
  return {make, read, running: false};
})();
