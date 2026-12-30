/* SPDX-License-Identifier: AGPL-3.0-only */
const SLIDE = VJ.world('specimen-fine');
VJ.piece({
  no: 18, id: 'specimen', title: 'Specimen', family: 'Studies',
  about: 'Four slides under a microscope, stained in one ink: fibres, a cell that divides, a seed head and a section of tissue.',
  notes: 'A new slide begins with every phrase. Notes run along single fibres, draw the chromosomes apart, open the seeds one by one, and fill cells of the tissue with ink.',
  fits: 'Slow, abstract electronic music.',
  options: {ink: {title: 'Ink', values: {violet: 'Violet', rose: 'Rose', blue: 'Blue', green: 'Green', amber: 'Amber', silver: 'Silver'}}},
  moment: 12, loop: 92.9, cost: {preview: 0.6, present: 0.9},
  ...SLIDE,
  // Violet is the colour of the song that plays here. A show passes the colours of its own song, or four of its choice: `Kit.worlds['specimen-fine'].ink`.
  async mount(host, seat) {
    const live = await SLIDE.mount(host, seat), wear = o => { Kit.worlds['specimen-fine'].ink = o.ink === 'violet' ? null : o.ink; };
    wear(seat.options); return {...live, set: wear};
  },
});
