/* SPDX-License-Identifier: AGPL-3.0-only */
// What is written by hand for each song beside its cast: the few colours a world may use. A world gets a short, ordered set and not the whole box.
(() => {
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, hex = s => s.split(' ').map(h => [0, 2, 4].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255)));
  if (PLATE.colours) PLATE.look = Object.fromEntries(Object.entries(PLATE.colours).map(([k, v]) => [k, hex(v)]));
  PLATE.look ??= ({
    ALTUM: {paper: hex('1d0f45 32176c 4c1a88 7d1f9e b8259a 1fb9dc f04f8c ff9a8f ffd9c2'), refraction: hex('1fc4f0 e8339a ff9d2a'), sand: hex('f4438f 2a0b3e'), crystal: hex('5a12c8 ff2f92 19c3ee ffb347'), ink: hex('0c0618 3a1f6e b49ad6 f1e8f6'), screens: hex('ffe0c4 ff9f7d ff4f6d e01f8a 8a2be2 2a2fe0 0f0b3a')},
    EURYDICE: {paper: hex('10151f 2a0a14 4a0e1a 7a1820 ab3320 d65f24 f0953a f9c777 fff3df'), refraction: hex('ffc24a ff7a1c b3123c'), sand: hex('f2a02c 3a0b12'), crystal: hex('7a0f2a ff8a1c ffd27a 5a86b8'), ink: hex('120504 5a1d16 cf9d78 f7ead8'), screens: hex('fff0cf ffc766 f58b2c d2452a 96192e 5c1240 1c0716')},
  })[PLATE.title];
  // The programme: which world is on from which bar. Three worlds for a song, so that it keeps one character, and a cut only where the music turns.
  PLATE.show ??= ({
    // ALTUM means high. The range opens it and comes back in every breakdown, where the next drop already stands on the horizon.
    ALTUM: [[0, 'range'], [16, 'refraction'], [32, 'gem'], [40, 'refraction'], [48, 'range'], [56, 'gem'], [64, 'refraction'], [72, 'gem'], [80, 'refraction'], [88, 'range'], [104, 'refraction'], [112, 'range'], [120, 'gem'], [128, 'refraction'], [136, 'gem'], [144, 'refraction'], [152, 'range']],
    // The way up from the underworld: sheet after sheet of dark paper, with the light at the far end. It opens and ends the song. From bar 88 its edges are smooth, because hardly a note is played, and they tear as the notes come back.
    EURYDICE: [[0, 'paper'], [8, 'refraction'], [24, 'crystal'], [32, 'refraction'], [40, 'crystal'], [48, 'paper'], [56, 'refraction'], [64, 'crystal'], [72, 'refraction'], [80, 'crystal'], [88, 'paper'], [104, 'refraction'], [112, 'crystal'], [120, 'refraction'], [128, 'crystal'], [136, 'refraction'], [144, 'crystal'], [156, 'paper']],
  })[PLATE.title] ?? null;
})();
