/* SPDX-License-Identifier: AGPL-3.0-only */
// A silent clock runs the wall in a circle. A click or the space bar stops and starts it.
(() => {
  // The number of pixels and of pictures a second. `preview` keeps the machine cool, `present` is for a show. The light is always worked out for the finer of
  // the two, so a picture that stands still for a third of a second is drawn once more with all of its pixels.
  const FINE = 1920 * 1080, QUALITY = {preview: {pixels: 1280 * 720, frame: 1000 / 30}, present: {pixels: FINE, frame: 1000 / 60}};
  const canvas = document.querySelector('canvas'), stage = document.querySelector('main'), Q = new URLSearchParams(location.search), wall = Wall.make(canvas), {pixels, frame: FRAME} = QUALITY[Q.get('quality')] ?? QUALITY.preview, bare = Q.has('bare'), foot = () => bare ? 0 : document.querySelector('footer').offsetHeight - 6, shape = () => stage.clientWidth / (stage.clientHeight - foot());
  let at = +(Q.get('t') ?? 0) % Music.LOOP, lighting = null, dirty = false, last = 0, tick = 0, rest = 0, held = false, set = Q.get('set') ?? 'wall', theme = Look.use(Q.get('theme') ?? 'studio'), hung = '', lit = '';
  Wall.running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The same machines for every window: a wide wall and a tall one.
  const plans = {}, plan = () => { const wide = shape() > .95, aspect = wide ? Math.min(1.75, Math.max(1.15, shape())) : Math.max(.5, shape()), key = set + aspect.toFixed(1), seed = +(Q.get('seed') ?? 7); return plans[key] ??= set === 'table' ? (wide ? Plans.tables.wide : Plans.tables.tall) : set === 'all' ? Plans.shelves(Object.keys(Modules), +aspect.toFixed(1)) : Plans.pack(Q.get('pick')?.split(',') ?? Plans.sets[set] ?? Plans.sets.wall, +aspect.toFixed(1), {seed, tries: 400}).plan; };
  const size = count => { const W = stage.clientWidth, H = stage.clientHeight, k = Math.sqrt(count / (W * H)); return [Math.round(W * k), Math.round(H * k)]; }, fine = () => { if (!lighting && !held && !Wall.running) { wall.size(...size(FINE)); dirty = true; wake(); } };
  function fit(again) {
    const [w, h] = size(FINE), p = plan(), key = theme + p.items.length + p.w + p.h + set, now = key + w + 'x' + h;
    if (!w || !h || !again && lit === now) return;
    lighting?.return(); if (hung !== key) { wall.hang(p); hung = key; } lit = now; lighting = wall.light(w, h, null, foot() * h / stage.clientHeight);
  }
  function frame(now) {
    tick = 0; if (held || document.hidden) return;
    if (lighting) { for (let i = 0; i < 6; i++) if (lighting.next().done) { lighting = null; canvas.className = 'lit'; if (Wall.running) wall.size(...size(pixels)); dirty = true; last = now; break; } }
    else if (now - last >= FRAME - 4) { if (Wall.running) { at = (at + Math.min(.1, (now - last) / 1000)) % Music.LOOP; dirty = true; } last = now; }
    if (dirty && !lighting) { dirty = false; wall.draw(Music.FROM + at); }
    if (lighting) wake(); else if (Wall.running) wake(FRAME - 9);
  }
  // Sleeps through the screen refreshes in between, so that a fast screen costs no more than a slow one.
  const wake = (sleep = 0) => { if (tick) return; tick = 1; if (sleep) setTimeout(() => requestAnimationFrame(frame), sleep); else requestAnimationFrame(frame); }, toggle = () => { Wall.running = !Wall.running; clearTimeout(rest); if (Wall.running) { if (!lighting) wall.size(...size(pixels)); } else rest = setTimeout(fine, 330); dirty = true; last = performance.now(); wake(); };
  canvas.addEventListener('click', toggle); addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } });
  // Inside another page: ?bare leaves the choices out, and the page around it says when to run.
  if (bare) { document.querySelector('footer').style.display = 'none'; addEventListener('message', e => { if (typeof e.data?.run === 'boolean' && e.data.run !== Wall.running) toggle(); }); }
  document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });
  let wait; new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => { if (!held) { fit(); wake(); } }, 180); }).observe(stage);
  // Which machines, and in which colours.
  const mark = () => { document.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.set ?? b.dataset.theme) === (b.dataset.set ? set : theme)))); const ground = set === 'table' ? 'desk' : 'wall'; document.documentElement.style.setProperty('--wall', '#' + Look.hex(ground)); document.documentElement.style.setProperty('--ink', Look.ink(ground)); };
  document.querySelectorAll('button').forEach(b => { b.onclick = () => { if (b.dataset.set) set = b.dataset.set; else theme = Look.use(b.dataset.theme); canvas.className = ''; mark(); setTimeout(() => { fit(true); wake(); }, 30); }; });
  mark(); fit(); wake();

  // For tests: show(t, {w, h, crop}) draws one second at any size, cost() measures a picture in both qualities.
  globalThis.Test = {wall, get at() { return at; }, get plan() { return wall.plan; },
    hang(p, th) { held = true; if (th) theme = Look.use(th); wall.hang(p); hung = ''; },
    show(t, {w = 1600, h = 900, crop} = {}) { held = true; for (const _ of wall.light(w, h, crop)); wall.draw(Music.FROM + t); wall.finish(); canvas.className = 'lit'; },
    draw(t) { held = true; wall.draw(Music.FROM + t); wall.finish(); },
    // Milliseconds of the graphics card for a picture: of four rounds the fastest at each of 24 moments, because whatever else runs can only add to it. The clock around it is an upper limit.
    async cost() {
      held = true; const gl = canvas.getContext('webgl2'), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), out = {}, W = 1280, H = 720;
      for (const [name, k, fps] of [['preview', 1, 30], ['present', 1.5, 60]]) {
        for (const _ of wall.light(W * k, H * k)); const best = Array(24).fill(Infinity);
        for (let round = 0; round < 4; round++) {
          const asked = best.map((_, i) => { const q = timer && gl.createQuery(); wall.finish(); const a = performance.now(); if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q); for (let n = 0; n < 4; n++) wall.draw(Music.FROM + (i + .5) / 24 * Music.LOOP + n / fps); if (q) gl.endQuery(timer.TIME_ELAPSED_EXT); wall.finish(); best[i] = Math.min(best[i], (performance.now() - a) / 4); return q; });
          if (timer) for (const [i, q] of asked.entries()) { while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await new Promise(r => setTimeout(r, 2)); best[i] = Math.min(best[i], gl.getQueryParameter(q, gl.QUERY_RESULT) / 4e6); gl.deleteQuery(q); }
        }
        out[name] = {mean: +(best.reduce((a, b) => a + b) / 24).toFixed(2), most: +Math.max(...best).toFixed(2)};
      }
      return out;
    },
    free() { held = false; hung = lit = ''; canvas.className = ''; fit(true); wake(); }};
})();
