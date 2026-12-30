/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 39, id: 'valley', title: 'Valley', family: 'Places',
  about: 'A white page of mist on which a mountain valley grows while the song plays, from one tuft of grass to an old oak above a brook after the rain.',
  notes: 'The whole song is read first, and every note has its place in the finished picture. The kick brings the grass, one ring further with each stroke, and every note of the tune is a flower: its pitch is its place from left to right. A chord is a tall plant near the lens at first, later a tree, a grove and at last a poppy. One single low note plants the oak, which grows from a sapling and bursts into leaf in bar 64. The brook comes in bar 40, the gated part raises the bulrushes, clouds draw over in the pause, the loudest bars send a wave of flowers over the whole meadow, and rain and sun follow. The camera goes back once, slowly, until the last bar.',
  fits: 'Whole songs that build up over minutes from many parts.',
  options: {},
  moment: 279.5, loop: 280, cost: {preview: 3.2, present: 6.6},
  files: ['lib/three.js', 'songs/study.data.js', 'parts/core.js', 'parts/kit.js', 'parts/tree.js', 'parts/lens.js', ...['land', 'song', 'day', 'grove', 'meadow', 'brook', 'life', 'valley'].map(f => `scenes/valley/${f}.js`)], source: 'scenes/valley/valley.js',
  song: 'A song whose parts have the names in packages/setloom/vj/scenes/valley/song.js plays it at once: film.html?piece=valley&song=night. For any other, name its parts there.',
  mount(host, {size}) { return Valley.make(host, {size, pause: VJ.pause}); },
});
