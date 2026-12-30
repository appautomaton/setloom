/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 10, id: 'gummy', title: 'Gummy', family: 'Sweets',
  about: 'Soft translucent sweets on a plate, lit like in a studio, laid out in another way every few bars.',
  notes: 'Every pitch is one sweet, large for low and small for high. It wobbles and lights up when it is played, and the beat pushes the whole plate.',
  fits: 'Bright, playful, rhythmic music with short notes. The sweets come up part by part, so it also shows how a song is built.',
  options: {colours: {title: 'Colours', values: {turn: 'All in turn', milk: 'Milk', violet: 'Violet', studio: 'Studio', cobalt: 'Cobalt', night: 'Night'}}},
  moment: 22, loop: 92.9, cost: {preview: 1.8, present: 3},
  files: ['songs/altum.data.js', 'songs/altum.js', 'parts/core.js', 'scenes/gummy/gummy.js', 'scenes/gummy/sweets.js', 'scenes/gummy/direct.js', 'scenes/gummy/boxes.js'], source: 'scenes/gummy/gummy.js',
  song: 'Write a cast like packages/setloom/vj/songs/altum.js and make its data with `node packages/setloom/vj/vj.mjs song`, as the README there says.',
  mount(host, {options, size}) {
    const {canvas, fit} = VJ.canvas(host, size), sweets = Gummy.make(Core.engine(canvas)), from = 24 * Core.BAR, boxes = {}, order = ['milk', 'violet', 'studio', 'cobalt', 'night'];
    const box = name => boxes[name] ??= Direct(Boxes.fill(PLATE, name)), {cuts} = box(order[0]);
    return {
      set(next) { options = next; },
      // In turn: another box at every place where the plate is laid again.
      draw(t) { const [w, h] = fit(), at = from + t, section = cuts.filter(bar => bar * Core.BAR <= at + 1e-3).length - 1; sweets.draw(box(options.colours === 'turn' ? order[section % order.length] : options.colours).state(at, w / h), w, h); },
    };
  },
});
