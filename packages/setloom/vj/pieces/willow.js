/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 4, id: 'willow', title: 'Willow', family: 'Places',
  about: 'An old weeping willow on a spit of land in a lake, on a pale morning with the sun low behind the mist.',
  notes: 'A chord is a gust that runs through the curtain from one side, and every note of a melody touches one shoot, high ones near the top of the crown. The gusts move the flecks and shafts of sun that come through the leaves. The kick bows the grass in a ring and ripples the water, and a hat turns some leaves to their pale side. In silence nothing moves.',
  fits: 'Sparse, slow or tender music with long chords and rests, such as a breakdown. Under steady sixteenths the tree never comes to rest, and then its best moment is lost.',
  options: {},
  moment: 6.2, loop: 53.76, cost: {preview: 1.3, present: 1.9},
  files: ['lib/three.js', 'songs/eurydice.data.js', 'parts/core.js', 'parts/kit.js', 'parts/tree.js', 'parts/bark.js', 'parts/lens.js', ...['salix', 'air', 'wind', 'crown', 'grass', 'lake', 'song', 'willow'].map(f => `scenes/willow/${f}.js`)], source: 'scenes/willow/willow.js',
  song: 'Name the parts of your song, its first bar and its length in packages/setloom/vj/scenes/willow/song.js, and load its data here instead of EURYDICE.',
  mount(host, {size}) { return Willow.make(host, {size, pause: VJ.pause}); },
});
