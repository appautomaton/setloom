/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 2, id: 'table', title: 'Table', family: 'Machines',
  about: 'A desk in the evening, seen from above: a grid of glowing pads, tape machines, pedals, headphones and a cup, under the shadow of leaves.',
  notes: 'Every part has a row of pads, and a pad flares when its note is played and lights what is near it.',
  fits: 'Calm to medium electronic music, late at night. It shows the pattern of a loop, so it needs parts that repeat.',
  options: {theme: {title: 'Colours', values: {studio: 'Studio', night: 'Night', porcelain: 'Porcelain', blossom: 'Blossom', lagoon: 'Lagoon', olive: 'Olive'}}},
  moment: 12, loop: 32, cost: {preview: 1, present: 1.5},
  ...VJ.wall((_, shape) => shape > .95 ? Plans.tables.wide : Plans.tables.tall),
});
