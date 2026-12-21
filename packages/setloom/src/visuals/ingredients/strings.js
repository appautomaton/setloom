/* SPDX-License-Identifier: AGPL-3.0-only */
// Strings: one SVG warp thread per part, stretched over the cloth on the band it moves.
// A sounding string is drawn the way the eye sees one: the whole swept shape at once.
// That stays truthful at 30 fps, where drawing single positions would only flicker.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const BANDS = 0.235;   // Same spacing as the cloth bands in silk.js.

  let mounted = 0;
  Loom.ingredients.strings = {
    name: 'strings',
    about: {sound: 'Every string can be seen, and a sounding one lights up.', hush: 'The strings step back behind the cloth.', still: 'No strings.'},
    states: {
      sound: {angle: 0.5, rest: 0.035, bright: 1, swing: 0.024, span: 0.85},
      hush: {rest: 0.01, bright: 0.45, swing: 0.012},
      still: {rest: 0, bright: 0, swing: 0},
    },
    mount(svg, sound, recipe) {
      const make = (tag, parent, attrs = {}) => {
        const node = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        parent.append(node);
        return node;
      };
      const ids = recipe.threads || sound.score.parts.map(p => p.id), defs = make('defs', svg);
      const own = `string-${mounted++}-`;   // Two stages on one page must not share a gradient.
      const strings = ids.map((id, i) => {
        // Light gathers where the note sits and fades along the string to either side.
        const light = make('linearGradient', defs, {id: own + i, gradientUnits: 'userSpaceOnUse'});
        const stops = [0, 0.32, 0.5, 0.68, 1].map(offset => make('stop', light, {offset}));
        const g = make('g', svg, {'data-part': id});
        const sweep = make('path', g, {fill: `url(#${own}${i})`});
        const core = make('path', g, {fill: 'none', stroke: `url(#${own}${i})`, 'stroke-linecap': 'round'});
        return {g, light, stops, sweep, core, part: sound.row(id)};
      });
      return {
        // Which string passes nearest a point on screen.
        pick(x, y, width, height, params) {
          const half = height / 2, across = ((x - width / 2) * Math.cos(params.angle) + (y - half) * Math.sin(params.angle)) / half;
          return ids[Math.max(0, Math.min(ids.length - 1, Math.floor((across * BANDS + 0.5) * ids.length)))];
        },
        // `held` lights strings the listener points at or has chosen: Map of part id to 0-1.
        draw(t, width, height, params, {colors, rich, ring}, held = new Map()) {
          svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
          const half = height / 2, sin = Math.sin(params.angle), cos = Math.cos(params.angle), reach = width / height + 1.2;
          const point = (across, along) => [width / 2 + (across * cos + along * sin) * half, half - (along * cos - across * sin) * half].map(v => v.toFixed(1));
          const at = (across, along) => point(across, along).join(' '), unit = Math.max(0.6, height / 1080);
          // Notes stay inside the picture whichever way the strings run.
          const room = 0.72 * Math.min(1 / Math.abs(cos), width / height / Math.abs(sin));
          strings.forEach(({g, light, stops, sweep, core, part}, i) => {
            const hold = held.get(ids[i]) || 0;
            const across = ((i + 0.5) / strings.length - 0.5) / BANDS;
            const level = sound.level(part, t), {strike, pitch} = sound.touch(part, t);
            const alive = Math.min(1, level * (0.34 + 0.95 * strike));
            const shown = Math.max(0.62 * hold, params.rest * (0.3 + 0.7 * sound.weight[part]) + (params.bright - params.rest) * alive ** 1.1);
            const ends = Math.max(params.rest * sound.weight[part], 0.3 * hold);
            g.setAttribute('visibility', shown < 0.012 ? 'hidden' : 'visible');
            if (shown < 0.012) return;
            const seat = (pitch * 2 - 1) * room, span = params.span * (0.45 + 0.55 * level), bow = params.swing * alive;
            const [x1, y1] = point(across, seat - span), [x2, y2] = point(across, seat + span);
            for (const [k, v] of Object.entries({x1, y1, x2, y2})) light.setAttribute(k, v);
            [ends, Math.max(ends, 0.28 * shown), shown, Math.max(ends, 0.28 * shown), ends].forEach((v, k) => {
              stops[k].setAttribute('stop-opacity', v.toFixed(3));
              stops[k].setAttribute('stop-color', k === 2 ? colors[3] : rich ? Loom.color.mix(colors[2], ring[i * 8 / strings.length | 0], rich) : colors[2]);
            });
            const a = at(across, -reach), b = at(across, reach), lo = at(across, seat - span), hi = at(across, seat + span);
            // A quadratic peaks at half its control offset.
            sweep.setAttribute('d', `M${lo}Q${at(across + 2 * bow, seat)} ${hi}Q${at(across - 2 * bow, seat)} ${lo}Z`);
            sweep.setAttribute('fill-opacity', 0.16);
            core.setAttribute('d', `M${a}L${b}`);
            core.setAttribute('stroke-width', ((0.9 + 2.3 * alive) * unit).toFixed(2));
          });
        },
      };
    },
  };
})();
