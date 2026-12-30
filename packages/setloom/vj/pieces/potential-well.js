/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 11, id: 'potential-well', title: 'Potential Well', family: 'Studies',
  about: 'A molecule drawn in lines as thin as hair, and a ball wound from red silk that rolls through a well of ivory threads.',
  notes: 'Every note of the tune is a standing wave in the threads and a place for the ball to roll to, the kick runs through everything as a wave, and the clouds take the states the song goes through.',
  fits: 'Its own song. It is a film cut bar by bar for Potential Well and is published, so take the engine for another song and not the film.',
  options: {},
  moment: 30, loop: 247.49, cost: {preview: 1.1, present: 1.7},
  files: ['songs/potential-well.film.js', ...['core', 'matter', 'direct', 'shots'].map(f => `scenes/potential-well/${f}.js`)], source: 'scenes/potential-well/shots.js',
  song: 'Copy packages/setloom/vj/scenes/potential-well/ and write new shots in shots.js. matter.js has the forms.',
  mount(host, {size}) {
    // As many grains for each pixel as in the published film.
    const {canvas, fit} = VJ.canvas(host, size), matter = Matter.make(Core.engine(canvas)), GRAINS = 2.4 / 2.6;
    return {draw(t) { const [w, h] = fit(); matter.draw({...Direct.state(t, w / h), idle: 0}, w, h, Math.round(w * h * GRAINS)); }};
  },
});
