/* SPDX-License-Identifier: AGPL-3.0-only */
// Forms and how materials read them.
// A form is drawn by `draw(motion)`, a pure function of the song. It returns paths from back to front,
// {d, role, tier, m?, o?}, and carries no colour and no material.
// Motion: `sound` and `t` in seconds, `bars` since the beginning, `kick` 0-1 and `lean` -1..1 for the simpler forms, and `grown`,
// `full` and `ebb`, all 0-1, for one that changes over the whole song. `story` in loom.js says what they mean.
// Tier: 1 essential, 2 structural, 3 fine. A material asks for as much detail as it can carry.
// Units are the form's own, with the ground at y = `ground`, up negative, and x = 0 at `at`, a share of the frame's width.
// Optional on a path: `m`, a transform as [a, b, c, d, e, f], and `o`, its opacity;
// `tint`, its place on the palette's ring of hues, 0-1, normally the part it belongs to;
// `tube`, the same shape as a glass bender would make it ('' to leave it out);
// `hide`, an outline in front, inside which a pencil line is left out;
// `flat`, a shape lying on another, which never hides it; `small`, too small to be outlined, or to be read if it were painted like a large one; `matte`, an accent that gives no light;
// `fine`, a contour drawn with the thin pen.
// On a form: `box` is width and height above the horizon, `fill` how much of the frame they may take,
// `shots` the ways it can be framed, see `shot` below,
// `floats` when its parts hang on the body instead of standing on the ground, `far(motion)` how it looks as a distant backdrop.
(function () {
  // Every role a path can have. `Loom.painted(look, role)` says what a look makes of it.
  Loom.roles = {
    body: 'The main volume. Every form needs one, because it is what turns into the next form.',
    mass: 'A second volume.', contour: 'What a pencil draws. Without contours the sketch look shows no figure.',
    plane: 'An opening, or glass.', pane: 'An unlit window.', light: 'Something lit.', accent: 'A detail in a colour of its own.',
    dark: 'Something dark and solid.', figure: 'A person, or anything as black as one.', ledge: 'A bright edge that sticks out.',
    limb: 'A thick line, such as a neck or a leg.', limb1: 'The one line that stands for a whole trunk, for the sparest looks.',
    thread: 'A thin free line, such as a string.', line: 'A bright line on a body.', seam: 'A dark line on a body.',
    coat: 'A second colour lying on a body, for a look that paints flat. The others leave it out.',
    dusk: 'Shade lying on a body.', shade: 'Shade lying on a mass.', glint: 'A reflection.',
    tyre: 'A tyre.', rim: 'A wheel rim.', spoke: 'A spoke.', ground: 'The line of the ground.', air: 'Wind, or ripples on water.',
    far: 'A distant shape in a backdrop.', farline: 'The outline of a distant shape, for glass.', lamp: 'A light on a distant shape.',
  };
  const {pen, flatten, apply, plan, between, length, trace, reach} = Loom.lines;
  // Every figure stands on the same horizon, whatever the shape of the screen.
  const HORIZON = 0.735;
  const SUN = -0.95;   // Where its light comes from, for lines that show it.
  const UNIT = {unit: true, ground: 0};
  // A shot says how the figure is framed: `size`, where 1 is as large as its form says, `x`, its place across the frame from 0 to 1,
  // and `sun`, see `sunOf` in loom.js. Two values for `size` or `x` travel from one to the other for as long as the scene lasts.
  // Whatever its size, a figure keeps its feet on the horizon. One that hovers names its `middle`, which stays where it is as it comes closer.
  const framed = ({size = 1, x} = {}, k = 0) => {
    const [a, b = a] = [size].flat(), [from, to = from] = [x].flat();
    return {size: a * (b / a) ** k, x: from === undefined ? from : from + (to - from) * k};
  };
  const matrix = ({unit, glsl, box, fill, at, ground, middle = 0}, width, height, rise = 1, {size = 1, x = at} = {}) => {
    if (unit) return [height / 1000, 0, 0, height / 1000, 0, 0];
    if (glsl) return [height / 1000, 0, 0, height / 1000 * rise, width / 2, HORIZON * height];   // A scene fills the frame, which is 1000 units high.
    const one = Math.min(fill[0] * width / box[0], fill[1] * HORIZON * height / box[1]), k = size * one;
    return [k, 0, 0, k * rise, x * width, HORIZON * height - ground * k * rise + middle * Math.max(0, k - one)];
  };
  const undo = ([a, b, c, d, e, f]) => { const k = a * d - b * c; return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]; };   // The way back from a transform.
  const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];

  // Line widths are given for a frame 720 high, and grow finer on a narrow one.
  const weight = (width, height) => Math.min(height / 720, width / 900);

  // Outlines as a texture. `reading` maps a role to [colour, stroke width | 0 for fill, blend, nib] or a list of them, or is a function
  // that gives such a list for a path. A colour may be a function too: it gets the canvas, clipped to the shape,
  // the form, how large a pixel is and the box around the shape, all in the form's units, and fills it.
  function createRaster() {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), shapes = new Map();
    const shape = d => {
      if (shapes.size > 600) shapes.clear();
      if (!shapes.has(d)) shapes.set(d, new Path2D(d));
      return shapes.get(d);
    };
    return (poses, width, height, {reading, detail, tubes: glass}) => {
      const w = 1600, h = Math.round(1600 * height / width);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const {form, paths, rise, frame, like} of poses) {
        const base = matrix(form, w, h, rise, frame), own = like ? matrix(like.form, w, h, 1, like.frame) : base;
        for (const p of paths) {
          const read = typeof reading === 'function' ? reading(p) : (p.matte && reading[p.role + ' matte']) || (p.small && reading[p.role + ' small']) || reading[p.role], d = glass ? p.tube ?? p.d : p.d;
          if (!read || !d || p.tier > detail) continue;
          const m = p.m ? times(base, p.m) : base, scale = Math.hypot(m[0], m[1]) || 1e-6;
          ctx.setTransform(...m);
          for (const [color, gauge, mode = 'lighter', nib] of Array.isArray(read[0]) ? read : [read]) {
            const width = gauge * weight(w, h) / scale;
            if (typeof color === 'function') { ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = p.o ?? 1; ctx.clip(shape(d)); ctx.setTransform(...own); color(ctx, (like || {form}).form, weight(w, h) / Math.hypot(own[0], own[1]), reach(apply(times(undo(own), m), flatten(d)))); ctx.restore(); continue; }
            ctx.globalCompositeOperation = mode;
            ctx.globalAlpha = (p.o ?? 1) * (p.drawn === undefined || nib ? 1 : p.drawn);
            ctx.fillStyle = ctx.strokeStyle = color;
            if (gauge && nib) ctx.fill(shape(pen(d, width, p.drawn)));
            else if (gauge) { ctx.lineWidth = width; ctx.stroke(shape(d)); }
            else ctx.fill(shape(d));
          }
        }
      }
      return canvas;
    };
  }

  // SVG painter. `style(path)` returns a list of attribute sets, one per stroke or fill, or nothing to leave it out.
  // `nib` in place of a stroke width draws with the pen, and `lit` lets the sun decide how heavy the line is. `shift` lays a colour beside its line, in pixels. `dash` is [on, off, offset] along the whole path.
  const NS = 'http://www.w3.org/2000/svg';
  const node = (tag, parent, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.append(n);
    return n;
  };
  const HIDES = new Set(['body', 'mass', 'tyre', 'dark', 'ledge', 'plane']);
  // `pen` remembers what it drew by its exact width. While a shot travels the width moves in small steps, so most of it is still known.
  const near = px => 2 ** (Math.round(Math.log2(px) * 24) / 24);
  let painters = 0;
  function createPainter(parent) {
    const pool = [], clips = [], paints = [], name = 'under' + painters++;
    const root = node('g', parent, {'stroke-linecap': 'round', 'stroke-linejoin': 'round'});
    const ramps = Object.fromEntries(['ring', 'deep'].map(key => { const g = node('linearGradient', root, {id: name + key}); return [key, Array.from({length: 17}, (_, i) => node('stop', g, {offset: i / 16}))]; }));
    // `ring` and `deep` as a paint run through the ring across the whole frame, in step with the light on the cloth.
    // A gradient lives inside the moving shape, so each one gets the inverse of the shape's own transform.
    function paint(key, m, width, height, used) {
      const g = paints[used] ||= node('linearGradient', root, {id: `${name}p${used}`, gradientUnits: 'userSpaceOnUse', spreadMethod: 'repeat'});
      const [gx, gy] = [0.56 / height, -0.20 / height], k = gx * gx + gy * gy, x = width / 2 - 0.5 * gx / k, y = height / 2 - 0.5 * gy / k, [a, b, c, d, e, f] = m, det = a * d - b * c || 1e-9;
      const next = {href: `#${name}${key}`, x1: x, y1: y, x2: x + gx / k, y2: y + gy / k, gradientTransform: `matrix(${[d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det].map(v => v.toPrecision(7)).join(' ')})`};
      for (const key in next) g.setAttribute(key, next[key]);
      return `url(#${name}p${used})`;
    }
    return ({poses, width, height, detail, veil, style, ramp}) => {
      let used = 0, cut = 0, painted = 0;
      for (const key in ramps) ramps[key].forEach((stop, i) => stop.setAttribute('stop-color', ramp[key][i]));
      for (const {form, paths, rise, frame} of poses) {
        const base = matrix(form, width, height, rise, frame);
        for (const p of paths) {
          const d = veil ? p.tube ?? p.d : p.d, looks = d && p.tier <= detail && style(p);
          if (!looks) continue;
          const m = p.m ? times(base, p.m) : base, scale = Math.hypot(m[0], m[1]) || 1e-6, px = weight(width, height) / scale;
          // Glass cannot pass through glass. A tube in front hides what is behind it; free threads leave a gap where they cross.
          const gap = veil && looks.at(-1)['stroke-width'] * 2.5 + (p.role === 'thread' ? 5 : 0);
          const cover = !veil || p.flat ? [] : HIDES.has(p.role) ? [{fill: veil, 'fill-opacity': 0.88, stroke: veil, 'stroke-width': gap, 'stroke-opacity': 0.94, opacity: p.o ?? 1}] : p.role === 'thread' ? [{stroke: veil, 'stroke-width': gap, opacity: 0.94}] : [];
          let clip = 'none';
          if (p.hide && looks[0].nib) {
            const c = clips[cut] ||= node('path', node('clipPath', root, {id: name + cut}), {'clip-rule': 'evenodd'});
            c.setAttribute('d', 'M-4000 -4000H4000V4000H-4000Z' + p.hide);
            clip = `url(#${name}${cut++})`;
          }
          const mixed = {};
          for (const {nib, lit, dash, shift, ...look} of [...cover, ...looks]) {
            for (const side of ['fill', 'stroke']) if (ramps[look[side]]) look[side] = mixed[look[side]] ||= paint(look[side], m, width, height, painted++);
            const item = pool[used] ||= {n: node('path', root, {pathLength: 1}), last: {}};
            used++;
            const next = {fill: 'none', stroke: 'none', 'stroke-width': 0, 'fill-opacity': 1, 'stroke-opacity': 1, opacity: 1, ...look, d: nib ? pen(d, nib * near(px), p.drawn, lit ? SUN - Math.atan2(m[1], m[0]) : null) : d, transform: `matrix(${(shift ? [...m.slice(0, 4), m[4] + shift[0] * weight(width, height), m[5] + shift[1] * weight(width, height)] : m).map((v, i) => v.toFixed(i < 4 ? 5 : 2)).join(' ')})`, visibility: 'visible', 'clip-path': clip};
            next['stroke-dasharray'] = dash ? `${dash[0]} ${dash[1]}` : p.drawn < 1 && !nib && look.stroke ? `${p.drawn.toFixed(3)} 2` : 'none';
            next['stroke-dashoffset'] = dash ? dash[2].toFixed(3) : 0;
            if (next['stroke-width']) next['stroke-width'] = (next['stroke-width'] * px).toFixed(3);
            next.opacity = next.opacity.toFixed(3);
            for (const key in next) if (item.last[key] !== next[key]) item.n.setAttribute(key, next[key]);
            item.last = next;
          }
        }
      }
      for (let i = used; i < pool.length; i++) if (pool[i].last.visibility !== 'hidden') { pool[i].n.setAttribute('visibility', 'hidden'); pool[i].last = {visibility: 'hidden'}; }
    };
  }

  // What is on screen: an optional backdrop, which is a scene or a form seen from far away, then the figure.
  const distance = (name, motion) => { const scene = Loom.scenes[name], form = scene || Loom.forms[name]; return {form, scene: scene && name, numbers: scene?.numbers?.(motion), paths: form.far?.(motion) || [], far: true}; };
  // `k` is how much of the scene is over, 0-1.
  const pose = ({form, behind, shot}, motion, k = 0) => {
    const frame = framed(shot, k), sun = Loom.sunOf(shot?.sun, motion.aspect), seen = {...motion, sun, frame};
    return [
      ...(behind ? [{...distance(behind, seen), sun}] : []),
      {form: Loom.forms[form], paths: Loom.forms[form].draw(seen), frame, sun},
    ];
  };

  // One scene becoming the next. The outline of the figure bends into the next outline, corner for corner.
  // What was drawn on it folds away first; what belongs to the next one grows, is drawn or lights up in turn.
  const GROWS = new Set(['mass', 'dark', 'ledge', 'plane', 'tyre', 'rim', 'figure', 'glint']), DRAWN = new Set(['seam', 'line', 'thread', 'limb', 'limb1', 'spoke', 'ground']);
  const clamp = x => Math.max(0, Math.min(1, x)), ease = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * k * (k * (k * 6 - 15) + 10); };
  const settle = (a, b, x) => { const k = clamp((x - a) / (b - a)) - 1; return 1 + 2.3 * k * k * k + 1.3 * k * k; };
  function appear(form, p, q, soft) {
    if (GROWS.has(p.role) && (p.m || !form.floats)) return {...p, o: (p.o ?? 1) * clamp(q * 5), m: p.m ? times(p.m, [q, 0, 0, q, 0, 0]) : [1, 0, 0, q, 0, form.ground * (1 - q)]};
    if (DRAWN.has(p.role)) return {...p, drawn: clamp(q) * (p.drawn ?? 1)};
    return {...p, o: (p.o ?? 1) * soft};
  }
  const front = poses => poses.findLast(p => !p.far), behind = poses => poses.filter(p => p.far);
  const drawnAs = (p, glass) => glass ? p.tube ?? p.d : p.d;
  // Volumes split and fuse, as long as the copies of a rich outline such as the tree's stay below this many corners, and the smaller
  // ones then fade. Lines would tangle, so each line becomes one line: the longest find partners,
  // the rest are lifted off the paper and new ones are drawn.
  const CORNERS = 24000;
  const GROUPS = {body: p => p.role === 'body', line: p => p.role === 'contour' && !p.fine, fine: p => p.role === 'contour' && p.fine};
  const groupOf = p => Object.keys(GROUPS).find(key => GROUPS[key](p));
  function become(from, to, aspect, glass) {
    const frame = pose => matrix(pose.form, aspect * 1000, 1000, 1, pose.frame), a = front(from), b = front(to), same = a.form === b.form, parts = {}, lifted = [];
    if (!same) for (const [key, belongs] of Object.entries(GROUPS)) {
      const outlines = pose => pose.paths.filter(p => belongs(p) && drawnAs(p, glass)).map(p => apply(p.m ? times(frame(pose), p.m) : frame(pose), flatten(drawnAs(p, glass))).map(s => Object.assign(s, {o: p.o})));
      const before = outlines(a).flat(), after = outlines(b), flat = after.flat();
      const longest = (list, count) => new Set([...list].sort((p, q) => length(q) - length(p)).slice(0, count)), most = key === 'body' ? Math.max(1, Math.floor(CORNERS / Math.max(1, ...[...before, ...flat].map(s => s.points.length)))) : Math.min(before.length, flat.length);
      const old = longest(before, most), young = longest(flat, most), chosen = flat.filter(s => young.has(s)), pairs = plan(before.filter(s => old.has(s)), chosen);
      for (const s of before) if (!old.has(s)) lifted.push({d: trace(s), role: key === 'body' ? 'body' : 'contour', fine: key === 'fine', tier: 1, o: s.o});
      parts[key] = after.map(subs => ({bends: subs.filter(s => young.has(s)).flatMap(s => pairs[chosen.indexOf(s)]), fresh: subs.filter(s => !young.has(s)).map(trace)}));
    }
    const leaving = a.paths.filter(p => !groupOf(p)), under = new Set(a.paths.slice(0, a.paths.findIndex(p => p.role === 'body')));
    return {from, a, same, parts, lifted, leaving, under, aspect, glass};
  }
  function morph({from, a, same, parts, lifted, leaving, under, aspect, glass}, to, x) {
    const b = front(to), kept = behind(to)[0]?.form, stays = kept && kept === behind(from)[0]?.form;
    // The sun travels to its new place while the figure changes.
    const was = from.find(p => p.sun)?.sun, will = b.sun, sun = was && will ? will.map((v, i) => was[i] + (v - was[i]) * ease(0, 1, x)) : will, across = p => p.frame.x ?? p.form.at;
    const back = stays ? behind(to) : [
      ...behind(from).map(p => ({...p, rise: (p.rise ?? 1) * (1 - ease(0, 0.5, x))})),
      ...behind(to).map(p => ({...p, rise: (p.rise ?? 1) * settle(0.35, 1, x)})),
    ].filter(p => p.rise > 0.004).map(p => ({...p, sun}));
    if (same) return [...back, {...b, sun, frame: b.frame && a.frame && {size: a.frame.size * (b.frame.size / a.frame.size) ** ease(0, 1, x), x: across(a) + (across(b) - across(a)) * ease(0, 1, x)}}];
    const place = pose => { const base = matrix(pose.form, aspect * 1000, 1000, 1, pose.frame); return p => ({...p, m: p.m ? times(base, p.m) : base}); };
    const out = [], away = 1 - ease(0, 0.34, x), old = place(a), live = place(b), gone = p => old(appear(a.form, p, away, away));
    if (away > 0.01) out.push(...leaving.filter(p => under.has(p)).map(gone));
    const seen = {body: 0, line: 0, fine: 0}, details = b.paths.filter(p => !groupOf(p)).length, bend = x => part => between(part, settle(0.2 * part.delay, 0.8 + 0.2 * part.delay, ease(0, 1, x)));
    let i = 0;
    for (const p of b.paths) {
      const key = groupOf(p);
      if (key) {
        if (!drawnAs(p, glass)) continue;
        const {bends, fresh} = parts[key][seen[key]++], mine = {...p, tube: undefined, hide: undefined, m: undefined};
        if (bends.length) out.push({...mine, d: bends.map(bend(x)).join('')});
        if (fresh.length && x > 0.3) out.push({...mine, d: fresh.join(''), drawn: ease(0.3, 0.95, x)});
      } else {
        const start = 0.36 + 0.34 * i++ / details, q = settle(start, start + 0.3, x);
        if (x > start) out.push(live(appear(b.form, p, Math.max(0.001, q), ease(start, start + 0.3, x))));
      }
    }
    if (away > 0.01) out.push(...lifted.map(p => ({...p, drawn: away})), ...leaving.filter(p => !under.has(p)).map(gone));
    return [...back, {form: UNIT, paths: out, sun, like: x < 0.5 ? a.like || a : b}];   // `like` is the figure whose units a colour that fills a shape by itself still counts in.
  }

  // The song's own order of scenes. `motionAt(t)` gives the motion at any time, so a change can aim for where it will end.
  // `over` on a cue is how many seconds the change takes, and 0 is a cut.
  const CROSS = 1.6;
  const cueAt = (cues, t) => Math.max(0, cues.findLastIndex(c => t >= c.at));
  const passed = (cues, i, t, motionAt) => { const {at} = cues[i], end = cues[i + 1]?.at ?? motionAt(t).sound.score.duration; return clamp((t - at) / Math.max(0.1, end - at)); };
  const plans = new WeakMap();
  function cast(cues, t, motionAt, aspect, glass) {
    const i = cueAt(cues, t), now = cues[i], over = now.over ?? CROSS, x = over ? (t - now.at) / over : 1, live = pose(now, motionAt(t), passed(cues, i, t, motionAt));
    if (!i || x >= 1) return live;
    if (plans.get(now)?.aspect !== aspect || plans.get(now).glass !== glass) plans.set(now, become(pose(cues[i - 1], motionAt(now.at), 1), pose(now, motionAt(now.at + over), passed(cues, i, now.at + over, motionAt)), aspect, glass));
    return morph(plans.get(now), live, x);
  }
  // A cue may bring a look, which then stays until another cue brings one. It comes at once, however long the figure takes.
  const lookAt = ({forms = [], look = 'cloth'}, t) => forms.findLast(c => c.look && t >= c.at)?.look ?? look;
  Loom.figures = {HORIZON, pose, cast, cueAt, lookAt, become, morph, matrix, createRaster, createPainter, node};
})();
