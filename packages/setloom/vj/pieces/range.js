/* SPDX-License-Identifier: AGPL-3.0-only */
const LAND = {...VJ.world('range-fine', {files: ['scenes/worlds/range-land.js', 'scenes/worlds/range-fine.js']}), source: 'scenes/worlds/range-fine.js'};
VJ.piece({
  no: 17, id: 'range', title: 'Range', family: 'Studies',
  about: 'A flight up a winding glacier between mountains of broken rock and snow, with low sun and mist between the ranges, printed in one ink like an old photogravure.',
  notes: 'The mountains are as high as the music will be loud, so a drop stands on the horizon half a minute before it is heard, and a quiet passage is an open plain. Held chords raise the mist, and every kick brightens the sun on the snow. One note alone changes nothing.',
  fits: 'Songs with a long build and a drop, because the camera flies into the future.',
  options: {ink: {title: 'Ink', values: {black: 'Black', sepia: 'Sepia', indigo: 'Indigo'}}},
  moment: 51.5, loop: 92.9, cost: {preview: 1.4, present: 3},
  ...LAND,
  async mount(host, seat) {
    const live = await LAND.mount(host, seat), wear = o => { Kit.worlds['range-fine'].ink = o.ink; };
    wear(seat.options); return {...live, set: wear};
  },
});
