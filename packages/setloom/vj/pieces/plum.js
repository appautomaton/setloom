/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 3, id: 'plum', title: 'Plum', family: 'Places',
  about: 'An old plum before a whitewashed garden wall in low winter sun. Its shadow on the plaster is the ink painting, and the blossom is the only colour.',
  notes: 'Every part of the song owns a limb. Its notes open the blossoms on it, one by one, until the tree is full at the end, and petals let go on a crash. On a kick the blossoms bow a little on their stalks, while the wood stands still. The more parts play, the more sun comes through the clouds and the darker the shadow gets.',
  fits: 'Whole songs that fill up over several minutes, with a clear tune and parts that enter one after the other. In a short loop too little of it opens.',
  options: {blossom: {title: 'Blossom', values: {rouge: 'Rouge', blush: 'Pale pink'}}},
  moment: 262, loop: 280, cost: {preview: 1.9, present: 3.9},
  files: ['lib/three.js', 'songs/study.data.js', 'parts/core.js', 'parts/kit.js', 'parts/tree.js', 'parts/bark.js', 'parts/lens.js', ...['light', 'mume', 'wood', 'wall', 'blossom', 'song', 'plum'].map(f => `scenes/plum/${f}.js`)], source: 'scenes/plum/plum.js',
  song: 'Give the six limbs in packages/setloom/vj/scenes/plum/mume.js and packages/setloom/vj/scenes/plum/song.js the part names of your song, and load its data here instead of the study.',
  mount(host, {options, size}) { return Plum.make(host, {options, size, pause: VJ.pause}); },
});
