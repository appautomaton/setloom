/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 9, id: 'silk', title: 'Silk', family: 'Moonlight',
  about: 'An open sheet of silver silk with one fine string across it for each part of the song.',
  notes: 'The low parts move the cloth, the voices bring the light, and a string trembles while its part plays.',
  fits: 'Ambient music and long breakdowns. It is the calmest picture here and shows no figure at all.',
  options: {},
  moment: 12, loop: 92.9, cost: {preview: 0.8, present: 1.8},
  files: ['songs/altum.data.js', 'scenes/silk/cloth.js', 'scenes/silk/song.js'], source: 'scenes/silk/song.js',
  song: 'Load the data of your song here, and name its low parts, its voices and the bars where the cloth changes in packages/setloom/vj/scenes/silk/song.js.',
  mount(host, {size}) {
    const {score, recipe} = Silk, stage = SetloomVisuals.createStage(host, score, recipe), from = 24 * 240 / score.bpm;
    stage.set({look: 'cloth', palette: 'dark'}, true);
    return {draw(t) { const [width, height] = size(); stage.draw(from + t, {width, height, ratio: 1}); }, free: stage.destroy};
  },
});
