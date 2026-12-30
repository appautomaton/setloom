/* SPDX-License-Identifier: AGPL-3.0-only */
const LENS = VJ.world('refraction-fine');
VJ.piece({
  no: 8, id: 'refraction', title: 'Refraction', family: 'Glass',
  about: 'A round of cut glass on a thread in the window, and what the low sun of an afternoon throws through it on a limewashed wall: soft veils, sharp folds and thin edges of spectrum.',
  notes: 'Every phrase hangs up another glass and a chord turns it on its thread. A note of the tune is a drop of water that runs over the glass in rings of light, and the kick pulls the focus.',
  fits: 'Harmony that moves slowly under a tune, with or without drums. Without chords the glass hangs still.',
  options: {glass: {title: 'Glass', values: {clear: 'Clear', amber: 'Amber', rose: 'Rose'}}},
  moment: 65, loop: 92.9, cost: {preview: 1.7, present: 2.7},
  ...LENS,
  async mount(host, seat) {
    const live = await LENS.mount(host, seat), wear = o => { Kit.worlds['refraction-fine'].glass = o.glass; };
    wear(seat.options); return {...live, set: wear};
  },
});
