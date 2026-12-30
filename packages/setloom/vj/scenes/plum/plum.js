/* SPDX-License-Identifier: AGPL-3.0-only */
// The picture: an old plum before a whitewashed garden wall, late on a winter afternoon. The wall is the paper, and the shadow of the tree is the ink.
globalThis.Plum = (() => {
  const {V, clamp, mix, ease, random} = Tree, D = Math.PI / 180, FINE = 1.5;
  // Bars, where the eye goes from and to, what it looks at, the height of the picture as an angle, and the focus as [metres, strength, largest circle].
  const SHOTS = [
    {id: 'whole', bars: 10, eye: [[.62, .98, 7.4], [.50, .96, 7.1]], to: [[.06, .74, .4], [.04, .74, .4]], angle: 13.6},
    {id: 'bud', bars: 8, eye: [[.17, .84, 1.88], [.10, .82, 1.84]], to: [[-.03, .755, .77], [-.06, .750, .77]], angle: 14, focus: [1.12, .032, .020]},
    {id: 'trunk', bars: 10, eye: [[-.55, .62, 3.6], [-.62, .56, 3.5]], to: [[-.86, .42, .66], [-.90, .40, .66]], angle: 17, focus: [2.95, .010, .010]},
    {id: 'ink', bars: 12, eye: [[.95, .52, 3.9], [.85, .55, 3.8]], to: [[.62, .30, 0], [.56, .36, 0]], angle: 14, focus: [3.9, .018, .016]},
    {id: 'high', bars: 12, eye: [[.10, 1.05, 3.3], [.02, 1.08, 3.2]], to: [[-.42, 1.16, .6], [-.42, 1.16, .6]], angle: 17, focus: [2.75, .012, .012]},
    {id: 'whole2', bars: 12, eye: [[-.35, .86, 7.2], [-.20, .86, 7.0]], to: [[.02, .76, .4], [.05, .76, .4]], angle: 13.6},
    {id: 'beam', bars: 8, eye: [[1.62, .74, 1.62], [1.50, .72, 1.60]], to: [[.30, .70, .80], [.24, .70, .80]], angle: 22, focus: [1.05, .024, .020]},
    {id: 'arp', bars: 11, eye: [[.95, 1.12, 2.9], [.88, 1.16, 2.8]], to: [[.55, 1.08, .7], [.52, 1.10, .7]], angle: 17, focus: [2.2, .014, .014]},
    {id: 'cloud', bars: 5, eye: [[.55, .92, 6.8], [.52, .92, 6.7]], to: [[.05, .75, .4], [.05, .75, .4]], angle: 13.8},
    {id: 'one', bars: 10, eye: [[.78, 1.00, 1.66], [.72, 1.02, 1.63]], to: [[.50, 1.025, .66], [.48, 1.03, .66]], angle: 15, focus: [1.0, .034, .022]},
    {id: 'low', bars: 14, eye: [[-.05, .34, 3.2], [-.15, .32, 3.1]], to: [[-.40, .24, .8], [-.42, .24, .8]], angle: 17, focus: [2.4, .012, .012]},
    {id: 'rain', bars: 10, eye: [[.75, .86, 5.2], [.66, .84, 5.0]], to: [[.18, .70, .5], [.14, .68, .5]], angle: 13.6, focus: [4.45, .008, .008]},
    {id: 'end', bars: 18, eye: [[.30, 1.0, 6.9], [.55, .98, 7.4]], to: [[.02, .77, .4], [.05, .75, .4]], angle: 13.6}];
  const TINTS = {rouge: [[.56, .045, .100], [.80, .175, .235], [.86, .55, .47], [.92, .085, .105]], blush: [[.78, .30, .34], [.88, .60, .60], [.86, .80, .62], [.96, .42, .38]]};

  async function make(host, {options, size, pause = () => {}}) {
    const canvas = host.appendChild(document.createElement('canvas')), renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance'}); renderer.autoClear = renderer.sortObjects = false; renderer.setClearColor(0, 0);
    const pass = Lens.passes(renderer), lens = Lens.make(renderer, pass, {contrast: 1.24, gain: 1.03, colour: .96, corners: .20, low: [.0030, .0042, .0070], high: [1.012, 1, .965]}), score = PlumSong.read(), light = PlumLight.make(renderer, pass), tints = {value: []};
    const shared = {...light.shared, uT: {value: 0}, uPixel: {value: .001}, uFocus: {value: new THREE.Vector3(1, 0, 0)}, uKick: {value: Array.from({length: 5}, () => new THREE.Vector2(99, 0))}}, kicks = score.notes('beat').map(n => ({t: n[0], force: n[3] / 127})), paint = () => { tints.value = TINTS[options.blossom ?? 'rouge'].map(c => new THREE.Vector3(...c)); }; paint();
    const tree = Mume.grow(); await pause(); const mesh = Mume.mesh(tree); await pause(); const wood = await PlumWood.make({renderer, ...mesh, shared, pause}), wall = PlumWall.make({pass, light, shared}); await pause();

    // ---- The life of every blossom. Some never open: they stay buds of every size, as on a real branch.
    const R = random(21), start = []; let n = 0; const shots = SHOTS.map(s => { const o = {...s, from: n * score.BAR, long: s.bars * score.BAR}; n += s.bars; return o; });
    // Who opens when. A note opens a blossom that the camera is looking at, if there is one left, so that one sees what one hears.
    const during = t => shots.findLast(s => t >= s.from - 1e-6) ?? shots[0], faces = (b, s) => { const eye = s.eye[1], f = V.norm(V.sub(s.to[1], eye)), v = V.sub(b.p, eye), z = V.dot(v, f), r = V.norm(V.cross(f, [0, 1, 0])), tall = Math.tan(s.angle * D / 2) * z * .86; return Math.abs(V.dot(v, r)) < tall * 1.6 && Math.abs(V.dot(v, V.cross(r, f))) < tall && V.dot(b.out, V.norm(v)) < -.05 && (!s.focus || Math.abs(z - s.focus[0]) < s.focus[0] * .22); };
    for (const part of score.parts) { const left = tree.buds.filter(b => b.part === part), at = score.openings(part, Math.round(left.length * .70)); for (const b of left) b.order = R() + (b.kind === 'shoot' ? .25 : 0); left.sort((a, b) => a.order - b.order);
      for (const t of at) { const s = during(t), k = R() < .8 ? left.findIndex(b => faces(b, s)) : 0, [b] = left.splice(Math.max(0, k), 1); b.opens = t; b.small = .42 + .2 * R(); } for (const b of left) { b.opens = 1e6; b.small = .22 + .62 * R() ** 1.5; } }
    for (const b of tree.buds) { b.seed = R(); b.size = 1.06 + .30 * R(); b.wide = R() < .16 ? .38 + .3 * R() : .84 + .20 * R(); b.falls = [1e6, 1e6, 1e6, 1e6, 1e6]; }
    // Petals fall from blossoms that have been open for a while.
    const falling = []; for (const h of score.hits) { const old = tree.buds.filter(b => b.opens < h.t - 14 && b.wide > .8 && b.falls.filter(f => f < 1e5).length < 4); for (let k = 0; k < h.many && old.length; k++) { const near = R() < .75 ? old.filter(b => faces(b, {...during(h.t), focus: null})) : old, b = (near.length ? near : old)[Math.floor(R() * (near.length || old.length))],  left = b.falls.map((f, i) => f > 1e5 ? i : -1).filter(i => i >= 0), which = left[Math.floor(R() * left.length)], t = h.t + R() ** 2 * (h.many > 1 ? 1.6 : .2); b.falls[which] = t; old.splice(old.indexOf(b), 1); falling.push({t, b, id: tree.buds.indexOf(b), petal: which, v: .42 + .26 * R(), w: 2.6 + 2.2 * R(), wide: .035 + .07 * R(), a: R() * 6.28, spin: (R() - .5) * 5, phase: R() * 6.28, drift: .02 + .07 * R(), seed: R()}); } }
    falling.sort((a, b) => a.t - b.t); const blossoms = Blossom.make({buds: tree.buds, light, shared, tints});
    // A note that opens nothing makes one of its blossoms nod, from the trunk outwards as it is higher.
    const nods = []; for (const part of score.parts) { const mine = tree.buds.map((b, id) => ({b, id})).filter(x => x.b.part === part && x.b.opens < 1e5).sort((x, y) => x.b.p[0] - y.b.p[0]); for (const m of score.notes(part)) { const at = clamp((m[2] - 36) / 52) * (mine.length - 1); for (let k = 0; k < mine.length; k++) { const x = mine[Math.floor(at + (k % 2 ? 1 : -1) * Math.ceil(k / 2) + mine.length) % mine.length]; if (x.b.opens < m[0] - 1) { nods.push({t: m[0], id: x.id, force: .35 + .65 * m[3] / 127}); break; } } } } nods.sort((a, b) => a.t - b.t);
    const before = (l, t) => { let a = 0, b = l.length; while (a < b) { const m = a + b >> 1; l[m].t <= t ? a = m + 1 : b = m; } return a; }, last = (l, t, old) => { const out = []; for (let k = before(l, t) - 1; k >= 0 && t - l[k].t < old; k--) out.push(l[k]); return out; };
    const place = (f, age) => { const s = Math.sin(f.w * age + f.phase) - Math.sin(f.phase), k = Math.min(1, age * 1.2), slow = age * age / (age + .35); return [(s * f.wide * k + f.drift * slow) * Math.cos(f.a) + .035 * slow, -f.v * (age - .28 * (1 - Math.exp(-age * 3.5))) + .02 * (Math.cos(2 * (f.w * age + f.phase)) - Math.cos(2 * f.phase)) * k, (s * f.wide * k + f.drift * slow) * Math.sin(f.a) * .7]; };
    // It turns slowly about an axis of its own and rocks across the way it sways. A quaternion.
    const turn = (f, age) => { const k = Math.min(1, age * 1.2), a = f.spin * age * age / (age + .7) * .5, b = (Math.sin(f.w * age + f.phase) - Math.sin(f.phase)) * k * .45, up = Math.cos(f.phase), out = Math.sin(f.phase), q = [Math.cos(f.a) * out * Math.sin(a), up * Math.sin(a), Math.sin(f.a) * out * Math.sin(a), Math.cos(a)], r = [-Math.sin(f.a) * Math.sin(b), 0, Math.cos(f.a) * Math.sin(b), Math.cos(b)], v = V.add(V.add(V.cross(r, q), q, r[3]), r, q[3]); return [...v, r[3] * q[3] - V.dot(r, q)]; };

    const real = new THREE.Scene(), camera = new THREE.PerspectiveCamera(14, 1.6, .05, 40); real.matrixWorldAutoUpdate = false; let screen, shown, lit = null;
    const build = () => { shown = size(); const [w, h] = shown.map(v => Math.round(v * FINE)); renderer.setSize(...shown, false); screen?.dispose(); screen = new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false}); lens.size(w, h); light.size(w, h); lit = null; }; build();
    const draw = t => {
      const shot = shots.findLast(s => t >= s.from - 1e-6) ?? shots[0], x = clamp((t - shot.from) / shot.long), u = mix(x, ease(x), .4), [w, h] = [screen.width, screen.height], aspect = w / h, tall = Math.tan(shot.angle * D / 2), eye = shot.eye[0].map((v, i) => mix(v, shot.eye[1][i], u)), to = shot.to[0].map((v, i) => mix(v, shot.to[1][i], u));
      camera.fov = shot.angle; camera.aspect = aspect; camera.updateProjectionMatrix(); camera.position.set(...eye); camera.lookAt(...to); camera.updateMatrixWorld(true); shared.uT.value = t; shared.uPixel.value = 2 * tall / h; shared.uFocus.value.set(...(shot.focus ?? [1, 0, 0]));
      blossoms.touch(last(nods, t, 2.6).map(n => ({id: n.id, age: t - n.t, force: n.force}))); blossoms.loose(last(falling, t, 5).map(f => ({id: f.id, petal: f.petal, age: t - f.t, go: place(f, t - f.t), turn: turn(f, t - f.t)})));
      const beats = last(kicks, t, 2.4); shared.uKick.value.forEach((v, i) => v.set(beats[i] ? t - beats[i].t : 99, beats[i]?.force ?? 0));
      // What the light has to be worked out for: the part of the tree and of the wall that the camera sees during the whole shot.
      if (lit?.shot !== shot) {
        const wide = Math.hypot(1, aspect), seen = [0, .25, .5, .75, 1].map(k => { const eye = shot.eye[0].map((v, i) => mix(v, shot.eye[1][i], k)), to = shot.to[0].map((v, i) => mix(v, shot.to[1][i], k)), f = V.norm(V.sub(to, eye)), reach = z => { const k = (z - eye[2]) / f[2]; return [V.add(eye, f, k), k]; }, [mid, far] = reach(.72), [end, deep] = reach(0); return {mid, r: far * tall * wide * 1.02 + .12, end, deep: deep * tall * 1.16 + .06, far: far * tall}; }), mean = [0, 1, 2].map(i => seen.reduce((a, s) => a + s.mid[i], 0) / seen.length), lo = [0, 1].map(i => Math.min(...seen.map(s => s.end[i] - s.deep * (i ? 1 : aspect)))), hi = [0, 1].map(i => Math.max(...seen.map(s => s.end[i] + s.deep * (i ? 1 : aspect))));
        light.shot((shot.from + shot.long / 2) / score.length, [mean, Math.min(2, Math.max(...seen.map(s => s.r + Math.hypot(...V.sub(s.mid, mean)))))], [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2], wood); lit = {shot, near: Math.min(...seen.map(s => s.far)) < .36};
      }
      const {near} = lit; light.draw(score.sun(t), {solid: near ? blossoms.solidFine : blossoms.solid, flat: blossoms.flat});
      real.children.length = 0; real.children.push(...wood.seen, ...(near ? blossoms.fine : blossoms.rough), wall.mesh); renderer.setRenderTarget(screen); renderer.clear(true, true, false); renderer.render(real, camera);
      lens.draw(screen, {to: shown, focus: shot.focus, gain: .90, bloom: .05, sharp: .25});
    };
    // A shot with a focus needs passes that the first one does without. They are made ready now, so that no cut has to wait for them.
    await pause(); draw(shots.find(s => s.focus).from);
    return {draw, resize: build, fresh() { lit = null; }, set(next) { options = next; paint(); }, shots, tree, score, renderer, free() { wood.free(); blossoms.free(); wall.free(); light.free(); lens.free(); pass.free(); screen?.dispose(); renderer.dispose(); }};
  }
  return {make, SHOTS, TINTS};
})();
