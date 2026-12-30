/* SPDX-License-Identifier: AGPL-3.0-only */
const FOLD = VJ.world('fold');
VJ.piece({
  no: 16, id: 'paper', title: 'Paper', family: 'Studies',
  about: 'One sheet of heavy white paper that is cut as the music plays, so that small tongues stand up in it and show their coloured backs and the coloured sheet below.',
  notes: 'A note with a pitch lifts the tongues around a place of its own, holds them while it sounds and lets them sink. Kick and clap run across the sheet like a gust. Each phrase is cut in another way, and the sheet folds flat when a part of the song ends.',
  fits: 'Music with many clear notes and rests between its parts. A drone only makes the whole sheet breathe.',
  options: {paper: {title: 'Paper', values: {white: 'White', ink: 'Ink', clay: 'Clay'}}},
  moment: 12, loop: 92.9, cost: {preview: 1.4, present: 2.4},
  ...FOLD,
  async mount(host, seat) {
    const live = await FOLD.mount(host, seat), wear = o => { Kit.worlds.fold.paper = o.paper; };
    wear(seat.options); return {...live, set: wear};
  },
});
