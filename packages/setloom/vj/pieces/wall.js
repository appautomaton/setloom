/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 1, id: 'wall', title: 'Wall', family: 'Machines',
  about: 'About seventy small music machines on a wall, packed without gaps, each one played by a part of the song.',
  notes: 'Keys stay down for as long as their note lasts, the kick moves the speaker cone, and faders, needles and lamps follow the loudness of single parts.',
  fits: 'Dense, precise electronic music with many parts. The listener can find every one of them. It is busy from the first second and never opens up.',
  options: {
    set: {title: 'Arrangement', values: {wall: 'Wall', medium: 'Medium', small: 'Small', all: 'Every machine'}},
    theme: {title: 'Colours', values: {studio: 'Studio', night: 'Night', porcelain: 'Porcelain', blossom: 'Blossom', lagoon: 'Lagoon', olive: 'Olive'}},
  },
  moment: 12, loop: 32, cost: {preview: 1.1, present: 2},
  ...VJ.wall(({set}, shape) => set === 'all' ? Plans.shelves(Object.keys(Modules), shape) : Plans.pack(Plans.sets[set], shape, {seed: 7, tries: 400}).plan),
});
