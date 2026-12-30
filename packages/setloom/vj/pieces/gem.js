/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 15, id: 'gem', title: 'Gem', family: 'Glass',
  about: 'A jeweller\'s tray with twelve real cuts, from the round brilliant to the briolette, laid out as single stones, as rows and as a necklace, on a slab of pale quartzite or dark slate.',
  notes: 'The lowest tone of a chord chooses the cut, and every note turns the stone of its part or its pitch to the next flash. The bass sets the size, the kick swings the lamps over the stones and the slab, and in a quiet passage each note grinds one more facet into a rough crystal until the stone is done.',
  fits: 'Precise music with clear chords and many parts, and most of all a song with a quiet passage before a drop. Not for noise or drones, because without notes nothing is cut.',
  options: {
    stones: {title: 'Stones', values: {emerald: 'Emerald', diamond: 'Diamonds only', ruby: 'Ruby', sapphire: 'Sapphire', topaz: 'Imperial topaz', morganite: 'Morganite', paraiba: 'Paraiba'}},
    ground: {title: 'Ground', values: {turn: 'Pale quartzite, and slate when it is quiet', pale: 'Pale quartzite', deep: 'Slate'}},
  },
  moment: 24.5, loop: 92.9, cost: {preview: 1.8, present: 2.6},
  files: [...['data.js', 'js'].map(end => `songs/altum.${end}`), 'parts/core.js', 'parts/kit.js', 'scenes/worlds/stones.js'], source: 'scenes/worlds/stones.js',
  song: 'Write a cast like packages/setloom/vj/songs/altum.js, which says which part has which role, make its data with `node packages/setloom/vj/vj.mjs song`, and name both in `files`.',
  mount(host, {options, size}) {
    const {canvas, fit} = VJ.canvas(host, size), stones = Stones.make(canvas), direct = Stones.direct(Kit.read(PLATE)), from = 24 * Core.BAR;
    stones.lay(options.ground);
    return {set(next) { options = next; stones.lay(options.ground); }, draw(t) { const [w, h] = fit(); stones.draw(direct(from + t, options, w / h), w, h); }};
  },
});
