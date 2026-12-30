/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 40, id: 'tokyo', title: 'Tokyo', family: 'Places',
  about: 'One street lamp in the morning mist, and round it a piece of Tokyo that is built while the song plays: a railway on arches, shops, houses behind scaffolds, a street that climbs a hill, and at last the whole city at blue hour after rain.',
  notes: 'The whole song is read first, and every note has its place in the finished picture. Bells set the railing, the kick the columns of the viaduct and later floor upon floor, the rim shot brings the shutters down, the tune hangs up signs and posters piece by piece, the floor tom rolls the road uphill and the snare paints the crossings. In the quiet part the sun sets and one note switches on one thing: a lantern, a street lamp, a window. In bar 120 all the rest follows in a wave up the street. Then rain wets the asphalt, trains cross, and the last note lights the last window. The camera begins at the lamp and goes back once, slowly, until the last bar.',
  fits: 'Whole songs that build up over minutes from many parts and have a quiet middle.',
  options: {},
  moment: 339, loop: 340.6, sound: 'songs/altum.mp3', cost: {preview: 2.6, present: 4.6},
  // The song it is shown with here. What another song does in this street is written in a creation of its own.
  creation: 'altum-tokyo',
  files: ['lib/three.js', 'parts/curve.js', 'scenes/tokyo/signs/sheet.js', ...[
    'kit', 'glow', 'stuff', 'facade', 'house', 'fittings', 'roof', 'signs', 'neon', 'rail', 'street', 'cars', 'works', 'traffic', 'walkers', 'rooms', 'far', 'frontage', 'city', 'hours', 'story', 'layout', 'scene', 'play',
  ].map(f => `scenes/tokyo/${f}.js`)], source: 'scenes/tokyo/scene.js',
  song: 'Write a creation: creations/altum-tokyo/creation.ts is an example, and scenes/tokyo/cues.ts lists everything a song can do here.',
  mount(host, {options, size, plan, act}) { return Tokyo.play.make(VJ.canvas(host, size).canvas, plan, {options, size, act, pause: VJ.pause}); },
});
