/* SPDX-License-Identifier: AGPL-3.0-only */
// Materials. Each says how much of a drawing it wants (`detail`), what the WebGL layer
// needs to know about the outline (`reading`), and how SVG paints what is left (`style`).
(function () {
  const {mix, sample, toLab, toHex, toLinear} = Loom.color;
  const fill = (color, opacity = 1) => [{fill: color, opacity}];
  const line = (color, width, opacity = 1) => [{stroke: color, 'stroke-width': width, opacity}];
  const nib = (color, width, opacity = 1) => [{fill: color, nib: width, opacity}];
  const WHITE = '#ffffff', BLACK = '#000000';
  // The dark of a poster. A warm colour turns to mud when it darkens, so with a ring of hues it comes from the far side of the ring.
  const night = (c, rich) => rich ? mix(c[1], Loom.color.darker(c[4], 0.25, 0.75), rich * 0.85) : c[1];
  // What a material paints with: the six roles as `c`, and `at(x, plain)`, which is the plain colour
  // in a six-colour palette and the hue at `x` in one that carries a ring. `deep(x)` is the drawing ink.
  function inks({colors, ring, rich, sun, rings, ink}, flow = 0) {
    const labs = ring.map(toLab), hue = x => toHex(sample(labs, x)), at = (x, plain) => rich ? mix(plain, hue(x), rich) : plain;
    return {c: colors, flow, rich, sun, rings, at, of: (p, plain) => p.tint === undefined ? plain : at(p.tint, plain), deep: x => mix(ink[0], ink[1], 0.5 - 0.5 * Math.cos(2 * Math.PI * x))};
  }

  // `limb1` is a stem that only the sparest materials draw; the rest show the trunk itself.
  // A role that a material does not name is left out. `under` is the colour beneath the controls.
  Loom.materials = {
    silk: {
      about: 'Shot silk seen through the silhouette, in front of a sunset and above its own reflection. Lit windows and lamps glow.',
      label: 'Silk', gl: 'cut', detail: 3, under: c => c[0],
      reading: {body: ['#f00', 0], limb: ['#f00', 7, 'lighter', true], mass: ['#0f0', 0], tyre: ['#0f0', 0], accent: ['#00f', 0], 'accent matte': ['#0f0', 0], light: ['#00f', 0], dusk: ['#bff', 0, 'multiply'], far: ['#400', 0, 'lighten'], lamp: ['#00f', 0]},
      style: ({c, of, rich}) => p => ({
        mass: fill(mix(c[1], of(p, c[2]), 0.62), p.o), ledge: fill(mix(c[2], c[3], 0.7), p.o), plane: fill(mix(c[0], c[4], 0.22), 0.9 * (p.o ?? 1)), glint: fill(c[3], 0.16 * (p.o ?? 1)), dark: fill(c[0], 0.97 * (p.o ?? 1)), accent: fill(mix(c[3], of(p, c[3]), 0.6), p.o),
        pane: fill(c[0], 0.34 * (p.o ?? 1)), shade: fill(mix(c[0], c[1], 0.3), 0.8 * (p.o ?? 1)), light: fill(mix(c[3], of(p, c[5]), 0.22 + 0.4 * rich), p.o), figure: fill(c[0], 0.94 * (p.o ?? 1)),
        seam: nib(c[0], 2.1, 0.6), thread: nib(mix(of(p, c[2]), c[3], 0.35), 3.2, p.o), line: p.tier === 2 ? nib(c[3], 2.3, 0.66) : nib(c[0], 1.8, 0.55),
        tyre: fill(mix(c[0], BLACK, 0.4), p.o), rim: fill(mix(c[1], c[2], 0.25), p.o), spoke: fill(mix(c[2], c[3], 0.35)), air: nib(c[2], 2.4, 0.6 * (p.o ?? 1)),
      })[p.role],
    },
    neon: {
      about: 'Glass tubes that light the dark cloth behind them. A brighter stretch runs once round the main tube in every bar.',
      label: 'Neon', gl: 'lit', detail: 2, tubes: true, under: c => c[0], veil: c => mix(c[0], BLACK, 0.45),
      reading: {body: ['#f00', 5], mass: ['#00f', 4.4], tyre: ['#f00', 4], limb: ['#0f0', 4], plane: ['#0f0', 3], accent: ['#00f', 4], light: ['#00f', 0], lamp: ['#00f', 0], thread: ['#0f0', 2.4], rim: ['#0f0', 2.4], line: ['#0f0', 2.2], dark: ['#0f0', 2.4], ledge: ['#f00', 1.8], seam: ['#0f0', 1.2], spoke: ['#00f', 2], air: ['#00f', 2.4], ground: ['#f00', 2.2], farline: ['#003', 2]},
      style: ({c, flow, rich, of}) => p => {
        const o = p.o ?? 1;
        if (p.role === 'figure') return fill(mix(c[0], BLACK, 0.45), 0.96 * o);
        if (p.role === 'farline') return line(rich ? 'ring' : c[5], 1.2, 0.42 * o);
        if (p.role === 'lamp') return fill(mix(of(p, c[5]), WHITE, 0.35), 0.75 * o);
        const [plain, w] = {body: [c[2], 4.8], mass: [c[5], 4], tyre: [c[2], 3.8], limb: [c[4], 3.4], plane: [c[4], 2.4], accent: [c[5], 2.6], light: [c[5], 1.8], thread: [c[4], 1.9], rim: [c[4], 1.9], line: [c[4], 1.7], dark: [c[4], 2.1], ledge: [c[2], 1.5], seam: [c[4], 0.9], spoke: [c[5], 2], air: [c[5], 1.8], ground: [c[2], 1.2]}[p.role] || [];
        if (!w) return;
        // The main tube runs through the whole ring; every other tube is one gas, one hue.
        const hue = of(p, plain), gas = p.role === 'body' && rich && p.tint === undefined ? 'ring' : hue;
        if (p.role === 'light') return p.small ? fill(mix(hue, WHITE, 0.45), o) : [{fill: mix(hue, WHITE, 0.25), opacity: 0.72 * o}, ...line(mix(hue, WHITE, 0.6), w, o)];
        // Light spills off the glass in every direction, over whatever the tube hides.
        const k = p.role === 'ground' ? 0.5 * o : o, spill = w > 1 ? [[22, 0.022], [16, 0.03], [11, 0.042], [7, 0.06], [4, 0.09], [2, 0.12]].flatMap(([wider, glow]) => line(gas, w + wider * Math.min(1, w / 3), glow * k)) : [];
        const lit = p.role === 'body' || p.role === 'mass' ? fill(gas, 0.075 * k) : [], tube = [...lit, ...spill, ...line(gas === 'ring' ? gas : mix(hue, WHITE, 0.10), w, k), ...line(mix(hue, WHITE, 0.84), w * 0.4, k)];
        // The current shows: a brighter stretch travels once round the main tube in every bar.
        return p.role === 'body' ? [...tube.slice(0, -1), {stroke: WHITE, 'stroke-width': w * 0.9, opacity: 0.6 * k, dash: [0.09, 0.91, -flow * 4]}, tube.at(-1)] : tube;
      },
    },
    block: {
      about: 'Flat cut colour, as on a travel poster. The sky steps outward from the sun in rings that open on the kick.',
      label: 'Block', gl: 'poster', detail: 2, under: c => c[1],
      numbers: ({c, sun, rich, rings}) => { const deep = night(c, rich); return {uManner: 0, uPlanes: [mix(c[2], mix(rings[5], deep, 0.72), rich), ...Array.from({length: 5}, (_, k) => mix(c[2], mix(rings[k], deep, [0, 0, 0.16, 0.40, 0.58][k]), rich)), rich ? sun[0] : c[3], deep, rich ? sun[0] : c[3]].flatMap(toLinear)}; },
      // Nothing in it needs the outline but a wet street, which mirrors the figure.
      mirror: {body: ['#f00', 0], mass: ['#f00', 0], tyre: ['#f00', 0], dark: ['#f00', 0], figure: ['#f00', 0]},
      // Cut paper lives from many colours side by side. With a ring of hues every role is a sheet of its own, and trim is always the warm one.
      style: ({c, of, at, rich}) => p => {
        const deep = night(c, rich), body = of(p, c[4]), trim = mix(c[4], c[3], 0.45), warm = rich ? mix(at(0.16, trim), c[3], 0.35) : trim, second = p.tint === undefined ? at(0.66, body) : body;
        return ({
          body: fill(body), coat: rich ? fill(of(p, at(0.80, body)), p.o) : undefined, limb: nib(mix(warm, c[3], rich ? 0 : 0.35), 8), mass: fill(mix(rich ? second : body, c[3], rich ? 0.10 : 0.72), p.o), ledge: fill(warm, p.o), plane: fill(deep, p.o), dark: fill(mix(rich ? second : body, deep, rich ? 0.74 : 0.62), p.o), tyre: fill(mix(c[0], BLACK, 0.2), p.o), rim: fill(c[3], p.o), spoke: fill(c[2]), glint: fill(mix(c[4], c[3], 0.6), 0.2 * (p.o ?? 1)), accent: fill(mix(rich ? c[5] : c[3], of(p, rich ? c[5] : c[3]), rich ? 1 : 0.55), p.o),
          dusk: fill(deep, (0.36 - 0.06 * rich) * (p.o ?? 1)), shade: fill(deep, 0.3 * (p.o ?? 1)), light: fill(mix(c[3], of(p, c[3]), 0.2 + 0.25 * rich), p.o), far: fill(mix(c[2], deep, rich ? 0.72 : 0.34)), lamp: fill(mix(c[3], of(p, c[3]), 0.3), p.o), figure: fill(deep, p.o), seam: nib(mix(c[4], deep, 0.5), 3), thread: nib(mix(of(p, c[4]), c[3], 0.25), 5),
          air: nib(c[3], 6, 0.8 * (p.o ?? 1)),
        })[p.role];
      },
    },
    // Windows are left as bare paper; only accents take colour.
    ink: {
      about: 'Wet ink on paper: black with a plain palette, watercolour with a brilliant one. Every struck note throws a drop.',
      label: 'Ink', gl: 'ink', detail: 2, under: c => c[3], bare: '#000',
      reading: {body: ['#f00', 0], mass: [['#000', 0, 'source-over'], ['#00f', 6, 'lighter', true]], ledge: ['#000', 0, 'source-over'], plane: ['#000', 0, 'source-over'], tyre: ['#00f', 0], rim: ['#000', 0, 'source-over'], spoke: ['#00f', 0], dark: ['#00f', 0], accent: ['#0f0', 0], 'accent small': ['#00f', 1.6], light: ['#0f0', 0], 'light small': [['#000', 0, 'source-over'], ['#0f0', 0]], lamp: ['#0f0', 0], figure: [['#000', 0, 'source-over'], ['#00f', 0]],
        limb: ['#00f', 10, 'lighter', true], thread: ['#00f', 5, 'lighter', true], seam: ['#00f', 3, 'lighter', true], line: ['#000', 4, 'source-over', true], ground: ['#00f', 4.5, 'lighter', true], air: ['#00f', 3.6, 'lighter', true], far: ['#400', 0, 'lighten']},
    },
    // As few strokes as will still say what it is: a broad nib for the outline, a fine one for what lies inside it,
    // and flat colour laid a little beside the line.
    sketch: {
      about: 'A pen drawing over a two-plate print on grained paper. The line thins where it faces the sun, and shadows are printed as grain.',
      label: 'Sketch', gl: 'print', detail: 2, numbers: () => ({uManner: 0}), under: c => mix(c[3], WHITE, 0.45), bare: '#f00',
      reading: {body: ['#f00', 0], mass: ['#f00', 0], tyre: [['#f00', 0], ['#0d0', 0]], rim: ['#f00', 0, 'source-over'], spoke: ['#f00', 0, 'source-over'], dark: ['#0a0', 0], plane: ['#0f0', 0], dusk: ['#070', 0], shade: ['#080', 0], far: ['#00f', 0, 'lighten']},
      style: ({c, of, deep}) => p => {
        const o = p.o ?? 1, inside = deep(p.tint ?? 0.3), dab = (color, opacity) => [{fill: color, opacity, shift: [3.2, 2.6]}], main = (width, opacity = 1) => [{fill: 'deep', nib: width, lit: true, opacity: opacity * o}];
        if (p.role === 'contour') return p.fine ? nib(inside, 2.8, 0.9 * o) : main(11.5);
        if (p.role === 'thread') return p.tier === 1 ? nib(inside, 4.2, 0.9) : undefined;
        if (p.role === 'light') return [...dab(of(p, mix(c[2], c[5], 0.5)), (p.small ? 0.95 : 0.8) * o), ...(p.small ? [] : nib(inside, 2.4, o))];
        return ({limb: main(8), limb1: main(10), tyre: main(11), spoke: nib(inside, 2, 0.8 * o), ground: nib(inside, 2.4, 0.85 * o), air: nib(inside, 2.2, 0.55 * o), accent: dab(of(p, mix(c[2], c[5], 0.5)), 0.95 * o), figure: fill('deep', o)})[p.role];
      },
    },
  };

  // Leaded glass. A large shape is cut into pieces, a small one is a single piece, and a line is lead or a rod of glass.
  const LEAD = '#0d0b10';
  // A window is cut along curves a glazier can follow. Each manner gives the outlines of its pieces in the form's own units, over all that the form can fill.
  const CUTS = [
    // A fan that opens from below.
    ({box: [w, h], ground}) => {
      const from = ground + h * 0.42, far = Math.hypot(w * 0.6, h * 1.6), rings = 7, rays = 22, out = [], at = (r, a) => `${(r * Math.cos(a)).toFixed(1)} ${(from + r * Math.sin(a)).toFixed(1)}`;
      for (let k = 0; k < rings; k++) for (let j = 0; j < rays; j++) {
        const [r, q] = [k, k + 1].map(v => far * (0.16 + 0.84 * v / rings)), [a, b] = [j, j + 1].map(v => -Math.PI * (v + 0.5 * (k % 2)) / rays);
        out.push([`M${at(r, a)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 0 ${at(r, b)}L${at(q, b)}A${q.toFixed(1)} ${q.toFixed(1)} 0 0 1 ${at(q, a)}Z`, (r + q) / 2 * Math.cos((a + b) / 2) / w, k + j * 0.37]);
      }
      return out;
    },
    // Scales, the back row first.
    ({box: [w, h], ground}) => {
      const r = Math.max(w, h) / 11, out = [];
      for (let k = Math.ceil(h * 1.7 / r * 2); k > -4; k--) for (let i = -8; i <= 8; i++) {
        const x = (i + 0.5 * (Math.abs(k) % 2)) * 2 * r, y = ground - k * r * 0.5;
        for (const [s, extra] of [[1, 0], [0.54, 0.6]]) out.push([`M${(x - r * s).toFixed(1)} ${y.toFixed(1)}a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 1 ${(2 * r * s).toFixed(1)} 0a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 1 ${(-2 * r * s).toFixed(1)} 0Z`, x / w, k * 0.71 + i * 0.37 + extra]);
      }
      return out;
    },
    // A lattice of upright panes.
    ({box: [w, h], ground}) => {
      const {rand} = Loom.pen, out = [], wide = Math.max(w, h) / 13;
      for (let i = -9; i < 9; i++) {
        const [x, u] = [i, i + 1].map(v => (v + 0.36 * (rand(v + 31) - 0.5)) * wide), tall = wide * (1.2 + 1.7 * rand(i + 77));
        for (let y = ground + h * 0.3 + tall * rand(i + 5), k = 0; y > ground - h * 1.7; y -= tall, k++) {
          const four = [[x, y], [u, y], [u, y - tall], [x, y - tall]], cut = rand(i * 7 + k), corner = p => p.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L');
          for (const [j, shape] of (cut > 0.6 ? cut > 0.8 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]] : [[0, 1, 2, 3]]).entries()) out.push([`M${corner(shape.map(n => four[n]))}Z`, (x + u) / 2 / w, i * 0.37 + k * 0.71 + j * 0.3]);
        }
      }
      return out;
    },
  ].map(make => { const made = new WeakMap(); return form => made.get(form) || made.set(form, make(form).map(([d, x, seed]) => [new Path2D(d), x, seed, Loom.lines.reach(Loom.lines.flatten(d))])).get(form); });

  // Another manner of a look: the same colours and the same shader, laid out in another way. `kin` names the look it belongs to.
  const manner = (kin, number, label, about) => { const of = Loom.materials[kin]; return {...of, kin, label, about, numbers: inks => ({...of.numbers(inks), uManner: number})}; };

  const glass = (manner, label, about) => ({
    about, ...(manner && {kin: 'glass'}), label, gl: 'leaded', detail: 2, under: c => c[0], numbers: () => ({uManner: manner}),
    tinted: ({c, of, at, rich}) => {
      const deep = night(c, rich), {rand} = Loom.pen;
      // One piece differs from the next in hue and in how much light it lets through.
      const pieces = (tint, plain, spread) => (ctx, form, px, [left, top, right, bottom]) => {
        ctx.lineWidth = 3 * px; ctx.strokeStyle = LEAD;
        for (const [path, x, seed, [x0, y0, x1, y1]] of CUTS[manner](form)) {
          if (x0 > right || x1 < left || y0 > bottom || y1 < top) continue;
          const r = rand(seed * 13.7 + 1), color = tint === undefined ? at(0.5 + 0.44 * x + 0.10 * (r - 0.5), plain) : at(tint + spread * (r - 0.5), plain), light = rand(seed * 5.1 + 3);
          ctx.fillStyle = light > 0.5 ? mix(color, WHITE, (light - 0.5) * 0.44) : mix(color, deep, (0.5 - light) * 0.66);
          ctx.fill(path); ctx.stroke(path);
        }
      };
      const piece = (color, gauge = 3) => [[color, 0, 'source-over'], [LEAD, gauge, 'source-over']], rod = (color, gauge) => [[LEAD, gauge + 5, 'source-over'], [color, gauge, 'source-over']];
      const milk = mix(c[3], WHITE, 0.4), lamp = p => mix(mix(c[3], WHITE, 0.3), of(p, c[5]), 0.28 + 0.2 * rich), small = p => p.small ? 1.6 : 3;
      return p => ({
        body: () => [[pieces(p.tint, c[2], 0.14), 0], [LEAD, 6, 'source-over']], coat: () => rich ? [[pieces(p.tint ?? 0.8, c[2], 0.10), 0], [LEAD, 4, 'source-over']] : undefined,
        mass: () => piece(mix(p.tint === undefined ? at(0.66, c[4]) : of(p, c[4]), WHITE, 0.10), p.small ? 1.4 : 4), ledge: () => piece(mix(milk, of(p, c[3]), 0.2), small(p)), plane: () => piece(mix(deep, at(0.6, c[4]), 0.42)), pane: () => piece(mix(deep, c[4], 0.12), 2),
        light: () => piece(lamp(p), small(p)), accent: () => piece(p.tint === undefined ? c[5] : of(p, c[5]), p.matte ? 0.8 : small(p)), dark: () => piece(mix(deep, at(0.72, c[1]), 0.35), p.small ? 1 : 3), tyre: () => piece('#17141d', 4), rim: () => piece(milk), spoke: () => [[LEAD, 0, 'source-over']],
        figure: () => [[LEAD, 0, 'source-over']], dusk: () => [[mix('#ffffff', deep, 0.62), 0, 'multiply']], shade: () => [[mix('#ffffff', deep, 0.55), 0, 'multiply']],
        limb: () => rod(mix(of(p, c[2]), WHITE, 0.12), 8), thread: () => rod(mix(of(p, c[3]), WHITE, 0.15), 1.6), contour: () => p.fine ? undefined : [[LEAD, 4, 'source-over']], seam: () => [[LEAD, 2.6, 'source-over']],
        ground: () => [[LEAD, 5, 'source-over']], air: () => rod(milk, 1.6), far: () => piece(mix(mix(deep, at(0.62, c[1]), 0.5), c[2], 0.18), 3), lamp: () => [[lamp(p), 0, 'source-over']],
      })[p.role]?.() || undefined;
    },
  });
  Object.assign(Loom.materials, {
    'block-rays': manner('block', 1, 'Block, rays', 'Flat cut colour with the sky in rays that turn slowly around the sun and widen on the low notes.'),
    'block-stripes': manner('block', 2, 'Block, stripes', 'Flat cut colour with five stripes that come in level and bend down around the sun, as painted on a wall in the seventies.'),
    'sketch-lines': manner('sketch', 1, 'Sketch, engraved', 'The same pen drawing with its shadows and its sky in engraved lines, as on a banknote.'),
    'sketch-dots': manner('sketch', 2, 'Sketch, dots', 'The same pen drawing over the coarse dots of a comic book.'),
    glass: glass(0, 'Glass', 'Leaded glass with the sun behind it. The sky is cut in rays and rings around the sun, every piece belongs to one part of the song, and the kick lets more light in.'),
    'glass-scales': glass(1, 'Glass, scales', 'The same window cut in overlapping scales, as in an art deco hall.'),
    'glass-lattice': glass(2, 'Glass, lattice', 'The same window in tall straight panes, cut across and corner to corner.'),
  });

  Loom.looks = Loom.materials;   // The name everyone outside this file uses.

  // What a look makes of a role: 'filled', 'line', both, 'bare' for a shape that is left as paper, or '' when it leaves it out.
  // `bare` in a material is the colour in `reading` that means paper.
  const grey = {colors: Array(6).fill('#888888'), ring: Array(8).fill('#888888'), rings: Array(6).fill('#888888'), sun: ['#888888', '#888888'], ink: ['#222222', '#222222'], rich: 0};
  Loom.painted = (look, role) => {
    const {style, tinted, reading = {}, bare} = Loom.materials[look], marks = style?.(inks(grey))({role, tier: 1, d: ''}) || [], own = tinted ? tinted(inks({...grey, rich: 1}))({role, tier: 1, d: ''}) : reading[role], read = own ? [own].flat(Array.isArray(own[0]) ? 1 : 0) : [];
    const words = marks.flatMap(m => m.nib || m.stroke && !m.fill ? 'line' : m.fill ? 'filled' : []);
    if (bare || !marks.length) words.push(...read.map(([color, width]) => width ? color === bare ? 'bare line' : 'line' : color === bare ? 'bare' : 'filled'));
    const all = new Set(words);
    if (all.has('filled')) all.delete('bare');
    return [...all].sort().join(', ');
  };

  // The recipe a loom needs to draw a material, or null for one that is all SVG. States written for the song's
  // own cloth carry over where the material shares them; the others start from their first state.
  Loom.recipeFor = (recipe, key) => {
    Loom.scenery.settle();
    const ingredient = Loom.ingredients[Loom.materials[key]?.gl], states = ingredient && Object.keys(ingredient.states);
    return ingredient ? {...recipe, ingredient, timeline: recipe.timeline.every(c => states.includes(c.state)) ? recipe.timeline : [{state: states[0]}]} : null;
  };

  // The figure of one stage: its outline for the WebGL picture, the numbers that picture needs, and SVG detail in front.
  Loom.createFigureLayer = svg => {
    const raster = Loom.figures.createRaster(), paint = Loom.figures.createPainter(svg);
    return {
      raster: (material, poses, w, h, tone, flow = 0) => {
        const reading = material.tinted?.(inks(tone, flow)) || material.reading || poses.some(p => p.form.floor) && material.mirror;
        return reading ? raster(poses, w, h, {...material, reading}) : undefined;
      },
      numbers: (material, {poses, tone, flow = 0}) => ({...Loom.scenery.amounts(poses, {flow}), ...material.numbers?.(inks(tone, flow))}),
      draw(material, {poses, width, height, tone, flow = 0}) {
        const set = inks(tone, flow);
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        paint({poses, width, height, detail: material.detail, veil: material.veil?.(tone.colors), style: material.style ? material.style(set) : () => null,
          ramp: {ring: Array.from({length: 17}, (_, i) => set.at(i / 16, tone.colors[2])), deep: Array.from({length: 17}, (_, i) => set.deep(i / 16))}});
      },
    };
  };
})();
