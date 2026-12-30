/* SPDX-License-Identifier: AGPL-3.0-only */
// Plays one piece, or one creation: a piece with the plan of another song. It loads its files, runs its clock, holds it to the pixels and the pictures a second of a quality, and talks to the page around it.
globalThis.VJ ??= {};
(() => {
  const QUALITY = {preview: {pixels: 1280 * 720, fps: 30}, present: {pixels: 1920 * 1080, fps: 60}}, SHARP_AFTER = 333, TELL_EVERY = 250;
  const host = document.querySelector('#host'), query = new URLSearchParams(location.search), made = query.get('creation'); let wanted = query.get('piece') ?? '';
  let piece, live, options = {}, quality = QUALITY[query.get('quality')] ? query.get('quality') : 'preview', on = !query.has('still') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t = 0, sharp = false, dirty = false, busy = 0, broken = false, fixed = null, asked = false, looks = false, last = 0, told = 0, drawn = 0, fps = 0, rest = 0;

  const say = message => { if (parent !== window) parent.postMessage(message, '*'); };
  const tell = () => { told = performance.now(); say({vj: 'state', t, on, options, quality, fps}); };
  // Our own sentences are shown as they are. What a piece or the browser throws gets one in front of it.
  class Plain extends Error {}
  const fail = error => { if (broken) return; broken = true; on = false; console.error(error); const reason = String(error?.message ?? error).split('\n')[0].slice(0, 200), message = error instanceof Plain ? reason : `${piece?.title ?? wanted} can not be shown. The reason it gives: ${reason}`; document.title = `failed · ${message}`; document.querySelector('#note').textContent = message; say({vj: 'failed', message}); };
  // The next picture of the screen. A hidden tab has none, and there only what somebody asked for is drawn.
  const soon = f => document.hidden ? queueMicrotask(() => f(performance.now())) : requestAnimationFrame(f);

  // ---- What the pieces use.
  VJ.pause = () => new Promise(soon);
  VJ.load = files => files.reduce((before, file) => before.then(() => new Promise((done, no) => { const s = document.createElement('script'); s.src = file; s.onload = done; s.onerror = () => no(new Plain(`The file ${file} is missing.`)); document.head.append(s); })), Promise.resolve());
  VJ.piece = p => { piece = p; };
  VJ.creation = p => { VJ.plan = p; };
  let act; VJ.act = a => { act = a; };
  const size = () => { if (fixed) return fixed; const W = innerWidth || 16, H = innerHeight || 9, k = Math.sqrt(QUALITY[sharp ? 'present' : quality].pixels / (W * H)); return [Math.round(W * k), Math.round(H * k)]; };

  // ---- The clock. It sleeps through the refreshes of the screen between two pictures, so that a fast screen costs no more than a slow one.
  const ask = (sleep = 0) => { if (asked || busy || broken || !live || document.hidden && !dirty) return; asked = true; if (sleep > 0) setTimeout(() => soon(frame), sleep); else soon(frame); };
  function frame(now) {
    asked = false; if (busy || broken) return;
    const gap = 1000 / QUALITY[quality].fps, runs = on && !document.hidden;
    if (runs && !dirty && now - last < gap - 4) return ask();
    if (runs) t = (t + Math.min(.1, Math.max(0, now - last) / 1000)) % piece.loop;
    if (runs || dirty) {
      const news = dirty; dirty = false; last = now; if (!draw()) return;
      if (now - told >= TELL_EVERY && runs) { fps = Math.round(drawn * 1000 / (now - told)); drawn = 0; tell(); } else if (news) tell();
    }
    if (on) ask(gap - 6); else settle();
  }
  const draw = () => { try { live.draw(t); drawn++; if (looks) look(); return true; } catch (error) { fail(error); return false; } };
  // Nobody can read a frame that was opened from disk. A page that writes on the picture asks how bright it is, and gets it very small.
  const look = () => { looks = false; photograph(8, 16).then(c => say({vj: 'look', picture: c.getContext('2d').getImageData(0, 0, 8, 16)})); };
  // Whatever makes a piece prepare something again waits for its turn. Nothing is drawn meanwhile, and the old picture stays.
  let turn = Promise.resolve();
  const change = work => { busy++; turn = turn.then(work).catch(fail).then(() => { busy--; dirty = true; last = performance.now(); ask(); }); return turn; };
  const focus = next => { clearTimeout(rest); if (sharp !== next) { sharp = next; if (live?.resize) change(() => live.resize()); } };
  // What stands still is looked at longest, so it is drawn once more with all the pixels.
  const settle = () => { clearTimeout(rest); if (!on && !sharp && quality === 'preview' && piece.sharp !== false) rest = setTimeout(() => { if (!on) { focus(true); dirty = true; ask(); } }, SHARP_AFTER); };

  // ---- What can be asked of it.
  const run = next => { if (on !== next) { on = next; fps = drawn = 0; told = last = performance.now(); if (on) { focus(false); ask(); } else settle(); } tell(); };
  const seek = to => { if (!Number.isFinite(to)) return; t = (to % piece.loop + piece.loop) % piece.loop; focus(false); dirty = true; ask(); };
  const set = some => { const next = {...options}; for (const [name, value] of Object.entries(some ?? {})) if (piece.options[name]?.values[value]) next[name] = value; if (JSON.stringify(next) === JSON.stringify(options)) return tell(); options = next; focus(false); change(() => live.set(options)); };
  const grade = name => { if (!QUALITY[name] || name === quality) return tell(); quality = name; clearTimeout(rest); sharp = false; change(() => live.resize?.()); };
  addEventListener('message', ({data}) => { if (!live || broken || !data?.vj) return; ({run: () => run(!!data.on), seek: () => seek(+data.t), set: () => set(data.options), quality: () => grade(data.name), look: () => { looks = true; if (!on) { dirty = true; ask(); } }, bench: () => VJ.bench().then(result => say({vj: 'bench', ...result})).catch(fail), prints: () => VJ.prints(data.at).then(result => say({vj: 'prints', ...result})).catch(fail)})[data.vj]?.(); });
  addEventListener('keydown', e => { if (!live || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === ' ') { e.preventDefault(); if (!e.repeat) run(!on); } else { if (e.key.startsWith('Arrow')) e.preventDefault(); say({vj: 'key', key: e.key}); } });
  host.addEventListener('click', () => { if (live && !broken) run(!on); });
  host.addEventListener('webglcontextlost', () => fail(new Plain('The graphics memory was taken away. Open the piece again.')), true);
  document.addEventListener('visibilitychange', () => { last = performance.now(); ask(); });
  // A closed frame gives its graphics memory back at once and not when the browser finds the time.
  addEventListener('pagehide', e => { if (e.persisted) return; broken = true; live?.free?.(); for (const c of host.querySelectorAll('canvas')) c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); });
  let shape = 0; addEventListener('resize', () => { clearTimeout(shape); shape = setTimeout(() => { if (live) change(() => live.resize?.()); }, 180); });

  // ---- For bench.html: a still of 960 by 600, and the milliseconds a picture takes on the GPU in both qualities, on average over the whole loop.
  // Everything is drawn without a gap, because a GPU that may rest between two pictures slows down and then seems to need longer. Of three rounds
  // the fastest counts at every moment, because whatever else the machine does can only add to it. The clock around a picture that is read back is an
  // upper limit too. Chrome's timer query on Metal often says more than that, so the smaller of the two counts.
  VJ.bench = async () => {
    const before = {quality, t, on}, MOMENTS = 24, ROUNDS = 3, EACH = 4, px = new Uint8Array(4), cost = {}, most = {}, cpu = {}; on = false; clearTimeout(rest); await turn; busy++;
    const gls = [...host.querySelectorAll('canvas')].map(c => c.getContext('webgl2')).filter(Boolean), gl = gls[0], ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
    const finish = () => gls.forEach(g => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); });
    for (const name of ['preview', 'present']) {
      quality = name; sharp = false; await live.resize?.(); const best = Array(MOMENTS).fill(Infinity), script = Array(MOMENTS).fill(Infinity);
      for (let round = 0; round < ROUNDS; round++) {
        const asked = best.map((_, i) => {
          const at = (i + .5) / MOMENTS * piece.loop, q = ext && gl.createQuery(); finish(); const a = performance.now();
          if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q); for (let k = 0; k < EACH; k++) live.draw(at + k / QUALITY[name].fps); if (q) gl.endQuery(ext.TIME_ELAPSED_EXT);
          script[i] = Math.min(script[i], (performance.now() - a) / EACH); finish(); best[i] = Math.min(best[i], (performance.now() - a) / EACH); return q;
        });
        if (ext) for (const [i, q] of asked.entries()) { while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await new Promise(r => setTimeout(r, 2)); best[i] = Math.min(best[i], gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / EACH); gl.deleteQuery(q); }
      }
      const mean = list => +(list.reduce((a, b) => a + b, 0) / list.length).toFixed(1); cost[name] = mean(best); most[name] = +Math.max(...best).toFixed(1); cpu[name] = mean(script);
    }
    live.draw(piece.moment); const still = (await photograph(960, 600)).toDataURL('image/webp', .9);
    ({quality, t, on} = before); await live.resize?.(); busy--; dirty = true; last = performance.now(); ask();
    return {piece: piece.id, cost, most, cpu, still};
  };
  // For prints.html: what the piece looks like at some seconds, always with the same pixels. `exact` changes with any single pixel. `small` is the same picture at 32 by 18 in base64, so that one can say
  // how large a change is.
  VJ.prints = async at => {
    const before = {t, on}, list = []; on = false; clearTimeout(rest); await turn; busy++; fixed = [640, 360]; await live.resize?.();
    for (const s of at) {
      live.draw(s); const whole = (await photograph(640, 360)).getContext('2d').getImageData(0, 0, 640, 360).data, sum = new Float64Array(32 * 18 * 3), small = new Uint8Array(sum.length); let h = 0x811c9dc5;
      for (let i = 0; i < whole.length; i += 4) { const o = (Math.floor(Math.floor(i / 2560) / 20) * 32 + Math.floor(i / 4 % 640 / 20)) * 3; for (let j = 0; j < 3; j++) { sum[o + j] += whole[i + j]; h = Math.imul(h ^ whole[i + j], 0x01000193); } }
      sum.forEach((v, i) => { small[i] = Math.round(v / 400); }); list.push({t: s, exact: (h >>> 0).toString(16), small: btoa(String.fromCharCode(...small))});
    }
    fixed = null; ({t, on} = before); await live.resize?.(); busy--; dirty = true; last = performance.now(); ask(); return {piece: piece.id, list};
  };
  async function photograph(width, height) {
    const out = Object.assign(document.createElement('canvas'), {width, height}), c = out.getContext('2d', {willReadFrequently: true}); c.imageSmoothingQuality = 'high';
    for (const layer of [...host.children]) { const seen = getComputedStyle(layer); if (seen.display === 'none' || seen.visibility === 'hidden') continue; if (layer instanceof HTMLCanvasElement) c.drawImage(layer, 0, 0, width, height); else if (layer instanceof SVGElement) { const copy = layer.cloneNode(true), image = new Image(); copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', width); copy.setAttribute('height', height); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)); await image.decode(); c.drawImage(image, 0, 0, width, height); } }
    return out;
  }

  // ---- Start.
  (async () => {
    // The plan of a creation says which piece it is played in. A piece that needs a plan names the one it is shown with in the library.
    const plan = (id, room = '') => VJ.load([`${room}creations/${id}/plan.js`]).catch(() => { throw new Plain(`There is no creation called ${id}, or it was never made.`); });
    if (made) { if (!/^[a-z0-9-]+$/.test(made)) throw new Plain('Say which creation: stage.html?creation=altum-tokyo'); await plan(made, VJ.room); wanted = VJ.plan.scene; }
    if (!/^[a-z0-9-]+$/.test(wanted)) throw new Plain('Say which piece: stage.html?piece=wall');
    await VJ.load([`pieces/${wanted}.js`]).catch(() => { throw new Plain(`There is no piece called ${wanted}.`); });
    if (!piece) throw new Plain(`pieces/${wanted}.js has a mistake in it. The console of the browser says where.`);
    if (piece.creation && !VJ.plan) await plan(piece.creation);
    if (VJ.plan) piece = {...piece, title: VJ.plan.title, moment: VJ.plan.moment, loop: VJ.plan.duration, options: {...piece.options, ...VJ.plan.options}};
    for (const [name, {title, values}] of Object.entries(piece.options)) { const value = query.get(name) ?? Object.keys(values)[0]; if (!values[value]) throw new Plain(`${title} has no "${value}". There are: ${Object.keys(values).join(', ')}.`); options[name] = value; }
    t = query.has('t') && Number.isFinite(+query.get('t')) ? (+query.get('t') % piece.loop + piece.loop) % piece.loop : piece.moment;
    sharp = !on && quality === 'preview' && piece.sharp !== false;            // A page that starts stopped has its sharp picture at once.
    // `song=night` gives a piece the notes of another song from the room. That works when the song has parts with the names the piece asks for.
    const song = query.get('song'), files = /^[a-z0-9-]+$/.test(song ?? '') ? piece.files.map(file => /^songs\/.+\.data\.js$/.test(file) ? `${VJ.room}songs/${song}.data.js` : file) : piece.files;
    await VJ.load([...files, ...VJ.plan?.act ? [`${made ? VJ.room : ''}creations/${VJ.plan.id}/act.js`] : []]);
    if (VJ.plan?.act && !act) throw new Plain(`creations/${VJ.plan.id}/act.js has a mistake in it. The console of the browser says where.`);
    const mounted = await piece.mount(host, {options, size, plan: VJ.plan, act}); await VJ.pause();
    live = mounted; last = performance.now(); if (!draw()) return;
    document.title = `ready · ${piece.title}`; say({vj: 'ready', piece: piece.id, t, on, options, quality, loop: piece.loop}); told = last; drawn = 0; if (on) ask();
  })().catch(fail);
})();
