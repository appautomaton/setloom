/* SPDX-License-Identifier: AGPL-3.0-only */
// The whole picture, ready to use. A page gives it a box, a score and a recipe, tells it what to show, and draws it
// at a moment of the song:
//   const {score, recipe} = Loom.study(), stage = Loom.createStage(box, score, recipe);
//   stage.set({look: 'sketch', form: 'whale', behind: 'city', palette: 'tropic'});
//   stage.draw(seconds);
// The stage has no clock and no sound of its own. `follow` gives it a player's.
(function () {
  const TURN = 1.4, TINT = 0.9, FADE = 0.7;   // Seconds a figure, a palette and a material take to change over.
  const NS = 'http://www.w3.org/2000/svg';
  const known = (kind, name, names) => { if (!names.includes(name)) throw new Error(`Unknown ${kind} "${name}". There are: ${names.join(', ')}`); };
  const wearable = name => { if (name !== 'song' && !Loom.palette(name)) known('palette', name, ['song', ...Object.keys(Loom.palettes), 'mix-<number>']); };
  const smooth = k => k * k * (3 - 2 * k);

  Loom.createStage = function (box, score, recipe) {
    const layer = (make, name) => { const n = make(); n.setAttribute('class', name); n.setAttribute('aria-hidden', 'true'); n.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; box.append(n); return n; };
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    const svg = () => document.createElementNS(NS, 'svg');
    const view = layer(() => document.createElement('canvas'), 'view'), front = layer(svg, 'front'), over = layer(svg, 'strings');
    let loom;
    try { loom = Loom.createLoom(view, score); } catch (e) { for (const n of [view, front, over]) n.remove(); throw e; }
    const {sound} = loom, figures = Loom.createFigureLayer(front), strings = Loom.ingredients.strings.mount(over, sound, recipe);
    const forms = Object.keys(Loom.forms), distances = [...forms.filter(f => Loom.forms[f].far), ...Object.keys(Loom.scenes)], looks = recipe.forms ? ['cloth', ...Object.keys(Loom.materials)] : ['cloth'];

    for (const cue of recipe.forms || []) {
      if (cue.look) known('look', cue.look, looks);
      if (cue.palette) wearable(cue.palette);
    }
    let look, pinned = null, ahead = null, coming = 0, picked = null, palette = 'song', turn = null, tint = null, onScreen = null, last = 0, moving = false, drawn = false, stale = false, shape = 16 / 9;
    view.addEventListener('webglcontextrestored', () => { stale = true; });

    function dress(next, gently) {
      if (!recipe.forms && Loom.materials[next]) throw new Error(`The look "${next}" shows figures, and this recipe has no \`forms\`.`);
      known('look', next, looks);
      if (next === look) return;
      if (drawn && gently) dissolve();
      look = next;
      const material = Loom.materials[look], needs = material ? Loom.recipeFor(recipe, look) : recipe;
      if (needs) loom.use(needs);
      view.style.visibility = needs ? 'visible' : 'hidden';
      front.style.display = material ? 'block' : 'none';
      over.style.display = material ? 'none' : 'block';
    }
    // The last frame stays on top and fades while the new material plays beneath it.
    function dissolve() {
      const ghost = document.createElement('div');
      ghost.className = 'ghost';
      ghost.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      ghost.append(...[view, front, over].filter(n => n.style.display !== 'none' && n.style.visibility !== 'hidden').map(n => {
        if (n !== view) { const copy = n.cloneNode(true); copy.innerHTML = copy.innerHTML.replaceAll('under', 'ghost').replaceAll('string-', 'ghost-'); return copy; }
        const still = document.createElement('canvas');
        still.width = view.width; still.height = view.height; still.style.cssText = view.style.cssText;
        still.getContext('2d').drawImage(view, 0, 0);
        return still;
      }));
      box.querySelector('.ghost')?.remove();
      box.append(ghost);
      ghost.animate([{opacity: 1}, {opacity: 0}], {duration: FADE * 1000, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'forwards'}).finished.then(() => ghost.remove(), () => ghost.remove());
    }

    const motionAt = t => Loom.motion(sound, recipe, t, shape);
    const glass = () => !!Loom.materials[look]?.tubes;
    const live = (t, aspect) => picked ? Loom.figures.pose(picked, motionAt(t)) : Loom.figures.cast(recipe.forms, t, motionAt, aspect, glass());
    // The figure on screen turns into the next one from wherever it is, so quick picks never jump, and it works while paused.
    function posesAt(t, aspect) {
      const now = live(t, aspect), x = turn ? (performance.now() - turn.began) / 1000 / TURN : 1;
      if (x >= 1) { turn = null; return onScreen = now; }
      // Aim for where the next figure will be when the change is over.
      turn.plan ||= Loom.figures.become(turn.from, live(t + (moving ? TURN * (1 - x) : 0), aspect), aspect, glass());
      return onScreen = Loom.figures.morph(turn.plan, now, x);
    }
    function toneAt(t) {
      const now = Loom.tone(recipe, palette, t), k = tint ? Math.min(1, (performance.now() - tint.began) / 1000 / TINT) : 1;
      if (k === 1) { tint = null; return now; }
      return Loom.mixTone(Loom.tone(recipe, tint.from, t), now, smooth(k));
    }

    // What the next scene of the song needs is made ready while this one plays.
    function prepare(t) {
      const next = !picked && recipe.forms?.[t < recipe.forms[0].at ? 0 : Loom.figures.cueAt(recipe.forms, t) + 1];
      if (!next || next === ahead) return;
      ready(ahead = next);
    }
    function ready(next) {
      const key = pinned ?? Loom.figures.lookAt(recipe, next.at), needs = Loom.materials[key] ? Loom.recipeFor(recipe, key) : recipe;
      if (needs) loom.prepare(needs, Loom.scenery.amounts(Loom.scenes[next.behind] ? [{scene: next.behind}] : [], {flow: 0}));
    }

    function scene() {
      const {form, behind, shot} = picked || recipe.forms?.[Loom.figures.cueAt(recipe.forms, last)] || {};
      return {look, palette, song: !picked, songLook: !pinned, ...(form && {form, behind}), ...(shot && {shot})};
    }
    // Any of: look, form, behind, shot, palette. `shot` is how the figure is framed, as in a recipe, and stays as long as the form does. `form: null` hands the figures back to the song, `look: null` the look and
    // `palette: 'song'` the colours, and `behind: null` clears the backdrop.
    // Every change is animated unless `instant` is true.
    function set(next, instant = false) {
      stale = true;
      if (instant) drawn = false;
      if ('look' in next) { dress(next.look ?? Loom.figures.lookAt(recipe, last), true); pinned = next.look ?? null; ahead = null; coming = 0; }
      if ('palette' in next && next.palette !== palette) {
        wearable(next.palette);
        tint = instant ? null : {from: palette, began: performance.now()};
        palette = next.palette;
      }
      if ('form' in next || 'behind' in next || 'shot' in next) {
        const now = scene(), form = next.form === undefined ? now.form : next.form, behind = 'behind' in next ? next.behind : 'form' in next ? picked?.behind : now.behind, shot = 'shot' in next ? next.shot : form === now.form ? now.shot : undefined;
        if (form) known('form', form, forms);
        if (behind) known('backdrop', behind, distances);
        picked = form ? {form, behind: behind && behind !== form ? behind : undefined, ...(shot && {shot})} : null;
        turn = instant || !onScreen ? null : {from: onScreen, began: performance.now()};
      }
      return scene();
    }

    // Draw the song at `t` seconds and return the tone it was drawn in. `ratio` is pixels per CSS pixel, by default what the
    // screen has, up to 2560 across. `playing` lets a change aim ahead. `held` (Map of part id to 0-1), `focus` and `focusAt` light single strings on the open cloth.
    function draw(t, {width = box.clientWidth, height = box.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2560 / width), playing = false, held, focus = 0, focusAt = 0} = {}) {
      if (!pinned) dress(Loom.figures.lookAt(recipe, t));
      last = t; moving = playing; drawn = true; stale = false; shape = width / height;
      const w = Math.round(width * ratio), h = Math.round(height * ratio), tone = toneAt(t), material = Loom.materials[look];
      if (material) {
        const poses = posesAt(t, w / h), {flow} = motionAt(t);
        if (material.gl) loom.draw(t, w, h, {tone, figure: figures.raster(material, poses, w, h, tone, flow), ...figures.numbers(material, {poses, tone, flow})});
        figures.draw(material, {poses, width, height, tone, flow});
      } else {
        loom.draw(t, w, h, {tone, uFocus: focus, uFocusAt: focusAt});
        strings.draw(t, width, height, stringsAt(t), tone, held);
      }
      prepare(t);
      return tone;
    }
    // Keep up with a player: anything whose `state()` returns {position, playing}, such as this package's Transport.
    // Draws only when the picture has changed, and at most `fps` times a second. When the machine is too busy for that,
    // it gives up resolution before motion, and takes it back once things are calm. Returns a function that stops it.
    let leave = null;
    function follow(transport, {fps = 30, ...options} = {}) {
      leave?.();
      const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      let frame = 0, due = 0, shown = null, size = '', quality = 1, ceiling = 1, slow = 0, easy = 0, raised = -1e9, before = 0;
      const step = now => {
        frame = requestAnimationFrame(step);
        if (now < due - 2) return;
        due = Math.max(due + 1000 / fps, now);
        // What the song needs later is made ready one shader at a time, so that a jump is as smooth as a cut.
        if (drawn && !loom.warm() && !picked && coming < (recipe.forms?.length || 0)) ready(recipe.forms[coming++]);
        const {position, playing} = transport.state(), room = `${box.clientWidth}x${box.clientHeight}`;
        if (!box.clientWidth || !box.clientHeight || position === shown && room === size && !stage.changing()) return;
        // For someone who asked for less motion the picture holds still, and moves on when they seek or pause.
        if (calm?.matches && playing && shown !== null && room === size && Math.abs(position - shown) < 8 && !stage.changing()) return;
        size = room;
        draw(shown = position, {ratio: Math.min(devicePixelRatio || 1, 2560 / box.clientWidth) * quality, ...options, playing});
        const late = playing && now - before > 1350 / fps;
        slow = late ? slow + 1 : Math.max(0, slow - 0.25);
        easy = playing && !late ? easy + 1 : 0;
        before = now;
        if (slow > 12 && quality > 0.5) {
          quality -= 0.125;
          slow = easy = 0;
          if (now - raised < 6000) ceiling = quality;   // A step up that fails straight away marks the limit of this machine.
        }
        // A passing hitch must not soften the rest of the song.
        if (easy > 8 * fps && quality < ceiling) { quality += 0.125; raised = now; easy = 0; }
      };
      frame = requestAnimationFrame(step);
      return leave = () => { cancelAnimationFrame(frame); leave = null; };
    }
    // Light only these parts, as when a listener solos a stem. Nothing, or an empty list, brings them all back.
    function solo(ids) {
      const chosen = ids?.length ? new Set(ids.map(sound.row)) : null;
      sound.weight.forEach((_, part) => { sound.weight[part] = !chosen || chosen.has(part) ? 1 : 0; });
      if (drawn) draw(last);
    }
    function destroy() {
      leave?.();
      for (const n of [view, front, over, ...box.querySelectorAll('.ghost')]) n.remove();
      view.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    const stringsAt = t => Loom.resolve(Loom.ingredients.strings.states, recipe.strings, t);

    dress(Loom.figures.lookAt(recipe, 0));
    const stage = {
      sound, view, looks, forms, distances, set, draw, follow, solo, destroy, scene,
      changing: () => stale || !!(turn || tint),   // True while a paused page still has to draw.
      stringAt: (x, y, t) => strings.pick(x, y, box.clientWidth, box.clientHeight, stringsAt(t)),
    };
    return stage;
  };
})();
