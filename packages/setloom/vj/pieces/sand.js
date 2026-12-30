/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 14, id: 'sand', title: 'Sand', family: 'Studies',
  about: 'Sand on a clamped metal plate. The plate sounds a chord, and the grains leap up, fly and settle into its figure, from close by and from above.',
  notes: 'A chord sends the sand into a figure of its own, coarse for a low bass and fine for a high one. The kick throws it up, a melody note sends a ring through it, a clap one from the rim, and hats make the grains glitter.',
  fits: 'Chords that change every bar or two over a clear kick, with breaks where the sand may lie still. Not for music on one chord.',
  options: {metal: {title: 'Material', values: {steel: 'Dark steel, pale sand', aluminium: 'Aluminium, black sand', cinnabar: 'Dark steel, cinnabar'}}},
  moment: 3, loop: 92.9, cost: {preview: 2.5, present: 3.2},
  ...VJ.world('plate'),
  async mount(host, {options, size}) {
    const {canvas, fit} = VJ.canvas(host, size), from = 24 * Core.BAR, engine = Core.engine(canvas), print = Kit.print(engine), world = Kit.worlds.plate.make(engine, Kit.read(PLATE), {...options, from, till: from + 92.9});
    return {
      set(next) { world.set(next); },
      draw(t) { const [w, h] = fit(), picture = world.draw(from + t, w, h); print(picture.tex, {...picture, t: from + t, dim: 1}, w, h); },
    };
  },
});
